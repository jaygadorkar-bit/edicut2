# v8 pacing and shot plan

v8 preserves v7's 16-shot timing, 45-second parent mix, karaoke captions, and four-second logo outro. The story runs from `0:00` to `0:41`; the existing outro runs from `0:41` to `0:45`. Shot boundaries remain frame-aligned at 24 fps and retain the existing voiceover timing. All boundaries are hard cuts so picture changes do not move narration or captions. Two scenes are being replaced: the maker scene becomes a standing workbench scene, and the handoff becomes two standing characters with a clear foreground transfer and editing console behind them. Both replacements' 720p and 1080p clips are pending and must be audited before rendering.

| Timeline | Length | Source and framing | Voiceover cue |
| --- | ---: | --- | --- |
| 0–3 | 3.0s | Existing editing scene, wide | “At EdiCut, leave the editing to us.” |
| 3–5.5 | 2.5s | New standing workbench scene, wide | “You keep creating while our team takes care…” |
| 5.5–7 | 1.5s | New editor detail | “…of every cut. Record more…” |
| 7–9.25 | 2.25s | New workbench scene, tight clay detail | “Record more of what you love…” |
| 9.25–12.75 | 3.5s | New audience scene, establishing moment | “…share it consistently…more reasons to come back.” |
| 12.75–15.5 | 2.75s | New standing handoff, medium | “Send us your footage…” |
| 15.5–18 | 2.5s | Existing editing scene, wide | “…watch our expert editors shape it…” |
| 18–20 | 2.0s | New editor detail, timeline | “We bring the moments together…” |
| 20–22 | 2.0s | New editor detail, color and crop | “…refine the pacing…” |
| 22–24.5 | 2.5s | Existing editing scene, tight storyboard/book | “…ready to represent your best work…” |
| 24.5–27 | 2.5s | New workbench scene, medium maker shot | “…without adding another task to your day.” |
| 27–29.5 | 2.5s | Existing publishing scene | “Publish more with less effort…” |
| 29.5–32 | 2.5s | New audience scene, dynamic tablet moment | “…keep your creative momentum moving.” |
| 32–35 | 3.0s | New standing handoff, console preview | “EdiCut is your one-stop solution…” |
| 35–38 | 3.0s | New editor detail, bowl preview | “…from raw footage to finished video.” |
| 38–41 | 3.0s | New workbench scene, finished bowl | “You create. We make it ready to share.” |
| 41–45 | 4.0s | Existing logo on cream | Preserve the original outro and audio tail. |

The 16 story shots total 41 seconds, average 2.5625 seconds, with a maximum hold of 3.5 seconds. The 1.5-second editor detail is a deliberate insert. No three consecutive shots use the same wide framing. Tight shots use anchored crops up to 1.18×; right-biased anchors keep the maker, bowl, book, monitor controls, and handoff in frame. Wides remain uncropped. This provides six scene types and varied framing while retaining the source art style.

Machine-readable in/out points, source offsets, crops, and narration anchors are in [`timeline-v8.json`](timeline-v8.json). The render script reads that file. It trims the unchanged 45-second parent mix and burns the existing resolution-specific ASS captions onto the picture master.

## Source files

The renderer expects 15-second clips at both resolutions:

- Existing, retained from v7: `source-editing-720/1080.mp4`, `source-publishing-720/1080.mp4`.
- Pending replacement: `source-recording-720/1080.mp4` and `source-handoff-720/1080.mp4`.
- New Flow clips: `source-edit-detail-720/1080.mp4`, `source-audience-720/1080.mp4`.

The four non-maker/non-handoff source types are retained from audited v7 sources. The previous seated maker clips are preserved as `source-recording-v7-seated-720.mp4` and `source-recording-v7-seated-1080.mp4` for reference and are not renderer inputs. Do not render either resolution until its new maker and handoff clips are present and audited. Render commands are in [`README.md`](README.md).
