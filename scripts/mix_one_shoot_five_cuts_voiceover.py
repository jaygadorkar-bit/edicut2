"""Align Google AI Studio Ludo narration to One Shoot, Five Cuts and mix with existing audio.

Reads the downloaded mono 24 kHz source WAV, extracts the 7 chapter lines using
their measured pauses, places each line at its chapter start on a 42-second
48 kHz stereo timeline, ducks the existing music/swoosh track under speech,
limits 4x-oversampled true peak to -1.5 dBTP, muxes into the final MP4 (copying
the H.264 video stream losslessly), and writes matching .en.srt captions.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import wave
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import resample_poly


ROOT = Path(__file__).resolve().parents[1]
AUDIO_DIR = ROOT / "media" / "audio" / "one-shoot-five-cuts"
SOURCE_WAV = AUDIO_DIR / "source" / "one-shoot-five-cuts-ludo-source.wav"
VIDEO_PATH = ROOT / "media" / "marketing" / "video-library" / "01 Final Videos" / "Edicut - One Shoot, Five Cuts.mp4"
SRT_PATH = ROOT / "media" / "marketing" / "video-library" / "01 Final Videos" / "Edicut - One Shoot, Five Cuts.en.srt"

TARGET_RATE = 48_000
DURATION_SECONDS = 42.0

# (source_start_s, source_end_s, timeline_start_s, caption_text)
CHAPTER_SEGMENTS = [
    (0.00, 2.10, 0.25, "One shoot. Five ways to cut it."),
    (2.75, 4.82, 4.35, "For YouTube, we build to the reveal."),
    (5.12, 7.80, 10.35, "For short-form, we put the reveal up front."),
    (8.42, 11.65, 16.35, "For product videos, we make the details easy to see."),
    (12.30, 16.48, 23.35, "For podcasts, clean audio and sharper pacing\nkeep viewers locked in."),
    (16.92, 20.28, 30.35, "And when the idea needs motion,\nwe build it right into the shot."),
    (20.84, 22.58, 38.35, "Send EdiCut your next brief."),
]


def db(value: float) -> float:
    return float(20.0 * np.log10(max(value, 1e-12)))


def rms(signal: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(signal), dtype=np.float64)))


def metrics(signal: np.ndarray, rate: int) -> dict:
    peak = float(np.max(np.abs(signal)))
    true_peak = float(np.max(np.abs(resample_poly(signal, 4, 1, axis=0))))
    return {
        "duration_seconds": round(len(signal) / rate, 3),
        "sample_rate_hz": rate,
        "channels": 1 if signal.ndim == 1 else signal.shape[1],
        "sample_peak_dbfs": round(db(peak), 3),
        "estimated_true_peak_dbtp_4x": round(db(true_peak), 3),
        "rms_dbfs": round(db(rms(signal)), 3),
        "clipped_samples": int(np.count_nonzero(np.abs(signal) >= 32767 / 32768)),
        "finite": bool(np.isfinite(signal).all()),
    }


def write_wav(path: Path, samples: np.ndarray, rate: int) -> None:
    pcm = np.rint(np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
    channels = 1 if pcm.ndim == 1 else pcm.shape[1]
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(pcm.tobytes())


def ducking_envelope(voice_mono: np.ndarray, rate: int, floor_gain: float = 0.28) -> np.ndarray:
    """Smooth speech-driven ducking envelope (40 ms attack, 320 ms release)."""
    window = max(1, round(0.03 * rate))
    level = np.sqrt(uniform_filter1d(np.square(voice_mono), size=window, mode="constant") + 1e-12)
    threshold = 0.018
    active = np.clip((level - threshold) / (0.08 - threshold), 0.0, 1.0)
    hold = maximum_filter1d(active, size=round(0.22 * rate))
    smooth = uniform_filter1d(hold, size=round(0.18 * rate), mode="constant")
    return 1.0 - (1.0 - floor_gain) * np.clip(smooth, 0.0, 1.0)


def srt_time(seconds: float) -> str:
    ms = round(seconds * 1000)
    hours, ms = divmod(ms, 3_600_000)
    minutes, ms = divmod(ms, 60_000)
    secs, ms = divmod(ms, 1_000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def main() -> None:
    if not SOURCE_WAV.is_file():
        raise FileNotFoundError(SOURCE_WAV)
    if not VIDEO_PATH.is_file():
        raise FileNotFoundError(VIDEO_PATH)

    source_sha256 = hashlib.sha256(SOURCE_WAV.read_bytes()).hexdigest()
    with wave.open(str(SOURCE_WAV), "rb") as handle:
        src_rate = handle.getframerate()
        if handle.getnchannels() != 1 or handle.getsampwidth() != 2:
            raise ValueError("Expected mono 16-bit PCM WAV source.")
        src_mono = np.frombuffer(handle.readframes(handle.getnframes()), dtype="<i2").astype(np.float64) / 32768.0

    # Resample source voice 24 kHz -> 48 kHz
    voice_48k = resample_poly(src_mono, TARGET_RATE // src_rate, 1)

    total_samples = round(DURATION_SECONDS * TARGET_RATE)
    aligned_voice = np.zeros(total_samples, dtype=np.float64)

    fade_len = round(0.015 * TARGET_RATE)
    fade_in = np.linspace(0.0, 1.0, fade_len)
    fade_out = np.linspace(1.0, 0.0, fade_len)

    srt_blocks = []
    placed_chapters = []
    for idx, (s_start, s_end, t_start, caption) in enumerate(CHAPTER_SEGMENTS, start=1):
        i0 = round(s_start * TARGET_RATE)
        i1 = min(len(voice_48k), round(s_end * TARGET_RATE))
        clip = voice_48k[i0:i1].copy()
        if len(clip) > 2 * fade_len:
            clip[:fade_len] *= fade_in
            clip[-fade_len:] *= fade_out
        o0 = round(t_start * TARGET_RATE)
        o1 = min(total_samples, o0 + len(clip))
        aligned_voice[o0:o1] += clip[: o1 - o0]
        t_end = o1 / TARGET_RATE
        placed_chapters.append({
            "chapter": idx,
            "timeline_start_s": round(t_start, 3),
            "timeline_end_s": round(t_end, 3),
            "caption": caption.replace("\n", " "),
        })
        srt_blocks.append(f"{idx}\n{srt_time(t_start)} --> {srt_time(t_end)}\n{caption}")

    # Extract existing stereo audio from the MP4
    bed_pcm = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(VIDEO_PATH),
        "-vn", "-ac", "2", "-ar", str(TARGET_RATE), "-f", "f32le", "-",
    ])
    bed = np.frombuffer(bed_pcm, dtype="<f4").astype(np.float64).reshape(-1, 2)
    if len(bed) < total_samples:
        bed = np.pad(bed, ((0, total_samples - len(bed)), (0, 0)))
    else:
        bed = bed[:total_samples]

    # Normalize voice slightly for crisp broadcast presence (-17.5 dBFS RMS during speech)
    speech_mask = np.abs(aligned_voice) > 0.01
    voice_rms = rms(aligned_voice[speech_mask])
    target_voice_rms = 10 ** (-17.5 / 20.0)
    voice_gain = min(1.35, target_voice_rms / max(voice_rms, 1e-12))
    aligned_voice *= voice_gain

    # Duck existing music + swooshes under speech
    duck = ducking_envelope(aligned_voice, TARGET_RATE, floor_gain=0.26)
    ducked_bed = bed * duck[:, None]

    mix = np.column_stack((aligned_voice, aligned_voice)) + ducked_bed
    true_peak = float(np.max(np.abs(resample_poly(mix, 4, 1, axis=0))))
    master_gain = min(1.0, 10 ** (-1.5 / 20.0) / max(true_peak, 1e-12))
    mix *= master_gain

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    aligned_wav = AUDIO_DIR / "one-shoot-five-cuts-voiceover-aligned.wav"
    mix_wav = AUDIO_DIR / "one-shoot-five-cuts-mix.wav"
    mix_m4a = AUDIO_DIR / "one-shoot-five-cuts-mix.m4a"
    report_path = AUDIO_DIR / "one-shoot-five-cuts-mix-report.json"

    write_wav(aligned_wav, aligned_voice, TARGET_RATE)
    write_wav(mix_wav, mix, TARGET_RATE)

    # Encode 192 kbps stereo AAC for MP4 muxing
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(mix_wav), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        str(mix_m4a),
    ], check=True)

    # Mux into final MP4 (stream-copy video, replace audio)
    temp_mp4 = VIDEO_PATH.with_name(VIDEO_PATH.stem + ".tmp.mp4")
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(VIDEO_PATH), "-i", str(mix_m4a),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", "-shortest",
        str(temp_mp4),
    ], check=True)
    temp_mp4.replace(VIDEO_PATH)

    # Update English SRT captions to match the spoken narration
    SRT_PATH.write_text("\n\n".join(srt_blocks) + "\n", encoding="utf-8")

    report = {
        "voice": "Google AI Studio / Ludo",
        "model": "gemini-3.8-flash-tts",
        "source_wav": str(SOURCE_WAV.relative_to(ROOT)),
        "source_sha256": source_sha256,
        "source_metrics": metrics(src_mono, src_rate),
        "aligned_voice_metrics": metrics(aligned_voice, TARGET_RATE),
        "original_bed_metrics": metrics(bed, TARGET_RATE),
        "ducked_bed_metrics": metrics(ducked_bed * master_gain, TARGET_RATE),
        "mix_metrics": metrics(mix, TARGET_RATE),
        "voice_gain": round(voice_gain, 6),
        "duck_floor_gain": 0.26,
        "master_gain_db": round(db(master_gain), 3),
        "chapters": placed_chapters,
        "output_video": str(VIDEO_PATH.relative_to(ROOT)),
        "output_srt": str(SRT_PATH.relative_to(ROOT)),
    }
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "complete",
        "mix_metrics": report["mix_metrics"],
        "output_video": report["output_video"],
    }, indent=2))


if __name__ == "__main__":
    main()
