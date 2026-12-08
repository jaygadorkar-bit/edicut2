import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData, useRevalidator } from "react-router";
import { CheckCheck } from "lucide-react";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { ProjectLibrary } from "../components/ProjectLibrary";
import { useOptionalWorkspaceNotifications } from "../components/WorkspaceNotifications";
import { sendReviewForm } from "../lib/review-upload-client";
import {
  isMissingReviewSchema,
  loadAssignedProjects,
  loadAssignedProjectSummary,
  loadReviewEditorOptions,
  loadReviewManagerOptions,
  loadReviewTeamSummaries,
  loadTrashedProjectCount,
  permanentlyDeleteAdminProject,
  requireReviewActor,
  restoreAdminProject,
  trashAdminProject,
} from "../lib/project-review.server";
import { getPositivePage } from "../lib/admin-data-requirements";
import {
  getAdminPendingProjectCount,
  markAdminProjectsViewed,
  markAllAdminProjectsViewed,
} from "../lib/admin-navigation-counts.server";
import { getWorkspaceNotificationFeed, setAdminWorkspaceEventsRead } from "../lib/notifications.server";
import { sendWorkspaceReceiptInvalidation } from "../lib/notification-realtime.server";
import { eventBelongsToProject } from "../lib/notifications";
import { parseProjectPageSize, type ReviewEditorOption } from "../lib/project-review";
import { isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { isWorkspaceRecordId } from "../lib/workspace";
import { loadActivePurchasesByOwners, loadAssignedSubscriptionsByProjects } from "../lib/client-workspace.server";
import { loadProjectSourceUploadDetails } from "../lib/project-source-uploads.server";
export const meta: MetaFunction = () => [
  { title: "Projects & assignments | EdiCut" },
  { name: "robots", content: "noindex,nofollow" },
];
export function headers() {
  return { "Cache-Control": "no-store" };
}
export async function loader(args: LoaderFunctionArgs) {
  const { db, actor } = await requireReviewActor(args, true),
    url = new URL(args.request.url),
    query = (url.searchParams.get("q") || "").trim().slice(0, 120),
    view = url.searchParams.get("view") || "all",
    pageSize = parseProjectPageSize(url.searchParams.get("perPage"), 10);
  let [queue, summary, trashed] = await Promise.all([
      loadAssignedProjects(
        db,
        actor,
        query,
        view,
        getPositivePage(url.searchParams.get("page")),
        true,
        pageSize,
      ),
      loadAssignedProjectSummary(db, actor),
      loadTrashedProjectCount(db, actor),
    ]),
    ready = true,
    editors: ReviewEditorOption[] = [],
    managers: ReviewEditorOption[] = [],
    teams: Awaited<ReturnType<typeof loadReviewTeamSummaries>> = {},
    uploadDetails: Awaited<ReturnType<typeof loadProjectSourceUploadDetails>> = { uploads: [], audits: [] },
    purchasesByOwner: Awaited<ReturnType<typeof loadActivePurchasesByOwners>> = {},
    assignedSubscriptions: Awaited<ReturnType<typeof loadAssignedSubscriptionsByProjects>> = {};
  try {
    const projectIds = queue.projects.map((project) => project.id);
    const ownerIds = queue.projects.map((project) => project.ownerId);
    await markAdminProjectsViewed(db, actor.id, projectIds);
    [editors, managers, teams, uploadDetails, purchasesByOwner, assignedSubscriptions] = await Promise.all([
      loadReviewEditorOptions(db),
      loadReviewManagerOptions(db),
      loadReviewTeamSummaries(db, actor, projectIds),
      loadProjectSourceUploadDetails(db, projectIds),
      loadActivePurchasesByOwners(db, ownerIds),
      loadAssignedSubscriptionsByProjects(db, projectIds),
    ]);
  } catch (error) {
    if (!isMissingReviewSchema(error)) throw error;
    ready = false;
    if (view === "unassigned")
      queue = await loadAssignedProjects(db, actor, query, "all", 1, true, pageSize);
  }
  const pendingProjectCount = await getAdminPendingProjectCount(db, actor.id);
  const projectCounts = {
    all: ready ? summary.total : summary.total || queue.count,
    active: summary.active,
    reviews: summary.reviews,
    delivered: summary.delivered,
    unassigned: summary.unassigned,
    trashed,
  };
  return { ...queue, projectCounts, actor, editors, managers, teams, sourceUploads: uploadDetails.uploads, sourceUploadAudits: uploadDetails.audits, purchasesByOwner, assignedSubscriptions, pendingProjectCount, ready };
}

export async function action(args: ActionFunctionArgs) {
  if (!isSameSiteMutation(args.request)) {
    return Response.json({ error: "Send changes from this site." }, { status: 403 });
  }
  const { db, actor } = await requireReviewActor(args, true);
  const form = await readMutationForm(args.request, 32 * 1024);
  if (!form) {
    return Response.json({ error: "Invalid form request." }, { status: 400 });
  }
  const intent = String(form.get("intent") ?? "");
  const viewer = {
    id: actor.id,
    admin: true,
    role: "admin",
    features: [] as never[],
  };
  if (intent === "mark-project-read") {
    const projectId = String(form.get("projectId") ?? "").trim();
    if (!isWorkspaceRecordId(projectId)) {
      return Response.json({ error: "Invalid project ID." }, { status: 400 });
    }
    await markAdminProjectsViewed(db, actor.id, [projectId]);
    const feed = await getWorkspaceNotificationFeed(db, viewer);
    const matchingIds = feed.events
      .filter((event) => !event.readAt && eventBelongsToProject(event, projectId))
      .map((event) => event.id);
    if (matchingIds.length) {
      await setAdminWorkspaceEventsRead(db, actor.id, matchingIds, true);
    }
    await sendWorkspaceReceiptInvalidation(args.context, viewer);
    return Response.json({ ok: true, pendingProjectCount: await getAdminPendingProjectCount(db, actor.id) });
  }
  if (intent === "mark-all-read") {
    await markAllAdminProjectsViewed(db, actor.id);
    const feed = await getWorkspaceNotificationFeed(db, viewer);
    const unreadIds = feed.events.filter((event) => !event.readAt).map((event) => event.id);
    if (unreadIds.length) {
      await setAdminWorkspaceEventsRead(db, actor.id, unreadIds, true);
    }
    await sendWorkspaceReceiptInvalidation(args.context, viewer);
    return Response.json({ ok: true, pendingProjectCount: await getAdminPendingProjectCount(db, actor.id) });
  }
  if (
    intent === "trash-project" ||
    intent === "restore-project" ||
    intent === "permanently-delete-project"
  ) {
    const projectId = String(form.get("projectId") ?? "").trim();
    const expectedUpdatedAt = form.get("expectedUpdatedAt")
      ? String(form.get("expectedUpdatedAt"))
      : null;
    const result =
      intent === "trash-project"
        ? await trashAdminProject(db, actor, projectId, expectedUpdatedAt)
        : intent === "restore-project"
          ? await restoreAdminProject(db, actor, projectId, expectedUpdatedAt)
          : await permanentlyDeleteAdminProject(db, actor, projectId, expectedUpdatedAt);
    if (result.error) {
      return Response.json({ error: result.error }, { status: 400 });
    }
    return Response.json({ success: result.success ?? "Updated." });
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}

function AdminMarkAllReadButton({
  pendingProjectCount,
  onMarked,
}: {
  pendingProjectCount: number;
  onMarked: () => Promise<void> | void;
}) {
  const notifications = useOptionalWorkspaceNotifications();
  const [busy, setBusy] = useState(false);
  const [markedAll, setMarkedAll] = useState(false);
  const unreadEvents = (notifications?.feed?.events ?? []).filter(
    (event) => !notifications?.reads[event.id] && !notifications?.dismissed[event.id],
  );
  const totalUnread = unreadEvents.length + (unreadEvents.length ? 0 : pendingProjectCount);
  const allRead = !busy && (markedAll || (Boolean(notifications?.feed) && unreadEvents.length === 0 && pendingProjectCount === 0));

  async function handleClick() {
    setBusy(true);
    try {
      if (unreadEvents.length) notifications?.mark(unreadEvents, true);
      setMarkedAll(true);
      const form = new FormData();
      form.set("intent", "mark-all-read");
      await fetch("/site/node-logmin/projects", {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      window.dispatchEvent(new Event("edicut:admin-counts-refresh"));
      await onMarked();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`review-button admin-mark-all-read${allRead ? " is-read" : ""}`}
      disabled={allRead || busy}
      onClick={() => void handleClick()}
    >
      <CheckCheck size={15} aria-hidden="true" />
      {busy ? "Marking read…" : allRead ? "All caught up" : `Mark as read${totalUnread > 0 ? ` (${totalUnread})` : ""}`}
    </button>
  );
}
export default function AdminProjectsQueue() {
  const data = useLoaderData<typeof loader>(),
    revalidator = useRevalidator();
  return (
    <AdminPanelShell
      title="Projects"
      activeTab="projects"
      pendingProjectCount={data.pendingProjectCount}
      account={{ name: data.actor.name, detail: "Administrator" }}
      headerActions={
        <Link className="review-button" to="/site/node-logmin/video-storage">
          Video storage
        </Link>
      }
    >
      <section id="your-projects" className="admin-mobile-route admin-mobile-route--projects project-review">
        <header className="review-project-heading">
          <div>
            <h1>Keep every project moving.</h1>
            <p>Assign an editor, review progress, and follow the next cut.</p>
          </div>
          <div className="review-project-heading__actions">
            <AdminMarkAllReadButton
              pendingProjectCount={data.pendingProjectCount}
              onMarked={async () => {
                await revalidator.revalidate();
              }}
            />
            <Link className="review-button" to="/site/node-logmin?tab=projects">
              Billing & status
            </Link>
          </div>
        </header>
        {!data.ready ? (
          <div className="review-notice" role="status">
            Editor assignments and video uploads are being set up. Project
            briefs and shared file links are available now.
          </div>
        ) : null}
        <ProjectLibrary
          projects={data.projects}
          total={data.count}
          projectCounts={data.projectCounts}
          page={data.page}
          pageCount={data.pageCount}
          pageSize={data.pageSize}
          showPageSizeSelector
          showMarkRead
          staff
          manager
          basePath="/site/node-logmin/projects"
          editors={data.editors}
          managers={data.managers}
          canAssignManager
          teams={data.teams}
          sourceUploads={data.sourceUploads}
          sourceUploadAudits={data.sourceUploadAudits}
          purchasesByOwner={data.purchasesByOwner}
          assignedSubscriptions={data.assignedSubscriptions}
          assignmentReady={data.ready}
          onMarkProjectRead={async (id) => {
            const form = new FormData();
            form.set("intent", "mark-project-read");
            form.set("projectId", id);
            await fetch("/site/node-logmin/projects", {
              method: "POST",
              credentials: "same-origin",
              body: form,
            });
            window.dispatchEvent(new Event("edicut:admin-counts-refresh"));
            await revalidator.revalidate();
          }}
          onAssign={async (id, form) => {
            const result = await sendReviewForm(
              `/api/project-reviews/${id}?scope=admin`,
              form,
            );
            if (!result.error) await revalidator.revalidate();
            return result;
          }}
          onAssignPackage={async (id, form) => {
            const result = await sendReviewForm(
              `/api/project-reviews/${id}?scope=admin`,
              form,
            );
            if (!result.error) await revalidator.revalidate();
            return result;
          }}
          onTrashProject={async (id, expectedUpdatedAt) => {
            const form = new FormData();
            form.set("intent", "trash-project");
            form.set("projectId", id);
            if (expectedUpdatedAt) form.set("expectedUpdatedAt", expectedUpdatedAt);
            const result = await sendReviewForm("/site/node-logmin/projects", form);
            if (!result.error) {
              window.dispatchEvent(new Event("edicut:admin-counts-refresh"));
              await revalidator.revalidate();
            }
            return result;
          }}
          onRestoreProject={async (id, expectedUpdatedAt) => {
            const form = new FormData();
            form.set("intent", "restore-project");
            form.set("projectId", id);
            if (expectedUpdatedAt) form.set("expectedUpdatedAt", expectedUpdatedAt);
            const result = await sendReviewForm("/site/node-logmin/projects", form);
            if (!result.error) {
              window.dispatchEvent(new Event("edicut:admin-counts-refresh"));
              await revalidator.revalidate();
            }
            return result;
          }}
          onPermanentlyDeleteProject={async (id, expectedUpdatedAt) => {
            const form = new FormData();
            form.set("intent", "permanently-delete-project");
            form.set("projectId", id);
            if (expectedUpdatedAt) form.set("expectedUpdatedAt", expectedUpdatedAt);
            const result = await sendReviewForm("/site/node-logmin/projects", form);
            if (!result.error) {
              window.dispatchEvent(new Event("edicut:admin-counts-refresh"));
              await revalidator.revalidate();
            }
            return result;
          }}
        />
      </section>
    </AdminPanelShell>
  );
}
