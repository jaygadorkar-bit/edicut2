# EdiCut 45-second promo — editable v5 archive

This separate v5 bundle preserves the original v4 editable bundle unchanged. It contains the six v5 scene sources in `01-scene-sources`, v5 visual references and camera review evidence in `02-reference-images`, the original voiceover and music stems plus the exact 45-second mix in `03-audio`, resolution-matched karaoke captions in `04-captions`, and separate editable outro sources and 720p/1080p renders in `05-outro`.

`06-final-exports` contains the verified 720p and 1080p masters and picture-only exports, the web-optimized 1080p copy, and the reviewed 1080p poster. Final review frames are in `08-review`. `MANIFEST.sha256.json` lists byte sizes and SHA-256 hashes for every archive file except the manifest itself.

## Re-render from this archive

Requires Python 3, FFmpeg, and FFprobe on `PATH` (or configure `FFMPEG` and `FFPROBE`). Run from the repository root:

```powershell
python .\artifacts\short-form-editing\edicut-promo-editable-v5\07-project-files\render_bundle_v5.py --resolution 720
python .\artifacts\short-form-editing\edicut-promo-editable-v5\07-project-files\render_bundle_v5.py --resolution 1080
```

The self-contained renderer reads resolution-matched sources, captions, outros, and the original audio mix from this bundle. It writes picture and master exports to `06-final-exports`; it never substitutes a source from another resolution. Recording footage is restricted to illustrated-only source ranges `0–10s` and `1–5s` for the return callback, with timing adjusted to preserve the 45-second master.
