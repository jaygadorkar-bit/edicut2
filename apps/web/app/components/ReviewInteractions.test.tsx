// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectReviewWorkspace } from "./ProjectReviewWorkspace";
import { ReviewPlaybackMenu } from "./ReviewPlaybackMenu";
import type { ReviewData, ReviewResult } from "../lib/project-review";
import * as sourceUploads from "../lib/project-source-upload-client";

// Keep these tests on the comment lifecycle; media decoding is covered separately.
vi.mock("./ReviewPlayer", () => ({ ReviewPlayer: () => <div>Player</div> }));
const data: ReviewData & { selectedVersionId: string } = {
  project: {
    id: "project",
    ownerId: "client",
    title: "Film",
    channelName: "Studio",
    status: "review",
    deadline: null,
    notes: null,
    updatedAt: "2026-10-15",
  },
  versions: [
    {
      id: "version",
      projectId: "project",
      title: "Cut",
      note: "",
      authorName: "Editor",
      actorKey: "user:editor",
      durationMs: 60000,
      bytes: 100,
      mime: "video/mp4",
      decision: "pending",
      createdAt: "2026-10-15",
      updatedAt: "2026-10-15",
    },
  ],
  comments: [],
  members: [],
  editorOptions: [],
  files: [],
  ready: true,
  canUpload: false,
  canDecide: false,
  canAssign: false,
  actor: {
    id: "client",
    key: "user:client",
    name: "Client",
    role: "customer",
    admin: false,
  },
  features: ["projects"],
  selectedVersionId: "version",
};
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
async function renderWorkspace(
  onAction: (form: FormData) => Promise<ReviewResult>,
  override: Partial<ReviewData & { selectedVersionId: string | null }> = {},
  onSourceUploadChange?: () => void,
) {
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <ProjectReviewWorkspace
          data={{ ...data, ...override }}
          mediaUrl={() => "/media"}
          onAction={onAction}
          onVersion={() => {}}
          onSourceUploadChange={onSourceUploadChange}
        />
      ),
    },
  ]);
  await act(async () => root.render(createElement(RouterProvider, { router })));
}
async function writeDraft(value: string) {
  const input = host.querySelector<HTMLTextAreaElement>(
    "#review-comment-body",
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}
function deferred() {
  let resolve!: (result: ReviewResult) => void;
  const promise = new Promise<ReviewResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
describe("comment saving", () => {
  it("shows pending feedback immediately, prevents double sends, then confirms and clears the draft", async () => {
    const request = deferred();
    const send = vi.fn((_form: FormData) => request.promise);
    await renderWorkspace(send);
    const input = await writeDraft("Shorten this opening");
    const form = input.form!;
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.querySelector(".review-comment p")?.textContent).toBe(
      "Shorten this opening",
    );
    expect(host.querySelector(".review-comment__saving")?.textContent).toBe(
      "Saving…",
    );
    await act(async () =>
      request.resolve({
        success: "Comment added.",
        commentId: String(send.mock.calls[0][0].get("commentId")),
      }),
    );
    expect(input.value).toBe("");
    expect(host.querySelector(".review-comment__saving")).toBeNull();
    expect(host.querySelectorAll(".review-comment")).toHaveLength(1);
  });
  it("rolls back failed feedback, keeps its draft, and retries with the same idempotency key", async () => {
    const send = vi.fn(
      async (_form: FormData): Promise<ReviewResult> => ({
        error: "Connection interrupted",
      }),
    );
    await renderWorkspace(send);
    const input = await writeDraft("Keep this draft");
    const submit = () =>
      input.form!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    await act(async () => {
      submit();
    });
    expect(host.querySelector(".review-comment")).toBeNull();
    expect(input.value).toBe("Keep this draft");
    const id = send.mock.calls[0][0].get("commentId");
    await act(async () => {
      submit();
    });
    expect(send.mock.calls[1][0].get("commentId")).toBe(id);
    await writeDraft("A corrected draft");
    await act(async () => {
      submit();
    });
    expect(send.mock.calls[2][0].get("commentId")).not.toBe(id);
  });
});
describe("playback menu", () => {
  it("supports arrow navigation, selection, escape, outside dismissal, and disabled state", async () => {
    const choose = vi.fn();
    const render = (disabled = false) =>
      root.render(
        <ReviewPlaybackMenu
          label="Playback speed"
          value="1"
          options={[
            { value: "1", label: "1×" },
            { value: "2", label: "2×" },
          ]}
          onChange={choose}
          disabled={disabled}
        />,
      );
    await act(async () => render());
    const trigger = host.querySelector("button")!;
    const key = (key: string) =>
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    await act(async () => {
      key("ArrowDown");
      key("End");
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      key("Enter");
    });
    expect(choose).toHaveBeenLastCalledWith("2");
    await act(async () => {
      trigger.click();
    });
    await act(async () => {
      key("Escape");
    });
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    await act(async () => {
      trigger.click();
    });
    await act(async () => {
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true }),
      );
    });
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    await act(async () => render(true));
    expect(trigger.disabled).toBe(true);
  });
});

