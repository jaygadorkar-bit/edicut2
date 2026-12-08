import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import { sql } from "drizzle-orm";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FileVideo,
  FolderOpen,
  Lock,
} from "lucide-react";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { requireClientWorkspace } from "../lib/client-workspace-access.server";
import { clientNavigation } from "../lib/client-workspace-navigation";
import { isDatabaseConnectionError, retryDatabaseRead } from "../lib/database-errors";
import { isMissingReviewSchema, reviewRows } from "../lib/project-review.server";
import { formatProjectUploadBytes, projectSourceDownloadPath } from "../lib/project-source-uploads";
import { isMissingWorkspaceSchema, safeWorkspaceHref } from "../lib/workspace";

export const meta: MetaFunction = () => [
  { title: "Files | EdiCut" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() {
  return { "Cache-Control": "no-store", "Referrer-Policy": "same-origin" };
}

type ProjectFolderRow = {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
};

type ProjectVersionFileRow = {
  id: string;
  projectId: string;
  title: string;
  provider: string;
  youtubeId: string | null;
  mime: string;
  bytes: number;
  decision: string;
  createdAt: string;
};

type ProjectSharedFileRow = {
  id: string;
  projectId: string;
  fileName: string;
  shareUrl: string;
  kind: string;
  createdAt: string;
};

type ProjectSourceFileRow = {
  id: string;
  projectId: string;
  fileName: string;
  bytes: number;
  mime: string;
  createdAt: string;
};

export async function loader(args: LoaderFunctionArgs) {
  try {
    return await retryDatabaseRead(async () => {
      const { db, userId, user, features } = await requireClientWorkspace(args);
      if (!["user", "customer"].includes(user.role)) {
        throw new Response("Files folder is available for client accounts.", { status: 403 });
      }
      try {
        const projects = reviewRows<ProjectFolderRow>(
          await db.execute(sql`
            SELECT p.id, p.title, p.status, p.updated_at AS "updatedAt"
            FROM workspace_projects p
            WHERE p.owner_id = ${userId}::uuid AND p.deleted_at IS NULL
            ORDER BY (p.status = 'delivered') DESC, p.updated_at DESC
          `),
        );
        const projectIds = projects.map((p) => p.id);
        let versions: ProjectVersionFileRow[] = [];
        let sharedFiles: ProjectSharedFileRow[] = [];
        let sourceUploads: ProjectSourceFileRow[] = [];
        if (projectIds.length) {
          const idList = sql.join(projectIds.map((id) => sql`${id}::uuid`), sql`, `);
          const [vRes, fRes, uRes] = await Promise.all([
            db.execute(sql`
              SELECT v.id, v.project_id AS "projectId", v.title, v.provider, v.youtube_id AS "youtubeId",
                     v.mime, v.bytes::double precision AS bytes, v.decision, v.created_at AS "createdAt"
              FROM project_review_versions v
              WHERE v.project_id IN (${idList})
              ORDER BY v.created_at DESC, v.id DESC
            `).catch(() => ({ rows: [] })),
            db.execute(sql`
              SELECT f.id, f.project_id AS "projectId", f.file_name AS "fileName", f.share_url AS "shareUrl",
                     f.kind, f.created_at AS "createdAt"
              FROM workspace_project_files f
              WHERE f.project_id IN (${idList}) AND f.kind <> 'review'
              ORDER BY f.created_at DESC
            `).catch(() => ({ rows: [] })),
            db.execute(sql`
              SELECT u.id, u.project_id AS "projectId", u.file_name AS "fileName",
                     u.bytes::double precision AS bytes, u.mime, u.created_at AS "createdAt"
              FROM project_source_uploads u
              WHERE u.project_id IN (${idList}) AND u.status = 'saved'
              ORDER BY u.created_at DESC
            `).catch(() => ({ rows: [] })),
          ]);
          versions = reviewRows<ProjectVersionFileRow>(vRes as never);
          sharedFiles = reviewRows<ProjectSharedFileRow>(fRes as never);
          sourceUploads = reviewRows<ProjectSourceFileRow>(uRes as never);
        }

        const versionsByProject = new Map<string, ProjectVersionFileRow[]>();
        for (const v of versions) {
          const list = versionsByProject.get(v.projectId);
          if (list) list.push(v);
          else versionsByProject.set(v.projectId, [v]);
        }
        const sharedByProject = new Map<string, ProjectSharedFileRow[]>();
        for (const f of sharedFiles) {
          const list = sharedByProject.get(f.projectId);
          if (list) list.push(f);
          else sharedByProject.set(f.projectId, [f]);
        }
        const sourcesByProject = new Map<string, ProjectSourceFileRow[]>();
        for (const u of sourceUploads) {
          const list = sourcesByProject.get(u.projectId);
          if (list) list.push(u);
          else sourcesByProject.set(u.projectId, [u]);
        }

        const folders = projects.map((project) => {
          const projectVersions = versionsByProject.get(project.id) ?? [];
          const completed =
            project.status === "delivered" ||
            projectVersions.some((v) => v.decision === "approved");
          return {
            ...project,
            completed,
            versions: projectVersions,
            sharedFiles: sharedByProject.get(project.id) ?? [],
            sourceUploads: sourcesByProject.get(project.id) ?? [],
          };
        });

        return { user, features, folders, ready: true };
      } catch (error) {
        if (!isMissingReviewSchema(error) && !isMissingWorkspaceSchema(error)) throw error;
        return { user, features, folders: [], ready: false };
      }
    });
  } catch (error) {
    if (!isDatabaseConnectionError(error)) throw error;
    throw new Response("Files are temporarily unavailable.", { status: 503 });
  }
}

export default function DashboardFilesRoute() {
  const { user, features, folders, ready } = useLoaderData<typeof loader>();
  const reviewsEnabled = features.includes("reviews");
  const completedFolders = folders.filter((folder) => folder.completed);
  const pendingFolders = folders.filter((folder) => !folder.completed);

  return (
    <WorkspaceShell
      title="Files"
      navItems={clientNavigation(features, user.role)}
      account={{ name: user.name || user.email, detail: "Client", imageUrl: user.profileImageUrl }}
      mobileMenu
      navigationFeedback
      hideHeaderTitle
      profileTo={features.includes("settings") ? "/dashboard/profile" : null}
      profileNavAtBottom
      settingsTo={features.includes("settings") ? "/dashboard/settings" : null}
      startProjectTo="/dashboard/projects#new-project"
      notificationsTo={reviewsEnabled ? "/dashboard/reviews" : null}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="site-section-title">Project files</h2>
            <p className="mt-1 text-sm text-slate-600">
              Download your final delivered videos and project files once you confirm a project is completed.
            </p>
          </div>
          <Link
            to="/dashboard/projects"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            View projects
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </header>

        {!ready ? (
          <div className="neo-workspace__panel rounded-2xl p-6 text-sm text-slate-600" role="status">
            Project files are temporarily unavailable. Please try again shortly.
          </div>
        ) : folders.length === 0 ? (
          <div className="neo-workspace__panel flex flex-col items-center rounded-2xl px-6 py-12 text-center">
            <FolderOpen size={40} strokeWidth={1.4} className="text-slate-400" aria-hidden="true" />
            <h3 className="mt-3 text-base font-bold text-slate-900">No project folders yet</h3>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Start a project and confirm completion on your final cut to unlock downloadable files here.
            </p>
            <Link
              to="/dashboard/projects#new-project"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#6550d8] px-5 text-sm font-bold text-white hover:bg-[#5340bd]"
            >
              Start a project
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {completedFolders.length > 0 ? (
              <section aria-labelledby="completed-files-heading" className="space-y-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" aria-hidden="true" />
                  <h3 id="completed-files-heading" className="text-sm font-bold uppercase tracking-wider text-slate-600">
                    Ready to download ({completedFolders.length})
                  </h3>
                </div>
                <div className="grid gap-4">
                  {completedFolders.map((folder) => (
                    <article
                      key={folder.id}
                      className="neo-workspace__panel rounded-2xl p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 pb-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                            <FolderOpen size={20} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <h4 className="truncate text-base font-bold text-slate-900">
                              <Link to={`/dashboard/projects/${folder.id}`} className="hover:text-[#5141a9]">
                                {folder.title}
                              </Link>
                            </h4>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {folder.versions.length} final cut{folder.versions.length === 1 ? "" : "s"}
                              {folder.sharedFiles.length ? ` · ${folder.sharedFiles.length} shared link${folder.sharedFiles.length === 1 ? "" : "s"}` : ""}
                              {folder.sourceUploads.length ? ` · ${folder.sourceUploads.length} source file${folder.sourceUploads.length === 1 ? "" : "s"}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 size={13} aria-hidden="true" />
                          Completed · Downloads unlocked
                        </span>
                      </div>

                      <div className="mt-4 space-y-2.5">
                        {folder.versions.length > 0 ? (
                          folder.versions.map((ver, index) => {
                            const versionLabel = `v${folder.versions.length - index}`;
                            const isDownloadable = ver.provider !== "youtube";
                            const downloadHref = `/api/project-reviews/${folder.id}?media=${encodeURIComponent(ver.id)}&download=1`;
                            const youtubeHref = ver.youtubeId ? `https://www.youtube.com/watch?v=${encodeURIComponent(ver.youtubeId)}` : null;
                            return (
                              <div
                                key={ver.id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#7157ed]/10 text-[#5141a9]">
                                    <FileVideo size={17} aria-hidden="true" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="truncate text-sm font-semibold text-slate-900">{ver.title}</span>
                                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                        {versionLabel}
                                      </span>
                                      {ver.decision === "approved" ? (
                                        <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                          Approved final
                                        </span>
                                      ) : null}
                                    </div>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      {ver.bytes > 0 ? formatProjectUploadBytes(ver.bytes) : "Video deliverable"}
                                      {ver.createdAt
                                        ? ` · ${new Date(ver.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                                {isDownloadable ? (
                                  <a
                                    href={downloadHref}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#6550d8] px-3.5 text-xs font-bold text-white transition hover:bg-[#5340bd]"
                                  >
                                    <Download size={14} aria-hidden="true" />
                                    Download
                                  </a>
                                ) : youtubeHref ? (
                                  <a
                                    href={youtubeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                                  >
                                    <ExternalLink size={14} aria-hidden="true" />
                                    Open video
                                  </a>
                                ) : null}
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-xs text-slate-500">
                            No video versions uploaded to this project yet.
                          </p>
                        )}

                        {folder.sharedFiles.map((file) => {
                          const href = safeWorkspaceHref(file.shareUrl);
                          if (!href) return null;
                          return (
                            <div
                              key={file.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <FileText size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
                                <span className="truncate text-sm font-medium text-slate-800">{file.fileName}</span>
                              </div>
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <ExternalLink size={13} aria-hidden="true" />
                                Open link
                              </a>
                            </div>
                          );
                        })}

                        {folder.sourceUploads.map((upload) => (
                          <div
                            key={upload.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FileText size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                              <div className="min-w-0">
                                <span className="block truncate text-xs font-semibold text-slate-700">{upload.fileName}</span>
                                <span className="text-[11px] text-slate-500">
                                  Source file · {formatProjectUploadBytes(upload.bytes)}
                                </span>
                              </div>
                            </div>
                            <a
                              href={projectSourceDownloadPath(upload.id, false, true)}
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Download size={13} aria-hidden="true" />
                              Download
                            </a>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            {pendingFolders.length > 0 ? (
              <section aria-labelledby="pending-files-heading" className="space-y-3">
                <div className="flex items-center gap-2">
                  <Clock size={15} className="text-slate-500" aria-hidden="true" />
                  <h3 id="pending-files-heading" className="text-sm font-bold uppercase tracking-wider text-slate-500">
                    In progress · awaiting confirmation ({pendingFolders.length})
                  </h3>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {pendingFolders.map((folder) => (
                    <article
                      key={folder.id}
                      className="neo-workspace__panel flex flex-col justify-between gap-3 rounded-2xl p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="truncate text-sm font-bold text-slate-900">{folder.title}</h4>
                          <p className="mt-1 text-xs leading-5 text-slate-500">
                            {folder.versions.length > 0
                              ? `${folder.versions.length} review cut${folder.versions.length === 1 ? "" : "s"} uploaded. Confirm completion in project review to unlock final downloads.`
                              : "Your editor is working on this project. Final files will appear here once delivered."}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          <Lock size={11} aria-hidden="true" />
                          Locked
                        </span>
                      </div>
                      <Link
                        to={`/dashboard/projects/${folder.id}`}
                        className="inline-flex min-h-9 w-fit items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:border-[#7157ed]/40 hover:text-[#5141a9]"
                      >
                        {folder.versions.length > 0 ? "Review & confirm completion" : "Open project"}
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
