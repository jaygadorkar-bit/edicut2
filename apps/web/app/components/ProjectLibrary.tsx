import { Form, Link, useNavigate, useSearchParams } from "react-router";
import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clapperboard,
  FileText,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  PROJECT_PAGE_SIZE_OPTIONS,
  projectBriefSections,
  projectStatusLabel,
  type ReviewProject,
  type ReviewTeamMember,
  type ReviewEditorOption,
  type ReviewResult,
} from "../lib/project-review";
import { eventBelongsToProject } from "../lib/notifications";
import { useOptionalWorkspaceNotifications } from "./WorkspaceNotifications";
import { FormSelect } from "./FormSelect";
import { ProjectAssignment } from "./ProjectAssignment";
import { AdminProjectPackageAssignment, formatAssignedPackageLabel } from "./AdminProjectPackageAssignment";
import { ProjectUploadAuditPanel } from "./ProjectUploadAuditPanel";
import type { ClientPurchase } from "../lib/client-workspace.server";
import type {
  ProjectFileUploadAuditRecord,
  ProjectSourceUploadRecord,
} from "../lib/project-source-uploads";
import "../styles/project-review.css";

export function ProjectLibrary({
  projects,
  total,
  projectCounts,
  page = 1,
  pageCount = 1,
  pageSize = 25,
  showPageSizeSelector = false,
  showMarkRead = false,
  staff = false,
  manager = false,
  reviewsEnabled = true,
  basePath = "/dashboard/projects",
  teams = {},
  editors = [],
  managers = [],
  canAssignManager = false,
  sourceUploads = [],
  sourceUploadAudits = [],
  purchasesByOwner = {},
  assignedSubscriptions = {},
  assignmentReady = false,
  onAssign,
  onAssignPackage,
  onMarkProjectRead,
  onTrashProject,
  onRestoreProject,
  onPermanentlyDeleteProject,
}: {
  projects: ReviewProject[];
  total: number;
  projectCounts?: { all: number; active: number; reviews: number; delivered: number; unassigned?: number; trashed?: number };
  page?: number;
  pageCount?: number;
  pageSize?: number;
  showPageSizeSelector?: boolean;
  showMarkRead?: boolean;
  staff?: boolean;
  manager?: boolean;
  reviewsEnabled?: boolean;
  basePath?: string;
  teams?: Record<string, { members: ReviewTeamMember[]; revision: number }>;
  editors?: ReviewEditorOption[];
  managers?: ReviewEditorOption[];
  canAssignManager?: boolean;
  sourceUploads?: ProjectSourceUploadRecord[];
  sourceUploadAudits?: ProjectFileUploadAuditRecord[];
  purchasesByOwner?: Record<string, ClientPurchase[]>;
  assignedSubscriptions?: Record<string, string>;
  assignmentReady?: boolean;
  onAssign?: (projectId: string, form: FormData) => Promise<ReviewResult>;
  onAssignPackage?: (projectId: string, form: FormData) => Promise<ReviewResult>;
  onMarkProjectRead?: (projectId: string) => Promise<ReviewResult | void> | void;
  onTrashProject?: (projectId: string, expectedUpdatedAt?: string | null) => Promise<ReviewResult>;
  onRestoreProject?: (projectId: string, expectedUpdatedAt?: string | null) => Promise<ReviewResult>;
  onPermanentlyDeleteProject?: (projectId: string, expectedUpdatedAt?: string | null) => Promise<ReviewResult>;
}) {
  const notifications = useOptionalWorkspaceNotifications();
  const navigate = useNavigate();
  const [markingProjectIds, setMarkingProjectIds] = useState<Record<string, boolean>>({});
  const [markedProjectIds, setMarkedProjectIds] = useState<Record<string, boolean>>({});
  const [pendingTrashAction, setPendingTrashAction] = useState<{ projectId: string; kind: "trash" | "permanent" } | null>(null);
  const [busyTrashProjectId, setBusyTrashProjectId] = useState<string | null>(null);
  const [trashActionError, setTrashActionError] = useState<{ projectId: string; message: string } | null>(null);
  const uploadsByProject = new Map<string, ProjectSourceUploadRecord[]>();
  for (const upload of sourceUploads) {
    if (!upload.projectId) continue;
    const list = uploadsByProject.get(upload.projectId);
    if (list) list.push(upload);
    else uploadsByProject.set(upload.projectId, [upload]);
  }
  const auditsByProject = new Map<string, ProjectFileUploadAuditRecord[]>();
  for (const audit of sourceUploadAudits) {
    if (!audit.projectId) continue;
    const list = auditsByProject.get(audit.projectId);
    if (list) list.push(audit);
    else auditsByProject.set(audit.projectId, [audit]);
  }
  const [params] = useSearchParams();
  const adminQueue = Boolean(staff && manager);
  const trashEnabled = Boolean(
    adminQueue && (onTrashProject || onRestoreProject || onPermanentlyDeleteProject || projectCounts?.trashed !== undefined),
  );
  const requestedView = params.get("view") || "all";
  const view = [
    "all",
    "active",
    ...(reviewsEnabled ? ["reviews"] : []),
    "delivered",
    ...(manager && reviewsEnabled ? ["unassigned"] : []),
    ...(trashEnabled ? ["trash"] : []),
  ].includes(requestedView)
    ? requestedView
    : "all";
  function toPage(next: number, selectedView = view, selectedPerPage?: number) {
    const query = new URLSearchParams(params);
    query.set("page", String(next));
    if (selectedView === "all") query.delete("view");
    else query.set("view", selectedView);
    if (selectedPerPage !== undefined) query.set("perPage", String(selectedPerPage));
    return `${basePath}?${query}#your-projects`;
  }
  const visiblePageNumbers = (() => {
    const pages = new Set<number>([1, pageCount]);
    for (let index = page - 1; index <= page + 1; index++) {
      if (index >= 1 && index <= pageCount) pages.add(index);
    }
    const sorted = [...pages].sort((a, b) => a - b);
    const items: Array<number | "ellipsis"> = [];
    for (let index = 0; index < sorted.length; index++) {
      const value = sorted[index]!;
      if (index > 0 && value - sorted[index - 1]! > 1) items.push("ellipsis");
      items.push(value);
    }
    return items;
  })();
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(page * pageSize, total);
  const stages = ["Brief", "Editing", "Review", "Delivered"];
  async function runTrashAction(
    projectId: string,
    expectedUpdatedAt: string | Date,
    handler?: (id: string, expectedUpdatedAt?: string | null) => Promise<ReviewResult>,
  ) {
    if (!handler) return;
    setBusyTrashProjectId(projectId);
    setTrashActionError(null);
    const serializedUpdatedAt = expectedUpdatedAt instanceof Date ? expectedUpdatedAt.toISOString() : String(expectedUpdatedAt);
    try {
      const result = await handler(projectId, serializedUpdatedAt);
      if (result.error) {
        setTrashActionError({ projectId, message: result.error });
      } else {
        setPendingTrashAction((current) => (current?.projectId === projectId ? null : current));
      }
    } finally {
      setBusyTrashProjectId(null);
    }
  }
  return (
    <div className={adminQueue ? "project-library project-library--admin" : "project-library"}>
      <h2 id="your-projects-title" tabIndex={-1} className="sr-only">
        Projects
      </h2>
      <div className="project-library__toolbar">
        <nav aria-label="Project filters">
          {[
            ["all", `All projects (${projectCounts?.all ?? total})`],
            ...(manager && reviewsEnabled
              ? [["unassigned", projectCounts?.unassigned === undefined ? "Needs editor" : `Needs editor (${projectCounts.unassigned})`]]
              : []),
            ["active", `In progress (${projectCounts?.active ?? projects.filter(project => project.status !== "delivered").length})`],
            ...(reviewsEnabled ? [["reviews", `Ready for review (${projectCounts?.reviews ?? projects.filter(project => ["review", "client_review"].includes(project.status)).length})`]] : []),
            ["delivered", `Delivered (${projectCounts?.delivered ?? projects.filter(project => project.status === "delivered").length})`],
            ...(trashEnabled
              ? [["trash", projectCounts?.trashed === undefined ? "Trash" : `Trash (${projectCounts.trashed})`]]
              : []),
          ].map(([value, label]) => (
            <Link
              key={value}
              to={toPage(1, value)}
              aria-current={view === value ? "page" : undefined}
              className={view === value ? "is-active" : ""}
            >
              {label}
            </Link>
          ))}
        </nav>
        <Form method="get" role="search" className="project-library__search">
          <Search size={16} aria-hidden="true" />
          <label className="sr-only" htmlFor="project-search">
            Search projects
          </label>
          <input
            id="project-search"
            name="q"
            type="search"
            maxLength={120}
            defaultValue={params.get("q") ?? ""}
            key={params.get("q") ?? ""}
            placeholder="Search projects…"
            autoComplete="off"
          />
          {view !== "all" ? (
            <input type="hidden" name="view" value={view} />
          ) : null}
          {params.get("perPage") ? (
            <input type="hidden" name="perPage" value={params.get("perPage")!} />
          ) : null}
          <button type="submit" aria-label="Search projects">
            <ArrowRight size={15} />
          </button>
        </Form>
      </div>
      {projects.length ? (
        <div className="project-library__grid">
          {projects.map((project) => {
            const stage =
              project.status === "delivered"
                ? 3
                : ["review", "client_review", "revision"].includes(
                      project.status,
                    )
                  ? 2
                  : project.status === "editing"
                    ? 1
                    : 0;
            const review = ["review", "client_review"].includes(project.status);
            const objective = project.notes?.match(
              /Goal:\s*([\s\S]*?)(?:\n\n|$)/,
            )?.[1];
            const runtime = project.notes?.match(
              /Finished runtime:\s*([^\n]+)/,
            )?.[1];
            const projectUploads = uploadsByProject.get(project.id) ?? [];
            const projectAudits = auditsByProject.get(project.id) ?? [];
            return (
              <article
                key={project.id}
                className={`project-card ${review ? "project-card--review" : ""} ${adminQueue ? "project-card--admin" : ""}`}
              >
                {adminQueue ? (
                  <>
                  <header className="project-card__header--admin">
                    <div className="project-card__header-main">
                      <span
                        className={`project-card__icon project-card__icon--${project.status}`}
                      >
                        <Clapperboard
                          size={22}
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0">
                        <h3>
                          {reviewsEnabled && view !== "trash" ? <Link to={`${basePath}/${project.id}`}>{project.title}</Link> : project.title}
                        </h3>
                        <p className="project-card__creator">
                          {project.channelName}
                          {project.ownerEmail ? <span>{project.ownerEmail}</span> : null}
                          {project.packageSlug ? <span>{formatAssignedPackageLabel(project.packageSlug)}</span> : null}
                          {runtime ? <span>{runtime}</span> : null}
                          {project.deadline ? (
                            <span>
                              Due{" "}
                              {new Date(`${project.deadline}T00:00:00Z`).toLocaleDateString("en-GB", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                timeZone: "UTC",
                              })}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="project-card__header-actions">
                      {showMarkRead && view !== "trash" ? (() => {
                        const unreadEvents = notifications
                          ? (notifications.feed?.events ?? []).filter(
                              (event) =>
                                !notifications.reads[event.id] &&
                                !notifications.dismissed[event.id] &&
                                eventBelongsToProject(event, project.id),
                            )
                          : [];
                        const isRead = markedProjectIds[project.id] || (Boolean(notifications?.feed) && unreadEvents.length === 0);
                        const isBusy = Boolean(markingProjectIds[project.id]);
                        return (
                          <button
                            type="button"
                            className={`review-button project-card__mark-read${isRead ? " is-read" : ""}`}
                            disabled={isRead || isBusy}
                            onClick={async () => {
                              setMarkingProjectIds((current) => ({ ...current, [project.id]: true }));
                              try {
                                if (unreadEvents.length) notifications?.mark(unreadEvents, true);
                                setMarkedProjectIds((current) => ({ ...current, [project.id]: true }));
                                await onMarkProjectRead?.(project.id);
                              } finally {
                                setMarkingProjectIds((current) => {
                                  const next = { ...current };
                                  delete next[project.id];
                                  return next;
                                });
                              }
                            }}
                          >
                            <Check size={14} aria-hidden="true" />
                            {isBusy ? "Saving…" : isRead ? "Read" : "Mark as read"}
                          </button>
                        );
                      })() : null}
                      <span
                        className={`review-status review-status--${project.status}`}
                      >
                        {projectStatusLabel(project.status)}
                      </span>
                      {view === "trash" ? (
                        <>
                          {onRestoreProject ? (
                            <button
                              type="button"
                              className="review-button review-button--compact"
                              disabled={busyTrashProjectId === project.id}
                              onClick={() => runTrashAction(project.id, project.updatedAt, onRestoreProject)}
                            >
                              <RotateCcw size={14} aria-hidden="true" />
                              {busyTrashProjectId === project.id ? "Restoring…" : "Restore"}
                            </button>
                          ) : null}
                          {onPermanentlyDeleteProject ? (
                            <button
                              type="button"
                              className="review-button review-button--compact text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                              disabled={busyTrashProjectId === project.id}
                              onClick={() => {
                                setTrashActionError(null);
                                setPendingTrashAction({ projectId: project.id, kind: "permanent" });
                              }}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              Delete permanently
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {reviewsEnabled ? (
                            <Link
                              to={`${basePath}/${project.id}`}
                              className={`review-button ${review ? "review-button--primary" : ""}`}
                            >
                              {review ? "Review cut" : "View project"}
                              <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="review-button" aria-label="Project details unavailable">
                              Project details unavailable
                            </span>
                          )}
                          {onTrashProject ? (
                            <button
                              type="button"
                              className="review-button review-button--compact review-button--quiet hover:bg-rose-50 hover:text-rose-700"
                              disabled={busyTrashProjectId === project.id}
                              onClick={() => {
                                setTrashActionError(null);
                                setPendingTrashAction({ projectId: project.id, kind: "trash" });
                              }}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              Delete
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </header>
                  {adminQueue && pendingTrashAction?.projectId === project.id ? (
                    <div
                      role="alertdialog"
                      aria-label={pendingTrashAction.kind === "permanent" ? "Confirm permanent deletion" : "Confirm move to Trash"}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-950"
                    >
                      <span>
                        {pendingTrashAction.kind === "permanent"
                          ? `Permanently delete “${project.title}”? This removes the project, review history, and messages forever.`
                          : `Move “${project.title}” to Trash? You can restore it or permanently delete it later.`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="review-button review-button--compact"
                          disabled={busyTrashProjectId === project.id}
                          onClick={() => setPendingTrashAction(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="review-button review-button--compact bg-rose-600 border-rose-600 text-white hover:bg-rose-700 hover:text-white"
                          disabled={busyTrashProjectId === project.id}
                          onClick={() =>
                            runTrashAction(
                              project.id,
                              project.updatedAt,
                              pendingTrashAction.kind === "permanent" ? onPermanentlyDeleteProject : onTrashProject,
                            )
                          }
                        >
                          {busyTrashProjectId === project.id
                            ? pendingTrashAction.kind === "permanent"
                              ? "Deleting…"
                              : "Moving…"
                            : pendingTrashAction.kind === "permanent"
                              ? "Delete permanently"
                              : "Move to Trash"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {adminQueue && trashActionError?.projectId === project.id ? (
                    <p role="alert" className="mt-2 text-sm font-medium text-rose-700">
                      {trashActionError.message}
                    </p>
                  ) : null}
                  </>
                ) : (
                  <>
                    <header>
                      <span
                        className={`project-card__icon project-card__icon--${project.status}`}
                      >
                        <Clapperboard
                          size={24}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </span>
                      <span
                        className={`review-status review-status--${project.status}`}
                      >
                        {projectStatusLabel(project.status)}
                      </span>
                    </header>
                    <h3>
                      {reviewsEnabled ? <Link to={`${basePath}/${project.id}`}>{project.title}</Link> : project.title}
                    </h3>
                    <p className="project-card__creator">
                      {project.channelName}
                      {project.packageSlug ? <span>{formatAssignedPackageLabel(project.packageSlug)}</span> : null}
                      {runtime ? <span>{runtime}</span> : null}
                      {!staff && project.billingStatus && project.billingStatus !== "paid" ? (
                        <span>Payment pending · Manager assigned after payment</span>
                      ) : null}
                    </p>
                  </>
                )}
                <p className="project-card__description">
                  {review
                    ? reviewsEnabled
                      ? "Your latest cut is ready. Watch it and leave feedback at the moments that matter."
                      : "This cut is ready for review. Ask an administrator to enable Reviews to open it."
                    : objective ||
                      (stage === 0
                        ? "Your brief is with the team. We’ll confirm the next steps after reviewing your files."
                        : stage === 1
                          ? "Your editor is bringing the brief to life. Review versions and feedback in the project workspace."
                          : stage === 3
                            ? "The final cut is approved. Your versions and feedback are saved in the project workspace."
                            : "Your feedback is with the editor. Follow the next version from the project workspace.")}
                </p>
                <ol
                  className="project-card__progress"
                  aria-label={`Project progress: ${projectStatusLabel(project.status)}`}
                >
                  {stages.map((label, index) => (
                    <li
                      key={label}
                      className={index <= stage ? "is-complete" : ""}
                      aria-current={index === stage ? "step" : undefined}
                    >
                      <span />
                      <small>{label}</small>
                    </li>
                  ))}
                </ol>
                {adminQueue && view !== "trash" ? (
                  <div className="admin-queue-actions">
                    {onAssign && reviewsEnabled ? (
                      <ProjectAssignment
                        compact
                        title={project.title}
                        members={teams[project.id]?.members ?? []}
                        editors={editors}
                        managers={managers}
                        revision={teams[project.id]?.revision ?? 0}
                        canAssign
                        canAssignManager={canAssignManager}
                        ready={assignmentReady}
                        onSubmit={(form) => onAssign(project.id, form)}
                      />
                    ) : null}
                    {onAssignPackage ? (
                      <AdminProjectPackageAssignment
                        compact
                        projectId={project.id}
                        currentPackageSlug={project.packageSlug}
                        assignedSubscriptionId={assignedSubscriptions[project.id]}
                        activePurchases={purchasesByOwner[project.ownerId] ?? []}
                        onAssign={(form) => onAssignPackage(project.id, form)}
                      />
                    ) : null}
                  </div>
                ) : (
                  <div className="project-card__delivery">
                    <CalendarDays size={15} aria-hidden="true" />
                    <span>
                      {project.deadline ? (
                        <>
                          Target delivery{" "}
                          <strong>
                            {new Date(
                              `${project.deadline}T00:00:00Z`,
                            ).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              timeZone: "UTC",
                            })}
                          </strong>
                        </>
                      ) : (
                        "Delivery date to be confirmed"
                      )}
                    </span>
                  </div>
                )}
                {staff ? (
                  <ProjectUploadAuditPanel
                    uploads={projectUploads}
                    audits={projectAudits}
                    paymentConfirmed={
                      project.billingStatus === "paid" ||
                      projectUploads.some((item) => item.paymentConfirmed)
                    }
                    compact
                    adminScope={basePath.startsWith("/site/node-logmin")}
                  />
                ) : null}
                <footer>
                  {!adminQueue && reviewsEnabled ? <Link
                    to={`${basePath}/${project.id}`}
                    className={`review-button ${review ? "review-button--primary" : ""}`}
                  >
                    {review ? "Review latest cut" : "View project"}
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link> : !adminQueue ? <span className="review-button" aria-label="Project details unavailable">Project details unavailable</span> : null}
                  {reviewsEnabled ? <details className="project-card__brief">
                    <summary>
                      <FileText size={15} aria-hidden="true" />
                      Brief
                      <ChevronDown size={13} aria-hidden="true" />
                    </summary>
                    <div>
                      <div className="project-card__brief-head">
                        <strong>Submitted brief</strong>
                        <Link to={`${basePath}/${project.id}`}>
                          Open full project
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                      <dl>
                        {projectBriefSections(project.notes)
                          .filter(
                            (section) =>
                              section.value !== "None" &&
                              section.value !== "Not provided (optional)",
                          )
                          .map((section, index) => {
                            const isWide =
                              ["Your video", "Editing notes", "Notes"].includes(
                                section.label,
                              ) || section.value.length > 60;
                            return (
                              <div
                                key={index}
                                className={isWide ? "is-wide" : undefined}
                              >
                                <dt>{section.label}</dt>
                                <dd>{section.value}</dd>
                              </div>
                            );
                          })}
                      </dl>
                    </div>
                  </details> : null}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="project-library__empty">
          <FolderOpen size={38} strokeWidth={1.3} />
          <h3>
            {params.get("q")
              ? "No projects match your search"
              : view === "trash"
                ? "Trash is empty"
                : view === "reviews"
                  ? "You’re all caught up"
                  : staff
                    ? "No assigned projects yet"
                    : "Your next video starts here"}
          </h3>
          <p>
            {params.get("q")
              ? "Try a different project name, or clear the search."
              : view === "trash"
                ? "Deleted projects stay in Trash until you restore them or permanently delete them."
                : view === "reviews"
                  ? "When a new cut is ready, it will appear here for your feedback."
                  : staff
                    ? "An administrator can add you to a project’s team. Assigned projects will appear here."
                    : "Choose Start project to share your idea and get your first edit underway."}
          </p>
          {view !== "all" || params.get("q") ? (
            <Link to={params.get("perPage") ? `${basePath}?perPage=${encodeURIComponent(params.get("perPage")!)}` : basePath} className="review-button">
              View all projects
            </Link>
          ) : !staff ? (
            <Link to="/dashboard/projects#new-project" className="review-button review-button--primary">
              Start a project
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      )}
      <div className="project-library__pagination">
        <div className="project-library__pagination-meta">
          <span>
            {total
              ? `Showing ${rangeStart}–${rangeEnd} of ${total} project${total === 1 ? "" : "s"}`
              : "0 projects in this view"}
          </span>
          {showPageSizeSelector ? (
            <div className="project-library__page-size">
              <label id="project-library-per-page-label" htmlFor="project-library-per-page">
                Per page
              </label>
              <FormSelect
                id="project-library-per-page"
                name="perPage"
                value={String(pageSize)}
                options={PROJECT_PAGE_SIZE_OPTIONS.map((option) => ({
                  value: String(option),
                  label: String(option),
                }))}
                onChange={(nextValue) => {
                  navigate(toPage(1, view, Number(nextValue)));
                }}
              />
            </div>
          ) : null}
        </div>
        <nav className="project-library__pagination-pages" aria-label="Project pages">
          {page > 1 ? (
            <Link to={toPage(page - 1)} className="review-button">
              Previous
            </Link>
          ) : (
            <span className="review-button is-disabled" aria-disabled="true">
              Previous
            </span>
          )}
          <div className="project-library__page-numbers">
            {visiblePageNumbers.map((item, index) =>
              item === "ellipsis" ? (
                <span key={`ellipsis-${index}`} className="project-library__ellipsis" aria-hidden="true">
                  …
                </span>
              ) : (
                <Link
                  key={item}
                  to={toPage(item)}
                  aria-current={item === page ? "page" : undefined}
                  className={`project-library__page-link${item === page ? " is-current" : ""}`}
                >
                  {item}
                </Link>
              ),
            )}
          </div>
          {page < pageCount ? (
            <Link to={toPage(page + 1)} className="review-button">
              Next
            </Link>
          ) : (
            <span className="review-button is-disabled" aria-disabled="true">
              Next
            </span>
          )}
        </nav>
      </div>
    </div>
  );
}
