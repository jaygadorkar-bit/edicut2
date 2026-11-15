# EdiCut 45-second promo — v8 render prep

v8 retains the approved 16-shot, 41-second story, original parent audio mix, karaoke ASS captions, and four-second animated logo outro. It replaces the seated maker and chair-clipping handoff scenes with standing scenes. Both 720p replacements passed visual review at every second 0–14. Both 1080p replacements passed visual spot-checks and full decode. The 720p and 1080p masters are exactly 45 seconds; full decode passed.

## Reproduce

Run from the repository root. The renderer uses only resolution-matched sources and keeps the parent mix, captions, and outro unchanged.

```powershell
python artifacts/short-form-editing/v8/render_hd.py --resolution 720
python artifacts/short-form-editing/v8/render_hd.py --resolution 1080
```

The 720p public master is 10,800,163 bytes (1280×720, 24 fps, stereo AAC) and remains below 20 MB. The 1080p archive master is 21,491,796 bytes (1920×1080, 24 fps, stereo AAC).

## Posters

Both posters are generated from their picture-only masters at one second, without subtitles:

```powershell
Push-Location artifacts/short-form-editing/v8
ffmpeg -hide_banner -loglevel error -ss 1 -i edicut-promo-45s-720p-picture.mp4 -frames:v 1 -c:v libwebp -quality 86 -y poster720.webp
ffmpeg -hide_banner -loglevel error -ss 1 -i edicut-promo-45s-1080p-picture.mp4 -frames:v 1 -c:v libwebp -quality 86 -y poster1080.webp
Pop-Location
```

## Website status

The public 720p asset remains the native v8 master; the 1080p master and poster are retained for archive/editing. This prep did not modify website files or deploy anything.
