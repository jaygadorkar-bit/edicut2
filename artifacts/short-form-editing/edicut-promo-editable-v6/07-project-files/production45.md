# EdiCut 45-second promo

Final delivery: `edicut-promo-45s.mp4` — H.264, 640×360, 24 fps, stereo AAC, exactly 45 seconds. The resolution remains unchanged.

## Independent edit assets

- `edicut-promo-45s-picture.mp4`: picture only, without audio or subtitles.
- `voiceover-knox-45s.wav`: original 40.576-second Knox narration export.
- `voiceover-master-45s.wav`: narration delayed 0.4 seconds and padded to the 45-second timeline.
- `whistle-bed-45s.wav`: the supplied whistle score, with opening and closing fades.
- `promo-mix-45s.wav`: voice and music mix, before video encoding.
- `captions45-final.ass`, `.srt`, `.vtt`: separately editable captions. Word timing comes from local Whisper alignment, with the known script used for text; individual word estimates remain approximate.
- `reference45-*-full.png`: final full-frame artwork references. Earlier references with a dark lower band are superseded.
- `clip45-01-recording.mp4`, `clip45-02-editing.mp4`, `clip45-03-publishing.mp4`: original 15-second generated sources.
- `logo-outro-45s.mp4`: original EdiCut logo animation, derived from the website SVG.

## Picture timeline

The story opens on the editor handling the footage, then moves to the creator filming toward a correctly oriented camera. Editing starts at 12.75 seconds, publishing at 27 seconds, and the creator returns to recording near 36.25 seconds. The logo outro starts at 41 seconds. Dissolves and smooth horizontal transitions join the shots. Only the clean selected ranges of generated sources are used.

Run `python artifacts/short-form-editing/render45.py` from the repository root to reproduce the picture and final captioned mix. The audio masters remain independent so scenes can be changed without regenerating narration or music. Caption fonts use a navy outline and shadow directly over the full-frame animation; no solid caption band is used.

The final encoded mix measured approximately −15.4 LUFS integrated and −1.6 dB true peak. FFmpeg decoded all 1,080 frames without errors. Web player uses click-to-play with sound enabled.
