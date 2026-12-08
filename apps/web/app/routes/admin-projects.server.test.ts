import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireReviewActor: vi.fn(),
  loadAssignedProjects: vi.fn(),
  loadAssignedProjectSummary: vi.fn(),
  loadReviewEditorOptions: vi.fn(),
  loadReviewManagerOptions: vi.fn(),
  loadReviewTeamSummaries: vi.fn(),
  loadTrashedProjectCount: vi.fn(async () => 0),
  loadProjectSourceUploadDetails: vi.fn(),
  loadActivePurchasesByOwners: vi.fn(),
  loadAssignedSubscriptionsByProjects: vi.fn(),
  getAdminPendingProjectCount: vi.fn(),
  markAdminProjectsViewed: vi.fn(),
  markAllAdminProjectsViewed: vi.fn(),
  getWorkspaceNotificationFeed: vi.fn(),
  setAdminWorkspaceEventsRead: vi.fn(),
  sendWorkspaceReceiptInvalidation: vi.fn(),
}));

vi.mock("../lib/project-review.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/project-review.server")>()),
  requireReviewActor: mocks.requireReviewActor,
  loadAssignedProjects: mocks.loadAssignedProjects,
  loadAssignedProjectSummary: mocks.loadAssignedProjectSummary,
  loadReviewEditorOptions: mocks.loadReviewEditorOptions,
  loadReviewManagerOptions: mocks.loadReviewManagerOptions,
  loadReviewTeamSummaries: mocks.loadReviewTeamSummaries,
  loadTrashedProjectCount: mocks.loadTrashedProjectCount,
}));
vi.mock("../lib/project-source-uploads.server", () => ({
  loadProjectSourceUploadDetails: mocks.loadProjectSourceUploadDetails,
}));
vi.mock("../lib/client-workspace.server", () => ({
  loadActivePurchasesByOwners: mocks.loadActivePurchasesByOwners,
  loadAssignedSubscriptionsByProjects: mocks.loadAssignedSubscriptionsByProjects,
}));
vi.mock("../lib/admin-navigation-counts.server", () => ({
  getAdminPendingProjectCount: mocks.getAdminPendingProjectCount,
  markAdminProjectsViewed: mocks.markAdminProjectsViewed,
  markAllAdminProjectsViewed: mocks.markAllAdminProjectsViewed,
}));
vi.mock("../lib/notifications.server", () => ({
  getWorkspaceNotificationFeed: mocks.getWorkspaceNotificationFeed,
  setAdminWorkspaceEventsRead: mocks.setAdminWorkspaceEventsRead,
}));
vi.mock("../lib/notification-realtime.server", () => ({
  sendWorkspaceReceiptInvalidation: mocks.sendWorkspaceReceiptInvalidation,
}));

import { action, loader } from "./admin-projects";

const projectId = "11111111-1111-4111-8111-111111111111";
const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireReviewActor.mockResolvedValue({
    db: {},
    actor: { id: adminId, key: `admin:${adminId}`, name: "Admin", role: "admin", admin: true },
  });
  mocks.loadAssignedProjects.mockResolvedValue({
    projects: [],
    count: 0,
    page: 1,
    pageCount: 1,
    pageSize: 10,
  });
  mocks.loadAssignedProjectSummary.mockResolvedValue({
    total: 14,
    active: 11,
    reviews: 4,
    delivered: 3,
    unassigned: 2,
  });
  mocks.loadReviewEditorOptions.mockResolvedValue([]);
  mocks.loadReviewManagerOptions.mockResolvedValue([]);
  mocks.loadReviewTeamSummaries.mockResolvedValue({});
  mocks.loadTrashedProjectCount.mockResolvedValue(0);
  mocks.loadProjectSourceUploadDetails.mockResolvedValue({ uploads: [], audits: [] });
  mocks.loadActivePurchasesByOwners.mockResolvedValue({});
  mocks.loadAssignedSubscriptionsByProjects.mockResolvedValue({});
  mocks.getAdminPendingProjectCount.mockResolvedValue(0);
  mocks.getWorkspaceNotificationFeed.mockResolvedValue({
    identity: `admin:${adminId}`,
    events: [
      {
        id: `project:${projectId}:2026-12-05T10:00:00.000Z:Neweditingrequest`,
        kind: "project",
        title: "New editing request",
        detail: "Project 1",
        to: `/site/node-logmin/projects/${projectId}`,
        occurredAt: "2026-12-05T10:00:00.000Z",
        readAt: null,
      },
      {
        id: "payment:22222222-2222-4222-8222-222222222222:2026-12-05T11:00:00.000Z:Paymentconfirmed",
        kind: "payment",
        title: "Payment confirmed",
        detail: "Essential",
        to: "/site/node-logmin/orders",
        occurredAt: "2026-12-05T11:00:00.000Z",
        readAt: null,
      },
    ],
    generatedAt: "2026-12-05T12:00:00.000Z",
    partial: false,
  });
});

