"""Reproducibly render the 45-second v6 promo at 720p and 1080p.

The supplied native 720p clips, separately generated 1080p clips, and promo
mix are treated as immutable inputs. The script validates every input before
rendering, builds each picture from its matching source resolution, then muxes
the source mix and resolution-specific captions. It never silently substitutes
720p clips for missing 1080p clips.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any


ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parent
FFMPEG_LINK = Path(r"C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe")
FFPROBE_LINK = Path(r"C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffprobe.exe")
FPS = 24
DURATION = 45.0
EXPECTED_VIDEO_DURATION = 15.0
MIN_HANDOFF_DURATION = 6.0
# Flow's upscale can omit two end frames; selected shots are padded below.
DURATION_TOLERANCE = 0.15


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


def validate_handoff_video(ffprobe: str, path: Path, width: int, height: int) -> None:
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
    actual_duration = video.get("duration", info.get("format", {}).get("duration"))
    try:
        duration = float(actual_duration)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Could not read video duration for {path.name}") from exc
    if duration < MIN_HANDOFF_DURATION - DURATION_TOLERANCE:
        raise ValueError(
            f"{path.name} video duration is {duration:.3f}s; "
            f"expected at least {MIN_HANDOFF_DURATION:.3f}s"
        )


def validate_audio(ffprobe: str, path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Required input is missing: {path}")
    info = probe(ffprobe, path)
    audio = stream_for(info, "audio", path)
    check_duration(audio.get("duration", info.get("format", {}).get("duration")), DURATION, path, "audio")
    if int(audio.get("channels", 0)) != 2:
        raise ValueError(f"{path.name} has {audio.get('channels')} audio channels; expected stereo")


def validate_inputs(ffprobe: str, heights: list[int]) -> None:
    for height in heights:
        width = 1280 if height == 720 else 1920
        for scene in ("recording", "editing", "publishing"):
            validate_video(ffprobe, ROOT / f"source-{scene}-{height}.mp4", width, height, EXPECTED_VIDEO_DURATION)
        validate_handoff_video(ffprobe, ROOT / f"source-handoff-{height}.mp4", width, height)
        validate_video(ffprobe, ROOT / f"outro-{height}p.mp4", width, height, 4.0)
    validate_audio(ffprobe, PARENT / "promo-mix-45s.wav")
    for name in ("captions-karaoke-720.ass", "captions-karaoke-1080.ass"):
        path = ROOT / name
        if not path.is_file():
            raise FileNotFoundError(f"Required captions are missing: {path}")


def render_picture(ffmpeg: str, width: int, height: int) -> Path:
    is_1080 = height == 1080
    outro_name = "outro-1080p.mp4" if is_1080 else "outro-720p.mp4"
    source_suffix = "1080" if is_1080 else "720"
    output = ROOT / f"edicut-promo-45s-{height}p-picture.mp4"
    s2 = round(12.75 * FPS) / FPS
    s3 = round(27.0 * FPS) / FPS
    record_length = s2 - 3.25
    edit_length = s3 + 0.75 - s2
    return_start = 36.25
    return_length = 41.5 - return_start
    common = f"scale={width}:{height}:flags=lanczos,setsar=1,format=yuv420p"

    filters = [
        f"[0:v]trim=start=0:end=10,setpts=(PTS-STARTPTS)*{record_length / 10:.10f},fps={FPS},tpad=stop_mode=clone:stop_duration=1,trim=duration={record_length:.8f},{common},settb=AVTB[record]",
        f"[1:v]trim=0:4.5,setpts=PTS-STARTPTS,fps={FPS},{common},settb=AVTB[intro]",
        f"[1:v]trim=0:15,setpts=(PTS-STARTPTS)*{edit_length / 15:.10f},fps={FPS},tpad=stop_mode=clone:stop_duration=1,trim=duration={edit_length:.8f},{common},settb=AVTB[edit]",
        f"[2:v]trim=0:9.75,setpts=PTS-STARTPTS,fps={FPS},{common},settb=AVTB[publish]",
        f"[3:v]trim=start=0:end=6,setpts=(PTS-STARTPTS)*{return_length / 6:.10f},fps={FPS},tpad=stop_mode=clone:stop_duration=1,trim=duration={return_length:.8f},{common},settb=AVTB[return]",
        f"[4:v]trim=0:4,setpts=PTS-STARTPTS,fps={FPS},setsar=1,format=yuv420p,settb=AVTB[logo]",
        "[intro][record]xfade=transition=smoothleft:duration=0.5:offset=4[chapter1]",
        f"[chapter1][edit]xfade=transition=fade:duration=0.75:offset={s2:.8f}[chapter2]",
        f"[chapter2][publish]xfade=transition=smoothleft:duration=0.75:offset={s3:.8f}[chapter3]",
        f"[chapter3][return]xfade=transition=fade:duration=0.5:offset={return_start:.8f}[chapter4]",
        "[chapter4]trim=duration=41,setpts=PTS-STARTPTS[story]",
        f"[story][logo]concat=n=2:v=1:a=0,trim=duration=45,fps={FPS}[out]",
    ]
    filter_script = ROOT / f"picture45-{height}p.ffscript"
    filter_script.write_text(";\n".join(filters), encoding="utf-8")
    command = [ffmpeg, "-hide_banner", "-loglevel", "warning", "-y"]
    for name in (
        f"source-recording-{source_suffix}.mp4",
        f"source-editing-{source_suffix}.mp4",
        f"source-publishing-{source_suffix}.mp4",
        f"source-handoff-{source_suffix}.mp4",
        outro_name,
    ):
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
        output.name,
    ]
    subprocess.run(command, cwd=ROOT, check=True)
    return output


def render_master(ffmpeg: str, height: int, picture: Path) -> Path:
    captions = f"captions-karaoke-{height}.ass"
    audio = PARENT / "promo-mix-45s.wav"
    output = ROOT / f"edicut-promo-45s-{height}p.mp4"
    subprocess.run(
        [
            ffmpeg,
            "-hide_banner",
            "-loglevel",
            "warning",
            "-y",
            "-i",
            picture.name,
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
            output.name,
        ],
        cwd=ROOT,
        check=True,
    )
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--resolution', choices=['720', '1080', 'both'], default='both')
    parser.add_argument(
        "--picture-only",
        action="store_true",
        help="Render only the two picture-only MP4 files; skip caption/audio masters.",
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
    print(f"Rendered 45.000-second 24 fps v6 promo at {heights}.")


if __name__ == "__main__":
    main()
