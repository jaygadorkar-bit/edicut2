// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReviewPlayer } from "./ReviewPlayer";

vi.mock("../lib/review-frame-rate.client", () => ({
  detectReviewFrameRate: async () => ({ fps: 30, variable: false }),
}));
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mountPlayer(src: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <ReviewPlayer
        src={src}
        title="Cached cut"
        durationMs={60000}
        mediaBytes={100}
        comments={[]}
        onTime={() => {}}
        onMark={() => {}}
        onAddComment={() => {}}
        onAnnotation={() => {}}
        onSelectComment={() => {}}
        playerRef={{ current: null }}
        draftBody=""
        setDraftBody={() => {}}
        onPost={() => {}}
        busy={false}
        draftTime={null}
      />,
    ),
  );
  return {
    host,
    async unmount() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

it("initializes an already-cached video without waiting for a missed metadata event", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  const { host, unmount } = await mountPlayer("/cached.mp4");
  try {
    expect(
      host.querySelector<HTMLButtonElement>('[aria-label="Mute video"]')
        ?.disabled,
    ).toBe(false);
    const volumeSlider = host.querySelector<HTMLInputElement>(
      'input[type="range"][aria-label="Volume"]',
    );
    expect(volumeSlider?.disabled).toBe(false);
    expect(volumeSlider?.value).toBe("1");
    expect(
      host.querySelector<HTMLButtonElement>('[aria-label="Previous frame"]')
        ?.disabled,
    ).toBe(false);
    expect(
      host.querySelector('[aria-label="Previous frame"]')?.textContent,
    ).toBe("-1 frame");
    expect(
      host.querySelector('[aria-label="Source frame rate"]'),
    ).toBeNull();
    const controls = host.querySelector(".review-player__transport")!;
    const buttons = controls.querySelectorAll("button");
    expect(buttons[0].getAttribute("aria-label")).toBe("Mute video");
    expect(buttons[buttons.length - 2].getAttribute("aria-label")).toBe(
      "Video zoom",
    );
    expect(buttons[buttons.length - 1].getAttribute("aria-label")).toBe(
      "Fullscreen video",
    );
  } finally {
    await unmount();
  }
});

it("explains that an administrator needs to reconnect Drive when the video endpoint reports it", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ code: "drive_reconnect_required" }, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  const src = "/api/project-reviews/project-1?media=version-1";
  const { host, unmount } = await mountPlayer(src);
  try {
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => { host.querySelector("video")!.dispatchEvent(new Event("error")); });
    expect(fetch).toHaveBeenCalledWith(src, expect.objectContaining({ headers: { Range: "bytes=0-0" } }));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("An administrator needs to reconnect Google Drive.");
  } finally {
    await unmount();
  }
});
