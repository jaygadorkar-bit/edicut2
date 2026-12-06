"""Prepare separate editor-friendly stems and a 42-second timing reference."""
from pathlib import Path
import csv
import subprocess
import wave

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "audio"
RATE = 48000
DURATION = 42
NARRATION = AUDIO / "narration" / "narration-ludo.wav"
NARRATION_CUES = (
    ("01-hook", 0.20, 0.00, 2.12),
    ("02-youtube", 4.08, 2.70, 5.10),
    ("03-short-form", 10.12, 5.78, 8.20),
    ("04-product", 16.15, 8.82, 12.62),
    ("05-motion", 30.15, 13.40, 16.74),
)
DIALOGUE_CUES = (("guest", 23.55), ("creator", 25.35))
FX_CUES = (("shutter", 3.72), ("focus-ring", 8.62), ("shutter", 10.00),
           ("focus-ring", 18.4), ("rise-hit", 30.02), ("rise-hit", 38.0))


def read(path):
    result = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(RATE),
        "-f", "f32le", "-"
    ])
    return np.frombuffer(result, dtype="<f4").reshape(-1, 2)


def write(path, samples):
    pcm = (np.clip(samples, -0.999, 0.999) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(pcm.shape[1])
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm.tobytes())


def place(track, clip, seconds):
    offset = round(seconds * RATE)
    track[offset:offset + len(clip)] += clip


def foley():
    rng = np.random.default_rng(241)
    t = np.arange(round(0.55 * RATE)) / RATE
    noise = rng.standard_normal(len(t))
    edge = np.diff(noise, prepend=0) * .28
    delayed = np.maximum(t - .059, 0)
    shutter = (edge * np.exp(-t * 90) + .50 * edge * (t >= .059) * np.exp(-delayed * 117))
    shutter += .21 * np.sin(2 * np.pi * 136 * t) * np.exp(-t * 64)
    focus = sum(
        .18 * edge * (t >= delay) * np.exp(-np.maximum(t - delay, 0) * 150)
        for delay in (.018, .061, .113, .168, .224)
    )
    focus += .06 * np.sin(2 * np.pi * 470 * t) * np.exp(-t * 18)
    rise = .10 * edge * np.sin(np.pi * np.clip(t / .31, 0, 1)) ** 2
    hit_t = np.maximum(t - .30, 0)
    rise += .34 * np.sin(2 * np.pi * (74 * hit_t - 30 * hit_t**2)) * (t >= .30) * np.exp(-hit_t * 18)
    for samples in (shutter, focus, rise):
        samples[:96] *= np.linspace(0, 1, 96)
        samples[-720:] *= np.linspace(1, 0, 720)
    return {key: np.stack((samples, samples), axis=1)
            for key, samples in (("shutter", shutter), ("focus-ring", focus), ("rise-hit", rise))}


def main():
    prepared = AUDIO / "prepared"
    prepared.mkdir(exist_ok=True)
    shape = (RATE * DURATION, 2)
    voice_track, dialogue_track, effects_track = (np.zeros(shape, dtype=np.float32) for _ in range(3))
    narration = read(NARRATION)
    cues = [(name, start, narration[round(lo * RATE):round(hi * RATE)]) for name, start, lo, hi in NARRATION_CUES]
    cues.append(("06-close", 38.25, read(AUDIO / "cta" / "cta.wav")))
    ledger = []
    for name, time, clip in cues:
        write(prepared / f"vo-{name}.wav", clip)
        place(voice_track, clip, time)
        ledger.append((time, "Narration", f"vo-{name}.wav", len(clip) / RATE))
    for name, time in DIALOGUE_CUES:
        clip = read(AUDIO / name / f"{name}.wav")
        place(dialogue_track, clip, time)
        ledger.append((time, "Dialogue", f"../{name}/{name}.wav", len(clip) / RATE))
    sounds = foley()
    for name, samples in sounds.items():
        write(prepared / f"{name}.wav", samples)
    for name, time in FX_CUES:
        place(effects_track, sounds[name] * .58, time)
        ledger.append((time, "Sound effect", f"{name}.wav", len(sounds[name]) / RATE))
    with (ROOT / "audio-cues.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(("timeline_seconds", "track", "file_relative_to_audio_prepared", "duration_seconds"))
        writer.writerows(sorted(ledger))
    music = read(AUDIO / "quick-cut-music-bed.wav")[:RATE * DURATION].copy()
    if len(music) != RATE * DURATION:
        raise ValueError("The original music bed is shorter than the 42-second sequence.")
    clock = np.arange(len(music)) / RATE
    music_gain = np.full(len(music), .55)
    for time, track, _, length in ledger:
        if track in ("Narration", "Dialogue"):
            gain = np.interp(clock, [time-.18, time, time+length, time+length+.35], [.55, .22, .22, .55])
            music_gain = np.minimum(music_gain, gain)
    music_gain *= np.interp(clock, (0, .25, 40.5, 41.9999), (0, 1, 1, 0))
    music *= music_gain[:, None]
    write(prepared / "music-stem.wav", music)
    write(prepared / "narration-stem.wav", voice_track)
    write(prepared / "dialogue-stem.wav", dialogue_track)
    write(prepared / "effects-stem.wav", effects_track)
    guide = music + voice_track + dialogue_track + effects_track
    peak = float(np.abs(guide).max())
    if not np.isfinite(peak) or peak <= 0:
        raise ValueError("The guide mix contains invalid audio.")
    write(AUDIO / "42-second-guide-mix.wav", guide * (.84 / peak))


if __name__ == "__main__":
    main()
