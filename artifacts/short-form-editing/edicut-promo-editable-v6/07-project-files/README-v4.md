# EdiCut 45-second HD revision

All three story clips were newly generated in Flow at native 1280×720, then upscaled separately with Flow's 1080p option. The corrected editing reference keeps the sketchbook flat on the creator's lap, with pages upward and a natural downward pencil grip. The camera continues facing the creator.

## Deliverables

- `edicut-promo-45s-1080p.mp4`: full-quality 1920×1080 master, 45 seconds, H.264 24fps, stereo AAC.
- `edicut-promo-45s-720p.mp4`: 1280×720 master.
- `edicut-promo-45s-1080p-web.mp4`: 1080p website copy capped at 4Mbps, with faststart, to reduce page transfer size.
- Matching `*-picture.mp4` files contain no audio or subtitles, so scene changes can reuse independent audio.
- `outro-1080p.mp4` and `outro-720p.mp4`: separate 4-second logo outro. Tiny red dot expands to full red, contracts into the clapper, then staggered letters arrive from left/top/right. Final background is plain #F7F2E8 cream with only the authentic logo.
- `captions-karaoke-1080.ass` and `captions-karaoke-720.ass`: all-white subtitles; only the currently spoken word becomes yellow, then returns to white. Dark outline and shadow provide contrast without a panel.
- `source-*-720.mp4` and `source-*-1080.mp4`: original generated and Google-upscaled source clips.

The narration, whistle bed, and mix remain independent in the parent directory: `voiceover-master-45s.wav`, `whistle-bed-45s.wav`, and `promo-mix-45s.wav`.

## Reproduction

Run `python artifacts/short-form-editing/v4/render_hd.py` for both masters, or add `--resolution 720` / `--resolution 1080`. It validates source dimensions and duration before rendering. Google upscales omitted two final frames; the selected shots are padded with their last frame to retain the exact 45-second edit. The standalone outro is rendered from the authentic SVG with `render-outro.ps1`. Caption events are reproduced with `generate_captions.py` from the parent word-timing JSON.

Website encoding uses the 1080p picture file plus parent mix, the 1080p ASS, H.264 CRF20, maxrate4M/bufsize8M, AAC192k, and faststart. The full-quality master remains separate from this smaller website file.

Verified: 1280×720 generated sources, 1920×1080 upscaled sources, 45.000-second final duration, 1,080 frames, stereo48kHz AAC, successful full decode, corrected pose in sampled shots, single-word yellow caption events, and exact logo on cream in the outro final frame. Word timing remains based on the previously aligned narration and can be adjusted independently in the ASS files.
