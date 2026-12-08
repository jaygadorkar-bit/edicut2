// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectBriefForm } from "./ProjectBriefForm";
import type { ClientPurchase } from "../lib/client-workspace.server";

let host: HTMLDivElement;
let root: Root;
const submit = vi.fn<(data: FormData) => void>();

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  submit.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function renderForm(purchases: ClientPurchase[] = []) {
  const router = createMemoryRouter([
    {
      path: "/dashboard/projects",
      element: (
        <ProjectBriefForm
          purchases={purchases}
          token="11111111-1111-4111-8111-111111111111"
          minimumDeliveryDate="2026-12-10"
        />
      ),
      action: async ({ request }) => {
        submit(await request.formData());
        return null;
      },
    },
  ], { initialEntries: ["/dashboard/projects"] });
  await act(async () => root.render(<RouterProvider router={router} />));
}

async function setFieldValue(selector: string, value: string) {
  const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  await act(async () => {
    descriptor?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function clickButton(label: string) {
  const btn = [...host.querySelectorAll<HTMLButtonElement>("button")].find(
    (el) => el.textContent?.trim() === label,
  );
  if (!btn) throw new Error(`Missing button ${label}`);
  await act(async () => btn.click());
}

describe("ProjectBriefForm interaction and submission", () => {
  it("accepts typed input in finishedMinutes for both Video and Reel and submits all recorded fields", async () => {
    await renderForm();

    const finishedInput = () => host.querySelector<HTMLInputElement>("#brief-finishedMinutes")!;
    expect(finishedInput().value).toBe("");

    await setFieldValue("#brief-finishedMinutes", "8");
    expect(finishedInput().value).toBe("8");

    const reelRadio = host.querySelector<HTMLInputElement>('input[name="projectType"][value="Reel"]')!;
    await act(async () => reelRadio.click());
    expect(host.querySelector("#brief-finishedMinutes-label")?.textContent).toBe("Finished length (seconds)");
    expect(finishedInput().value).toBe("480");

    await setFieldValue("#brief-finishedMinutes", "30");
    expect(finishedInput().value).toBe("30");

    await setFieldValue("#brief-title", "Launch teaser reel");
    await setFieldValue("#brief-objective", "Drive signups from short vertical clips.");
    await clickButton("Continue");

    expect(host.textContent).toContain("Or upload files directly to EdiCut storage");
    expect(host.textContent).toContain("Unlocks after payment");
    expect(host.querySelector<HTMLInputElement>("#brief-direct-upload")?.disabled).toBe(true);

    await setFieldValue("#brief-footageUrl", "https://drive.google.com/drive/folders/abc123");
    await setFieldValue("#brief-instructions", "Fast cuts with bold captions and music.");
    await clickButton("Continue");

    const deadlineCombobox = host.querySelector('#brief-deadline[role="combobox"]');
    const deadlineNative = host.querySelector<HTMLSelectElement>("#brief-deadline-native");
    expect(deadlineCombobox?.textContent).toContain("Standard (24 hours)");
    expect(deadlineNative?.value).toBe("standard24h");
    expect(host.textContent).toContain("Ultra fast delivery (24 hours)");
    await setFieldValue("#brief-deadline-native", "24h");
    expect(host.textContent).toContain("Launch teaser reel · about 30 seconds");
    expect(host.textContent).toContain("24h ultra fast");
    expect(host.textContent).toContain("No active packages");
    expect(host.querySelector<HTMLInputElement>('input[type="hidden"][name="packageSlug"]')?.value).toBe("");
    expect(host.querySelector("#brief-subscriptionId")).toBeNull();

    await clickButton("Continue");
    await clickButton("Send project brief");

    expect(submit).toHaveBeenCalledTimes(1);
    const formData = submit.mock.calls[0][0];
    expect(formData.get("intent")).toBe("create-project");
    expect(formData.get("projectType")).toBe("Reel");
    expect(formData.get("finishedMinutes")).toBe("30");
    expect(formData.get("finishedLengthUnit")).toBe("seconds");
    expect(formData.get("title")).toBe("Launch teaser reel");
    expect(formData.get("objective")).toBe("Drive signups from short vertical clips.");
    expect(formData.get("footageUrl")).toBe("https://drive.google.com/drive/folders/abc123");
    expect(formData.get("instructions")).toBe("Fast cuts with bold captions and music.");
    expect(formData.get("deadline")).toBe("24h");
    expect(formData.get("packageSlug")).toBe("");
  });

  it("auto-selects when one paid active package exists and shows only active packages when multiple exist", async () => {
    const subA: ClientPurchase = {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Essential",
      slug: "creator",
      type: "monthly",
      granted: 1200,
      used: 0,
      remaining: 1200,
      paidAt: "2026-12-01T00:00:00.000Z",
      expiresAt: "2027-01-01T00:00:00.000Z",
      active: true,
    };
    const subB: ClientPurchase = {
      id: "77777777-7777-4777-8777-777777777777",
      name: "Creator Video",
      slug: "single-creator",
      type: "single",
      granted: 1,
      used: 0,
      remaining: 1,
      paidAt: "2026-12-02T00:00:00.000Z",
      expiresAt: null,
      active: true,
    };

    await renderForm([subA]);
    await setFieldValue("#brief-finishedMinutes", "5");
    await setFieldValue("#brief-title", "Paid package direct upload");
    await setFieldValue("#brief-objective", "Upload raw clips directly to EdiCut Drive.");
    await clickButton("Continue");

    expect(host.textContent).toContain("Payment confirmed · Unlocked");
    const uploadInput = host.querySelector<HTMLInputElement>("#brief-direct-upload");
    expect(uploadInput).toBeTruthy();
    expect(uploadInput?.disabled).toBe(false);

    await setFieldValue("#brief-footageUrl", "https://drive.google.com/drive/folders/paid123");
    await setFieldValue("#brief-instructions", "Standard edit and captions.");
    await clickButton("Continue");

    expect(host.textContent).toContain("Auto-selected");
    expect(host.querySelector<HTMLInputElement>('input[type="hidden"][name="subscriptionId"]')?.value).toBe(subA.id);
    expect(host.querySelector("#brief-subscriptionId")).toBeNull();

    await act(async () => root.unmount());
    root = createRoot(host);
    await renderForm([subA, subB]);
    expect(host.querySelector('#brief-subscriptionId[role="combobox"]')).toBeTruthy();
    const activeSelect = host.querySelector<HTMLSelectElement>('select[name="subscriptionId"]');
    expect(Array.from(activeSelect?.options ?? [], option => option.value)).toEqual([subA.id, subB.id]);
  });
});
