# EdiCut 45-second promo — v6 render prep

v6 keeps the existing 45-second edit timing, transitions, karaoke captions, original audio mix, and logo outro. The v5 editing/publishing clips, captions, and outros are copied here. Both resolutions of the new maker-recording and footage-handoff sources are staged:

- `source-recording-720.mp4` and `source-recording-1080.mp4`: 15 seconds, respectively 1280×720 and 1920×1080. The renderer uses source `0:10` for the main recording segment.
- `source-handoff-720.mp4` and `source-handoff-1080.mp4`: at least 6 seconds, respectively 1280×720 and 1920×1080. The renderer uses source `0:6` for the existing return segment.

The original mix remains at `../promo-mix-45s.wav`; preserve the music and voiceover mix. Existing `outro-720p.mp4`, `outro-1080p.mp4`, and resolution-matched karaoke ASS files are retained.

## Reproduce

After all four new sources are in place, run from the repository root:

```powershell
python artifacts/short-form-editing/v6/render_hd.py
```

This renders both resolutions. To render one resolution only:

```powershell
python artifacts/short-form-editing/v6/render_hd.py --resolution 720
python artifacts/short-form-editing/v6/render_hd.py --resolution 1080
```

The renderer preflights all inputs before creating outputs. It requires `ffmpeg` and `ffprobe` on `PATH` or configured with `FFMPEG` and `FFPROBE`.

## Web encode and poster

From the repository root, encode the web copy from the picture-only render plus the original mix and 1080p karaoke captions. Make the poster from the picture-only render so it has no subtitles:

```powershell
Push-Location artifacts/short-form-editing/v6
ffmpeg -hide_banner -loglevel warning -y -i edicut-promo-45s-1080p-picture.mp4 -i ..\promo-mix-45s.wav -map 0:v:0 -map 1:a:0 -vf "ass=captions-karaoke-1080.ass" -t 45.000 -frames:v 1080 -c:v libx264 -crf 20 -maxrate 4M -bufsize 8M -preset medium -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart edicut-promo-45s-1080p-web.mp4
ffmpeg -hide_banner -loglevel error -ss 1 -i edicut-promo-45s-1080p-picture.mp4 -frames:v 1 -c:v libwebp -quality 82 -y poster1080.webp
Pop-Location
```
