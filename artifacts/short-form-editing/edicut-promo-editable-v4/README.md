# EdiCut 45-second promo — editable project bundle

This folder is a self-contained working copy of the current 45-second stickman promo project. Source assets are copied from the repository so they can be revised without hunting through other folders.

## Contents

- `01-scene-sources/720p/`: the three original 15-second generated scenes (recording, editing, publishing).
- `01-scene-sources/1080p-upscaled/`: corresponding 1080p Flow-upscaled scene sources.
- `02-reference-images/`: generated scene references, the corrected notepad reference, and user-provided visual references.
- `03-audio/voiceover/`: original 45-second Knox voiceover, normalized stereo master, and word timing data.
- `03-audio/music/`: supplied original whistle-score file and its prepared 45-second music bed.
- `03-audio/mixes/`: reference combined mix. Keep the voiceover and music stems above for independent edits.
- `04-captions/`: 720p and 1080p ASS captions (white text; current word highlighted yellow).
- `05-outro/`: separate 720p/1080p outro renders, editable HTML/PowerShell/Node source, and exact EdiCut SVG logo.
- `06-final-exports/`: 720p and 1080p masters, web-optimized 1080p copy, and picture-only renders.
- `07-project-files/`: self-contained renderer, caption generator, narration, scene prompts, production notes, FFmpeg filter scripts, and previous renderer README.
- `08-review/`: contact sheets, scene review images, QA images, and site screenshot.
- `MANIFEST.sha256.json`: SHA-256 checksums and sizes for every bundled file apart from the manifest itself.

## Re-render

Requires Python 3 and FFmpeg/ffprobe on `PATH` (or `FFMPEG` and `FFPROBE` environment variables). From the repository root, run:

```powershell
python .\artifacts\short-form-editing\edicut-promo-editable-v4\07-project-files\render_bundle.py --resolution 720
python .\artifacts\short-form-editing\edicut-promo-editable-v4\07-project-files\render_bundle.py --resolution 1080
```

The bundled renderer reads its inputs from this bundle and writes refreshed picture/master exports into `06-final-exports`. The original voiceover and music stems are separate so the mix can be changed independently; update the reference mix WAV before rendering if the new edit needs different audio.

The original music file remains in M4A format. The prepared 45-second WAV music bed is included for reliable editing and mixing.
