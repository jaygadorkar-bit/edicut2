import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { eq } from "drizzle-orm";
import { users } from "@edicut/db/schema";
import { Form, Link, redirect, useActionData, useFetcher, useLoaderData, useNavigation } from "react-router";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { ConfirmSignOutButton } from "../components/ConfirmSignOutButton";
import {
  destroyAdminSession,
  destroySession,
  getAdminSession,
  getSession,
  requireUserId,
  revokeAuthenticatedSessions,
} from "../lib/session.server";
import { getDbFromContext } from "../lib/db.server";
import { getRoleFeatureAccessSettings } from "../lib/site-settings.server";
import {
  canAccessDashboardFeature,
  getAllowedDashboardFeatures,
  getDashboardLandingPath,
} from "../lib/role-feature-access";
import { findUserById } from "@edicut/db/repositories/users";
import { consumeUsageLimit, requestBodyExceedsLimit } from "../lib/usage-protection.server";
import { toPublicUser } from "../lib/admin-public";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { canUseCreatorProfile, clientNavigation, CREATOR_PROFILE_PATH } from "../lib/client-workspace-navigation";
import { normalizeWhatsAppPhone } from "../lib/whatsapp-cloud.server";
import { getWhatsAppPreference, getWhatsAppPreferenceAvailability, saveWhatsAppOptIn, saveWhatsAppOptOut } from "../lib/whatsapp-notifications.server";

type ProfileActionData = {
  error?: string;
  success?: string;
};

