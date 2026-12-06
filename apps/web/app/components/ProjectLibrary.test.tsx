import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { ProjectLibrary } from "./ProjectLibrary";

const project = {
  id: "11111111-1111-4111-8111-111111111111",
  ownerId: "owner-1",
  title: "Launch cut",
  channelName: "EdiCut Studio",
  status: "editing",
  deadline: null,
  notes: "Internal brief notes",
  updatedAt: new Date("2026-10-16T10:00:00Z"),
};

function render(reviewsEnabled: boolean) {
  const router = createMemoryRouter([{
    path: "/",
    element: createElement(ProjectLibrary, {
      projects: [project], total: 1, staff: true, manager: true, reviewsEnabled,
      editors: [{ id: "editor-1", name: "Alex Editor", role: "editor" }],
      onAssign: async () => ({ success: "Saved" }),
    }),
  }]);
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("ProjectLibrary feature access", () => {
  it("hides review and assignment routes when Reviews is disabled", () => {
    const html = render(false);
    expect(html).toContain("Launch cut");
    expect(html).toContain("Project details unavailable");
    expect(html).not.toContain("/dashboard/projects/11111111-1111-4111-8111-111111111111");
    expect(html).not.toContain("Ready for review");
    expect(html).not.toContain("Needs editor");
    expect(html).not.toContain("Internal brief notes");
    expect(html).not.toContain("Assign editor");
  });

  it("displays global project filter counts even when the current filtered view is empty", () => {
    const router = createMemoryRouter([{
      path: "/site/node-logmin/projects",
      element: createElement(ProjectLibrary, {
        projects: [],
        total: 0,
        projectCounts: { all: 4, active: 3, reviews: 1, delivered: 1, unassigned: 0 },
        staff: true,
        manager: true,
        reviewsEnabled: true,
        basePath: "/site/node-logmin/projects",
      }),
    }], { initialEntries: ["/site/node-logmin/projects?page=1&view=unassigned"] });
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("All projects (4)");
    expect(html).toContain("Needs editor (0)");
    expect(html).toContain("In progress (3)");
    expect(html).toContain("Ready for review (1)");
    expect(html).toContain("Delivered (1)");
    expect(html).toContain('href="/site/node-logmin/projects"');
    expect(html).toContain("0 projects in this view");
  });

  it("renders server-side pagination links, per-page selector, and card Mark as read control", () => {
    const router = createMemoryRouter([{
      path: "/site/node-logmin/projects",
      element: createElement(ProjectLibrary, {
        projects: [project],
        total: 25,
        page: 2,
        pageCount: 3,
        pageSize: 10,
        showPageSizeSelector: true,
        showMarkRead: true,
        projectCounts: { all: 40, active: 25, reviews: 25, delivered: 15, unassigned: 2 },
        staff: true,
        manager: true,
        reviewsEnabled: true,
        basePath: "/site/node-logmin/projects",
      }),
    }], { initialEntries: ["/site/node-logmin/projects?page=2&view=reviews&perPage=10"] });
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Showing 11–20 of 25 projects");
    expect(html).toContain('id="project-library-per-page"');
    expect(html).toContain('href="/site/node-logmin/projects?page=1&amp;view=reviews&amp;perPage=10#your-projects"');
    expect(html).toContain('href="/site/node-logmin/projects?page=3&amp;view=reviews&amp;perPage=10#your-projects"');
    expect(html).toContain("Mark as read");
  });
});