describe("project messages and timestamped files", () => {
  it.each(["before", "after"])("retains project chat and payment-locked files %s the first cut", async (phase) => {
    const uploadNew = "11111111-1111-4111-8111-111111111111";
    const uploadOld = "22222222-2222-4222-8222-222222222222";
    const send = vi.fn(async () => ({ success: "Message sent." }));
    const awaitingData: ReviewData & { selectedVersionId: string | null } = {
      ...data,
      versions: phase === "before" ? [] : data.versions,
      selectedVersionId: phase === "before" ? null : data.selectedVersionId,
      projectPaymentConfirmed: false,
      sourceUploadAllowed: false,
      files: [
        {
          id: "f-old",
          fileName: "old-clip.mp4",
          shareUrl: `/api/project-source-uploads?operation=download&fileId=${uploadOld}`,
          kind: "source",
          createdAt: "2026-12-05T09:00:00.000Z",
        },
        {
          id: "f-new",
          fileName: "new-clip.mp4",
          shareUrl: `/api/project-source-uploads?operation=download&fileId=${uploadNew}`,
          kind: "source",
          createdAt: "2026-12-06T12:00:00.000Z",
        },
      ],
      sourceUploads: [
        {
          id: uploadOld,
          ownerId: "client",
          projectId: "project",
          projectFileId: "f-old",
          subscriptionId: null,
          actorKey: "user:client",
          fileName: "old-clip.mp4",
          mime: "video/mp4",
          bytes: 1024,
          receivedBytes: 1024,
          driveFileId: "drive-old",
          driveVerified: true,
          status: "saved",
          paymentConfirmed: false,
          paymentVerificationSource: null,
          uploadedAt: "2026-12-05T09:00:00.000Z",
          createdAt: "2026-12-05T09:00:00.000Z",
        },
        {
          id: uploadNew,
          ownerId: "client",
          projectId: "project",
          projectFileId: "f-new",
          subscriptionId: null,
          actorKey: "user:client",
          fileName: "new-clip.mp4",
          mime: "video/mp4",
          bytes: 2048,
          receivedBytes: 2048,
          driveFileId: "drive-new",
          driveVerified: true,
          status: "saved",
          paymentConfirmed: false,
          paymentVerificationSource: null,
          uploadedAt: "2026-12-06T12:00:00.000Z",
          createdAt: "2026-12-06T12:00:00.000Z",
        },
      ],
    };

    const renderAwaiting = async (override: Partial<typeof awaitingData> = {}) => {
      const router = createMemoryRouter([
        {
          path: "/",
          element: (
            <ProjectReviewWorkspace
              data={{ ...awaitingData, ...override }}
              mediaUrl={(id) => `/api/project-reviews/project?media=${id}`}
              onAction={send}
              onVersion={() => {}}
            />
          ),
        },
      ]);
      await act(async () => root.render(createElement(RouterProvider, { router })));
    };

    await renderAwaiting({
      storage: { provider: "google_drive", connected: true, maxBytes: 1000 },
      projectMessages: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          projectId: "project",
          actorKey: "user:client",
          authorName: "Client",
          authorRole: "customer",
          body: "Voice message",
          voice: { mime: "audio/webm", bytes: 512, durationMs: 3000 },
          createdAt: "2026-12-06T12:15:00.000Z",
        },
      ],
    });
    if (phase === "after") {
      const messagesTab = [...host.querySelectorAll("button")].find((btn) =>
        btn.textContent?.includes("Messages"),
      )!;
      await act(async () => messagesTab.click());
    }
    const lockedUpload = host.querySelector<HTMLButtonElement>('#project-message-body')?.closest('form')?.querySelector<HTMLButtonElement>('[aria-label="Upload project files"]');
    expect(lockedUpload?.disabled).toBe(false);
    expect(lockedUpload?.getAttribute("aria-haspopup")).toBe("dialog");
    const paymentDialog = host.querySelector<HTMLDialogElement>('dialog[aria-labelledby="review-upload-payment-title"]')!;
    await act(async () => lockedUpload?.click());
    expect(paymentDialog.open).toBe(true);
    expect(paymentDialog.textContent).toContain("You can upload files once payment for this project is confirmed.");
    await act(async () => paymentDialog.querySelector("button")?.click());
    expect(paymentDialog.open).toBe(false);
    expect(host.querySelector('input[type="file"]')).toBeNull();
    expect(host.querySelector('button[aria-label="Record instructions"]')).toBeTruthy();
    const audioEl = host.querySelector<HTMLAudioElement>('audio[aria-label="Voice message from Client"]');
    expect(audioEl?.getAttribute("src")).toContain("projectVoice=33333333-3333-4333-8333-333333333333");
    const msgInput = host.querySelector<HTMLTextAreaElement>("#project-message-body")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        msgInput,
        "Please prioritize the audio balance.",
      );
      msgInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      msgInput.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].get("intent")).toBe("add-project-message");
    expect(send.mock.calls[0][0].get("body")).toBe("Please prioritize the audio balance.");

    const filesTabBtn = [...host.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Files (2)"),
    )!;
    await act(async () => filesTabBtn.click());

    expect(host.textContent).toContain("Locked until payment");
    expect(host.querySelector('a[download="new-clip.mp4"]')).toBeNull();
    const items = [...host.querySelectorAll('ul[aria-label="Timestamped project files"] li')].map(
      (li) => li.textContent,
    );
    expect(items[0]).toContain("new-clip.mp4");
    expect(items[1]).toContain("old-clip.mp4");

    await renderAwaiting({
      actor: { id: "editor", key: "user:editor", name: "Editor", role: "editor", admin: false },
      projectPaymentConfirmed: true,
      sourceUploadAllowed: false,
    });
    const downloadLink = host.querySelector<HTMLAnchorElement>('a[download="new-clip.mp4"]');
    expect(downloadLink).toBeTruthy();
    expect(downloadLink?.textContent).toContain("Download");
  });

  it.each(["customer", "admin", "project_manager"])("opens the composer file picker and uploads as %s", async (role) => {
    const refreshed = vi.fn();
    const upload = vi.spyOn(sourceUploads, "uploadProjectSourceFileToDrive").mockImplementation(async () => {
      throw new Error("Storage unavailable");
    });
    const admin = role === "admin";
    const paid = role === "customer";
    await renderWorkspace(async () => ({}), {
      actor: paid ? data.actor : { id: role, key: `${admin ? "admin" : "user"}:${role}`, name: role, role, admin },
      projectPaymentConfirmed: paid,
      sourceUploadAllowed: true,
    }, refreshed);

    const button = host.querySelector<HTMLButtonElement>('#review-comment-body')!.closest('form')!.querySelector<HTMLButtonElement>('[aria-label="Upload project files"]')!;
    const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const openPicker = vi.spyOn(picker, "click").mockImplementation(() => {});
    const file = new File(["footage"], "source.mp4", { type: "video/mp4" });
    Object.defineProperty(picker, "files", { value: [file] });
    await act(async () => button.click());
    expect(openPicker).toHaveBeenCalledOnce();
    expect(host.querySelector('[aria-label="Project files"]')).toBeNull();
    await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
    expect(host.querySelector('[aria-label="Project files"]')).toBeTruthy();
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({
      file,
      projectId: data.project.id,
      apiUrl: admin ? "/api/project-source-uploads?scope=admin" : undefined,
    }));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Storage unavailable");

    upload.mockResolvedValueOnce({
      uploadId: "upload",
      projectId: data.project.id,
      projectFileId: "file",
      fileName: file.name,
      mime: file.type,
      bytes: file.size,
      driveFileId: "drive-file",
      driveVerified: true,
      paymentConfirmed: paid,
      paymentVerificationSource: paid ? "project" : null,
      downloadUrl: "/download",
      status: "saved",
    });
    await act(async () => [...host.querySelectorAll('button')].find(node => node.textContent?.includes("Choose files to upload"))?.click());
    await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
    expect(refreshed).toHaveBeenCalledOnce();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("renders the Brief tab with scannable cards and hides raw metadata noise", async () => {
    await renderWorkspace(async () => ({ success: "ok" }));
    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <ProjectReviewWorkspace
            data={{
              ...data,
              projectPaymentConfirmed: false,
              project: {
                ...data.project,
                deadline: "2026-12-07",
                notes: [
                  "Order status: No active packages yet",
                  "Request reference: c98ad1ad-dc52-499a-9c77-ef1fbb2301fa",
                  "Creator profile: Not provided (optional)",
                  "Goal: Explain the product launch clearly.",
                  "Format: Video, 16:9, 1080p",
                  "Finished runtime: 5 minutes",
                  "Target date: 2026-12-07 (Ultra fast delivery (24 hours))",
                  "Footage: https://drive.google.com/drive/folders/test123",
                  "Script: None",
                  "Project reference: None",
                  "Captions: Burned-in",
                  "Uses one purchased video credit",
                  "Editing instructions:\nClean crisp pacing.",
                ].join("\n\n"),
              },
            }}
            mediaUrl={() => "/media"}
            onAction={async () => ({ success: "ok" })}
            onVersion={() => {}}
          />
        ),
      },
    ]);
    await act(async () => root.render(createElement(RouterProvider, { router })));
    const briefBtn = [...host.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Brief",
    )!;
    await act(async () => briefBtn.click());

    expect(host.textContent).toContain("What this video is about");
    expect(host.textContent).toContain("Explain the product launch clearly.");
    expect(host.textContent).toContain("Editing instructions");
    expect(host.textContent).toContain("7 Dec 2026 · 24h ultra fast");
    expect(host.textContent).toContain("Link saved (locked until payment)");
    expect(host.textContent).not.toContain("c98ad1ad-dc52-499a-9c77-ef1fbb2301fa");
    expect(host.textContent).not.toContain("Not provided (optional)");
    expect(host.textContent).not.toContain("Uses one purchased video credit");
  });

  it("supports Cancel or Send for a voice message without an automatic timestamp label", async () => {
    const send = vi.fn(async () => ({ success: "Message sent." }));
    const stopTrack = vi.fn();
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    let finishRecording = () => {};
    let activeRecorder: {
      state: string;
      mimeType: string;
      ondataavailable?: (e: { data: Blob }) => void;
      onstop?: () => void;
      start: () => void;
      stop: () => void;
    } | null = null;

    class MockMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable?: (e: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = "recording";
        activeRecorder = this;
      }
      stop() {
        this.state = "inactive";
        finishRecording = () => {
          this.ondataavailable?.({ data: new Blob([new Uint8Array(32)], { type: "audio/webm" }) });
          this.onstop?.();
        };
      }
    }

    vi.stubGlobal("MediaRecorder", MockMediaRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: stopTrack }],
          getAudioTracks: () => [{ addEventListener: vi.fn() }],
        })),
      },
    });

    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <ProjectReviewWorkspace
            data={{
              ...data,
              versions: [],
              selectedVersionId: null,
              storage: { provider: "google_drive", connected: true, maxBytes: 1000 },
            }}
            mediaUrl={(id) => `/api/project-reviews/project?media=${id}`}
            onAction={send}
            onVersion={() => {}}
          />
        ),
      },
    ]);
    await act(async () => root.render(createElement(RouterProvider, { router })));

    expect(host.textContent).not.toContain("Timestamped automatically");
    const micBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Record instructions"]')!;
    await act(async () => micBtn.click());

    expect(activeRecorder?.state).toBe("recording");
    expect(host.textContent).not.toContain("Timestamped automatically");
    const cancelBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Cancel recording"]');
    const sendVoiceBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Send voice message"]');
    expect(cancelBtn).toBeTruthy();
    expect(sendVoiceBtn).toBeTruthy();

    await act(async () => cancelBtn!.click());
    await act(async () => finishRecording());
    expect(send).not.toHaveBeenCalled();

    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Record instructions"]')!.click());
    clock.mockReturnValue(3500);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Send voice message"]')!.click());
    clock.mockReturnValue(7000);
    await act(async () => {
      finishRecording();
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    });
    const submitted = send.mock.calls[0][0] as FormData;
    expect(submitted.get("intent")).toBe("add-project-message");
    expect(submitted.get("voice")).toBeInstanceOf(File);
    expect(submitted.get("voiceDurationMs")).toBe("2500");

    vi.unstubAllGlobals();
  });
});