describe("admin projects pagination & mark-as-read receipts", () => {
  it.each(["all", "unassigned", "active", "reviews", "delivered"])(
    "passes server-side pagination parameters and global counts for %s view",
    async (view) => {
      const request = new Request(
        `http://localhost:3002/site/node-logmin/projects?view=${view}&page=2&perPage=5`,
      );
      const data = await loader({ request, params: {}, context: {} } as Parameters<typeof loader>[0]);

      expect(mocks.loadAssignedProjects).toHaveBeenCalledWith(
        {},
        expect.objectContaining({ id: adminId }),
        "",
        view,
        2,
        true,
        5,
      );
      expect(data.projectCounts).toEqual({
        all: 14,
        active: 11,
        reviews: 4,
        delivered: 3,
        unassigned: 2,
        trashed: 0,
      });
    },
  );

  it("marks both nav queue receipts and workspace notifications read on mark-project-read and mark-all-read", async () => {
    const projectForm = new FormData();
    projectForm.set("intent", "mark-project-read");
    projectForm.set("projectId", projectId);
    const projectResponse = await action({
      request: new Request("http://localhost:3002/site/node-logmin/projects", {
        method: "POST",
        headers: { Origin: "http://localhost:3002" },
        body: projectForm,
      }),
      params: {},
      context: {},
    } as Parameters<typeof action>[0]);

    expect(projectResponse.status).toBe(200);
    expect(mocks.markAdminProjectsViewed).toHaveBeenCalledWith({}, adminId, [projectId]);
    expect(mocks.setAdminWorkspaceEventsRead).toHaveBeenCalledWith(
      {},
      adminId,
      [`project:${projectId}:2026-12-05T10:00:00.000Z:Neweditingrequest`],
      true,
    );
    expect(mocks.sendWorkspaceReceiptInvalidation).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    mocks.requireReviewActor.mockResolvedValue({
      db: {},
      actor: { id: adminId, key: `admin:${adminId}`, name: "Admin", role: "admin", admin: true },
    });
    mocks.getWorkspaceNotificationFeed.mockResolvedValue({
      identity: `admin:${adminId}`,
      events: [
        {
          id: `project:${projectId}:2026-12-05T10:00:00.000Z:Neweditingrequest`,
          kind: "project",
          title: "New editing request",
          detail: "Project 1",
          to: `/site/node-logmin/projects/${projectId}`,
          occurredAt: "2026-12-05T10:00:00.000Z",
          readAt: null,
        },
        {
          id: "payment:22222222-2222-4222-8222-222222222222:2026-12-05T11:00:00.000Z:Paymentconfirmed",
          kind: "payment",
          title: "Payment confirmed",
          detail: "Essential",
          to: "/site/node-logmin/orders",
          occurredAt: "2026-12-05T11:00:00.000Z",
          readAt: null,
        },
      ],
      generatedAt: "2026-12-05T12:00:00.000Z",
      partial: false,
    });
    mocks.getAdminPendingProjectCount.mockResolvedValue(0);

    const allForm = new FormData();
    allForm.set("intent", "mark-all-read");
    const allResponse = await action({
      request: new Request("http://localhost:3002/site/node-logmin/projects", {
        method: "POST",
        headers: { Origin: "http://localhost:3002" },
        body: allForm,
      }),
      params: {},
      context: {},
    } as Parameters<typeof action>[0]);

    expect(allResponse.status).toBe(200);
    expect(mocks.markAllAdminProjectsViewed).toHaveBeenCalledWith({}, adminId);
    expect(mocks.setAdminWorkspaceEventsRead).toHaveBeenCalledWith(
      {},
      adminId,
      [
        `project:${projectId}:2026-12-05T10:00:00.000Z:Neweditingrequest`,
        "payment:22222222-2222-4222-8222-222222222222:2026-12-05T11:00:00.000Z:Paymentconfirmed",
      ],
      true,
    );
    expect(mocks.sendWorkspaceReceiptInvalidation).toHaveBeenCalledOnce();
  });
});
