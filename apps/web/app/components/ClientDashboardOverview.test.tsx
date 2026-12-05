import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { ClientDashboardOverview } from "./ClientDashboardOverview";

function render(props: Partial<ComponentProps<typeof ClientDashboardOverview>> = {}) {
  const router = createMemoryRouter([{
    path: "/",
    element: createElement(ClientDashboardOverview, {
      customerName: "Alex Rivera",
      balance: { purchases: [], subscriptions: [] },
      canStartProjects: true,
      canViewProjects: true,
      canOpenProjects: true,
      metrics: [
        { label: "Active projects", value: 2, icon: "movie", to: "/dashboard/projects?view=active" },
        { label: "Total projects", value: 3, icon: "video_library", to: "/dashboard/projects" },
      ],
      projects: [{ id: "project-1", title: "Launch video", channelName: "Acme", status: "review", updatedAt: "2026-12-04T10:00:00.000Z" }],
      ...props,
    }),
  }]);
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("client dashboard overview", () => {
  it("links to the brief, filtered projects, recent work, and billing", () => {
    const html = render();

    expect(html).toContain("Welcome back, Alex");
    expect(html).toContain("Billing &amp; credits");
    expect(html).toContain("Recent projects");
    expect(html).toContain("Recent orders");
    expect(html).toContain("No package orders yet.");
    expect(html.indexOf('id="client-billing-title"')).toBeLessThan(html.indexOf('aria-label="Workspace activity"'));
    expect(html.indexOf('id="recent-orders-title"')).toBeGreaterThan(html.indexOf('id="recent-projects-title"'));
    expect(html).toContain("Launch video");
    expect(html).toContain("Ready for review");
    expect(html).toContain('href="/dashboard/projects#new-project"');
    expect(html).toContain('href="/dashboard/projects?view=active"');
    expect(html).toContain('href="/dashboard/projects/project-1"');
    expect(html).toContain('href="/dashboard/subscriptions"');
  });

  it("keeps project summaries visible with review and billing access disabled", () => {
    const html = render({ balance: null, canOpenProjects: false });

    expect(html).toContain("Launch video");
    expect(html).not.toContain('href="/dashboard/projects/project-1"');
    expect(html).not.toContain("Billing &amp; credits");
    expect(html).not.toContain("Recent orders");
    expect(html).not.toContain('href="/dashboard/subscriptions"');
  });

  it("gives new clients a way to start their first project without a paid balance", () => {
    const html = render({ projects: [], metrics: [], customerName: null });

    expect(html).toContain("No projects yet");
    expect(html).toContain('href="/dashboard/projects#new-project"');
    expect(html).toContain(">Welcome back</h2>");
  });
});
