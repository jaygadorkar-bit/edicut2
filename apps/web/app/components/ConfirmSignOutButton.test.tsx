// @vitest-environment happy-dom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
vi.mock("react-router", () => ({ useRouteLoaderData: () => ({ signOutCsrfToken: "signed-test-token" }) }));
import { ConfirmSignOutButton } from "./ConfirmSignOutButton";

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
});

describe("ConfirmSignOutButton", () => {
  it("keeps the sign-out action behind an accessible confirmation dialog", () => {
    const html = renderToStaticMarkup(
      <ConfirmSignOutButton buttonClassName="signout-trigger">
        <span aria-hidden="true">logout</span>
      </ConfirmSignOutButton>,
    );

    expect(html).toContain('type="button" class="signout-trigger"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('class="neo-signout-dialog"');
    expect(html).toContain('class="neo-signout-dialog__icon"');
    expect(html).toContain('class="neo-signout-dialog__glyph"');
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(html).toContain('fill="#111820"');
    expect(html).toContain('fill="#dce3e9"');
    expect(html).toContain("Already leaving?");
    expect(html).toContain("Your projects will be waiting whenever you’re ready to return.");
    expect(html).toContain('<form action="/signout" method="post">');
    expect(html).toContain('name="_csrf" value="signed-test-token"');
    expect(html).toContain(">No, stay here</button>");
    expect(html).toContain(">Yes, sign out</button>");
    expect(html).toContain('type="submit"');
  });

  it("opens from the trigger and closes from the cancel button", async () => {
    const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
    const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
    const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: showModal });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: close });

    try {
      await act(async () => root.render(
        <ConfirmSignOutButton>
          <span aria-hidden="true">logout</span>
        </ConfirmSignOutButton>,
      ));

      const trigger = host.querySelector<HTMLButtonElement>("[aria-haspopup='dialog']")!;
      const dialog = host.querySelector<HTMLDialogElement>("dialog")!;
      await act(async () => trigger.click());

      expect(showModal).toHaveBeenCalledOnce();
      expect(dialog.open).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      await act(async () => host.querySelector<HTMLButtonElement>(".neo-signout-dialog__cancel")!.click());
      expect(close).toHaveBeenCalledOnce();
      expect(dialog.open).toBe(false);
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
    } finally {
      if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
      else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
      if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
      else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
    }
  });
});
