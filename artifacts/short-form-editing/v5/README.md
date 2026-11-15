# EdiCut 45-second promo — v5 render prep

The renderer and supporting assets are staged for a 45-second, 24 fps v5 promo at 720p and 1080p. The three 720p source clips are staged. The 1080p sources are pending; put them in this directory using these exact names:

- `source-recording-720.mp4`, `source-editing-720.mp4`, `source-publishing-720.mp4`
- `source-recording-1080.mp4`, `source-editing-1080.mp4`, `source-publishing-1080.mp4`

The 720p sources must be 1280×720 and 15 seconds each; 1080p sources must be 1920×1080 and 15 seconds each. Recording footage uses illustrated-only source ranges `0:10` and `1:5` to avoid the human morph after 12 seconds. Existing `outro-720p.mp4`, `outro-1080p.mp4`, and resolution-matched karaoke ASS files are retained. The renderer uses the original audio mix at `../promo-mix-45s.wav`; preserve the original music and voiceover mix.

## Reproduce

From the repository root, after all six source clips are in place:

```powershell
python artifacts/short-form-editing/v5/render_hd.py
```

This renders both resolutions. To render one resolution only:

```powershell
python artifacts/short-form-editing/v5/render_hd.py --resolution 720
python artifacts/short-form-editing/v5/render_hd.py --resolution 1080
```

The renderer preflights the inputs before creating outputs. It requires `ffmpeg` and `ffprobe` on `PATH` or configured with `FFMPEG` and `FFPROBE`.
