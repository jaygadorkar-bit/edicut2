import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, redirect, useActionData, useLoaderData } from "react-router";
import { findUserById } from "@edicut/db/repositories/users";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { ConfirmSignOutButton } from "../components/ConfirmSignOutButton";
import { SubscriptionList, SubscriptionPagination } from "../components/SubscriptionList";
import { getDbFromContext } from "../lib/db.server";
import { destroySession, getSession, requireUserId } from "../lib/session.server";
import { getRoleFeatureAccessSettings } from "../lib/site-settings.server";
import { getAllowedDashboardFeatures, getDashboardLandingPath } from "../lib/role-feature-access";
import { clientNavigation } from "../lib/client-workspace-navigation";
import { deleteUnpaidSubscription, getOwnedUnpaidSubscriptionById, isMissingCustomerSubscriptionSchema, isSameSiteMutation, listCustomerSubscriptions, readSubscriptionForm, subscriptionPage } from "../lib/customer-subscriptions.server";
import { consumeUsageLimit, requestBodyExceedsLimit } from "../lib/usage-protection.server";
import { isWorkspaceRecordId } from "../lib/workspace";
import { notifyOrderCancelledEvent, runMailTask } from "../lib/mail-templates.server";
import { cancelUnpaidNickyPaymentRequest, getNickyConfig } from "../lib/nicky.server";

export const meta: MetaFunction = () => [{ title: "Subscriptions | EdiCut" }, { name: "robots", content: "noindex,nofollow" }];
export function headers() { return { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }; }

async function customerAccess({ request, url, context }: LoaderFunctionArgs) {
  const id = await requireUserId(request, context, url);
  const db = getDbFromContext(context);
  const user = await findUserById(db, id);
  if (!user?.active || user.deletedAt) {
    const session = await getSession(request.headers.get("Cookie"), context);
    throw redirect("/signin?redirectTo=/dashboard/subscriptions", {
      headers: { "Set-Cookie": await destroySession(session, context) },
    });
  }
  const features = getAllowedDashboardFeatures(user.role, await getRoleFeatureAccessSettings(db, context));
  if (!features.includes("billing")) throw redirect(getDashboardLandingPath(features));
  return { db, user, features };
}

export async function loader(args: LoaderFunctionArgs) {
  const { db, user, features } = await customerAccess(args);
  const eventId = args.url.searchParams.get("event") || undefined;
  if (eventId && !isWorkspaceRecordId(eventId)) throw new Response("Purchase not found.", { status: 404 });
  const page = eventId ? 1 : subscriptionPage(args.request);
  let records: Awaited<ReturnType<typeof listCustomerSubscriptions>> = [];
  let purchaseHistoryAvailable = true;
  try {
    records = await listCustomerSubscriptions(db, user.id, page, eventId);
  } catch (error) {
    if (!isMissingCustomerSubscriptionSchema(error)) throw error;
    purchaseHistoryAvailable = false;
  }
  return { user: { name: user.name, email: user.email, role: user.role, profileImageUrl: user.profileImageUrl }, features, records: records.slice(0, 25), page, hasNext: records.length > 25, purchaseHistoryAvailable, eventId };
}

