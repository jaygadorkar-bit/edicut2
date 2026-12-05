import type { ActionFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { CREATOR_PROFILE_PATH } from "../lib/client-workspace-navigation";
import { forbiddenMutation, isSameSiteMutation } from "../lib/mutation-request.server";

export function loader() { return redirect(CREATOR_PROFILE_PATH); }

export function action({ request }: ActionFunctionArgs) {
  return isSameSiteMutation(request) ? redirect(CREATOR_PROFILE_PATH, 307) : forbiddenMutation();
}

export default function LegacyChannelRoute() { return null; }
