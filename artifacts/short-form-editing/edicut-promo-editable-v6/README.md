# EdiCut 45-second promo — editable v6 archive

This is a separate v6 bundle; the editable v5 archive remains unchanged. It contains four resolution-matched scene sources: maker recording, editing, publishing, and footage handoff. The recording and handoff scenes use v6 maker-generated Flow sources; editing and publishing carry forward the reviewed v5 sources. GPT reference images, actual Flow prompts, edit decisions, and frame-by-frame scene reviews are included in `02-reference-images`, `07-project-files`, and `08-review/v6-source`.

The original voiceover and music stems, prepared 45-second mix, karaoke captions, and editable outro plus 720p/1080p outro renders were copied unchanged from the v5 bundle. The self-contained v6 renderer uses those nested archive assets, takes recording source seconds 0–10 and handoff seconds 0–6, and preserves the approved 45-second timeline.

`06-final-exports` contains the verified 720p and 1080p masters and picture-only exports, the web-optimized 1080p copy, and the reviewed 1080p poster. The full masters were verified at 45 seconds and 24 fps with stereo 48 kHz audio; final frame review and the verified package-player screenshot are included under `08-review/v6-source`. `MANIFEST.sha256.json` contains byte sizes and SHA-256 hashes for all files except itself.

## Re-render from this archive

Requires Python 3, FFmpeg, and FFprobe on `PATH` (or configure `FFMPEG` and `FFPROBE`). Run from the repository root:

```powershell
python .\artifacts\short-form-editing\edicut-promo-editable-v6\07-project-files\render_bundle_v6.py --resolution 720
python .\artifacts\short-form-editing\edicut-promo-editable-v6\07-project-files\render_bundle_v6.py --resolution 1080
```

The renderer preflights resolution-matched scene sources, captions, outro, and audio before rendering. Recording, editing, and publishing sources must be 15 seconds; the handoff source must be at least six seconds. It never substitutes a source from another resolution.
