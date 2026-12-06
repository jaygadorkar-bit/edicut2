"""Assemble the Edicut Reel from Google Flow footage and procedural motion artwork."""

from __future__ import annotations

import hashlib
import json
import math
import re
import subprocess
import wave
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from motion_art import ARTWORK_SCENES, render_artwork


PROJECT = Path(__file__).resolve().parent
ROOT = PROJECT.parents[1]
PUBLIC = ROOT / "apps/web/public"
AUDIO = ROOT / "media/audio/edicut-five-reasons"
WIDTH, HEIGHT, FPS = 1080, 1920, 30
LOGO_INSET = 76
VOICE_DELAY = 0.34
START_FRAMES = (0, 94, 288, 487, 674, 911, 1135)
FINAL_FRAME = 1332
OVERLAP = 15
CUT_STYLES = ("whip_left", "rise_up", "whip_right", "scale_pop", "drop_down", "whip_left")
HEADLINES = (
    ("5 reasons to", "choose Edicut"),
    ("Backup editor", "coverage"),
    ("More edits,", "in parallel"),
    ("Editing", "specialists"),
    ("Deadlines", "and quality checks"),
    ("Compare", "your quote"),
    ("DM Edicut", "for a quote"),
)
CREAM = (252, 247, 239, 255)
INK = (19, 18, 22, 255)
ACCENT = (120, 173, 162, 255)
ACCENT_PILL = (64, 110, 101, 255)
ACCENT_PILL_EDGE = (140, 192, 181, 165)


def run(*args: str, cwd: Path = PROJECT) -> None:
    subprocess.run(args, cwd=cwd, check=True)


def ffmpeg(*args: str, cwd: Path = PROJECT) -> None:
    run("ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "warning", "-y", *args, cwd=cwd)


def probe(path: Path) -> dict:
    result = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]
    )
    return json.loads(result)


def validate_sources(shots: list[Path]) -> None:
    for i, path in enumerate(shots):
        if i in ARTWORK_SCENES:
            continue
        if not path.is_file():
            raise FileNotFoundError(path)
        stream = next(s for s in probe(path)["streams"] if s["codec_type"] == "video")
        duration = float(stream["duration"])
        height, width = stream["height"], stream["width"]
        if abs(width / height - 9 / 16) > 0.015 or duration < 8.0:
            raise ValueError(f"Expected a portrait Flow source of at least 8 s: {path.name}")
        print(f"Shot {i + 1}: {width}x{height}, {duration:.2f}s", flush=True)


def export_font(name: str, weight: int, output: Path) -> Path:
    with TTFont(PUBLIC / "fonts" / name) as font:
        if "fvar" in font:
            instantiateVariableFont(font, {"wght": weight}, inplace=True)
        font.flavor = None
        font.save(output)
    return output


def draw_logo_overlay(directory: Path) -> Path:
    """Create a persistent, full-frame RGBA overlay keeping the EdiCut logo locked and visible."""
    with Image.open(PUBLIC / "icons/edicut-logo.png") as source:
        alpha = source.convert("RGBA").getchannel("A")
    logo = Image.new("RGBA", alpha.size, "#ffffff")
    logo.putalpha(alpha)
    logo.thumbnail((168, 70), Image.Resampling.LANCZOS)
    logo = logo.crop(logo.getbbox())

    shadow_alpha = logo.getchannel("A").point(lambda v: int(v * 0.45))
    shadow = Image.new("RGBA", logo.size, (0, 0, 0, 255))
    shadow.putalpha(shadow_alpha)
    pad = 18
    shadow_pad = Image.new("RGBA", (logo.width + pad * 2, logo.height + pad * 2), (0, 0, 0, 0))
    shadow_pad.alpha_composite(shadow, (pad, pad + 3))
    shadow_pad = shadow_pad.filter(ImageFilter.GaussianBlur(7))

    overlay = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    overlay.alpha_composite(shadow_pad, (LOGO_INSET - pad, LOGO_INSET - pad))
    overlay.alpha_composite(logo, (LOGO_INSET, LOGO_INSET))
    out = directory / "logo-overlay.png"
    overlay.save(out)
    return out


