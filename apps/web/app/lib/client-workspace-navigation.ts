import type { DashboardFeature } from "./role-feature-access";

export const CREATOR_PROFILE_PATH = "/dashboard/creator-profile";
export const creatorProfileNavItem = { label: "Creator profile", icon: "person", to: CREATOR_PROFILE_PATH, end: true };

export function canUseCreatorProfile(features: DashboardFeature[], role?: string) {
  return (role === "customer" || role === "user") && features.includes("projects");
}

const clientNav = [
  ["Dashboard", "dashboard_customize", "/dashboard", "overview"],
  ["Projects", "video_library", "/dashboard/projects", "projects"],
  ["Enquiries", "mail", "/dashboard/messages", "support"],
  ["Subscriptions", "receipt_long", "/dashboard/subscriptions", "billing"],
  ["Affiliates", "hub", "/dashboard/affiliates", "affiliates"],
] as const;

export function clientNavigation(features: DashboardFeature[], role?: string) {
  const items: Array<{ label: string; icon: string; to: string; end?: boolean }> = clientNav
    .filter(item => features.includes(item[3]))
    .map(([label, icon, to]) => ({ label, icon, to, end: to === "/dashboard" }));
  if (role === "project_manager" && features.includes("projects")) items.splice(2, 0, { label: "Clients", icon: "group", to: "/dashboard/clients", end: false });
  if (canUseCreatorProfile(features, role)) items.splice(items.findIndex(item => item.to === "/dashboard/projects") + 1, 0, creatorProfileNavItem);
  return items;
}
