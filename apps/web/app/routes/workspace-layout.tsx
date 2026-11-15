import { Outlet, useLocation, useRouteLoaderData } from "react-router";
import type { LinksFunction } from "react-router";
import type { loader as rootLoader } from "../root";
import { WorkspaceServices, workspaceManagesChat, workspaceServiceScope } from "../components/WorkspaceServices";
import workspaceStyles from "../styles/workspace.css?url";
import adminMobileStyles from "../styles/admin-mobile.css?url";
import adminMobilePanelStyles from "../styles/admin-mobile-panels.css?url";
import adminMobilePageStyles from "../styles/admin-mobile-pages.css?url";
import adminMobileInteractionStyles from "../styles/admin-mobile-interactions.css?url";

export const links: LinksFunction = () => {
  return [workspaceStyles, adminMobilePanelStyles, adminMobilePageStyles, adminMobileInteractionStyles, adminMobileStyles]
    .map(href => ({ rel: "stylesheet", href }));
};

/** Shared only by workspace routes, so public pages do not download these services. */
export default function WorkspaceLayout() {
  const { pathname } = useLocation();
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const scope = workspaceServiceScope(pathname);
  const identity = scope === "admin" ? root?.workspaceAdminIdentity : root?.workspaceUserIdentity;
  if (!scope || !identity) return <Outlet />;
  return (
    <WorkspaceServices key={`${scope}:${identity}`} scope={scope} managedChat={workspaceManagesChat(pathname)}>
      <Outlet />
    </WorkspaceServices>
  );
}
