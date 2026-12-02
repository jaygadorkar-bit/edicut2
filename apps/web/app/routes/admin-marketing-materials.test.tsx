// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MarketingMaterials from "./admin-marketing-materials";

vi.mock("../components/AdminPanelShell", () => ({
  AdminPanelShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const media = (label: string, count: number) => Array.from({ length: count }, (_, index) => ({
    public_id: `edicut/marketing/post/${label}-${index + 1}`,
    secure_url: `https://example.com/${label}-${index + 1}`,
    bytes: 1_000,
  }));
  const router = createMemoryRouter([{
    path: "/",
    Component: MarketingMaterials,
    loader: () => ({
      admin: { name: "Admin", email: "admin@example.com" },
      assets: media("image", 9),
      videos: media("video", 7),
      textMaterials: Array.from({ length: 7 }, (_, index) => ({
        id: `note-${index + 1}`, title: `Note ${index + 1}`, content: "Client outreach draft", category: "email",
      })),
      errors: [],
    }),
  }]);
  await act(async () => root.render(<RouterProvider router={router} />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

function panel() {
  return host.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
}

function tab(name: string) {
  return host.querySelector<HTMLButtonElement>(`#marketing-tab-${name}`)!;
}

async function nextPage() {
  const next = Array.from(panel().querySelectorAll("nav button")).find((button) => button.textContent === "Next") as HTMLButtonElement;
  await act(async () => next.click());
}

it("places each uploader above its library and pages each tab independently", async () => {
  expect(panel().querySelector("h2")?.textContent).toBe("Upload images");
  expect(panel().querySelectorAll("article")).toHaveLength(8);
  await nextPage();
  expect(panel().querySelector("article h3")?.textContent).toBe("image 9");

  tab("images").focus();
  await act(async () => tab("images").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(document.activeElement).toBe(tab("videos"));
  expect(tab("videos").getAttribute("aria-selected")).toBe("true");
  expect(panel().querySelector("h2")?.textContent).toBe("Upload a video");
  expect(panel().querySelectorAll("article")).toHaveLength(6);
  await nextPage();
  expect(panel().querySelector("article h3")?.textContent).toBe("video 7");

  await act(async () => tab("notes").click());
  expect(panel().querySelectorAll("article")).toHaveLength(6);
  await nextPage();
  expect(panel().querySelector("article h3")?.textContent).toBe("Note 7");
  await act(async () => tab("images").click());
  expect(panel().querySelector("article h3")?.textContent).toBe("image 9");
});

it("opens notes in the inline editor and retains the edited text across tabs", async () => {
  await act(async () => tab("notes").click());
  const textarea = panel().querySelector("textarea")!;
  expect(textarea.value).toBe("");
  const edit = panel().querySelector<HTMLButtonElement>('button[aria-label="Edit Note 1"]')!;
  await act(async () => edit.click());
  expect(document.activeElement).toBe(textarea);
  expect(textarea.value).toBe("Client outreach draft");
  expect(textarea.form?.elements.namedItem("intent")).toHaveProperty("value", "update-text-material");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, "Pasted notes\nFollow up on Friday");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(panel().textContent).toContain("Unsaved changes");
  await act(async () => tab("videos").click());
  await act(async () => tab("notes").click());
  expect(panel().querySelector("textarea")?.value).toBe("Pasted notes\nFollow up on Friday");
});
