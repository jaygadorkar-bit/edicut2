"""Render the archived v7 promo from this self-contained editable bundle."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
FFMPEG_LINK = Path(r"C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe")
FFPROBE_LINK = Path(r"C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffprobe.exe")
FPS = 24
DURATION = 45.0
EXPECTED_VIDEO_DURATION = 15.0
# Flow's upscale can omit two end frames; selected shots are padded below.
DURATION_TOLERANCE = 0.15
TIMELINE_PATH = ROOT / "07-project-files" / "timeline-v7.json"
SOURCE_NAMES = ("editing", "recording", "edit-detail", "audience", "handoff", "publishing")


def executable(env_name: str, fallback: Path, command: str) -> str:
    configured = os.environ.get(env_name)
    if configured:
        candidate = Path(configured)
        if candidate.is_file():
            return str(candidate)
        raise FileNotFoundError(f"{env_name} points to a missing executable: {candidate}")
    if fallback.is_file():
        return str(fallback)
    found = shutil.which(command)
    if found:
        return found
    raise FileNotFoundError(
        f"Could not find {command}. Set {env_name} to its executable path."
    )


def probe(ffprobe: str, path: Path) -> dict[str, Any]:
    result = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


def stream_for(info: dict[str, Any], codec_type: str, path: Path) -> dict[str, Any]:
    for stream in info.get("streams", []):
        if stream.get("codec_type") == codec_type:
            return stream
    raise ValueError(f"{path.name} has no {codec_type} stream")


def check_duration(actual: Any, expected: float, path: Path, what: str) -> None:
    try:
        duration = float(actual)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Could not read {what} duration for {path.name}") from exc
    if abs(duration - expected) > DURATION_TOLERANCE:
        raise ValueError(
            f"{path.name} {what} duration is {duration:.3f}s; "
            f"expected {expected:.3f}s (tolerance {DURATION_TOLERANCE:.2f}s)"
        )


def validate_video(ffprobe: str, path: Path, width: int, height: int, duration: float) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Required input is missing: {path}")
    info = probe(ffprobe, path)
    video = stream_for(info, "video", path)
    actual_dimensions = (video.get("width"), video.get("height"))
    if actual_dimensions != (width, height):
        raise ValueError(
            f"{path.name} is {actual_dimensions[0]}x{actual_dimensions[1]}; "
            f"expected {width}x{height}"
        )
    check_duration(video.get("duration", info.get("format", {}).get("duration")), duration, path, "video")


def validate_audio(ffprobe: str, path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Required input is missing: {path}")
    info = probe(ffprobe, path)
    audio = stream_for(info, "audio", path)
    check_duration(audio.get("duration", info.get("format", {}).get("duration")), DURATION, path, "audio")
    if int(audio.get("channels", 0)) != 2:
        raise ValueError(f"{path.name} has {audio.get('channels')} audio channels; expected stereo")


def load_timeline() -> list[dict[str, Any]]:
    timeline = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    shots = timeline["shots"]
    story_shots = [shot for shot in shots if shot["source"] != "outro"]
    if len(story_shots) != 16 or int(timeline.get("story_shot_count", -1)) != 16:
        raise ValueError("v7 must contain exactly 16 story shots before the outro")
    story_duration = sum(float(shot["end"]) - float(shot["start"]) for shot in story_shots)
    average_duration = story_duration / len(story_shots)
    maximum_hold = max(float(shot["end"]) - float(shot["start"]) for shot in story_shots)
    if abs(story_duration - 41.0) > 1e-6 or abs(average_duration - 2.5625) > 1e-6:
        raise ValueError("Story pacing metrics must remain 41.0s total and 2.5625s average")
    if maximum_hold > 3.5 or abs(float(timeline.get("maximum_story_hold_seconds", -1)) - maximum_hold) > 1e-6:
        raise ValueError("Story shot holds may not exceed the declared 3.5s maximum")
    cursor = 0.0
    wide_run = 0
    for shot in shots:
        if abs(float(shot["start"]) - cursor) > 1e-6:
            raise ValueError(f"Timeline gap or overlap before shot {shot['id']}")
        duration = float(shot["end"]) - float(shot["start"])
        if duration <= 0 or abs(duration * FPS - round(duration * FPS)) > 1e-6:
            raise ValueError(f"Shot {shot['id']} must have a positive frame-aligned duration")
        if shot["source"] not in (*SOURCE_NAMES, "outro"):
            raise ValueError(f"Shot {shot['id']} references unknown source {shot['source']}")
        source_end = float(shot["source_start"]) + duration
        expected_source_duration = 4.0 if shot["source"] == "outro" else EXPECTED_VIDEO_DURATION
        if source_end > expected_source_duration + DURATION_TOLERANCE:
            raise ValueError(f"Shot {shot['id']} exceeds its source duration")
        zoom = float(shot["zoom"])
        if not 1.0 <= zoom <= 1.2:
            raise ValueError(f"Shot {shot['id']} crop zoom must be between 1.0 and 1.2")
        for anchor_name in ("crop_x", "crop_y"):
            anchor = float(shot.get(anchor_name, 0.5))
            if not 0.0 <= anchor <= 1.0:
                raise ValueError(f"Shot {shot['id']} {anchor_name} must be between 0 and 1")
        wide_run = wide_run + 1 if shot.get("framing") == "wide" else 0
        if wide_run > 2:
            raise ValueError("No more than two consecutive story shots may use wide framing")
        cursor = float(shot["end"])
    if abs(cursor - DURATION) > 1e-6:
        raise ValueError(f"Timeline ends at {cursor:.3f}s; expected {DURATION:.3f}s")
    return shots


def validate_inputs(ffprobe: str, heights: list[int]) -> None:
    load_timeline()
    for height in heights:
        width = 1280 if height == 720 else 1920
        source_dir = ROOT / "01-scene-sources" / ("720p" if height == 720 else "1080p-upscaled")
        for scene in SOURCE_NAMES:
            validate_video(ffprobe, source_dir / f"{scene}.mp4", width, height, EXPECTED_VIDEO_DURATION)
        validate_video(ffprobe, ROOT / "05-outro" / "renders" / f"outro-{height}p.mp4", width, height, 4.0)
    validate_audio(ffprobe, ROOT / "03-audio" / "mixes" / "voiceover-plus-music-reference-mix-45s.wav")
    for name in ("captions-karaoke-720.ass", "captions-karaoke-1080.ass"):
        path = ROOT / "04-captions" / name
        if not path.is_file():
            raise FileNotFoundError(f"Required captions are missing: {path}")


def render_picture(ffmpeg: str, width: int, height: int) -> Path:
    is_1080 = height == 1080
    source_dir = ROOT / "01-scene-sources" / ("1080p-upscaled" if is_1080 else "720p")
    outro_path = ROOT / "05-outro" / "renders" / f"outro-{height}p.mp4"
    output = ROOT / "06-final-exports" / f"edicut-promo-45s-{height}p-picture.mp4"
    shots = load_timeline()
    input_names = [str(source_dir / f"{name}.mp4") for name in SOURCE_NAMES]
    input_names.append(str(outro_path))
    input_indices = {name: index for index, name in enumerate(SOURCE_NAMES)}
    input_indices["outro"] = len(SOURCE_NAMES)
    filters: list[str] = []
    labels: list[str] = []
    for index, shot in enumerate(shots):
        duration = float(shot["end"]) - float(shot["start"])
        source_start = float(shot["source_start"])
        zoom = float(shot["zoom"])
        scaled_width = int(round(width * zoom / 2) * 2)
        scaled_height = int(round(height * zoom / 2) * 2)
        crop_x = int(round((scaled_width - width) * float(shot.get("crop_x", 0.5))))
        crop_y = int(round((scaled_height - height) * float(shot.get("crop_y", 0.5))))
        label = f"shot{index:02d}"
        labels.append(f"[{label}]")
        filters.append(
            f"[{input_indices[shot['source']]}:v]trim=start={source_start:.6f}:duration={duration:.6f},"
            f"setpts=PTS-STARTPTS,fps={FPS},"
            f"scale={scaled_width}:{scaled_height}:flags=lanczos,crop={width}:{height}:{crop_x}:{crop_y},"
            f"setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.25,"
            f"trim=duration={duration:.6f},settb=AVTB[{label}]"
        )
    filters.append(
        f"{''.join(labels)}concat=n={len(shots)}:v=1:a=0[joined]"
    )
    filters.append(
        f"[joined]fps={FPS},trim=duration={DURATION:.3f},setpts=PTS-STARTPTS[out]"
    )
    filter_script = ROOT / "07-project-files" / f"picture45-{height}p-v7.ffscript"
    filter_script.write_text(";\n".join(filters), encoding="utf-8")
    command = [ffmpeg, "-hide_banner", "-loglevel", "warning", "-y"]
    for name in input_names:
        command += ["-i", name]
    command += [
        "-filter_complex",
        filter_script.read_text(encoding="utf-8"),
        "-map",
        "[out]",
        "-an",
        "-t",
        f"{DURATION:.3f}",
        "-frames:v",
        str(int(DURATION * FPS)),
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(output),
    ]
    subprocess.run(command, cwd=ROOT, check=True)
    return output


def render_master(ffmpeg: str, height: int, picture: Path) -> Path:
    captions = f"04-captions/captions-karaoke-{height}.ass"
    audio = ROOT / "03-audio" / "mixes" / "voiceover-plus-music-reference-mix-45s.wav"
    output = ROOT / "06-final-exports" / f"edicut-promo-45s-{height}p.mp4"
    subprocess.run(
        [
            ffmpeg,
            "-hide_banner",
            "-loglevel",
            "warning",
            "-y",
            "-i",
            str(picture),
            "-i",
            str(audio),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-vf",
            f"ass={captions}",
            "-t",
            f"{DURATION:.3f}",
            "-frames:v",
            str(int(DURATION * FPS)),
            "-c:v",
            "libx264",
            "-crf",
            "18",
            "-preset",
            "medium",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-movflags",
            "+faststart",
            str(output),
        ],
        cwd=ROOT,
        check=True,
    )
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resolution", choices=["720", "1080", "both"], default="both")
    parser.add_argument(
        "--picture-only",
        action="store_true",
        help="Render only the picture-only MP4 for the selected resolution; skip caption/audio master.",
    )
    args = parser.parse_args()
    ffmpeg = executable("FFMPEG", FFMPEG_LINK, "ffmpeg")
    ffprobe = executable("FFPROBE", FFPROBE_LINK, "ffprobe")

    # Complete preflight before creating or replacing any render outputs.
    heights = [720, 1080] if args.resolution == 'both' else [int(args.resolution)]
    validate_inputs(ffprobe, heights)
    pictures = [render_picture(ffmpeg, 1280 if height == 720 else 1920, height) for height in heights]
    if not args.picture_only:
        for height, picture in zip(heights, pictures):
            render_master(ffmpeg, height, picture)
    print(f"Rendered 45.000-second 24 fps v7 promo at {heights}.")


if __name__ == "__main__":
    main()