export async function action(args: ActionFunctionArgs) {
  const { request, context } = args;
  if (!isSameSiteMutation(request)) return { error: "Please submit changes from this site." };
  if (requestBodyExceedsLimit(request, 4096)) return { error: "This request is too large." };
  const { db, user } = await customerAccess(args);
  const limit = await consumeUsageLimit({ request, context, bindingName: "USER_ACTION_LIMITER", key: `user:${user.id}`, localLimit: 60, localPeriodSeconds: 60 });
  if (limit !== "allowed") return { error: "Please wait a minute and try again." };
  const form = await readSubscriptionForm(request, 4096);
  if (!form) return { error: "Submit a valid purchase form under 4 KB." };
  if (form.get("intent") !== "delete-unpaid") return { error: "This purchase action is not available." };
  try {
    const subscriptionId = String(form.get("subscriptionId") || "");
    const saved = await getOwnedUnpaidSubscriptionById(db, user.id, subscriptionId);
    if (!saved) return { error: "This unpaid package selection is no longer available. Paid subscriptions cannot be deleted." };
    let cancelledNickyRequestShortId: string | undefined;
    if (saved.paymentProvider === "nicky" && saved.nickyPaymentRequestId && saved.nickyPaymentRequestShortId && saved.nickyAssetId) {
      const config = getNickyConfig(context);
      if (!config || !await cancelUnpaidNickyPaymentRequest({
        config, orderId: saved.id, requestId: saved.nickyPaymentRequestId, requestShortId: saved.nickyPaymentRequestShortId,
        assetId: saved.nickyAssetId, amountCents: saved.amountCents,
      })) {
        return { error: "This Nicky request could not be canceled. If you sent any funds, check your payment status or contact support." };
      }
      cancelledNickyRequestShortId = saved.nickyPaymentRequestShortId;
    }
    const removed = await deleteUnpaidSubscription(db, user.id, subscriptionId, cancelledNickyRequestShortId);
    if (removed) {
      await runMailTask(context, () =>
        notifyOrderCancelledEvent(db, context, {
          subscriptionId,
          reason: "Cancelled by customer before payment",
        }),
      );
    }
    return removed ? { success: "Unpaid package selection removed." } : { error: "This unpaid package selection is no longer available. Paid subscriptions cannot be deleted." };
  } catch {
    console.error("Unable to delete unpaid subscription");
    return { error: "Your unpaid package selection could not be removed. Please try again." };
  }
}

export default function SubscriptionsRoute() {
  const { user, features, records, page, hasNext, purchaseHistoryAvailable, eventId } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const reviewsEnabled = features.includes("projects") && features.includes("reviews");
  const canStartProject = features.includes("projects") && ["user", "customer"].includes(user.role);
  return <WorkspaceShell title="Subscriptions" navItems={clientNavigation(features, user.role)}
    account={{ name: user.name || user.email, detail: user.email, imageUrl: user.profileImageUrl }} mobileMenu navigationFeedback hideHeaderTitle profileTo={features.includes("settings") ? "/dashboard/profile" : null} profileNavAtBottom settingsTo={features.includes("settings") ? "/dashboard/settings" : null} startProjectTo={canStartProject ? "/dashboard/projects#new-project" : null} notificationsTo={reviewsEnabled ? "/dashboard/reviews" : null}
    accountAction={<ConfirmSignOutButton buttonClassName="neo-workspace__signout-trigger"><span className="material-symbols-outlined" aria-hidden="true">logout</span></ConfirmSignOutButton>}>
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="site-section-title">Subscriptions</h2><p className="mt-2 max-w-xl text-sm text-slate-600">Review your subscriptions and package selections, including their payment status. Issued payment requests stay attached to their orders until paid or canceled.</p></div>
      <Link to="/pricing" className="inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 text-sm font-bold text-white">Choose a package</Link>
    </div>
    {result ? <p role={result.error ? "alert" : "status"} className={`mb-5 rounded-xl p-4 text-sm ${result.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{result.error || result.success}</p> : null}
    {eventId ? <p className="mb-4 text-sm text-slate-600">Showing the selected purchase. <Link to="/dashboard/subscriptions" className="underline">View all purchases</Link></p> : null}
    {purchaseHistoryAvailable ? <>
      {records.some(record => record.status === "paid") && features.includes("projects") ? <Link to="/dashboard/projects" className="neo-workspace__panel mb-5 flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-sm font-bold">Your paid package is on file. View your project workspace for the next step.<span aria-hidden="true">→</span></Link> : null}
      <SubscriptionList rows={records.map(subscription => ({ subscription }))} />
      <SubscriptionPagination page={page} hasNext={hasNext} />
    </> : <div className="neo-workspace__panel rounded-2xl p-5" role="status">
      <h3 className="font-bold">Purchase history is temporarily unavailable</h3>
      <p className="mt-2 text-sm text-slate-600">Your subscription records have not been changed. Please try again later or <Link to="/contact" className="underline underline-offset-4">contact us for help</Link>.</p>
    </div>}
  </WorkspaceShell>;
}
