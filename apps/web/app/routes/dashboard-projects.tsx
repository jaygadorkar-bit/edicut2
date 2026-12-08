import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction, ShouldRevalidateFunction } from "react-router";
import { Link, redirect, useActionData, useLoaderData, useLocation, useRevalidator } from "react-router";
import { count as drizzleCount, desc, eq, and, ilike, inArray, isNull, ne } from "drizzle-orm";
import { workspaceProjects } from "@edicut/db/schema";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { ProjectLibrary } from "../components/ProjectLibrary";
import { loadAssignedProjects, loadAssignedProjectSummary, loadReviewEditorOptions, loadReviewTeamSummaries, isMissingReviewSchema } from "../lib/project-review.server";
import { sendReviewForm } from "../lib/review-upload-client";
import { parseProjectPageSize, type ReviewEditorOption } from "../lib/project-review";
import { ProjectBriefForm } from "../components/ProjectBriefForm";
import { isDatabaseConnectionError, retryDatabaseRead } from "../lib/database-errors";
import { earliestProjectDeliveryDate, validateCreatorProfile, validateProjectBrief, type CreatorProfile } from "../lib/client-intake";
import { requireClientWorkspace } from "../lib/client-workspace-access.server";
import { clientNavigation } from "../lib/client-workspace-navigation";
import { createPurchasedProject, createUnpaidProject, isMissingClientWorkspaceSchema, loadClientWorkspace, saveCreatorProfile, type ClientPurchase } from "../lib/client-workspace.server";
import { getGoogleDriveStorageStatus } from "../lib/google-drive-storage.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { consumeUsageLimit } from "../lib/usage-protection.server";
import { isMissingWorkspaceSchema, isWorkspaceRecordId } from "../lib/workspace";
import { workspaceProjectColumns, type WorkspaceProjectView } from "../lib/workspace-projects.server";
import { getPageWithinRange, getPositivePage } from "../lib/admin-data-requirements";
import { createChatStore } from "../lib/chat-store.server";
import { importMissingClientProjectManagers } from "../lib/client-project-managers.server";
import { notifyProjectSubmittedEvent, runMailTask } from "../lib/mail-templates.server";

const PROJECTS_PER_PAGE = 25;
export { creditLabel } from "../components/ProjectBriefForm";

const CREATOR_PROFILE_START_FIELDS = ["channelName", "platform", "channelUrl", "brandUrl"] as const;
function hasAnsweredCreatorProfile(profile: CreatorProfile | null | undefined) {
  return Boolean(profile && CREATOR_PROFILE_START_FIELDS.some((key) => Boolean(profile[key]?.trim())));
}

