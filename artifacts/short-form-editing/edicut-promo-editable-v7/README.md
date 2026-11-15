# EdiCut 45-second promo — editable v7 archive

This is a separate v7 bundle; editable v6 and earlier archives remain unchanged. It contains six 720p and six matching 1080p scene sources: editing, recording, publishing, handoff, edit detail, and cafe audience. The new Flow sources are accompanied by their GPT image references, actual prompts, full-resolution samples, contact sheets, and pacing audit. The renderer follows the anchored, machine-readable 16-shot timeline and preserves the original four-second logo outro.

The original voiceover and music stems, prepared 45-second mix, karaoke captions, and editable outro plus 720p/1080p outro renders were copied unchanged from the v6 bundle. The self-contained renderer uses the nested mix, caption, outro, and scene paths in this archive and writes to `06-final-exports`. It makes frame-aligned hard cuts; shot boundaries do not move the soundtrack or captions.

`06-final-exports` contains the verified 720p and 1080p masters and picture-only renders, the web-optimized 1080p copy, and the reviewed 1080p poster. The two new Flow upscales probe at 1920×1080, 24 fps, and 14.93 seconds; both passed spot-checks before the 1080p render. The package-player and site-editor proofs are included under `08-review/v7-sources`. `MANIFEST.sha256.json` lists byte sizes and SHA-256 hashes for every archive file except the manifest itself.

## Re-render from this archive

Requires Python 3, FFmpeg, and FFprobe on `PATH` (or configure `FFMPEG` and `FFPROBE`). Run from the repository root:

```powershell
python .\artifacts\short-form-editing\edicut-promo-editable-v7\07-project-files\render_bundle_v7.py --resolution 720
python .\artifacts\short-form-editing\edicut-promo-editable-v7\07-project-files\render_bundle_v7.py --resolution 1080
```

The renderer reads `timeline-v7.json`, verifies all six sources at the selected resolution, and requires every shot to have positive frame-aligned duration. It preflights audio, captions, and the matching outro before rendering. The masters run 45 seconds at 24 fps with stereo 48 kHz audio.

## Website 720p playback

The website now uses the native v7 720p master (`/media/short-form-editing-hero-45s-v7-720p.mp4`) and `poster-v7-720p.webp`. Browser playback was verified at 45 seconds. The archive includes `poster720.webp` and the site proof under `08-review/v7-sources`. Existing 1080p master, picture-only render, web encode, and poster are preserved.
