# EdiCut 45-second promo — v7 render prep

v7 uses the audited 16-shot pacing plan in [`PACING-TIMELINE.md`](PACING-TIMELINE.md) and machine-readable [`timeline-v7.json`](timeline-v7.json). It keeps the original parent audio mix, existing karaoke ASS captions, and four-second logo outro. All previous version folders remain unchanged.

## Reproduce

The existing and new source clips for both resolutions are staged and audited. Run from the repository root:

```powershell
python artifacts/short-form-editing/v7/render_hd.py --resolution 720
python artifacts/short-form-editing/v7/render_hd.py --resolution 1080
```

The script also accepts `--resolution both`. It preflights every input and verifies the shot schedule totals exactly 45 seconds before rendering. It keeps the original parent mix, resolution-matched ASS captions, and logo outro unchanged.

## Web encode and poster

After rendering the 1080p picture master, create the website encode from that picture plus the original mix and ASS captions. The poster is taken from the picture master, without subtitles:

```powershell
Push-Location artifacts/short-form-editing/v7
ffmpeg -hide_banner -loglevel warning -y -i edicut-promo-45s-1080p-picture.mp4 -i ..\promo-mix-45s.wav -map 0:v:0 -map 1:a:0 -vf "ass=captions-karaoke-1080.ass" -t 45.000 -frames:v 1080 -c:v libx264 -crf 20 -maxrate 4M -bufsize 8M -preset medium -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart edicut-promo-45s-1080p-web.mp4
ffmpeg -hide_banner -loglevel error -ss 1 -i edicut-promo-45s-1080p-picture.mp4 -frames:v 1 -c:v libwebp -quality 82 -y poster1080.webp
Pop-Location
```

## Website playback

The website now uses the native 720p v7 master (`/media/short-form-editing-hero-45s-v7-720p.mp4`) and `poster-v7-720p.webp`. Browser playback was verified at 45 seconds; the 720p poster and site proof are included with the v7 archive. Existing 1080p assets remain available.