export const meta: MetaFunction<typeof loader> = () => [
  { title: "Projects | EdiCut" },
  { name: "robots", content: "noindex,nofollow" },
];
export function headers() { return { "Cache-Control": "no-store", "Referrer-Policy": "same-origin" }; }
async function loadProjects(args: LoaderFunctionArgs) {
  const { db, userId, user, features } = await requireClientWorkspace(args);
  const url = new URL(args.request.url);
  const requestedPage = getPositivePage(url.searchParams.get("page"));
  const pageSize = parseProjectPageSize(url.searchParams.get("perPage"), PROJECTS_PER_PAGE);
  const reviewsEnabled = features.includes("reviews");
  const staff = ["editor", "project_manager"].includes(user.role);
  const requestedView = url.searchParams.get("view") || "all";
  const allowedViews = ["all", "active", "delivered", ...(reviewsEnabled ? ["reviews"] : []), ...(user.role === "project_manager" && reviewsEnabled ? ["unassigned"] : [])];
  const view = allowedViews.includes(requestedView) ? requestedView : "all";
  if (staff) {
    if (user.role === "project_manager") {
      const chat = createChatStore(db, args.context);
      await importMissingClientProjectManagers(db, { id: userId, key: `user:${userId}`, name: user.name || "Manager", role: user.role, admin: false }, await chat.listLegacyClientManagerAssignments({ id: userId, key: `user:${userId}`, name: user.name || "Manager", role: user.role, admin: false }));
    }
    const actor = { id: userId, key: `user:${userId}`, name: user.name || "Editor", role: user.role, admin: false } as const;
    const [assigned, summary] = await Promise.all([
      loadAssignedProjects(db, actor, (url.searchParams.get("q") || "").trim().slice(0,120), view, requestedPage, reviewsEnabled, pageSize),
      loadAssignedProjectSummary(db, actor),
    ]);
    const projectCounts = {
      all: summary.total,
      active: summary.active,
      reviews: summary.reviews,
      delivered: summary.delivered,
      unassigned: summary.unassigned,
    };
    let editors:ReviewEditorOption[]=[],teams:Awaited<ReturnType<typeof loadReviewTeamSummaries>>={},assignmentReady=true;
    if(user.role==="project_manager" && reviewsEnabled)try{[editors,teams]=await Promise.all([loadReviewEditorOptions(db,actor),loadReviewTeamSummaries(db,actor,assigned.projects.map(project=>project.id))]);}catch(error){if(!isMissingReviewSchema(error))throw error;assignmentReady=false;}
    else if(user.role==="project_manager") assignmentReady=false;
    return { user, features, profile: null, purchases: [] as ClientPurchase[], projects: assigned.projects, projectCount: assigned.count, projectCounts, page: assigned.page, pageCount: assigned.pageCount, pageSize: assigned.pageSize ?? pageSize, hasNext: assigned.page < assigned.pageCount, ready: true, token: crypto.randomUUID(), minimumDeliveryDate: earliestProjectDeliveryDate(), staff: true, editors, teams, assignmentReady, reviewsEnabled };
  }
  const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const filter = and(eq(workspaceProjects.ownerId, userId), isNull(workspaceProjects.deletedAt), query ? ilike(workspaceProjects.title, `%${query.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
    view === "reviews" ? inArray(workspaceProjects.status, ["review", "client_review"]) : view === "delivered" ? eq(workspaceProjects.status, "delivered") : view === "active" ? ne(workspaceProjects.status, "delivered") : undefined);
  try {
    const [state, projectSummary, statusSummary, driveStorage] = await Promise.all([
      loadClientWorkspace(db, userId),
      db.select({ count: drizzleCount() }).from(workspaceProjects).where(filter),
      db.select({
        status: workspaceProjects.status,
        count: drizzleCount(),
      }).from(workspaceProjects).where(and(eq(workspaceProjects.ownerId, userId), isNull(workspaceProjects.deletedAt))).groupBy(workspaceProjects.status),
      getGoogleDriveStorageStatus(db).catch(() => ({ connected: false })),
    ]);
    const projectCount = projectSummary[0]?.count ?? 0;
    const countsByStatus = new Map(statusSummary.map(({ status, count }) => [status, count]));
    const projectCounts = {
      all: statusSummary.reduce((sum, { count }) => sum + count, 0),
      active: statusSummary.reduce((sum, { status, count }) => sum + (status === "delivered" ? 0 : count), 0),
      reviews: (countsByStatus.get("review") ?? 0) + (countsByStatus.get("client_review") ?? 0),
      delivered: countsByStatus.get("delivered") ?? 0,
    };
    const pageCount = Math.max(1, Math.ceil(projectCount / pageSize));
    const page = getPageWithinRange(requestedPage, pageCount);
    const loadedProjects = await db.select(workspaceProjectColumns).from(workspaceProjects)
      .where(filter).orderBy(desc(workspaceProjects.updatedAt))
      .limit(pageSize).offset((page - 1) * pageSize);
    const projects = reviewsEnabled ? loadedProjects : loadedProjects.map((project) => ({ ...project, notes: null }));
    return { user, features, ...state, projects, projectCount, projectCounts, page, pageCount, pageSize, hasNext: page < pageCount, ready: true, token: crypto.randomUUID(), minimumDeliveryDate: earliestProjectDeliveryDate(), staff: false, driveConnected: driveStorage.connected };
  } catch (error) {
    if (!isMissingClientWorkspaceSchema(error) && !isMissingWorkspaceSchema(error)) throw error;
    return { user, features, profile: null, purchases: [] as ClientPurchase[], projects: [] as WorkspaceProjectView[], projectCount: 0, projectCounts: { all: 0, active: 0, reviews: 0, delivered: 0 }, page: 1, pageCount: 1, pageSize, hasNext: false, ready: false, token: crypto.randomUUID(), minimumDeliveryDate: earliestProjectDeliveryDate(), staff: false };
  }
}
export async function loader(args: LoaderFunctionArgs) {
  try { return await retryDatabaseRead(() => loadProjects(args)); }
  catch (error) {
    if (!isDatabaseConnectionError(error)) throw error;
    throw new Response("Account data is temporarily unavailable.", { status: 503, statusText: "Service Unavailable" });
  }
}
export const shouldRevalidate: ShouldRevalidateFunction = ({ actionResult, defaultShouldRevalidate }) => {
  // Keep the current form and its answers when a submission needs correction or retry.
  if (actionResult && (actionResult.error || actionResult.errors)) return false;
  return defaultShouldRevalidate;
};
export async function action(args: ActionFunctionArgs) {
  if (!isSameSiteMutation(args.request)) return forbiddenMutation();
  const form = await readMutationForm(args.request, 64 * 1024);
  if (!form || form.get("intent") !== "create-project") return { error: "Submit a valid project brief under 64 KB." };
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  try {
    const { db, userId, user } = await retryDatabaseRead(() => requireClientWorkspace(args));
    if (!["user", "customer"].includes(user.role)) throw new Response("Only client accounts can start projects.", { status: 403 });
    const limit = await consumeUsageLimit({ ...args, bindingName: "USER_ACTION_LIMITER", key: `user:${userId}`, localLimit: 60, localPeriodSeconds: 60 });
    if (limit !== "allowed") return { error: "Please wait a minute before trying again.", values };
    const token = String(form.get("requestToken") ?? "");
    const subscriptionId = String(form.get("subscriptionId") ?? "");
    const packageSlug = String(form.get("packageSlug") ?? "");
    const uploadedFileIds = form.getAll("uploadedFileIds").filter((value): value is string => typeof value === "string" && value.trim().length > 0);
    if (!isWorkspaceRecordId(token)) return { error: "Refresh this form before submitting.", values };
    if (subscriptionId && !isWorkspaceRecordId(subscriptionId)) return { error: "Choose a paid package and refresh this form before submitting.", values };
    const result = validateProjectBrief(form);
    const creatorProfileForm = new FormData();
    for (const key of CREATOR_PROFILE_START_FIELDS) {
      const raw = form.get(key);
      if (typeof raw === "string" && raw.trim()) creatorProfileForm.set(key, raw);
    }
    const profileResult = validateCreatorProfile(creatorProfileForm);
    if (result.errors || profileResult.errors) {
      return { errors: { ...result.errors, ...profileResult.errors }, values };
    }
    if (profileResult.value && Object.keys(profileResult.value).length > 0) {
      await saveCreatorProfile(db, userId, profileResult.value);
    }
    const saved = subscriptionId
      ? uploadedFileIds.length
        ? await createPurchasedProject(db, userId, subscriptionId, token, result.value, uploadedFileIds, user.role)
        : await createPurchasedProject(db, userId, subscriptionId, token, result.value)
      : uploadedFileIds.length
        ? await createUnpaidProject(db, userId, packageSlug, token, result.value, uploadedFileIds)
        : await createUnpaidProject(db, userId, packageSlug, token, result.value);
    if (saved.error || !saved.id) return { error: saved.error, values };
    const projectId = saved.id;
    await runMailTask(args.context, () =>
      notifyProjectSubmittedEvent(db, args.context, {
        projectId,
        title: result.value.title,
        deadline: result.value.deadline,
      }),
    );
    return redirect(`/dashboard/projects?created=${projectId}#your-projects`);
  } catch (error) {
    if (isDatabaseConnectionError(error)) return { error: "We couldn’t confirm your submission because the connection dropped. Your answers are still here. Try sending again; the same brief won’t use your balance twice.", values };
    if (!isMissingClientWorkspaceSchema(error) && !isMissingWorkspaceSchema(error)) throw error;
    return { error: "Project setup is temporarily unavailable. Your balance was not charged for an incomplete project.", values };
  }
}
export default function ProjectsRoute() {
  const loaded = useLoaderData<typeof loader>();
  const { user, features, profile, purchases, projects, projectCount, projectCounts, page, pageCount, pageSize, ready, token, minimumDeliveryDate, staff } = loaded;
  const revalidator=useRevalidator();
  const result = useActionData<typeof action>();
  const location = useLocation();
  // URL fragments are absent from HTTP requests; read them only after hydration.
  const [briefOpen, setBriefOpen] = useState(Boolean(result));
  const previousOpen = useRef(briefOpen);
  useEffect(() => { setBriefOpen(location.hash === "#new-project"); }, [location.hash]);
  useEffect(() => { if (result) setBriefOpen(true); }, [result]);
  useEffect(() => {
    if (previousOpen.current !== briefOpen) {
      document.getElementById(briefOpen ? "new-project-title" : "your-projects-title")?.focus();
      previousOpen.current = briefOpen;
    }
  }, [briefOpen]);
  const available = purchases.filter(p => p.active && p.remaining > 0);
  const reviewsEnabled = features.includes("reviews");
  const canStartProject = ["user", "customer"].includes(user.role);
  return <WorkspaceShell title={briefOpen ? "Start project" : "Projects"} navItems={clientNavigation(features, user.role)} account={{ name: user.name || user.email, detail: user.role==="project_manager"?"Project manager":staff?"Editor":"Client", imageUrl: user.profileImageUrl }} mobileMenu navigationFeedback profileTo={features.includes("settings") ? "/dashboard/profile" : null} profileNavAtBottom settingsTo={features.includes("settings") ? "/dashboard/settings" : null} startProjectTo={canStartProject && ready && !briefOpen && features.includes("projects") ? "/dashboard/projects#new-project" : null} notificationsTo={reviewsEnabled ? "/dashboard/reviews" : null}>
    <div className="min-w-0 space-y-7">
      <noscript><style>{"#new-project[hidden] { display: block; }"}</style></noscript>
      {!ready ? (
        <p id="new-project" role="status" className="neo-workspace__panel scroll-mt-28 rounded-2xl p-6">
          Project setup is waiting for its database migration. Please try again later.
        </p>
      ) : !staff ? (
        <section id="new-project" hidden={!briefOpen} className="neo-workspace__panel mx-auto max-w-2xl scroll-mt-28 rounded-3xl p-6 sm:p-8" aria-labelledby="new-project-title">
          <Link to="#your-projects" className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed]"><ArrowLeft size={15} aria-hidden="true" />Back to projects<span className="sr-only">; keep this draft</span></Link>
          <h2 id="new-project-title" tabIndex={-1} className="mt-3 text-2xl font-bold tracking-tight text-slate-900 outline-none sm:text-[1.75rem]">New project brief</h2>
          <p className="mt-1 text-sm text-slate-500">
            {hasAnsweredCreatorProfile(profile)
              ? "Share your goal, footage, and delivery details in three quick steps."
              : "Share your goal, footage, delivery, and optional creator profile."}
          </p>
          <ProjectBriefForm key={token} purchases={available} token={token} result={result} minimumDeliveryDate={minimumDeliveryDate} hasProfile={hasAnsweredCreatorProfile(profile)} driveConnected={"driveConnected" in loaded ? loaded.driveConnected : true} />
        </section>
      ) : null}
      {ready ? <section id="your-projects" hidden={briefOpen} className="scroll-mt-28" aria-labelledby="your-projects-title">{!reviewsEnabled ? <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900" role="status">Reviews access is disabled. Project details, editor assignments, and review actions are unavailable.</p> : null}<ProjectLibrary projects={projects} total={projectCount} projectCounts={projectCounts} page={page} pageCount={pageCount} pageSize={pageSize} showPageSizeSelector staff={staff} manager={user.role==="project_manager"} reviewsEnabled={reviewsEnabled} editors={"editors" in loaded?loaded.editors:[]} teams={"teams" in loaded?loaded.teams:{}} assignmentReady={"assignmentReady" in loaded&&loaded.assignmentReady} onAssign={async(id,form)=>{const response=await sendReviewForm(`/api/project-reviews/${id}`,form);if(!response.error)await revalidator.revalidate();return response;}}/></section> : null}
    </div>
  </WorkspaceShell>;
}
