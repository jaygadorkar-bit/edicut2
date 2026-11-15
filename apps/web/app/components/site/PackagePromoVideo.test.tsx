// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PackagePromoVideo } from "./PackagePromoVideo";

let host: HTMLDivElement;
let root: Root;
let video: HTMLVideoElement;
let paused: boolean;
let pause: ReturnType<typeof vi.fn>;

function RouteControls() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate("/pricing")}>Leave package</button>;
}

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  paused = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={["/pricing/creator"]}>
    <PackagePromoVideo />
    <RouteControls />
  </MemoryRouter>));
  video = host.querySelector("video")!;
  Object.defineProperty(video, "paused", { configurable: true, get: () => paused });
  pause = vi.fn(() => {
    paused = true;
    video.dispatchEvent(new Event("pause"));
  });
  Object.defineProperty(video, "pause", { configurable: true, value: pause });
  Object.defineProperty(video, "play", { configurable: true, value: vi.fn(() => {
    paused = false;
    video.dispatchEvent(new Event("play"));
    return Promise.resolve();
  }) });
  Object.defineProperty(video, "load", { configurable: true, value: vi.fn() });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
});

it("pauses playback when the document is backgrounded and does not resume it", async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play video"]')!.click());
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Pause video"]')).not.toBeNull();

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));

  expect(pause).toHaveBeenCalledOnce();
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Play video"]')).not.toBeNull();
});

it("stops playback when navigating away through the SPA", async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play video"]')!.click());
  pause.mockClear();

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  const removeListener = vi.spyOn(video, "removeEventListener");
  pause.mockClear();

  await act(async () => Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(button => button.textContent === "Leave package")!.click());

  expect(pause).toHaveBeenCalledOnce();
  expect(removeListener).toHaveBeenCalledWith("loadedmetadata", expect.any(Function));
});

it("reloads the decoder on return, restores the current frame, and stays paused", async () => {
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 12 });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(video.load).toHaveBeenCalledOnce();
  expect(paused).toBe(true);

  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  expect(video.currentTime).toBe(12);
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Play video"]')).not.toBeNull();
});

it("keeps the pending restore through another background cycle instead of capturing transient time", async () => {
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 12 });
  const addListener = vi.spyOn(video, "addEventListener");
  const removeListener = vi.spyOn(video, "removeEventListener");

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));

  const firstRestore = addListener.mock.calls.find(([type]) => type === "loadedmetadata")?.[1];
  expect(firstRestore).toBeTypeOf("function");

  video.currentTime = 18;
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));

  expect(removeListener).not.toHaveBeenCalledWith("loadedmetadata", firstRestore);
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  expect(video.currentTime).toBe(12);
  expect(removeListener).toHaveBeenCalledWith("loadedmetadata", firstRestore);
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  expect(video.currentTime).toBe(12);
});

it("keeps the saved position when persisted pageshow follows visibilitychange before metadata", async () => {
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 12 });

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(video.load).toHaveBeenCalledOnce();

  video.currentTime = 0;
  const pageShow = new Event("pageshow") as PageTransitionEvent;
  Object.defineProperty(pageShow, "persisted", { value: true });
  await act(async () => window.dispatchEvent(pageShow));

  expect(video.load).toHaveBeenCalledOnce();
  expect(paused).toBe(true);
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  expect(video.currentTime).toBe(12);
});

it("removes pending restore listeners and pauses when unmounted", async () => {
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 9 });
  const addListener = vi.spyOn(video, "addEventListener");
  const removeListener = vi.spyOn(video, "removeEventListener");

  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));

  const restore = addListener.mock.calls.find(([type]) => type === "loadedmetadata")?.[1];
  expect(restore).toBeTypeOf("function");
  pause.mockClear();
  await act(async () => root.unmount());

  expect(pause).toHaveBeenCalledOnce();
  expect(removeListener).toHaveBeenCalledWith("loadedmetadata", restore);
  video.currentTime = 20;
  await act(async () => video.dispatchEvent(new Event("loadedmetadata")));
  expect(video.currentTime).toBe(20);
  root = createRoot(host);
});
