# EdiCut 45-second promo — editable v8 archive

This is a self-contained, editable v8 bundle. It preserves the approved 16-shot 41-second story and four-second animated logo outro, original 45-second voiceover/music mix, karaoke captions, and twelve resolution-matched scene clips (editing, recording, publishing, edit detail, audience, and handoff at 720p and 1080p). The two new standing-scene references, maker Flow prompt, source review frames, and final-render review frames are included. The obsolete seated-maker sources from v7 are intentionally excluded; earlier version archives remain intact.

The public 720p master remains the 10,800,163-byte native render and is under the 20 MB limit. The archive also contains the 1080p master for future editing; no web-optimized 1080p copy is included. The new standing 1080p maker and handoff sources passed full decode and visual spot-checks; the rendered 1080p master also passed full decode. Spot checks show clear furniture geometry, a right-facing camera, closed mouths, and consistent illustrated style.

## Reproduce

Requires Python 3, FFmpeg, and FFprobe on `PATH` (or set `FFMPEG` / `FFPROBE`). Run from the repository root:

```powershell
python .\artifacts\short-form-editing\edicut-promo-editable-v8\render_hd.py --resolution 720
python .\artifacts\short-form-editing\edicut-promo-editable-v8\render_hd.py --resolution 1080
```

Use `--resolution both` to render both sizes. The bundled renderer reads the local timeline, the twelve scene clips, local audio mix, captions, and outro renders; it writes picture-only and captioned masters into this archive folder. The timeline JSON records exact shot source times, framing, crop anchors, and voiceover anchors. `PACING-TIMELINE.md` gives the corresponding human-readable cut list. The two karaoke ASS files are unchanged from the approved v7 timing.

## Contents

- `source-*.mp4`: six scene types at both target resolutions.
- `reference-*.png` and `standing-maker-flow-prompt.md`: GPT image references and generation prompt.
- `03-audio/`: original voiceover and music stems. Its reference mix is byte-identical to the root `promo-mix-45s.wav` used by the renderer.
- `05-outro/source/`: editable HTML/SVG outro source; the resolution-specific rendered outros are at the bundle root.
- `review/`: source audit frames/contact sheets and sampled final-render frames.
- `edicut-promo-45s-*`, `poster720.webp`, and `poster1080.webp`: reviewed exports and posters.
- `MANIFEST.sha256.json`: byte sizes and SHA-256 hashes for every file except the manifest itself.

The public website currently uses the separately copied v8 720p master. This archive preparation did not modify website files or deploy anything.

