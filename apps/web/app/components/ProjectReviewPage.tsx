import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import {
  useLoaderData,
  useLocation,
  useNavigate,
  useRevalidator,
} from "react-router";
import { AdminPanelShell } from "./AdminPanelShell";
import { WorkspaceShell } from "./WorkspaceShell";
import { ProjectReviewWorkspace } from "./ProjectReviewWorkspace";
import { clientNavigation } from "../lib/client-workspace-navigation";
import type { DashboardFeature } from "../lib/role-feature-access";
import type { ReviewData } from "../lib/project-review";
import { startAdminNavigationPolling } from "../lib/admin-navigation-live";
import {
  uploadReviewToStorage,
  sendReviewForm,
} from "../lib/review-upload-client";
import "../styles/project-review.css";
import "../styles/review-proofing.css";

export function ProjectReviewPage({ admin = false }: { admin?: boolean }) {
  const data = useLoaderData() as ReviewData & {
    selectedVersionId: string | null;
  };
  const navigate = useNavigate(),
    revalidator = useRevalidator();
  const location = useLocation(),
    saving = useRef(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const path = `${admin ? "/site/node-logmin" : "/dashboard"}/projects/${data.project.id}`;
  const api = `/api/project-reviews/${data.project.id}${admin ? "?scope=admin" : ""}`;
  useEffect(() => {
    // Keep the version stable while refreshing feedback, including unsent drafts.
    if (
      data.selectedVersionId &&
      !new URLSearchParams(location.search).has("version")
    )
      void navigate(`${path}?version=${data.selectedVersionId}`, {
        replace: true,
      });
  }, [data.selectedVersionId, location.search, navigate, path]);
  useEffect(() => {
    return startAdminNavigationPolling(async () => {
      if (!saving.current && revalidator.state === "idle")
        void revalidator.revalidate();
    });
  }, [revalidator]);
  const headerUploadAction = data.canUpload ? (
    <button
      type="button"
      className="review-button review-button--primary review-button--compact"
      disabled={!data.ready}
      onClick={() => setUploadOpen(true)}
    >
      <Upload size={14} aria-hidden="true" />
      Upload version
    </button>
  ) : null;
  const content = (
    <ProjectReviewWorkspace
      key={data.selectedVersionId ?? "empty"}
      data={data}
      backTo={admin ? "/site/node-logmin/projects" : "/dashboard/projects"}
      uploadOpen={uploadOpen}
      onUploadOpenChange={setUploadOpen}
      hideHeaderUploadButton
      mediaUrl={(id) =>
        `${api}${admin ? "&" : "?"}media=${encodeURIComponent(id)}`
      }
      onVersion={(id) => {
        void navigate(`${path}?version=${encodeURIComponent(id)}`);
      }}
      onSourceUploadChange={() => revalidator.revalidate()}
      onAction={async (form, progress) => {
        saving.current = true;
        try {
          const result =
            form.get("intent") === "upload-version"
              ? await uploadReviewToStorage(api, form, sendReviewForm, progress)
              : await sendReviewForm(api, form, progress);
          if (!result.error) {
            if (result.versionId)
              await navigate(
                `${path}?version=${encodeURIComponent(result.versionId)}`,
              );
            else if (form.get("intent") === "add-comment") {
              // Persistence is already confirmed. Do not hold the send button for
              // storage-status queries and a second page-data round trip.
              void revalidator.revalidate().catch(() => {});
            } else await revalidator.revalidate();
          }
          return result;
        } finally {
          saving.current = false;
        }
      }}
    />
  );
  if (admin)
    return (
      <AdminPanelShell
        title="Project review"
        activeTab="projects"
        account={{ name: data.actor.name, detail: "Administrator" }}
        headerLeadingActions={headerUploadAction}
      >
        {content}
      </AdminPanelShell>
    );
  const features = data.features as DashboardFeature[];
  return (
    <WorkspaceShell
      title="Project review"
      hideHeaderTitle
      navItems={clientNavigation(features, data.actor.role)}
      account={{
        name: data.actor.name,
        detail:
          data.actor.role === "project_manager"
            ? "Project manager"
            : data.canUpload
              ? "Editor"
              : "Client",
      }}
      mobileMenu
      navigationFeedback
      profileNavAtBottom
      profileTo={features.includes("settings") ? "/dashboard/profile" : null}
      settingsTo={features.includes("settings") ? "/dashboard/settings" : null}
      notificationsTo={
        features.includes("reviews") ? "/dashboard/reviews" : null
      }
      headerLeadingActions={headerUploadAction}
    >
      {content}
    </WorkspaceShell>
  );
}
