import type { LoaderFunctionArgs } from "react-router";
import { ProjectReviewPage } from "../components/ProjectReviewPage";
import { projectReviewLoader } from "../lib/project-review-route.server";
export const meta = () => [
  { title: "Project review | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];
export function headers() {
  return { "Cache-Control": "no-store", "Referrer-Policy": "same-origin" };
}
export const loader = (args: LoaderFunctionArgs) =>
  projectReviewLoader(args, true);
export default function AdminProjectReviewRoute() {
  // Keep ProjectReviewPage's root as a direct workspace child; its layout styles
  // use that relationship to size the review player correctly.
  return <ProjectReviewPage admin />;
}