def draw_cards(directory: Path) -> tuple[list[Path | None], list[Path]]:
    """Render per-scene vignette backgrounds (for footage) and foreground typography cards."""
    heavy = export_font("outfit-black-latin.woff2", 900, directory / "heading.ttf")
    sans = export_font("dm-sans-latin-normal.woff2", 650, directory / "label.ttf")
    label = ImageFont.truetype(str(sans), 29)
    quality = ImageFont.truetype(str(sans), 32)
    bgs: list[Path | None] = []
    cards: list[Path] = []

    for i, lines in enumerate(HEADLINES):
        if i not in ARTWORK_SCENES:
            bg = Image.new("RGBA", (WIDTH, HEIGHT))
            gradient = Image.new("RGBA", (1, HEIGHT))
            for y in range(HEIGHT):
                low = max(0.0, (y - 745) / (HEIGHT - 745))
                top = max(0.0, 1 - y / 515)
                shade = int(min(225, 220 * low**1.28 + 122 * top**1.4))
                if i == 6:
                    shade = max(shade, int(44 + 145 * low**1.1))
                gradient.putpixel((0, y), (12, 13, 17, shade))
            bg.alpha_composite(gradient.resize(bg.size))
            bg_out = directory / f"bg-{i + 1:02}.png"
            bg.save(bg_out)
            bgs.append(bg_out)
        else:
            bgs.append(None)

        card = Image.new("RGBA", (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(card)
        x = 76
        if 1 <= i <= 5:
            draw.rounded_rectangle((x, 1092, x + 58, 1100), 4, fill=ACCENT)
            draw.text((x + 76, 1095), f"REASON {i} / 5", font=label, fill=CREAM, anchor="lm")
        heading_size = 104 if i in (0, 6) else 93
        while True:
            heading = ImageFont.truetype(str(heavy), heading_size)
            if max(draw.textlength(line, font=heading) for line in lines) <= 841:
                break
            heading_size -= 1
        heading_y = 1161 if 1 <= i <= 5 else 1145
        for line_number, line in enumerate(lines):
            y = heading_y + line_number * (heading_size + 3)
            draw.text((x + 2, y + 4), line, font=heading, fill=(0, 0, 0, 126), anchor="lt")
            draw.text((x, y), line, font=heading, fill=CREAM, anchor="lt")
        if i == 6:
            draw.rounded_rectangle((76, 1373, 404, 1442), 18, fill=ACCENT_PILL, outline=ACCENT_PILL_EDGE, width=2)
            draw.text((240, 1407), "MESSAGE EDICUT", font=quality, fill=CREAM, anchor="mm")
        elif i == 0:
            draw.rounded_rectangle((76, 1383, 179, 1392), 4, fill=ACCENT)
        out = directory / f"card-{i + 1:02}.png"
        card.save(out)
        cards.append(out)
    return bgs, cards


def caption_timing(seconds: float, srt: bool = False) -> str:
    scale = 1000 if srt else 100
    ticks = round(seconds * scale)
    hours, rem = divmod(ticks, 3600 * scale)
    minutes, rem = divmod(rem, 60 * scale)
    whole, fraction = divmod(rem, scale)
    if srt:
        return f"{hours:02}:{minutes:02}:{whole:02},{fraction:03}"
    return f"{hours}:{minutes:02}:{whole:02}.{fraction:02}"


def display_words() -> list[tuple[float, float, str]]:
    config = json.loads((AUDIO / "voiceover.json").read_text(encoding="utf-8"))
    alignment = json.loads((PROJECT / "caption-words.json").read_text(encoding="utf-8"))
    approved = [w for scene in config["scenes"] for cue in scene["cues"] for w in cue["text"].split()]
    normalized = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    if [normalized(w) for w in approved] != [normalized(w["word"]) for w in alignment]:
        raise ValueError("The saved timing no longer matches the full approved transcript")
    chunks = []
    current = []
    for token, word in zip(approved, alignment):
        if current and (len(current) >= 6 or len(" ".join(p[2] for p in current) + " " + token) > 31):
            chunks.append(current)
            current = []
        current.append((word["start"] + VOICE_DELAY, word["end"] + VOICE_DELAY, token))
        if token.endswith((".", "?", "!")):
            chunks.append(current)
            current = []
    if current:
        chunks.append(current)
    events = []
    for i, group in enumerate(chunks):
        start = max(0.0, group[0][0] - 0.025)
        end_limit = chunks[i + 1][0][0] - 0.045 if i + 1 < len(chunks) else 42.68
        end = min(max(group[-1][1] + 0.19, start + 0.38), end_limit)
        if end <= start:
            raise ValueError(f"Invalid caption range for {group}")
        events.append((start, end, " ".join(word[2] for word in group)))
    return events


def write_captions(directory: Path) -> None:
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Reel,Arial,49,&H00F1F7FC,&H00FFFFFF,&H00120E10,&H90000000,-1,0,0,0,100,100,0.15,0,1,4,2,2,78,120,360,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ass = []
    srt = []
    for i, (start, end, caption) in enumerate(display_words(), 1):
        timing = f"{caption_timing(start)},{caption_timing(end)}"
        ass.append(f"Dialogue: 0,{timing},Reel,,0,0,0,,{{\\fad(45,45)}}{caption}")
        srt.append(f"{i}\n{caption_timing(start, True)} --> {caption_timing(end, True)}\n{caption}")
    (directory / "captions.ass").write_text(header + "\n".join(ass) + "\n", encoding="utf-8")
    (PROJECT / "edicut-five-reasons.en.srt").write_text("\n\n".join(srt) + "\n", encoding="utf-8")


def build_shots(sources: list[Path], bgs: list[Path | None], cards: list[Path], directory: Path) -> list[Path]:
    ends = tuple(frame + OVERLAP for frame in START_FRAMES[1:]) + (FINAL_FRAME,)
    starts_in_source = (1.2, 0.22, 0.29, 0.18, 0.27, 0.2, 0.46)
    staged = []
    for i, (source, bg, card, start, end) in enumerate(zip(sources, bgs, cards, START_FRAMES, ends)):
        out = directory / f"stage-{i + 1:02}.mp4"
        if i in ARTWORK_SCENES:
            render_artwork(i, end - start, FPS, OVERLAP, card, directory / "label.ttf", out)
        else:
            assert bg is not None
            composite_footage(i, source, bg, card, start, end, starts_in_source[i], out)
        count = int(probe(out)["streams"][0]["nb_frames"])
        if count != end - start:
            raise ValueError(f"Shot {i + 1} has {count} frames, expected {end - start}")
        staged.append(out)
        print(f"Composited shot {i + 1}/{len(sources)}", flush=True)
    return staged


def composite_footage(i: int, source: Path, bg: Path, card: Path, start: int, end: int,
                      source_start: float, out: Path) -> None:
    enter_t = 0.04 if i == 0 else (OVERLAP * 0.48) / FPS
    exit_t = (end - start - OVERLAP) / FPS - 0.10
    bg_fade = f"fade=t=in:st=0:d=0.14:alpha=1"
    fg_fade = f"fade=t=in:st={enter_t:.6f}:d=0.12:alpha=1"
    if i < len(START_FRAMES) - 1:
        bg_fade += f",fade=t=out:st={exit_t:.6f}:d=0.14:alpha=1"
        fg_fade += f",fade=t=out:st={exit_t:.6f}:d=0.12:alpha=1"
    spring_y = (
        f"if(lt(t\\,{enter_t:.4f})\\,38\\,"
        f"if(lt(t\\,{enter_t + 0.56:.4f})\\,"
        f"38*exp(-6.8*(t-{enter_t:.4f}))*cos(13.2*(t-{enter_t:.4f}))\\,0))"
    )
    scale = (
        "[0:v]fps=30,scale=1080:1920:force_original_aspect_ratio=increase:"
        "flags=lanczos,crop=1080:1920,setsar=1,eq=contrast=1.014:saturation=0.96,"
        "tpad=stop_mode=clone:stop_duration=0.5[base];"
        f"[1:v]format=rgba,{bg_fade}[bg];"
        f"[2:v]format=rgba,{fg_fade}[fg];"
        "[base][bg]overlay=format=auto:shortest=1[with_bg];"
        f"[with_bg][fg]overlay=x=0:y='{spring_y}':format=auto:shortest=1,format=yuv420p[out]"
    )
    ffmpeg("-ss", str(source_start), "-threads", "2", "-i", str(source),
           "-loop", "1", "-framerate", "30", "-i", str(bg),
           "-loop", "1", "-framerate", "30", "-i", str(card),
           "-filter_complex_threads", "2", "-filter_complex", scale,
           "-map", "[out]", "-an", "-frames:v", str(end - start),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-threads", "4", str(out))


def _write_stereo_wav(path: Path, stereo: np.ndarray, sr: int = 48000) -> None:
    pcm = np.clip(np.round(stereo * 32767.0), -32767, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def synthesize_swooshes(directory: Path) -> dict[str, Path]:
    """Generate clean, organic studio air-swooshes tuned to each cut direction."""
    sr = 48000
    dur = 0.48
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr
    rng = np.random.default_rng(1337)

    # Smooth pink-ish noise base via FFT spectral shaping
    white = rng.normal(0.0, 1.0, n).astype(np.float32)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    pink = np.fft.irfft(np.fft.rfft(white) / np.maximum(freqs, 45.0) ** 0.55, n=n).astype(np.float32)
    pink /= np.max(np.abs(pink)) + 1e-6

    specs = {
        "whip_left": (260.0, 2300.0, 420.0, 0.16, 0.65, -0.35),
        "whip_right": (280.0, 2150.0, 460.0, 0.16, -0.65, 0.35),
        "rise_up": (190.0, 2950.0, 680.0, 0.18, -0.15, 0.15),
        "scale_pop": (220.0, 2600.0, 520.0, 0.17, 0.0, 0.0),
        "drop_down": (2400.0, 950.0, 210.0, 0.17, 0.18, -0.18),
    }

    paths: dict[str, Path] = {}
    stft_n = 1024
    hop = 128
    win = np.hanning(stft_n).astype(np.float32)
    f_bins = np.fft.rfftfreq(stft_n, 1.0 / sr)

    for key, (f_start, f_mid, f_end, peak_t, pan_l, pan_r) in specs.items():
        # Time-varying swept bandpass via overlap-add STFT
        out_mono = np.zeros(n + stft_n, dtype=np.float32)
        padded = np.pad(pink, (stft_n // 2, stft_n))
        for pos in range(0, n, hop):
            center_t = pos / sr
            u = center_t / dur
            if center_t <= peak_t:
                k = center_t / peak_t
                fc = f_start + (f_mid - f_start) * (k ** 1.35)
            else:
                k = (center_t - peak_t) / max(1e-4, dur - peak_t)
                fc = f_mid + (f_end - f_mid) * (1.0 - (1.0 - k) ** 1.4)
            bw = max(180.0, fc * 0.72)
            resp = np.exp(-0.5 * ((f_bins - fc) / bw) ** 2) + 0.18 * np.exp(-0.5 * ((f_bins - 135.0) / 75.0) ** 2)
            seg = padded[pos:pos + stft_n] * win
            filtered = np.fft.irfft(np.fft.rfft(seg) * resp, n=stft_n).astype(np.float32)
            out_mono[pos:pos + stft_n] += filtered * win

        mono = out_mono[:n]
        # Asymmetric organic swoosh envelope peaking at peak_t
        rise_u = np.clip(t / peak_t, 0.0, 1.0)
        fall_u = np.clip((t - peak_t) / max(1e-4, dur - peak_t), 0.0, 1.0)
        env = np.where(
            t <= peak_t,
            np.sin(0.5 * math.pi * rise_u) ** 1.5,
            np.exp(-5.4 * fall_u) * (np.cos(0.5 * math.pi * fall_u) ** 0.7),
        ).astype(np.float32)
        # Subtle warm low-air thump right at the peak
        sub = np.sin(2.0 * math.pi * (88.0 - 32.0 * (t / dur)) * t) * np.exp(-((t - peak_t) / 0.055) ** 2) * 0.24
        sig = mono / (np.max(np.abs(mono)) + 1e-6) * env * 0.78 + sub
        sig = np.clip(sig, -0.95, 0.95)

        # Gentle stereo pan movement across the transition
        pan = pan_l + (pan_r - pan_l) * (t / dur)
        left = sig * np.sqrt(np.clip(0.5 * (1.0 - pan), 0.05, 0.95))
        right = sig * np.sqrt(np.clip(0.5 * (1.0 + pan), 0.05, 0.95))
        stereo = np.stack([left, right], axis=-1)

        out_path = directory / f"swoosh-{key}.wav"
        _write_stereo_wav(out_path, stereo, sr)
        paths[key] = out_path
    return paths


def build_mix(directory: Path) -> Path:
    swooshes = synthesize_swooshes(directory)
    base_sources = [
        AUDIO / "voiceover-ludo.wav",
        AUDIO / "music/quick-cut-music-bed.wav",
        AUDIO / "sfx/title-swish.wav",
        AUDIO / "sfx/transition-tap.wav",
    ]
    swoosh_list = [swooshes[style] for style in CUT_STYLES]
    all_sources = base_sources + swoosh_list

    align = json.loads((AUDIO / "voiceover-cues.json").read_text(encoding="utf-8"))
    if hashlib.sha256(base_sources[0].read_bytes()).hexdigest() != align["source_sha256"]:
        raise ValueError("Narration timing is for a different WAV")

    inputs = [arg for source in all_sources for arg in ("-i", str(source))]
    audio_format = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"
    seconds = FINAL_FRAME / FPS
    graph = [
        f"[0:a]{audio_format},acompressor=threshold=0.13:ratio=2.3:attack=7:release=95:"
        f"makeup=1.36,adelay={round(VOICE_DELAY * 1000)}:all=1,apad=whole_dur={seconds}[voice]",
        "[voice]asplit=2[main][key]",
        f"[1:a]{audio_format},volume=0.26,atrim=duration={seconds},"
        f"afade=t=out:st={seconds - 1.45}:d=1.45[bed]",
        "[bed][key]sidechaincompress=threshold=0.026:ratio=2.8:attack=28:release=310[under]",
        f"[2:a]{audio_format},volume=0.28,adelay=55:all=1[swish]",
    ]

    # Subtle spring-settle tap right as each scene locks in
    tap_times = [round(frame / FPS * 1000 + 185) for frame in START_FRAMES[1:]]
    split = "".join(f"[tap{i}]" for i in range(len(tap_times)))
    graph.append(f"[3:a]{audio_format},volume=0.16,asplit={len(tap_times)}{split}")
    for i, ms in enumerate(tap_times):
        graph.append(f"[tap{i}]adelay={ms}:all=1[fx{i}]")

    # Organic swoosh centered on peak motion of each scene transition
    swoosh_labels = []
    for i, frame in enumerate(START_FRAMES[1:]):
        ms = max(0, round(frame / FPS * 1000 - 25))
        idx = 4 + i
        lbl = f"[sw{i}]"
        graph.append(f"[{idx}:a]{audio_format},volume=0.42,adelay={ms}:all=1{lbl}")
        swoosh_labels.append(lbl)

    fx = "".join(f"[fx{i}]" for i in range(len(tap_times)))
    sw = "".join(swoosh_labels)
    total_inputs = 3 + len(tap_times) + len(swoosh_labels)
    graph.append(
        f"[main][under][swish]{fx}{sw}amix=inputs={total_inputs}:normalize=0,volume=3.6dB,"
        f"alimiter=limit=0.84:attack=5:release=65:level=false:latency=true,"
        f"atrim=duration={seconds}[mix]"
    )
    output = directory / "mix.wav"
    ffmpeg(*inputs, "-filter_complex", ";".join(graph), "-map", "[mix]",
           "-c:a", "pcm_s24le", str(output))
    return output


def _warp_frame(frame: np.ndarray, scale: float, dx: float, dy: float,
                border_mode: int = cv2.BORDER_REFLECT_101) -> np.ndarray:
    cx, cy = WIDTH / 2.0, HEIGHT / 2.0
    m = np.array([
        [scale, 0.0, (1.0 - scale) * cx + dx],
        [0.0, scale, (1.0 - scale) * cy + dy],
    ], dtype=np.float32)
    return cv2.warpAffine(frame, m, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR, borderMode=border_mode)


def _motion_blur(frame: np.ndarray, kx: int, ky: int) -> np.ndarray:
    kx = max(1, kx | 1)
    ky = max(1, ky | 1)
    if kx <= 1 and ky <= 1:
        return frame
    return cv2.blur(frame, (kx, ky))


def render_bouncy_transition(frame_a: np.ndarray, frame_b: np.ndarray, style: str, p: float) -> np.ndarray:
    """Render a spring-overshoot bouncy transition frame between two 1080x1920 BGR frames."""
    # Damped spring curves: s_pop (~+12% overshoot) for scale, s_slide (~+3.4% overshoot) for pan
    s_pop = 1.0 - math.exp(-5.5 * p) * math.cos(2.5 * math.pi * p)
    s_slide = 1.0 - math.exp(-8.8 * p) * math.cos(2.5 * math.pi * p)
    e = p * p * (3.0 - 2.0 * p)
    vel = max(0.0, 1.0 - p * 2.2)

    if style in ("whip_left", "whip_right"):
        sign = 1.0 if style == "whip_left" else -1.0
        # Outgoing recedes smoothly; incoming pushes opaquely across with spring bounce + scale settle
        out_a = _warp_frame(frame_a, 1.0 - 0.09 * e, -sign * 340.0 * e, 0.0, cv2.BORDER_REPLICATE)
        dim_a = 1.0 - 0.45 * e
        if dim_a < 0.999:
            out_a = np.clip(out_a.astype(np.float32) * dim_a, 0, 255).astype(np.uint8)
        scale_b = 1.09 - 0.09 * (p ** 1.5)
        dx_b = sign * (1.0 - s_slide) * WIDTH
        out_b = _warp_frame(frame_b, scale_b, dx_b, 0.0, cv2.BORDER_CONSTANT)
        if vel > 0.05:
            out_b = _motion_blur(out_b, int(24 * vel), 1)
        # Composite opaque warped B over receding A using exact warped alpha mask (zero ghosting)
        mask_b = _warp_frame(np.full((HEIGHT, WIDTH), 255, dtype=np.uint8), scale_b, dx_b, 0.0, cv2.BORDER_CONSTANT)
        a_f = mask_b.astype(np.float32)[..., None] / 255.0
        comp = out_a.astype(np.float32) * (1.0 - a_f) + out_b.astype(np.float32) * a_f
        return np.clip(np.round(comp), 0, 255).astype(np.uint8)

    if style in ("rise_up", "drop_down"):
        sign = 1.0 if style == "rise_up" else -1.0
        out_a = _warp_frame(frame_a, 1.0 - 0.08 * e, 0.0, -sign * 280.0 * e, cv2.BORDER_REPLICATE)
        dim_a = 1.0 - 0.45 * e
        if dim_a < 0.999:
            out_a = np.clip(out_a.astype(np.float32) * dim_a, 0, 255).astype(np.uint8)
        scale_b = 1.08 - 0.08 * (p ** 1.5)
        dy_b = sign * (1.0 - s_slide) * HEIGHT
        out_b = _warp_frame(frame_b, scale_b, 0.0, dy_b, cv2.BORDER_CONSTANT)
        if vel > 0.05:
            out_b = _motion_blur(out_b, 1, int(26 * vel))
        mask_b = _warp_frame(np.full((HEIGHT, WIDTH), 255, dtype=np.uint8), scale_b, 0.0, dy_b, cv2.BORDER_CONSTANT)
        a_f = mask_b.astype(np.float32)[..., None] / 255.0
        comp = out_a.astype(np.float32) * (1.0 - a_f) + out_b.astype(np.float32) * a_f
        return np.clip(np.round(comp), 0, 255).astype(np.uint8)

    # scale_pop: clean spring scale punch-in
    out_a = _warp_frame(frame_a, 1.0 + 0.14 * e, 0.0, 0.0)
    out_b = _warp_frame(frame_b, 0.80 + 0.20 * s_pop, 0.0, 0.0)
    alpha_b = min(1.0, (p ** 0.72) * 2.2)
    if alpha_b >= 0.999:
        return out_b
    dim_a = 1.0 - 0.35 * e
    blended = out_a.astype(np.float32) * (dim_a * (1.0 - alpha_b)) + out_b.astype(np.float32) * alpha_b
    return np.clip(np.round(blended), 0, 255).astype(np.uint8)


def render(staged: list[Path], logo_overlay: Path, audio: Path, directory: Path) -> Path:
    output = directory / "preview.mp4"
    cmd = [
        "ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "warning", "-y",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "pipe:0",
        "-loop", "1", "-framerate", str(FPS), "-i", str(logo_overlay),
        "-i", str(audio),
        "-filter_complex_threads", "2",
        "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto:shortest=1,ass=captions.ass,format=yuv420p[video]",
        "-map", "[video]", "-map", "2:a:0",
        "-frames:v", str(FINAL_FRAME), "-t", str(FINAL_FRAME / FPS),
        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-threads", "4",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        str(output),
    ]

    caps = [cv2.VideoCapture(str(path)) for path in staged]
    ends = tuple(frame + OVERLAP for frame in START_FRAMES[1:]) + (FINAL_FRAME,)

    def next_frame(idx: int) -> np.ndarray:
        ok, frame = caps[idx].read()
        if not ok or frame is None:
            raise RuntimeError(f"Unexpected EOF reading staged shot {idx + 1}")
        return frame

    try:
        with subprocess.Popen(cmd, stdin=subprocess.PIPE, cwd=directory) as proc:
            assert proc.stdin is not None
            try:
                for i in range(len(staged)):
                    body_end = START_FRAMES[i + 1] if i + 1 < len(staged) else FINAL_FRAME
                    head_start = START_FRAMES[i] + (OVERLAP if i > 0 else 0)
                    for _ in range(head_start, body_end):
                        proc.stdin.write(next_frame(i).tobytes())

                    if i + 1 < len(staged):
                        style = CUT_STYLES[i]
                        for k in range(OVERLAP):
                            p = (k + 1) / (OVERLAP + 1)
                            fa = next_frame(i)
                            fb = next_frame(i + 1)
                            proc.stdin.write(render_bouncy_transition(fa, fb, style, p).tobytes())
            finally:
                proc.stdin.close()
            result = proc.wait()
            if result != 0:
                raise subprocess.CalledProcessError(result, cmd)
    finally:
        for cap in caps:
            cap.release()

    return output


def main() -> None:
    paths = [PROJECT / "sources" / f"adrian-{i:02}.mp4" for i in range(1, 8)]
    validate_sources(paths)
    with TemporaryDirectory(prefix="edicut-reel-", dir=PROJECT) as tmp:
        directory = Path(tmp)
        write_captions(directory)
        audio = build_mix(directory)
        logo_overlay = draw_logo_overlay(directory)
        bgs, cards = draw_cards(directory)
        staged = build_shots(paths, bgs, cards, directory)
        rendered = render(staged, logo_overlay, audio, directory)
        info = probe(rendered)
        video = next(s for s in info["streams"] if s["codec_type"] == "video")
        if (video["width"], video["height"], int(video["nb_frames"])) != (WIDTH, HEIGHT, FINAL_FRAME):
            raise ValueError("Rendered frame count or dimensions differ from the timeline")
        run("ffmpeg", "-v", "error", "-xerror", "-threads", "2", "-i", str(rendered), "-f", "null", "-")
        destination = PROJECT / "edicut-five-reasons-reel-v3.mp4"
        rendered.replace(destination)
        print(f"Verified Reel: {destination}", flush=True)


if __name__ == "__main__":
    main()
