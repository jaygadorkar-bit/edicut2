# V5 source and style notes

- Use the v5 scene sources in `01-scene-sources` and matching references in `02-reference-images`.
- Keep the supplied illustrated stickman look consistent across scenes. No photorealistic character transitions.
- Characters should not speak; keep mouths closed in every sampled scene.
- Recording camera faces the creator. Do not show a screen on the camera's rear or side panel.
- Editing reference is a bound book without spiral binding.
- Publishing reference has no camera and no four-grid layout.
- Discard recording source tail 12–15 seconds: it transitions into a photorealistic human. The renderer uses only illustrated ranges 0–10 seconds for the main shot and 1–5 seconds for the return callback, retimed to preserve the 45-second master duration.
- Keep the original voiceover and music mix intact. The renderer uses `03-audio/mixes/voiceover-plus-music-reference-mix-45s.wav`; all original voiceover and music stems remain separate in `03-audio`.
- Keep v4 captions and outro assets in their own directories; do not replace or merge the v4 bundle.
