import { Link } from "react-router";
import { ClientBalance, ClientRecentOrders } from "./ClientBalance";
import type { ClientPurchase, ClientSubscriptionSummary } from "../lib/client-workspace.server";
import { projectStatusLabel } from "../lib/project-review";

type DashboardMetric = { label: string; value: number; icon: string; to: string; highlight?: boolean };
type DashboardProject = {
  id: string;
  title: string;
  channelName: string | null;
  status: string;
  updatedAt: Date | string;
};

const projectsPath = "/dashboard/projects";
const projectStartPath = `${projectsPath}#new-project`;
const projectDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export function ClientDashboardOverview({
  customerName,
  balance,
  canStartProjects,
  canViewProjects,
  canOpenProjects,
  metrics,
  projects,
}: {
  customerName: string | null;
  balance: { purchases: ClientPurchase[]; subscriptions: ClientSubscriptionSummary[] } | null;
  canStartProjects: boolean;
  canViewProjects: boolean;
  canOpenProjects: boolean;
  metrics: DashboardMetric[];
  projects: DashboardProject[];
}) {
  const firstName = customerName?.trim().split(/\s+/u)[0];
  const welcomeText = canStartProjects
    ? "Send your brief and footage links to get your next edit underway."
    : canViewProjects
      ? "See the latest updates across your projects."
      : balance
        ? "Check your available editing credits and manage package payments."
        : null;

  return (
    <div className="client-dashboard">
      <div className="client-dashboard__intro">
        <section className="client-dashboard__hero" aria-labelledby="client-dashboard-title">
          <div className="client-dashboard__welcome">
            <h2 id="client-dashboard-title">Welcome back{firstName ? `, ${firstName}` : ""}</h2>
            {welcomeText ? <p>{welcomeText}</p> : null}
            {canStartProjects ? (
              <Link to={projectStartPath} className="client-dashboard__start">
                <span className="material-symbols-outlined" aria-hidden="true">add</span>
                Start a project
              </Link>
            ) : null}
          </div>
          {balance ? null : (
            <div className="client-dashboard__art" aria-hidden="true">
              <div className="client-dashboard__preview">
                <span className="client-dashboard__play" />
              </div>
              <div className="client-dashboard__timeline"><span /><span /><span /></div>
            </div>
          )}
        </section>
        {balance ? <ClientBalance purchases={balance.purchases} /> : null}
      </div>

      {metrics.length ? (
        <ul className="client-dashboard__metrics" aria-label="Workspace activity">
          {metrics.map(({ label, value, icon, to, highlight }) => (
            <li key={label}>
              <Link to={to} className="client-dashboard__metric" data-highlight={highlight || undefined}>
                <span className="client-dashboard__icon material-symbols-outlined" aria-hidden="true">{icon}</span>
                <span className="client-dashboard__metric-copy"><strong>{value.toLocaleString("en-US")}</strong>{label}</span>
                <span className="client-dashboard__chevron material-symbols-outlined" aria-hidden="true">chevron_right</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {canViewProjects || balance ? (
        <div className="client-dashboard__details">
          {canViewProjects ? (
            <section className="client-dashboard__panel" aria-labelledby="recent-projects-title">
              <header className="client-dashboard__panel-header">
                <h2 id="recent-projects-title">Recent projects</h2>
                {projects.length ? <Link to={projectsPath} className="client-dashboard__link">View all projects</Link> : null}
              </header>
              {projects.length ? (
                <ul className="client-dashboard__projects">
                  {projects.map((project) => {
                    const updated = new Date(project.updatedAt);
                    const content = (
                      <>
                        <span className="client-dashboard__icon material-symbols-outlined" aria-hidden="true">movie</span>
                        <span className="client-dashboard__project-copy">
                          <strong>{project.title}</strong>
                          {project.channelName ? <span>{project.channelName}</span> : null}
                        </span>
                        <span className="client-dashboard__project-meta">
                          <span className="client-dashboard__status" data-status={project.status}>{projectStatusLabel(project.status)}</span>
                          <time dateTime={updated.toISOString()}>Updated {projectDate.format(updated)}</time>
                        </span>
                        {canOpenProjects ? <span className="client-dashboard__chevron material-symbols-outlined" aria-hidden="true">chevron_right</span> : null}
                      </>
                    );
                    return (
                      <li key={project.id}>
                        {canOpenProjects ? (
                          <Link to={`${projectsPath}/${project.id}`} className="client-dashboard__project-row">{content}</Link>
                        ) : <div className="client-dashboard__project-row">{content}</div>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="client-dashboard__empty">
                  <span className="client-dashboard__icon material-symbols-outlined" aria-hidden="true">video_library</span>
                  <h3>No projects yet</h3>
                  <p>Once a brief is submitted, you’ll see the project and its status here.</p>
                </div>
              )}
            </section>
          ) : null}
          {balance ? <ClientRecentOrders subscriptions={balance.subscriptions} /> : null}
        </div>
      ) : null}
    </div>
  );
}
