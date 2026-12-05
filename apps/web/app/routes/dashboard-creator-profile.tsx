import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { CreatorPlatformField, IntakeErrors, IntakeField } from "../components/ClientIntakeFields";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { CREATOR_PROFILE_TEXT_FIELDS, inferCreatorPlatform, validateCreatorProfile } from "../lib/client-intake";
import { requireClientWorkspace } from "../lib/client-workspace-access.server";
import { canUseCreatorProfile, clientNavigation } from "../lib/client-workspace-navigation";
import { isMissingClientWorkspaceSchema, loadCreatorProfile, saveCreatorProfile } from "../lib/client-workspace.server";
import { isDatabaseConnectionError, retryDatabaseRead } from "../lib/database-errors";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { consumeUsageLimit } from "../lib/usage-protection.server";

export const meta: MetaFunction = () => [{ title: "Creator profile | EdiCut" }, { name: "robots", content: "noindex,nofollow" }];
export function headers() { return { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }; }

async function creatorAccess(args: LoaderFunctionArgs) {
  const access = await requireClientWorkspace(args);
  if (!canUseCreatorProfile(access.features, access.user.role)) throw new Response("Creator profile access is unavailable.", { status: 403 });
  return access;
}

export async function loader(args: LoaderFunctionArgs) {
  const { db, user, userId, features } = await creatorAccess(args);
  const account = { name: user.name, email: user.email, role: user.role, profileImageUrl: user.profileImageUrl };
  try {
    const profile = await retryDatabaseRead(() => loadCreatorProfile(db, userId));
    return { account, features, profile, ready: true };
  } catch (error) {
    if (!isMissingClientWorkspaceSchema(error) && !isDatabaseConnectionError(error)) throw error;
    return { account, features, profile: null, ready: false };
  }
}

type ProfileAction = { success?: boolean; error?: string; errors?: Record<string, string>; values?: Record<string, string> };

export async function action(args: ActionFunctionArgs): Promise<ProfileAction | Response> {
  if (!isSameSiteMutation(args.request)) return forbiddenMutation();
  const { db, userId } = await creatorAccess(args);
  const limit = await consumeUsageLimit({ ...args, bindingName: "USER_ACTION_LIMITER", key: `user:${userId}`, localLimit: 60, localPeriodSeconds: 60 });
  if (limit !== "allowed") return { error: "Please wait a moment before trying again." };

  const form = await readMutationForm(args.request, 64 * 1024);
  if (!form || form.get("intent") !== "save-channel") return { error: "Submit a valid creator profile under 64 KB." };
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const result = validateCreatorProfile(form);
  if (result.errors) return { errors: result.errors, values };

  try {
    if (Object.keys(result.value).length && !await saveCreatorProfile(db, userId, result.value)) {
      return { error: "Your creator profile could not be saved. Please try again.", values };
    }
    return { success: true };
  } catch (error) {
    if (!isMissingClientWorkspaceSchema(error) && !isDatabaseConnectionError(error)) throw error;
    return { error: "Creator profile settings are temporarily unavailable. Try saving again shortly.", values };
  }
}

export default function CreatorProfileRoute() {
  const { account, features, profile, ready } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const saving = navigation.state !== "idle" && navigation.formData?.get("intent") === "save-channel";
  const values = { ...profile, platform: profile?.platform ?? inferCreatorPlatform(profile?.channelUrl ?? ""), ...result?.values };
  const optional = { values, errors: result?.errors, required: false, showOptional: false };
  const sectionClass = "neo-workspace__panel grid min-w-0 gap-5 rounded-[20px] p-5 sm:grid-cols-2 sm:p-6";

  return (
    <WorkspaceShell
      title="Creator profile"
      navItems={clientNavigation(features, account.role)}
      account={{ name: account.name || account.email, detail: "Client", imageUrl: account.profileImageUrl }}
      mobileMenu
      navigationFeedback
      hideHeaderTitle
      profileTo={features.includes("settings") ? "/dashboard/profile" : null}
      profileNavAtBottom
      settingsTo={features.includes("settings") ? "/dashboard/settings" : null}
      startProjectTo="/dashboard/projects#new-project"
      notificationsTo={features.includes("reviews") ? "/dashboard/reviews" : null}
    >
      <div className="mx-auto max-w-5xl">
        <header className="mb-5">
          <h2 className="site-section-title">Creator profile</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Save your creator details, brand assets, and preferences for future edits. Every field is optional, and you can come back to update it anytime.</p>
        </header>
        {ready ? (
          <Form method="post" aria-label="Edit creator profile">
            <input type="hidden" name="intent" value="save-channel" />
            <IntakeErrors error={result?.error} errors={result?.errors} />
            <fieldset disabled={saving} className="grid min-w-0 gap-4">
              <section className={sectionClass} aria-labelledby="creator-channel-title">
                <h3 id="creator-channel-title" className="neo-workspace__module-title text-lg font-bold sm:col-span-2">Channel profile</h3>
                <IntakeField name="channelName" {...CREATOR_PROFILE_TEXT_FIELDS.channelName} {...optional} />
                <CreatorPlatformField values={values} errors={result?.errors} />
                <div className="sm:col-span-2"><IntakeField name="channelUrl" label="Public profile link" type="url" hint="A link to your channel, podcast, or website." {...optional} /></div>
              </section>
              <section className={sectionClass} aria-labelledby="creator-brand-title">
                <h3 id="creator-brand-title" className="neo-workspace__module-title text-lg font-bold sm:col-span-2">Brand assets</h3>
                <div className="sm:col-span-2">
                  <IntakeField name="brandUrl" label="Brand assets folder" type="url" hint="Link to a shared folder with your logos, fonts, templates, and other files. Give your editing team access to the folder." {...optional} />
                </div>
                <div className="sm:col-span-2">
                  <IntakeField name="brandNotes" {...CREATOR_PROFILE_TEXT_FIELDS.brandNotes} multiline hint="Add brand colors, fonts, or rules your editor should follow." {...optional} />
                </div>
              </section>
              <section className={sectionClass} aria-labelledby="creator-editing-title">
                <h3 id="creator-editing-title" className="neo-workspace__module-title text-lg font-bold sm:col-span-2">Editing style</h3>
                <div className="sm:col-span-2"><IntakeField name="referenceUrl" label="Editing reference link" type="url" hint="An example that reflects how you want your videos to look or feel." {...optional} /></div>
                <div className="sm:col-span-2"><IntakeField name="editingStyle" {...CREATOR_PROFILE_TEXT_FIELDS.editingStyle} multiline hint="For example, your preferred pacing, captions, or music." {...optional} /></div>
              </section>
            </fieldset>
            <div className="neo-workspace__panel sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 rounded-2xl p-3 lg:bottom-4">
              {result?.success && !saving ? <p role="status" className="mr-auto text-sm font-bold text-emerald-800">Creator profile saved.</p> : null}
              <button type="submit" disabled={saving} className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#6550d8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#5340bd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6550d8] disabled:opacity-60 sm:w-auto">{saving ? "Saving…" : "Save creator profile"}</button>
            </div>
          </Form>
        ) : <p role="status" className="neo-workspace__panel rounded-2xl p-5 text-sm text-slate-600">Creator profile settings are temporarily unavailable. Please try again shortly.</p>}
      </div>
    </WorkspaceShell>
  );
}