export const meta: MetaFunction = () => [
  { title: "Profile settings - EdiCut" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() { return { "Cache-Control": "no-store", "Referrer-Policy": "same-origin" }; }

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function canManageWhatsApp(context: unknown, role: string) {
  return (role === "customer" || role === "user") && getWhatsAppPreferenceAvailability(context);
}

export async function loader({ request, url, context }: LoaderFunctionArgs) {
  const userId = await requireUserId(request, context, url);
  const db = getDbFromContext(context);
  const user = await findUserById(db, userId);

  if (!user?.active || user.deletedAt) {
    const session = await getSession(request.headers.get("Cookie"), context);
    throw redirect("/signin?redirectTo=/dashboard/profile", {
      headers: { "Set-Cookie": await destroySession(session, context) },
    });
  }

  const roleFeatureAccess = await getRoleFeatureAccessSettings(db, context);
  const allowedFeatures = getAllowedDashboardFeatures(user.role, roleFeatureAccess);
  if (!canAccessDashboardFeature(user.role, "settings", roleFeatureAccess)) {
    throw redirect(getDashboardLandingPath(allowedFeatures));
  }

  const whatsapp = canManageWhatsApp(context, user.role) ? await getWhatsAppPreference(db, userId).catch(() => null) : null;
  return { user: toPublicUser(user), allowedFeatures, whatsapp };
}

export async function action({ request, url, context }: ActionFunctionArgs): Promise<ProfileActionData | Response> {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  if (requestBodyExceedsLimit(request, 64 * 1024)) {
    return { error: "This profile request is too large." };
  }

  const formData = await readMutationForm(request, 64 * 1024);
  if (!formData) return { error: "Submit a valid profile form under 64 KB." };
  const intent = readText(formData, "intent");

  if (intent === "logout") {
    const cookieHeader = request.headers.get("Cookie");
    const [session, adminSession] = await Promise.all([
      getSession(cookieHeader, context),
      getAdminSession(cookieHeader, context),
    ]);
    await revokeAuthenticatedSessions(session, adminSession, context);
    const headers = new Headers();
    headers.append("Set-Cookie", await destroySession(session, context));
    headers.append("Set-Cookie", await destroyAdminSession(adminSession, context));
    return redirect("/", { headers });
  }

  if (intent === "save-channel") return redirect(CREATOR_PROFILE_PATH, 307);
  const isWhatsAppAction = intent === "whatsapp-enable" || intent === "whatsapp-disable";
  if (intent !== "save-profile" && !isWhatsAppAction) return { error: "Choose a profile action." };

  const userId = await requireUserId(request, context, url);
  const db = getDbFromContext(context);
  const user = await findUserById(db, userId);
  if (!user?.active || user.deletedAt) {
    const session = await getSession(request.headers.get("Cookie"), context);
    throw redirect("/signin?redirectTo=/dashboard/profile", { headers: { "Set-Cookie": await destroySession(session, context) } });
  }

  const roleFeatureAccess = await getRoleFeatureAccessSettings(db, context);
  const allowedFeatures = getAllowedDashboardFeatures(user.role, roleFeatureAccess);
  if (!canAccessDashboardFeature(user.role, "settings", roleFeatureAccess)) {
    throw redirect(getDashboardLandingPath(allowedFeatures));
  }

  const actionLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "USER_ACTION_LIMITER",
    key: `user:${userId}`,
    localLimit: 60,
    localPeriodSeconds: 60,
  });
  if (actionLimit !== "allowed") {
    const message = actionLimit === "limited"
      ? "You have submitted several requests. Wait a minute and try again."
      : "Usage protection is temporarily unavailable. Please try again shortly.";
    return { error: message };
  }

  if (isWhatsAppAction) {
    if (!canManageWhatsApp(context, user.role)) return { error: "WhatsApp settings are unavailable." };
    const enabling = intent === "whatsapp-enable";
    const phone = normalizeWhatsAppPhone(readText(formData, "whatsappPhone"));
    if (enabling && (!phone || formData.get("whatsappConsent") !== "yes")) {
      return { error: "Enter your WhatsApp number with its country code and confirm your consent." };
    }
    try {
      if (enabling && phone) await saveWhatsAppOptIn(db, userId, phone);
      else await saveWhatsAppOptOut(db, userId);
    } catch {
      return { error: "WhatsApp settings could not be saved. Try again shortly." };
    }
    return { success: enabling ? "WhatsApp updates enabled." : "WhatsApp updates turned off." };
  }

  const name = readText(formData, "name");
  const phone = readText(formData, "phone");
  const hasBillingFields = formData.has("billingEmail") || formData.has("address") || formData.has("zipCode");
  const billingEmail = readText(formData, "billingEmail").toLowerCase();
  const address = readText(formData, "address");
  const zipCode = readText(formData, "zipCode");

  if (!name || name.length > 120) {
    return { error: "Enter a name between 1 and 120 characters." };
  }
  if (phone.length > 32) {
    return { error: "Phone numbers can be up to 32 characters." };
  }
  if (billingEmail && (billingEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail))) {
    return { error: "Enter a valid billing email address." };
  }
  if (address.length > 300) {
    return { error: "Address can be up to 300 characters." };
  }
  if (zipCode.length > 32) {
    return { error: "ZIP / postal code can be up to 32 characters." };
  }

  const profilePatch: Record<string, unknown> = {
    name,
    phone: phone || null,
    updatedAt: new Date(),
  };
  if (hasBillingFields) {
    profilePatch.billingEmail = billingEmail || null;
    profilePatch.address = address || null;
    profilePatch.zipCode = zipCode || null;
  }

  const [updatedUser] = await db
    .update(users)
    .set(profilePatch)
    .where(eq(users.id, userId))
    .returning();

  if (!updatedUser) return { error: "Your profile could not be found. Please sign in again." };
  return { success: "Your profile has been updated." };
}

