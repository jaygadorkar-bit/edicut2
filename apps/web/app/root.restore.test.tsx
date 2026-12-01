// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";
import { SiteHeader } from "./components/site/Marketing";
import AppRoot from "./root";

vi.mock("./components/site/SmoothScroll.js", () => ({ SmoothScroll: () => null }));

it("refreshes the header session when browser Back restores a document", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let signedIn = false;
  const readSession = vi.fn(() => ({ appUrl: "https://edicut.test", isSignedIn: signedIn }));
  const router = createMemoryRouter([{
    id: "root",
    loader: readSession,
    Component: AppRoot,
    HydrateFallback: () => null,
    children: [{ index: true, Component: SiteHeader }, { path: "pricing", Component: SiteHeader }],
  }]);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const dashboardLink = () => host.querySelector('header a[href="/dashboard"]');
  const signInLink = () => host.querySelector('header a[href^="/signin"]');
  const pageShow = (persisted: boolean) => {
    const event = new Event("pageshow");
    Object.defineProperty(event, "persisted", { value: persisted });
    window.dispatchEvent(event);
  };

  try {
    await act(async () => root.render(<RouterProvider router={router} />));
    expect(signInLink()?.textContent).toContain("Sign in");
    signedIn = true;
    await act(async () => pageShow(false));
    expect(readSession).toHaveBeenCalledOnce();

    await act(async () => pageShow(true));
    expect(dashboardLink()?.textContent).toContain("Dashboard");
    expect(signInLink()).toBeNull();
    await act(async () => router.navigate("/pricing"));
    await act(async () => router.navigate(-1));
    expect(dashboardLink()?.textContent).toContain("Dashboard");

    signedIn = false;
    await act(async () => pageShow(true));
    expect(signInLink()?.textContent).toContain("Sign in");
    expect(dashboardLink()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
    vi.unstubAllGlobals();
  }
});
