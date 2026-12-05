// Aligned to the Gemini 3.8 Flash TTS Nika take of pricing-workflow-voiceover.json.
// The shipped mix uses a separate, original Google Lyria RealTime instrumental.
export const PRICING_WORKFLOW_FILM = {
  audioSrc: "/audio/pricing-workflow/pricing-workflow-e7f25b666c.m4a",
  duration: 50.63,
  scenes: [
    { frame: "package", start: 0 },
    { frame: "brief", start: 9.13 },
    { frame: "edit", start: 18.15 },
    { frame: "proof", start: 26.35 },
    { frame: "approve", start: 33.51 },
    { frame: "export", start: 42.83 },
  ],
  captions: [
    {"start": 0.63, "end": 2.62, "text": "Here’s how an edit works at EdiCut."},
    {"start": 2.97, "end": 6.08, "text": "Choose a single video or reserve monthly editing time."},
    {"start": 6.43, "end": 8.44, "text": "We confirm the scope before work starts."},
    {"start": 9.35, "end": 12.48, "text": "In your project dashboard, share your brief, footage links,"},
    {"start": 12.69, "end": 14.4, "text": "references, and brand assets."},
    {"start": 14.87, "end": 17.6, "text": "Your dedicated project manager keeps the work on track."},
    {"start": 18.37, "end": 21.94, "text": "Your dedicated editor learns your style and shapes the first cut."},
    {"start": 22.43, "end": 25.88, "text": "Follow progress in the dashboard and message your team in project chat."},
    {"start": 26.57, "end": 30.09, "text": "After a studio review, watch the draft in our video proofing tool."},
    {"start": 30.09, "end": 32.92, "text": "Leave a timestamped note right where you want a change."},
    {"start": 33.73, "end": 36.13, "text": "Your editor works through your notes within your included"},
    {"start": 36.13, "end": 38.66, "text": "revision rounds or reserved monthly hours."},
    {"start": 39.43, "end": 42.06, "text": "Review the updated cut and approve it in your dashboard."},
    {"start": 43.05, "end": 45.48, "text": "Download your finished video when it’s ready to publish."},
    {"start": 46.15, "end": 48.94, "text": "EdiCut. You create. We handle the edit."}
  ],
} as const;