export default function DashboardProfileRoute() {
  const { user, allowedFeatures, whatsapp } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const displayName = user.name || user.email;
  const projectsEnabled = allowedFeatures.includes("projects");
  const reviewsEnabled = projectsEnabled && allowedFeatures.includes("reviews");
  const canStartProject = projectsEnabled && ["user", "customer"].includes(user.role);

  return (
    <WorkspaceShell
      title="Profile settings"
      subtitle={`${normalizeRole(user.role)} workspace`}
      navItems={clientNavigation(allowedFeatures, user.role)}
      account={{ name: displayName, detail: normalizeRole(user.role), imageUrl: user.profileImageUrl }}
      mobileMenu
      navigationFeedback
      hideMobileHeading
      profileTo={allowedFeatures.includes("settings") ? "/dashboard/profile" : null}
      profileNavAtBottom
      settingsTo={allowedFeatures.includes("settings") ? "/dashboard/settings" : null}
      startProjectTo={canStartProject ? "/dashboard/projects#new-project" : null}
      notificationsTo={reviewsEnabled ? "/dashboard/reviews" : null}
      accountAction={(
        <ConfirmSignOutButton buttonClassName="neo-workspace__signout-trigger">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">logout</span>
        </ConfirmSignOutButton>
      )}
    >
      <div className="mx-auto max-w-4xl">
        <nav className="mb-5 flex flex-wrap gap-2" aria-label="Profile sections">
          <a href="#account-profile" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--workspace-line)] bg-white/55 px-4 text-sm font-bold text-[#30445a] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7157ed]">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person</span>
            Account details
          </a>
          {canUseCreatorProfile(allowedFeatures, user.role) ? <Link id="channel-profile" to={CREATOR_PROFILE_PATH} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--workspace-line)] bg-white/55 px-4 text-sm font-bold text-[#30445a] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7157ed]">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">video_library</span>
            Creator profile
          </Link> : null}
          {whatsapp ? <a href="#whatsapp-updates" className="inline-flex min-h-11 items-center rounded-full border border-[var(--workspace-line)] bg-white/55 px-4 text-sm font-bold text-[#30445a] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7157ed]">WhatsApp updates</a> : null}
        </nav>

        <section id="account-profile" className="neo-workspace__panel scroll-mt-28 rounded-[26px] p-5 sm:p-7" aria-labelledby="profile-settings-title">
          <div className="border-b border-white/70 pb-5 sm:pb-6">
            <p className="neo-workspace__eyebrow">Your account</p>
            <h2 id="profile-settings-title" className="neo-workspace__module-title site-section-title mt-1">Account details</h2>
            <p className="neo-workspace__module-copy mt-1">Contact information and sign-in details for your workspace.</p>
          </div>

          <Form method="post" className="mt-5 grid gap-4 sm:mt-6 sm:grid-cols-2 sm:gap-5">
            <input type="hidden" name="intent" value="save-profile" />
            {actionData?.error ? <p className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">{actionData.error}</p> : null}
            {actionData?.success ? <p className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700" role="status">{actionData.success}</p> : null}
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              Full name
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold outline-none disabled:opacity-60"
                type="text"
                name="name"
                autoComplete="name"
                maxLength={120}
                required
                defaultValue={user.name || ""}
                disabled={isSubmitting}
              />
            </label>
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              Email address
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold text-[#7b8792] outline-none"
                type="email"
                autoComplete="email"
                value={user.email}
                readOnly
                aria-describedby="profile-email-note"
              />
              <span id="profile-email-note" className="text-[10px] font-medium">Contact support to change your sign-in email.</span>
            </label>
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              Phone number <span className="font-medium">(optional)</span>
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold outline-none disabled:opacity-60"
                type="tel"
                name="phone"
                autoComplete="tel"
                maxLength={32}
                defaultValue={user.phone || ""}
                disabled={isSubmitting}
              />
            </label>
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              Billing email <span className="font-medium">(optional)</span>
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold outline-none disabled:opacity-60"
                type="email"
                name="billingEmail"
                autoComplete="email"
                maxLength={254}
                placeholder={user.email}
                defaultValue={user.billingEmail || ""}
                disabled={isSubmitting}
              />
            </label>
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              Street address <span className="font-medium">(optional)</span>
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold outline-none disabled:opacity-60"
                type="text"
                name="address"
                autoComplete="street-address"
                maxLength={300}
                placeholder="Street, apartment, city, state"
                defaultValue={user.address || ""}
                disabled={isSubmitting}
              />
            </label>
            <label className="grid gap-2 text-xs font-black text-[#536779]">
              ZIP / Postal code <span className="font-medium">(optional)</span>
              <input
                className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm font-bold outline-none disabled:opacity-60"
                type="text"
                name="zipCode"
                autoComplete="postal-code"
                maxLength={32}
                placeholder="10001"
                defaultValue={user.zipCode || ""}
                disabled={isSubmitting}
              />
            </label>
            <div className="sm:col-span-2 sm:flex sm:justify-end">
              <button type="submit" disabled={isSubmitting} className="neo-workspace__profile-submit inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-black disabled:opacity-60 sm:w-auto">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check</span>
                {isSubmitting ? "Saving…" : "Save profile"}
              </button>
            </div>
          </Form>
        </section>

        {whatsapp ? <WhatsAppPreferences phone={whatsapp.phone} enabled={whatsapp.enabled} /> : null}

      </div>
    </WorkspaceShell>
  );
}

function WhatsAppPreferences({ phone, enabled }: { phone: string; enabled: boolean }) {
  const preference = useFetcher<typeof action>();
  const saving = preference.state !== "idle";

  return (
    <section id="whatsapp-updates" className="neo-workspace__panel mt-5 scroll-mt-28 rounded-[26px] p-5 sm:p-7" aria-labelledby="whatsapp-title">
      <h2 id="whatsapp-title" className="neo-workspace__module-title site-section-title">WhatsApp updates</h2>
      <p className="neo-workspace__module-copy mt-1">Get payment confirmations and a message when a video is ready for review.</p>
      {preference.data?.error ? <p className="mt-3 text-sm font-bold text-red-700" role="alert">{preference.data.error}</p> : null}
      {preference.data?.success ? <p className="mt-3 text-sm font-bold text-emerald-700" role="status">{preference.data.success}</p> : null}
      {enabled ? (
        <preference.Form method="post" className="mt-4 grid gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
          <p className="text-sm font-semibold neo-ink">Updates are on for {phone}.</p>
          <button className="neo-workspace__secondary-action min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60" name="intent" value="whatsapp-disable" disabled={saving}>Turn off WhatsApp updates</button>
        </preference.Form>
      ) : (
        <preference.Form method="post" className="mt-4 grid gap-3">
          <input type="hidden" name="intent" value="whatsapp-enable" />
          <label className="grid max-w-sm gap-2 text-sm font-bold neo-ink">
            Your WhatsApp number
            <input className="neo-workspace__profile-input h-12 w-full rounded-xl px-4 text-sm outline-none" name="whatsappPhone" type="tel" maxLength={32} autoComplete="tel" required defaultValue={phone} aria-describedby="whatsapp-phone-hint" />
            <span id="whatsapp-phone-hint" className="neo-muted text-xs font-medium">Include your country code, such as +880.</span>
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm neo-ink">
            <input className="h-4 w-4 shrink-0" type="checkbox" name="whatsappConsent" value="yes" required />
            I agree to receive EdiCut order and project updates on my WhatsApp number.
          </label>
          <button type="submit" className="neo-workspace__profile-submit min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60 sm:justify-self-start" disabled={saving}>Enable WhatsApp updates</button>
        </preference.Form>
      )}
    </section>
  );
}

function normalizeRole(role: string) {
  const labels: Record<string, string> = {
    admin: "Administrator",
    manager: "Editor manager",
    project_manager: "Editor manager",
    editor: "Editor",
    customer_support: "Customer support",
    affiliate: "Affiliate marketer",
    client: "Client",
    user: "Client",
  };

  return labels[role] ?? role.replace(/[_-]/g, " ");
}
