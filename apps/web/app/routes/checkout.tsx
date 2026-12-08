import type { ActionFunctionArgs, LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, Link, redirect, useActionData, useFetcher, useLoaderData, useLocation, useNavigation } from "react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CreditCard, ShieldCheck, Wallet } from "lucide-react";
import { and, eq } from "drizzle-orm";
import { customerSubscriptions as subscriptionsTable, users as usersTable } from "@edicut/db/schema";
import { CountrySelect } from "../components/CountrySelect";
import { getDbFromContext } from "../lib/db.server";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { requireUserId } from "../lib/session.server";
import { consumeUsageLimit, requestBodyExceedsLimit } from "../lib/usage-protection.server";
import { findAffiliateByCode, findCouponForQuote, isMissingMarketingSchema, normalizeMarketingCode } from "../lib/marketing.server";
import { readAffiliateReferral, isReferralWithinWindow } from "../lib/affiliate-referral.server";
import { loadAffiliateProgram, attributeAffiliateSubscription, isMissingAffiliateSchema } from "../lib/affiliate-program.server";
import { getCheckoutTotal, getHiddenCheckoutPackage, getIncludedEditorCount, getIncludedPackageStaffing, type EditingPackage } from "../lib/subscriptions";
import { configuredEditingPackage, getPricingPackages } from "../lib/pricing.server";
import {
  countryCallingCode,
  countryName,
  updatePhoneForCountryChange,
  validateCardBillingDetails,
  type CardBillingDetails,
  type CardBillingFieldErrors,
} from "../lib/checkout-contact";
import { isCheckoutDemoMode } from "../lib/checkout-demo.server";
import {
  claimCryptomusInvoice,
  claimNickyPaymentRequest,
  getLatestCustomerContact,
  getOwnedSubscription,
  getUnpaidSubscriptionForPackage,
  getUserBillingProfile,
  hasNickySubscriptionSchema,
  isSameSiteMutation,
  readSubscriptionForm,
  releaseCancelledNickyPaymentRequest,
  saveCryptomusInvoice,
  saveNickyPaymentRequest,
  saveUnpaidSubscription,
  type UserBillingProfile,
} from "../lib/customer-subscriptions.server";
import { createCryptomusInvoice, getCryptomusConfig, isCryptomusCheckoutEnabled } from "../lib/cryptomus.server";
import { isActiveCryptomusInvoice } from "../lib/cryptomus";
import { isNickyPaymentUrl } from "../lib/nicky";
import { cancelNickyPaymentRequest, cancelUnpaidNickyPaymentRequest, createNickyPaymentRequest, getNickyConfig } from "../lib/nicky.server";
import { reconcileNickyPayment } from "../lib/nicky-orders.server";
import { queueTelegramOrderNotice } from "../lib/telegram-notifications.server";
import { scheduleApplicationErrorCapture } from "../lib/application-error-log.server";
import {
  notifyOrderCreatedEvent,
  notifySubscriptionInvoiceSent,
  runMailTask,
} from "../lib/mail-templates.server";
import { PackageAddOns } from "../components/site/PackageAddOns";
import { packageAddOnQuery, packageAddOnTotal, parsePackageAddOns, savedPackageAddOns, selectedPackageAddOns } from "../lib/package-addons";
import addOnStyles from "../styles/package-addons.css?url";
import checkoutStyles from "../styles/checkout.css?url";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: addOnStyles },
  { rel: "stylesheet", href: checkoutStyles },
];

type CouponPreview = { code: string; subtotalCents: number; discountCents: number; discountedTotalCents: number };
type CheckoutActionData = {
  error?: string;
  couponCode?: string;
  couponError?: string;
  couponPreview?: CouponPreview;
  demoResult?: "success";
  demoProvider?: CryptoProvider;
  cardDemoResult?: "saved";
  cardFieldErrors?: CardBillingFieldErrors;
  cardValues?: CardBillingDetails;
  paymentPending?: boolean;
};
type CouponAffiliate = { id: string; userId: string; code: string; commissionRateBps: number };
type ResolvedCouponActionData = CheckoutActionData & { affiliate: CouponAffiliate | null };
type PaymentOption = "crypto" | "card";
type CryptoProvider = "cryptomus" | "nicky";
const COUPON_UNAVAILABLE_NOTICE = "Coupons are temporarily unavailable. Remove the code to continue, or try again later.";
const PAYMENT_UNAVAILABLE_NOTICE = "Cryptocurrency payment is temporarily unavailable. Please try again shortly.";
const MANAGER_ASSIGNMENT_NOTICE = "Your project manager will be assigned after the payment is complete.";

function publicCouponActionData({ error, couponCode, couponError, couponPreview }: ResolvedCouponActionData): CheckoutActionData {
  return { error, couponCode, couponError, couponPreview };
}

async function getCheckoutPackage(slug: string | undefined, context: LoaderFunctionArgs["context"]): Promise<EditingPackage | null> {
  if (!slug) return null;
  const hiddenPackage = getHiddenCheckoutPackage(slug);
  if (hiddenPackage) return hiddenPackage;
  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const packages = await getPricingPackages(db, context);
  return configuredEditingPackage(slug, packages);
}

function purchaseLabel(packageType: EditingPackage["packageType"]) {
  return packageType === "monthly" ? "Monthly editing package" : "Single video edit";
}

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  {
    title: loaderData?.editingPackage
      ? `${loaderData.editingPackage.name} ${loaderData.cardStep ? "card billing details" : loaderData.paymentStep ? "checkout" : "package review"} | EdiCut`
      : "Checkout | EdiCut",
  },
  { name: "description", content: "Review your EdiCut video-editing package and payment details." },
  { name: "robots", content: "noindex, nofollow, noarchive" },
];

export function headers() { return { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }; }

async function quoteCoupon(context: LoaderFunctionArgs["context"], code: string, subtotalCents: number, userId: string): Promise<ResolvedCouponActionData> {
  const normalized = normalizeMarketingCode(code);
  if (!normalized) return { couponCode: code.trim().toUpperCase(), couponError: "Enter a valid coupon code.", affiliate: null };
  try {
    const quote = await findCouponForQuote(getDbFromContext(context), normalized, subtotalCents, userId);
    if ("error" in quote) return { couponCode: normalized, couponError: quote.error, affiliate: null };
    return { couponCode: quote.coupon.code, couponPreview: {
      code: quote.coupon.code, subtotalCents, discountCents: quote.discountCents, discountedTotalCents: quote.discountedTotalCents,
    }, affiliate: quote.affiliate ?? null };
  } catch (error) {
    if (!isMissingMarketingSchema(error)) console.error("Checkout coupon validation failed");
    return { couponCode: normalized, couponError: COUPON_UNAVAILABLE_NOTICE, affiliate: null };
  }
}

export async function loader({ request, url, params, context }: LoaderFunctionArgs) {
  const demoMode = isCheckoutDemoMode(context, url.href);
  const editingPackage = await getCheckoutPackage(params.slug, context);
  if (!editingPackage) throw new Response("Package not found", { status: 404 });
  const userId = await requireUserId(request, context, `${url.pathname}${url.search}`);
  const stepParam = url.searchParams.get("step");
  const cardStep = stepParam === "card";
  const paymentStep = stepParam === "payment" || cardStep;
  const cardRequested = cardStep && url.searchParams.get("requested") === "1";
  const savedSubscription = !demoMode && (paymentStep || url.searchParams.has("subscription"))
    ? await getOwnedSubscription(getDbFromContext(context), userId, url.searchParams.get("subscription") || "", editingPackage.slug)
    : null;
  if (paymentStep && !savedSubscription && !demoMode) {
    const review = new URLSearchParams(url.searchParams);
    review.delete("step"); review.delete("subscription"); review.delete("demo"); review.delete("demo_result"); review.delete("requested"); review.delete("method");
    throw redirect(`/checkout/${editingPackage.slug}${review.size ? `?${review}` : ""}`);
  }
  if (savedSubscription?.status === "paid") throw redirect("/dashboard/projects");
  if (!demoMode && paymentStep && url.searchParams.get("payment") === "reported"
    && savedSubscription?.paymentProvider === "nicky" && savedSubscription.status === "unpaid"
    && savedSubscription.nickyPaymentRequestId && savedSubscription.nickyPaymentRequestShortId && savedSubscription.nickyAssetId) {
    let settled = false;
    try {
      const config = getNickyConfig(context);
      if (config) {
        settled = await reconcileNickyPayment(getDbFromContext(context), context, config, savedSubscription);
      }
    } catch (error) {
      scheduleApplicationErrorCapture(context, request, error);
    }
    if (settled) throw redirect("/dashboard/projects");
  }
  if (cardStep && savedSubscription?.paymentProvider === "nicky") {
    throw redirect(`/checkout/${editingPackage.slug}?step=payment&subscription=${savedSubscription.id}`);
  }
  const requestedMethod = url.searchParams.get("method");
  const initialPaymentOption: PaymentOption = requestedMethod === "crypto"
    ? "crypto"
    : requestedMethod === "card"
      ? "card"
      : savedSubscription?.paymentProvider === "nicky" || savedSubscription?.paymentProvider === "cryptomus"
        ? "crypto"
        : "card";

  let nickyEnabled = false;
  let cryptomusEnabled = false;
  if (!demoMode && paymentStep && savedSubscription?.paymentProvider !== "cryptomus") {
    try {
      nickyEnabled = Boolean(getNickyConfig(context)) && await hasNickySubscriptionSchema(getDbFromContext(context));
    } catch {
      nickyEnabled = false;
    }
  }
  if (!demoMode && paymentStep) {
    try {
      const config = getCryptomusConfig(context);
      const allowCryptomus = isCryptomusCheckoutEnabled(context) || savedSubscription?.paymentProvider === "cryptomus";
      cryptomusEnabled = Boolean(config?.appUrl.startsWith("https://")) && allowCryptomus;
    } catch {
      cryptomusEnabled = false;
    }
  }

  let billingProfile: UserBillingProfile | null = null;
  if (cardStep && !demoMode) {
    try {
      const db = getDbFromContext(context);
      billingProfile = await getUserBillingProfile(db, userId);
      if (billingProfile && (!billingProfile.country || !billingProfile.phone)) {
        const latest = await getLatestCustomerContact(db, userId);
        if (latest) {
          billingProfile = {
            ...billingProfile,
            country: billingProfile.country || latest.country || "",
            phone: billingProfile.phone || latest.phone || "",
          };
        }
      }
    } catch {
      console.error("Unable to load saved billing profile");
    }
  }

  // Old links may still contain the retired thumbnail add-on; thumbnails now come with every package.
  const reviewAddOnIds = url.searchParams.has("addon") ? url.searchParams.getAll("addon").filter(id => id !== "thumbnail")
    : selectedPackageAddOns(savedPackageAddOns(savedSubscription?.addOns).map(item => item.id), editingPackage.packageType, editingPackage.slug).map(item => item.id);
  const addOns = paymentStep && savedSubscription ? savedPackageAddOns(savedSubscription.addOns)
    : parsePackageAddOns(reviewAddOnIds, editingPackage.packageType, editingPackage.slug);
  if (!addOns) throw new Response("Invalid package add-ons", { status: 400 });
  const totalCents = paymentStep && savedSubscription?.subtotalCents != null
    ? savedSubscription.subtotalCents
    : Math.round(getCheckoutTotal(editingPackage) * 100) + packageAddOnTotal(addOns);
  const total = totalCents / 100;
  const couponCode = (url.searchParams.get("coupon") || (paymentStep ? savedSubscription?.couponCode : "") || "").trim().toUpperCase().slice(0, 32);
  let coupon: CheckoutActionData = {};
  if (couponCode && (!paymentStep || demoMode)) {
    const limit = await consumeUsageLimit({ context, request, bindingName: "USER_ACTION_LIMITER", key: `${demoMode ? "demo" : "user"}:${userId}`, localLimit: 60, localPeriodSeconds: 60 });
    coupon = limit === "allowed" ? publicCouponActionData(await quoteCoupon(context, couponCode, totalCents, userId))
      : { couponCode, couponError: limit === "limited" ? "You have made several requests. Wait a minute and try again." : "Usage protection is temporarily unavailable. Please try again shortly." };
  }
  const referral = demoMode ? null : await readAffiliateReferral(request, context);
  const referralSettings = referral ? await loadAffiliateProgram(getDbFromContext(context)) : null;
  const rememberedCode = referral && referralSettings && isReferralWithinWindow(referral, referralSettings.settings.attributionDays) ? referral.code : "";
  const demoPreview = new URL(url.pathname, url.origin);
  demoPreview.searchParams.set("step", "payment");
  demoPreview.searchParams.set("demo", "1");
  return {
    editingPackage, total, addOns, coupon, couponCode,
    paymentStep, cardStep, cardRequested, initialPaymentOption, billingProfile, nickyEnabled, cryptomusEnabled,
    savedSubscription, demoMode,
    demoPaymentHref: paymentStep && !demoMode && isCheckoutDemoMode(context, demoPreview.href)
      ? `${demoPreview.pathname}${demoPreview.search}` : null,
    gatewayError: url.searchParams.get("gateway") === "unavailable",
    affiliateCode: normalizeMarketingCode(url.searchParams.get("ref") || savedSubscription?.affiliateCode || rememberedCode) || "",
  };
}

export async function action({ request, url, params, context }: ActionFunctionArgs): Promise<CheckoutActionData | Response> {
  const userId = await requireUserId(request, context, `${url.pathname}${url.search}`);
  if (!isSameSiteMutation(request)) return Response.json({ error: "Please submit checkout from this site." }, { status: 403 });
  if (requestBodyExceedsLimit(request, 64 * 1024)) return { error: "Checkout request is too large." };
  const demoMode = isCheckoutDemoMode(context, url.href);
  const actionLimit = await consumeUsageLimit({ context, request, bindingName: "USER_ACTION_LIMITER", key: `${demoMode ? "demo" : "user"}:${userId}`, localLimit: 60, localPeriodSeconds: 60 });
  if (actionLimit !== "allowed") return { error: actionLimit === "limited"
    ? "You have made several requests. Wait a minute and try again."
    : "Usage protection is temporarily unavailable. Please try again shortly." };
  const formData = await readSubscriptionForm(request, 64 * 1024);
  if (!formData) return { error: "Submit a valid checkout form under 64 KB." };
  const intent = formData.get("intent");
  if (intent === "simulate-demo-payment") {
    if (!demoMode) {
      return Response.json({ error: "Demo checkout is unavailable." }, { status: 403 });
    }
    const editingPackage = await getCheckoutPackage(params.slug, context);
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug) {
      return { error: "Choose a valid package before simulating payment." };
    }
    const demoProvider = formData.get("cryptoProvider");
    if (demoProvider === "nicky") {
      if (formData.get("nickyDataConsent") !== "yes") return { error: "Confirm the Nicky consent step to continue the simulation." };
      return { demoResult: "success", demoProvider };
    }
    if (demoProvider !== null && demoProvider !== "cryptomus") return { error: "Choose a supported crypto provider." };
    return { demoResult: "success" };
  }
  if (intent === "save-card-billing") {
    const editingPackage = await getCheckoutPackage(params.slug, context);
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug) {
      return { error: "Choose a valid package before saving billing details." };
    }
    const validation = validateCardBillingDetails({
      fullName: String(formData.get("fullName") || ""),
      email: String(formData.get("email") || ""),
      country: String(formData.get("country") || ""),
      phone: String(formData.get("phone") || ""),
      address: String(formData.get("address") || ""),
      zipCode: String(formData.get("zipCode") || ""),
    });
    if ("error" in validation) {
      return { error: validation.error, cardFieldErrors: validation.fieldErrors, cardValues: validation.values };
    }
    if (demoMode) {
      return { cardDemoResult: "saved", cardValues: validation.value };
    }
    const subscriptionId = String(formData.get("subscriptionId") || "");
    if (!subscriptionId) {
      return { error: "Select a saved package before submitting billing details.", cardValues: validation.value };
    }
    const db = getDbFromContext(context);
    const saved = await getOwnedSubscription(db, userId, subscriptionId, editingPackage.slug);
    if (!saved || saved.status !== "unpaid" || saved.paymentProvider === "nicky") {
      return { error: "This order could not be found or is already paid.", cardValues: validation.value };
    }
    try {
      const now = new Date();
      await db.update(usersTable).set({
        name: validation.value.fullName,
        billingEmail: validation.value.email,
        country: countryName(validation.value.country),
        phone: validation.value.phone,
        address: validation.value.address,
        zipCode: validation.value.zipCode,
        updatedAt: now,
      }).where(eq(usersTable.id, userId));
      await db.update(subscriptionsTable).set({
        country: validation.value.country,
        phone: validation.value.phone,
        updatedAt: now,
      }).where(and(eq(subscriptionsTable.id, saved.id), eq(subscriptionsTable.ownerId, userId)));
      queueTelegramOrderNotice(context, {
        orderId: saved.id,
        kind: editingPackage.packageType === "monthly" ? "subscription" : "single",
        summary: `Card payment link requested — ${purchaseLabel(editingPackage.packageType)}: ${saved.planName}`,
        amountCents: saved.amountCents,
        currency: saved.currency,
      }, db);
      await runMailTask(context, () =>
        notifyOrderCreatedEvent(db, context, {
          subscriptionId: saved.id,
          ownerId: userId,
          customerName: validation.value.fullName,
          recipientEmail: validation.value.email,
          planName: saved.planName || editingPackage.name,
          amountCents: saved.amountCents,
          currency: saved.currency || "USD",
        }),
      );
      return redirect(`/checkout/${editingPackage.slug}?step=card&subscription=${saved.id}&requested=1`);
    } catch {
      console.error("Unable to save card billing profile details");
      return { error: "Your billing details could not be saved. Please try again shortly.", cardValues: validation.value };
    }
  }
  if (intent === "create-cryptomus-invoice" && demoMode) {
    return Response.json({ error: "Live Cryptomus payments are disabled in demo mode." }, { status: 403 });
  }
  if (intent === "create-cryptomus-invoice") {
    const editingPackage = await getCheckoutPackage(params.slug, context);
    const subscriptionId = String(formData.get("subscriptionId") || "");
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug || !subscriptionId) {
      return { error: PAYMENT_UNAVAILABLE_NOTICE };
    }
    const db = getDbFromContext(context);
    const saved = await getOwnedSubscription(db, userId, subscriptionId, editingPackage.slug);
    if (!saved || saved.status !== "unpaid" || saved.paymentProvider === "nicky") return { error: PAYMENT_UNAVAILABLE_NOTICE };
    if (saved.paymentProvider !== "cryptomus" && !isCryptomusCheckoutEnabled(context)) return { error: PAYMENT_UNAVAILABLE_NOTICE };
    if (saved.cryptomusInvoiceUuid && isActiveCryptomusInvoice(saved.cryptomusPaymentUrl, saved.cryptomusInvoiceExpiresAt)) {
      return redirect(saved.cryptomusPaymentUrl!);
    }
    let config: ReturnType<typeof getCryptomusConfig>;
    try {
      config = getCryptomusConfig(context);
    } catch {
      return { error: PAYMENT_UNAVAILABLE_NOTICE };
    }
    if (!config?.appUrl.startsWith("https://")) return { error: PAYMENT_UNAVAILABLE_NOTICE };
    try {
      if (saved.paymentProvider !== "cryptomus") {
        const claimed = await claimCryptomusInvoice(db, saved.id, saved.amountCents);
        if (!claimed) {
          const latest = await getOwnedSubscription(db, userId, saved.id, editingPackage.slug);
          if (!latest || latest.status !== "unpaid" || latest.paymentProvider !== "cryptomus") return { error: PAYMENT_UNAVAILABLE_NOTICE };
          if (latest.cryptomusInvoiceUuid && isActiveCryptomusInvoice(latest.cryptomusPaymentUrl, latest.cryptomusInvoiceExpiresAt)) return redirect(latest.cryptomusPaymentUrl!);
        }
      }
      const savedExpiry = saved.cryptomusInvoiceExpiresAt ? new Date(saved.cryptomusInvoiceExpiresAt).valueOf() : null;
      const refresh = saved.paymentProvider === "cryptomus" && (savedExpiry !== null
        ? savedExpiry <= Date.now()
        : new Date(saved.updatedAt).valueOf() <= Date.now() - 60 * 60 * 1000);
      const invoice = await createCryptomusInvoice({
        config, orderId: saved.id, amountCents: saved.amountCents, packageSlug: editingPackage.slug,
        refresh,
      });
      const stored = await saveCryptomusInvoice(db, {
        id: saved.id, amountCents: saved.amountCents, invoiceUuid: invoice.uuid,
        paymentUrl: invoice.url, expiresAt: invoice.expiresAt, refresh,
      });
      if (!stored) {
        const latest = await getOwnedSubscription(db, userId, saved.id, editingPackage.slug);
        if (latest?.cryptomusInvoiceUuid === invoice.uuid && isActiveCryptomusInvoice(latest.cryptomusPaymentUrl, latest.cryptomusInvoiceExpiresAt)) return redirect(latest.cryptomusPaymentUrl!);
        return { error: "The payment link was created but could not be saved. Refresh this page to retry safely." };
      }
      if (!saved.cryptomusInvoiceUuid) {
        await runMailTask(context, () =>
          notifySubscriptionInvoiceSent(db, context, {
            subscriptionId: saved.id,
            paymentUrl: invoice.url,
          }),
        );
      }
      return redirect(invoice.url);
    } catch {
      console.error("Cryptomus invoice creation failed");
      return { error: "The crypto payment page could not be created. Please try again." };
    }
  }
  if (intent === "create-nicky-payment-request" && demoMode) {
    return Response.json({ error: "Live Nicky payments are disabled in demo mode." }, { status: 403 });
  }
  if (intent === "check-nicky-payment") {
    if (demoMode) return Response.json({ error: PAYMENT_UNAVAILABLE_NOTICE }, { status: 403 });
    const editingPackage = await getCheckoutPackage(params.slug, context);
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug) return { error: PAYMENT_UNAVAILABLE_NOTICE };
    try {
      const db = getDbFromContext(context);
      const saved = await getOwnedSubscription(db, userId, String(formData.get("subscriptionId") || ""), editingPackage.slug);
      if (!saved || saved.paymentProvider !== "nicky") return { error: PAYMENT_UNAVAILABLE_NOTICE };
      if (saved.status === "paid") return redirect("/dashboard/projects");
      const config = getNickyConfig(context);
      if (!config) return { error: PAYMENT_UNAVAILABLE_NOTICE };
      return await reconcileNickyPayment(db, context, config, saved)
        ? redirect("/dashboard/projects")
        : { paymentPending: true };
    } catch (error) {
      scheduleApplicationErrorCapture(context, request, error);
      return { error: "EdiCut could not verify this payment. If you already sent it, check again before sending another payment." };
    }
  }
  if (intent === "switch-nicky-to-card") {
    if (demoMode) return Response.json({ error: PAYMENT_UNAVAILABLE_NOTICE }, { status: 403 });
    const editingPackage = await getCheckoutPackage(params.slug, context);
    const subscriptionId = String(formData.get("subscriptionId") || "");
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug || !subscriptionId) {
      return { error: PAYMENT_UNAVAILABLE_NOTICE };
    }
    try {
      const db = getDbFromContext(context);
      const saved = await getOwnedSubscription(db, userId, subscriptionId, editingPackage.slug);
      if (!saved || saved.paymentProvider !== "nicky") return { error: PAYMENT_UNAVAILABLE_NOTICE };
      if (saved.status === "paid") return redirect("/dashboard/projects");
      let cancelledShortId: string | undefined;
      if (saved.nickyPaymentRequestId && saved.nickyPaymentRequestShortId && saved.nickyAssetId) {
        const config = getNickyConfig(context);
        if (!config || !await cancelUnpaidNickyPaymentRequest({
          config,
          orderId: saved.id,
          requestId: saved.nickyPaymentRequestId,
          requestShortId: saved.nickyPaymentRequestShortId,
          assetId: saved.nickyAssetId,
          amountCents: saved.amountCents,
        })) {
          return { error: "This Nicky request could not be canceled. If you already sent funds, click Check payment status instead." };
        }
        cancelledShortId = saved.nickyPaymentRequestShortId;
      }
      const released = await releaseCancelledNickyPaymentRequest(db, userId, saved.id, cancelledShortId);
      if (!released) {
        return { error: "This order could not be switched to card right now. Refresh the page to check its status." };
      }
      return redirect(`/checkout/${editingPackage.slug}?step=card&subscription=${saved.id}`);
    } catch (error) {
      scheduleApplicationErrorCapture(context, request, error);
      return { error: "EdiCut could not cancel this Nicky link right now. Refresh the page and try again." };
    }
  }
  if (intent === "create-nicky-payment-request") {
    const editingPackage = await getCheckoutPackage(params.slug, context);
    const subscriptionId = String(formData.get("subscriptionId") || "");
    if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug || !subscriptionId) {
      return { error: PAYMENT_UNAVAILABLE_NOTICE };
    }
    const db = getDbFromContext(context);
    const saved = await getOwnedSubscription(db, userId, subscriptionId, editingPackage.slug);
    if (!saved || saved.status !== "unpaid" || saved.paymentProvider === "cryptomus" || saved.amountCents < 1) {
      return { error: PAYMENT_UNAVAILABLE_NOTICE };
    }
    if (saved.paymentProvider === "nicky" && saved.nickyPaymentRequestId && isNickyPaymentUrl(saved.nickyPaymentUrl)) {
      return redirect(saved.nickyPaymentUrl!);
    }
    if (formData.get("nickyDataConsent") !== "yes") {
      return { error: "Confirm that Nicky can receive your name and email to identify this payment." };
    }
    try {
      const config = getNickyConfig(context);
      if (!config || !await hasNickySubscriptionSchema(db)) return { error: PAYMENT_UNAVAILABLE_NOTICE };
      const billingProfile = await getUserBillingProfile(db, userId);
      if (!billingProfile?.email) return { error: "Add a billing email to your profile before using Nicky." };
      const claimedAt = await claimNickyPaymentRequest(db, saved.id, saved.amountCents);
      if (!claimedAt) {
        const latest = await getOwnedSubscription(db, userId, saved.id, editingPackage.slug);
        if (latest?.status === "unpaid" && isNickyPaymentUrl(latest.nickyPaymentUrl)) return redirect(latest.nickyPaymentUrl);
        return { error: "This order changed or its payment request is being prepared. Refresh the page to check its status." };
      }
      const createdPayment = await createNickyPaymentRequest({
        config,
        orderId: saved.id,
        amountCents: saved.amountCents,
        packageName: saved.planName || editingPackage.name,
        customerName: billingProfile.fullName,
        customerEmail: billingProfile.email,
        packageSlug: editingPackage.slug,
      });
      const stored = await saveNickyPaymentRequest(db, {
        id: saved.id,
        claimedAt,
        amountCents: saved.amountCents,
        requestId: createdPayment.id,
        requestShortId: createdPayment.shortId,
        assetId: createdPayment.assetId,
        paymentUrl: createdPayment.url,
      });
      if (!stored) {
        const latest = await getOwnedSubscription(db, userId, saved.id, editingPackage.slug);
        if (latest?.nickyPaymentRequestId === createdPayment.id && isNickyPaymentUrl(latest.nickyPaymentUrl)) return redirect(latest.nickyPaymentUrl);
        await cancelNickyPaymentRequest({ config, requestShortId: createdPayment.shortId }).catch(() => false);
        return { error: "The Nicky payment link was created but could not be saved. Contact support before paying." };
      }
      await runMailTask(context, () => notifySubscriptionInvoiceSent(db, context, {
        subscriptionId: saved.id,
        paymentUrl: createdPayment.url,
      }));
      return redirect(createdPayment.url);
    } catch (error) {
      console.error("Nicky payment request creation failed:", error instanceof Error ? error.message : String(error));
      scheduleApplicationErrorCapture(context, request, error);
      return { error: "EdiCut could not confirm the Nicky payment link. Refresh this page to check for a saved link before retrying." };
    }
  }
  // Saving an unpaid selection never creates an editing order or records payment.
  if (intent !== "validate-coupon" && intent !== "start-checkout") return Response.json({ error: PAYMENT_UNAVAILABLE_NOTICE }, { status: 503 });
  const code = String(formData.get("couponCode") || "").trim();
  const editingPackage = await getCheckoutPackage(params.slug, context);
  if (!editingPackage || formData.get("packageSlug") !== editingPackage.slug) return { couponCode: code.toUpperCase(), couponError: "Choose a valid package before applying a coupon." };
  const addOns = parsePackageAddOns(formData.getAll("addon"), editingPackage.packageType, editingPackage.slug);
  if (!addOns) return { error: "Choose valid package add-ons." };
  const subtotalCents = Math.round(getCheckoutTotal(editingPackage) * 100) + packageAddOnTotal(addOns);
  if (intent === "start-checkout") {
    const coupon: ResolvedCouponActionData = code ? await quoteCoupon(context, code, subtotalCents, userId) : { affiliate: null };
    if (code && !coupon.couponPreview) return { ...publicCouponActionData(coupon), error: coupon.couponError };
    if (demoMode) {
      const query = packageAddOnQuery(addOns.map(item => item.id), editingPackage.packageType, new URLSearchParams(), editingPackage.slug);
      query.set("step", "payment");
      query.set("demo", "1");
      if (coupon.couponPreview) query.set("coupon", coupon.couponPreview.code);
      const affiliateCode = normalizeMarketingCode(String(formData.get("affiliateCode") || ""));
      if (affiliateCode) query.set("ref", affiliateCode);
      return redirect(`/checkout/${editingPackage.slug}?${query}`);
    }
    try {
      const db = getDbFromContext(context);
      const existing = await getUnpaidSubscriptionForPackage(db, userId, editingPackage.slug);
      if (existing?.paymentProvider === "cryptomus" || existing?.paymentProvider === "nicky") {
        return redirect(`/checkout/${editingPackage.slug}?step=payment&subscription=${existing.id}`);
      }
      const referral = await readAffiliateReferral(request, context);
      const referralSettings = referral ? await loadAffiliateProgram(db) : null;
      const rememberedCode = referral && referralSettings && isReferralWithinWindow(referral, referralSettings.settings.attributionDays) ? referral.code : "";
      const requestedAffiliateCode = normalizeMarketingCode(String(formData.get("affiliateCode") || rememberedCode));
      const referralAffiliate = requestedAffiliateCode ? await findAffiliateByCode(db, requestedAffiliateCode) : null;
      // An affiliate coupon is an explicit referral choice. Use its owner when
      // both a referral link and coupon are present; otherwise preserve the
      // existing referral-link attribution path.
      const affiliateCandidate = coupon.affiliate ?? referralAffiliate;
      const affiliate = affiliateCandidate?.userId === userId ? null : affiliateCandidate;
      const saved = await saveUnpaidSubscription(db, {
        ownerId: userId, packageSlug: editingPackage.slug, planName: editingPackage.name, purchaseType: editingPackage.packageType, addOns,
        country: null, phone: null,
        subtotalCents, discountCents: coupon.couponPreview?.discountCents ?? 0,
        amountCents: coupon.couponPreview?.discountedTotalCents ?? subtotalCents,
        couponCode: coupon.couponPreview?.code ?? null,
        affiliateId: affiliate?.id ?? null,
        affiliateCode: affiliate?.code ?? null,
        affiliateCommissionBps: affiliate?.commissionRateBps ?? 0,
      });
      if (affiliate) {
        try {
          await attributeAffiliateSubscription(db, {
            subscriptionId: saved.id, userId, affiliateCode: affiliate.code,
            visitId: referral?.code === affiliate.code ? referral.visitId : null,
            campaign: referral?.code === affiliate.code ? referral.campaign : null,
          });
        } catch (error) {
          // Order attribution already lives on the checkout record. Campaign
          // reporting must not block payment during a rolling schema upgrade.
          if (!isMissingAffiliateSchema(error)) console.error("Affiliate campaign attribution unavailable");
        }
      }
      queueTelegramOrderNotice(context, {
        orderId: saved.id,
        kind: editingPackage.packageType === "monthly" ? "subscription" : "single",
        summary: `${purchaseLabel(editingPackage.packageType)}: ${saved.planName}${addOns.length ? ` + ${addOns.map(item => item.label).join(" + ")}` : ""}`,
        amountCents: saved.amountCents,
        currency: saved.currency,
      }, db);
      await runMailTask(context, () =>
        notifyOrderCreatedEvent(db, context, {
          subscriptionId: saved.id,
          ownerId: userId,
          planName: saved.planName,
          amountCents: saved.amountCents,
          currency: saved.currency,
        }),
      );
      return redirect(`/checkout/${editingPackage.slug}?step=payment&subscription=${saved.id}`);
    } catch {
      try {
        const latest = await getUnpaidSubscriptionForPackage(getDbFromContext(context), userId, editingPackage.slug);
        if (latest?.paymentProvider === "cryptomus" || latest?.paymentProvider === "nicky") {
          return redirect(`/checkout/${editingPackage.slug}?step=payment&subscription=${latest.id}`);
        }
      } catch {
        // Preserve the generic checkout error when a concurrent change cannot be read.
      }
      console.error("Unable to save unpaid package selection");
      return { error: "Your package selection could not be saved. Please try again shortly." };
    }
  }
  return publicCouponActionData(await quoteCoupon(context, code, subtotalCents, userId));
}

export default function CheckoutRoute() {
  const { editingPackage, paymentStep, cardStep, cardRequested, couponCode, addOns, savedSubscription } = useLoaderData<typeof loader>();
  return <CheckoutContent key={`${editingPackage.slug}:${savedSubscription?.id ?? ""}:${savedSubscription?.manualPaymentUrl ?? ""}:${savedSubscription?.nickyPaymentUrl ?? ""}:${paymentStep}:${cardStep}:${cardRequested}:${couponCode}:${addOns.map(item => item.id).join(",")}`} />;
}

function CheckoutContent() {
  const {
    editingPackage,
    addOns: initialAddOns,
    coupon: initialCoupon,
    couponCode,
    paymentStep,
    cardStep,
    cardRequested,
    initialPaymentOption,
    billingProfile,
    affiliateCode,
    savedSubscription,
    gatewayError,
    demoMode,
    nickyEnabled,
    cryptomusEnabled,
    demoPaymentHref,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const location = useLocation();
  const demoActionUrl = `${location.pathname}${cardStep ? "?step=card&demo=1" : paymentStep ? "?step=payment&demo=1" : "?demo=1"}`;
  const navigation = useNavigation();
  const saving = navigation.state !== "idle";
  const couponFetcher = useFetcher<typeof action>();
  const switchToCardFetcher = useFetcher<typeof action>();
  const nickyPollFetcher = useFetcher<typeof action>();
  const [couponInput, setCouponInput] = useState(couponCode);
  const [couponRequestCode, setCouponRequestCode] = useState("");
  const [selectedAddOnIds, setSelectedAddOnIds] = useState(initialAddOns.map(item => item.id));
  const lockedProvider = savedSubscription?.paymentProvider === "nicky" || savedSubscription?.paymentProvider === "cryptomus"
    ? savedSubscription.paymentProvider : null;
  const nickyOrder = savedSubscription?.paymentProvider === "nicky";
  const [paymentOption, setPaymentOption] = useState<PaymentOption>(() => nickyOrder ? "crypto" : initialPaymentOption);
  const activePaymentOption: PaymentOption = nickyOrder ? "crypto" : paymentOption;
  const [chosenProvider, setChosenProvider] = useState<CryptoProvider>(() => lockedProvider ?? (nickyEnabled && !cryptomusEnabled ? "nicky" : "cryptomus"));
  const addOns = paymentStep ? initialAddOns : selectedPackageAddOns(selectedAddOnIds, editingPackage.packageType, editingPackage.slug);
  const addOnCents = packageAddOnTotal(addOns);
  const subtotalCents = paymentStep && savedSubscription ? savedSubscription.subtotalCents : Math.round(editingPackage.basePrice * 100) + addOnCents;
  const initialCardCountry = actionData?.cardValues?.country ?? billingProfile?.country ?? savedSubscription?.country ?? "";
  const [cardPhone, setCardPhone] = useState(() =>
    actionData?.cardValues?.phone ??
    billingProfile?.phone ??
    savedSubscription?.phone ??
    (initialCardCountry ? `${countryCallingCode(initialCardCountry)} ` : ""),
  );
  const normalizedCode = couponInput.trim().toUpperCase();
  const couponResult = couponFetcher.data ?? initialCoupon;
  const appliedCoupon = couponResult.couponPreview?.code === normalizedCode && couponResult.couponPreview.subtotalCents === subtotalCents ? couponResult.couponPreview : undefined;
  const couponError = couponResult.couponCode === normalizedCode ? couponResult.couponError
    : couponRequestCode === normalizedCode ? couponFetcher.data?.error : undefined;
  const amountCents = (paymentStep ? savedSubscription?.amountCents : undefined) ?? appliedCoupon?.discountedTotalCents ?? subtotalCents;
  const couponBusy = couponFetcher.state !== "idle";
  const canProceed = !saving && !couponBusy && (!normalizedCode || Boolean(appliedCoupon));
  const query = packageAddOnQuery(selectedAddOnIds, editingPackage.packageType, new URLSearchParams(), editingPackage.slug);
  if (affiliateCode) query.set("ref", affiliateCode);
  if (appliedCoupon) query.set("coupon", appliedCoupon.code);
  if (paymentStep && savedSubscription) {
    query.set("subscription", savedSubscription.id);
    if (savedSubscription.couponCode) query.set("coupon", savedSubscription.couponCode);
  }
  const reviewHref = `/checkout/${editingPackage.slug}${query.size ? `?${query}` : ""}`;
  const planQuery = packageAddOnQuery(selectedAddOnIds, editingPackage.packageType, new URLSearchParams(), editingPackage.slug);
  if (affiliateCode) planQuery.set("ref", affiliateCode);
  const planHref = `/pricing/${editingPackage.slug}${planQuery.size ? `?${planQuery}` : ""}`;

  const paymentStepQuery = new URLSearchParams(query);
  paymentStepQuery.set("step", "payment");
  if (demoMode) paymentStepQuery.set("demo", "1");
  const paymentHref = `/checkout/${editingPackage.slug}?${paymentStepQuery}`;

  const cardStepQuery = new URLSearchParams(query);
  cardStepQuery.set("step", "card");
  if (demoMode) cardStepQuery.set("demo", "1");
  const cardHref = `/checkout/${editingPackage.slug}?${cardStepQuery}`;

  const includedTeam = getIncludedPackageStaffing(editingPackage);
  const cryptoProvider = lockedProvider ?? chosenProvider;
  const nickyCheckout = paymentStep && cryptoProvider === "nicky";
  const hasActiveNicky = Boolean(
    savedSubscription?.paymentProvider === "nicky" && savedSubscription.nickyPaymentRequestId
      && isNickyPaymentUrl(savedSubscription.nickyPaymentUrl),
  );
  const nickyPaymentReported = new URLSearchParams(location.search).get("payment") === "reported";
  const paymentPending = Boolean(actionData?.paymentPending || nickyPollFetcher.data?.paymentPending);
  const autoPolling = !demoMode && hasActiveNicky && (nickyPaymentReported || paymentPending) && !nickyPollFetcher.data?.error;
  const pollAttemptsRef = useRef(0);
  useEffect(() => {
    if (!autoPolling || !savedSubscription) return;
    pollAttemptsRef.current = 0;
    const timer = window.setInterval(() => {
      if (document.hidden || nickyPollFetcher.state !== "idle") return;
      if (pollAttemptsRef.current >= 12) {
        window.clearInterval(timer);
        return;
      }
      pollAttemptsRef.current += 1;
      const form = new FormData();
      form.set("intent", "check-nicky-payment");
      form.set("packageSlug", editingPackage.slug);
      form.set("subscriptionId", savedSubscription.id);
      nickyPollFetcher.submit(form, { method: "post", encType: "application/x-www-form-urlencoded" });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoPolling, editingPackage.slug, savedSubscription?.id]);
  const activeError = actionData?.error ?? switchToCardFetcher.data?.error ?? nickyPollFetcher.data?.error;
  const hasActiveCryptomus = Boolean(
    savedSubscription?.cryptomusInvoiceUuid &&
    isActiveCryptomusInvoice(savedSubscription.cryptomusPaymentUrl, savedSubscription.cryptomusInvoiceExpiresAt),
  );
  const canUseCryptomus = demoMode || (lockedProvider !== "nicky" && (cryptomusEnabled || hasActiveCryptomus));
  const showCryptomusOption = demoMode || lockedProvider === "cryptomus" || cryptomusEnabled;
  const canUseNicky = demoMode || (lockedProvider !== "cryptomus" && nickyEnabled && !savedSubscription?.manualPaymentUrl);
  const selectedProviderAvailable = nickyCheckout ? canUseNicky : canUseCryptomus;
  const demoSucceeded = actionData?.demoResult === "success" && (actionData.demoProvider ?? "cryptomus") === cryptoProvider;

  const cardValues: CardBillingDetails = {
    fullName: actionData?.cardValues?.fullName ?? billingProfile?.fullName ?? "",
    email: actionData?.cardValues?.email ?? billingProfile?.email ?? "",
    country: initialCardCountry,
    phone: cardPhone,
    address: actionData?.cardValues?.address ?? billingProfile?.address ?? "",
    zipCode: actionData?.cardValues?.zipCode ?? billingProfile?.zipCode ?? "",
  };
  const cardConfirmed = cardRequested || actionData?.cardDemoResult === "saved";
  const readyManualPaymentUrl = !demoMode && savedSubscription?.status === "unpaid" && savedSubscription.paymentProvider !== "cryptomus"
    ? savedSubscription.manualPaymentUrl ?? null
    : null;

  const formIntent = cardStep
    ? "save-card-billing"
    : paymentStep
      ? demoMode ? "simulate-demo-payment" : hasActiveNicky ? "check-nicky-payment" : nickyCheckout ? "create-nicky-payment-request" : "create-cryptomus-invoice"
      : "start-checkout";

  function applyCoupon() {
    setCouponRequestCode(normalizedCode);
    const form = new FormData();
    form.set("intent", "validate-coupon"); form.set("packageSlug", editingPackage.slug); form.set("couponCode", couponInput);
    selectedAddOnIds.forEach(id => form.append("addon", id));
    couponFetcher.submit(form, { method: "post", encType: "application/x-www-form-urlencoded", action: demoMode ? demoActionUrl : undefined });
  }

  function handleCountryChange(nextCountryCode: string, previousCountryCode: string) {
    setCardPhone(current => updatePhoneForCountryChange(current, previousCountryCode, nextCountryCode));
  }

  const backLink = cardStep
    ? { to: paymentHref, label: "Back to payment options" }
    : paymentStep
      ? { to: reviewHref, label: "Back to review" }
      : { to: planHref, label: "Back to plan" };

  return (
    <main className="neo-home min-h-screen text-foreground">
      <header className="border-b neo-line px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-3">
          <Link to="/" aria-label="EdiCut home" className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
            <img src="/icons/edicut-logo.svg" alt="EdiCut" className="h-8 w-auto sm:h-9" />
          </Link>
          <Link to={backLink.to} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-bold neo-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary sm:text-sm">
            <ArrowLeft size={15} aria-hidden="true" /> {backLink.label}
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-[1040px] px-4 pb-8 pt-4 sm:px-6 sm:pb-10 sm:pt-6">
        <nav aria-label="Checkout progress" className="mb-2.5 flex flex-wrap items-center gap-2 text-xs font-bold">
          <span aria-current={!paymentStep ? "step" : undefined} className={!paymentStep ? "neo-ink" : "neo-muted"}>Plan review</span>
          <ArrowRight size={13} className="neo-muted" aria-hidden="true" />
          <span aria-current={paymentStep && !cardStep ? "step" : undefined} className={paymentStep && !cardStep ? "neo-ink" : "neo-muted"}>Payment</span>
          {cardStep ? <>
            <ArrowRight size={13} className="neo-muted" aria-hidden="true" />
            <span aria-current="step" className="neo-ink">Card details</span>
          </> : null}
        </nav>

        {demoMode ? <p role="status" aria-live="polite" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-950"><strong>Demo mode:</strong> No real payment or profile changes are saved.</p> : null}

        <h1 className={paymentStep ? "text-2xl font-black tracking-tight neo-ink sm:text-3xl" : "sr-only"}>
          {cardStep ? (cardConfirmed ? (readyManualPaymentUrl ? "Payment link ready" : "Payment link requested") : "Card billing details") : paymentStep ? "Checkout" : "Plan review"}
        </h1>
        {paymentStep ? (
          <p className="mt-1.5 max-w-xl text-xs leading-5 neo-muted sm:text-sm">
            {cardStep
              ? cardConfirmed
                ? readyManualPaymentUrl
                  ? "Your card payment link is ready. Open it below to finish your order."
                  : "Your details are saved. We’ll send your card payment link soon."
                : "Enter your billing info so we can create your secure payment link."
              : `Pick a payment option to finish your order. ${MANAGER_ASSIGNMENT_NOTICE}`}
          </p>
        ) : null}

        {activeError ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{activeError}</p> : null}

        <Form
          method="post"
          action={demoMode ? demoActionUrl : undefined}
          id="checkout-form"
          className={paymentStep ? "checkout-split--payment mt-5 grid gap-4 sm:gap-5 lg:gap-6" : "mt-5 grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_350px] lg:gap-6"}
        >
          <input type="hidden" name="intent" value={formIntent} />
          <input type="hidden" name="packageSlug" value={editingPackage.slug} />
          {savedSubscription ? <input type="hidden" name="subscriptionId" value={savedSubscription.id} /> : null}
          <input type="hidden" name="couponCode" value={appliedCoupon?.code ?? ""} />
          <input type="hidden" name="affiliateCode" value={affiliateCode} />

          {paymentStep ? (
            <>
              <aside className="neo-surface checkout-panel rounded-2xl p-4 sm:rounded-3xl sm:p-6" aria-labelledby="summary-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="summary-title" className="text-lg font-black neo-ink sm:text-xl">Order summary</h2>
                  {demoMode ? (
                    <span className="neo-section-label">Demo</span>
                  ) : (
                    <span className="neo-section-label">{savedSubscription?.status === "paid" ? "Paid" : "Awaiting payment"}</span>
                  )}
                </div>

                {!demoMode && savedSubscription ? (
                  <p role="status" className="mt-2 text-xs leading-5 neo-muted">
                    {savedSubscription.country || savedSubscription.phone
                      ? `${[savedSubscription.country ? countryName(savedSubscription.country) : "", savedSubscription.phone].filter(Boolean).join(" · ")} · `
                      : null}
                    <Link className="font-bold neo-ink underline underline-offset-2 hover:text-primary" to="/dashboard/subscriptions">View purchase</Link>
                  </p>
                ) : null}

                <div className="mt-4 flex items-start justify-between gap-3 border-b neo-line pb-4">
                  <div>
                    <p className="text-sm font-black neo-ink sm:text-base">{savedSubscription?.planName ?? editingPackage.name}</p>
                    <p className="mt-0.5 text-xs neo-muted">{purchaseLabel(editingPackage.packageType)}</p>
                  </div>
                  <span className="text-sm font-black neo-ink sm:text-base">{formatUsd(subtotalCents - addOnCents)}</span>
                </div>

                {addOns.length ? (
                  <ul aria-label="Selected add-ons" className="mt-3 grid gap-2 text-xs neo-muted">
                    {addOns.map(item => (
                      <li key={item.id} className="flex justify-between gap-3">
                        <span>{item.label} <span className="text-[10px]">· one time</span></span>
                        <strong className="neo-ink">{formatUsd(item.amountCents)}</strong>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {includedTeam.length ? (
                  <ul aria-label="Included team" className="mt-3.5 grid gap-1.5 text-xs font-bold neo-ink">
                    {includedTeam.map((member) => (
                      <li key={member} className="flex items-start gap-2">
                        <Check size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                        {member}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-3 rounded-xl border border-slate-200/90 bg-white/75 px-3 py-2 text-xs leading-5 neo-muted">
                  {MANAGER_ASSIGNMENT_NOTICE}
                </p>

                <div className="mt-auto grid gap-2 border-t neo-line pt-4">
                  {(savedSubscription?.discountCents ?? appliedCoupon?.discountCents ?? 0) > 0 ? (
                    <div className="flex justify-between gap-3 text-xs neo-muted">
                      <span>Coupon discount</span>
                      <span>−{formatUsd(savedSubscription?.discountCents ?? appliedCoupon!.discountCents)}</span>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                    <span className="text-sm font-bold neo-ink">{editingPackage.packageType === "monthly" ? addOns.length ? "First month total" : "Monthly total" : "One-time total"}</span>
                    <p aria-live="polite" aria-atomic="true" className="text-2xl font-black tracking-tight neo-ink">
                      {formatUsd(amountCents)}
                      <span className="ml-1 text-xs font-medium neo-muted">{editingPackage.packageType === "monthly" && !addOns.length ? "/month" : "one time"}</span>
                    </p>
                  </div>
                </div>
              </aside>

              {cardStep ? (
                <section className="neo-surface checkout-panel rounded-2xl p-4 sm:rounded-3xl sm:p-6" aria-labelledby="card-billing-title">
                  {cardConfirmed ? (
                    <>
                      <div className="flex items-start gap-3.5">
                        <span className="checkout-confirm-badge" aria-hidden="true">
                          <CheckCircle2 size={22} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 id="card-billing-title" className="text-lg font-black tracking-tight neo-ink sm:text-xl">{readyManualPaymentUrl ? "Payment link ready" : "Billing details saved"}</h2>
                          <p className="mt-1 text-xs leading-5 neo-muted sm:text-sm">
                            {readyManualPaymentUrl
                              ? <>Open your <strong className="neo-ink">{formatUsd(amountCents)}</strong> card payment link below to finish your order. {MANAGER_ASSIGNMENT_NOTICE}</>
                              : <>We’ll generate your <strong className="neo-ink">{formatUsd(amountCents)}</strong> card payment link and send it to <strong className="neo-ink">{cardValues.email || "your email"}</strong>. {MANAGER_ASSIGNMENT_NOTICE}</>}
                          </p>
                        </div>
                      </div>

                      <dl className="checkout-confirm-summary neo-inset">
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">Full name</dt>
                          <dd className="mt-0.5 break-words text-sm font-bold neo-ink">{cardValues.fullName || "—"}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">Email</dt>
                          <dd className="mt-0.5 break-all text-sm font-bold neo-ink">{cardValues.email || "—"}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">Country</dt>
                          <dd className="mt-0.5 break-words text-sm font-bold neo-ink">{cardValues.country ? countryName(cardValues.country) : "—"}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">Phone</dt>
                          <dd className="mt-0.5 break-words text-sm font-bold neo-ink">{cardValues.phone || "—"}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">Address</dt>
                          <dd className="mt-0.5 break-words text-sm font-bold neo-ink">{cardValues.address || "—"}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-bold uppercase tracking-wider neo-muted">ZIP code</dt>
                          <dd className="mt-0.5 break-words text-sm font-bold neo-ink">{cardValues.zipCode || "—"}</dd>
                        </div>
                      </dl>

                      <div className="mt-auto pt-4">
                        {readyManualPaymentUrl ? (
                          <>
                            <a href={readyManualPaymentUrl} target="_blank" rel="noopener noreferrer" className="checkout-cta-primary">
                              <CreditCard size={16} aria-hidden="true" /> Open card payment link <ArrowRight size={16} aria-hidden="true" />
                            </a>
                            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2.5">
                              <Link to={cardHref} className="checkout-cta-secondary neo-pill">Edit details</Link>
                              <Link to="/dashboard/subscriptions" className="checkout-cta-secondary neo-pill">
                                View purchase in dashboard <ArrowRight size={14} aria-hidden="true" />
                              </Link>
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-wrap items-center justify-center gap-2.5">
                            <Link to={cardHref} className="checkout-cta-secondary neo-pill">Edit details</Link>
                            <Link to="/dashboard/subscriptions" className="checkout-cta-primary !w-auto px-5">
                              View purchase in dashboard <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 id="card-billing-title" className="text-lg font-black neo-ink sm:text-xl">Card billing details</h2>
                        <span className="neo-section-label">Saved to profile</span>
                      </div>

                      <div className="checkout-card-banner" role="note">
                        <span className="checkout-card-banner__icon" aria-hidden="true">
                          <ShieldCheck size={18} />
                        </span>
                        <p className="min-w-0 text-xs leading-5 neo-muted">
                          <strong className="neo-ink">Auto card gateway under construction.</strong> Save your info below to receive a secure payment link. {MANAGER_ASSIGNMENT_NOTICE}
                        </p>
                      </div>

                      <div className="checkout-card-grid">
                        <div className="checkout-field">
                          <label htmlFor="card-full-name" className="checkout-field__label">Full name</label>
                          <input
                            id="card-full-name"
                            name="fullName"
                            type="text"
                            required
                            autoComplete="name"
                            maxLength={120}
                            defaultValue={cardValues.fullName}
                            placeholder="Alex Morgan"
                            aria-invalid={Boolean(actionData?.cardFieldErrors?.fullName)}
                            aria-describedby={actionData?.cardFieldErrors?.fullName ? "card-full-name-error" : undefined}
                            className="neo-inset checkout-field__input"
                          />
                          {actionData?.cardFieldErrors?.fullName ? <p id="card-full-name-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.fullName}</p> : null}
                        </div>

                        <div className="checkout-field">
                          <label htmlFor="card-email" className="checkout-field__label">Email address</label>
                          <input
                            id="card-email"
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            maxLength={254}
                            defaultValue={cardValues.email}
                            placeholder="you@example.com"
                            aria-invalid={Boolean(actionData?.cardFieldErrors?.email)}
                            aria-describedby={actionData?.cardFieldErrors?.email ? "card-email-error" : undefined}
                            className="neo-inset checkout-field__input"
                          />
                          {actionData?.cardFieldErrors?.email ? <p id="card-email-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.email}</p> : null}
                        </div>

                        <div className="checkout-field">
                          <label htmlFor="checkout-country" className="checkout-field__label">Country</label>
                          <CountrySelect defaultValue={cardValues.country} onCountryChange={handleCountryChange} />
                          {actionData?.cardFieldErrors?.country ? <p id="card-country-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.country}</p> : null}
                        </div>

                        <div className="checkout-field">
                          <label htmlFor="card-phone" className="checkout-field__label">Phone number</label>
                          <input
                            id="card-phone"
                            name="phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={cardPhone}
                            onChange={event => setCardPhone(event.currentTarget.value)}
                            maxLength={32}
                            placeholder="+1 555 234 5678"
                            aria-invalid={Boolean(actionData?.cardFieldErrors?.phone)}
                            aria-describedby={actionData?.cardFieldErrors?.phone ? "card-phone-error" : undefined}
                            className="neo-inset checkout-field__input"
                          />
                          {actionData?.cardFieldErrors?.phone ? <p id="card-phone-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.phone}</p> : null}
                        </div>

                        <div className="checkout-field checkout-field--wide">
                          <label htmlFor="card-address" className="checkout-field__label">Address</label>
                          <input
                            id="card-address"
                            name="address"
                            type="text"
                            required
                            autoComplete="street-address"
                            maxLength={300}
                            defaultValue={cardValues.address}
                            placeholder="Street address, apartment, city, state"
                            aria-invalid={Boolean(actionData?.cardFieldErrors?.address)}
                            aria-describedby={actionData?.cardFieldErrors?.address ? "card-address-error" : undefined}
                            className="neo-inset checkout-field__input"
                          />
                          {actionData?.cardFieldErrors?.address ? <p id="card-address-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.address}</p> : null}
                        </div>

                        <div className="checkout-field checkout-field--narrow">
                          <label htmlFor="card-zip" className="checkout-field__label">ZIP / Postal code</label>
                          <input
                            id="card-zip"
                            name="zipCode"
                            type="text"
                            required
                            autoComplete="postal-code"
                            maxLength={32}
                            defaultValue={cardValues.zipCode}
                            placeholder="10001"
                            aria-invalid={Boolean(actionData?.cardFieldErrors?.zipCode)}
                            aria-describedby={actionData?.cardFieldErrors?.zipCode ? "card-zip-error" : undefined}
                            className="neo-inset checkout-field__input"
                          />
                          {actionData?.cardFieldErrors?.zipCode ? <p id="card-zip-error" className="checkout-field__error" role="alert">{actionData.cardFieldErrors.zipCode}</p> : null}
                        </div>
                      </div>

                      <div className="mt-auto pt-4">
                        <button type="submit" disabled={saving || (!demoMode && savedSubscription?.status !== "unpaid")} className="checkout-cta-primary">
                          <CreditCard size={16} aria-hidden="true" /> {saving ? "Saving…" : "Save details & request link"} <ArrowRight size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </>
                  )}
                </section>
              ) : (
                <section className="neo-surface checkout-panel rounded-2xl p-4 sm:rounded-3xl sm:p-6" aria-labelledby="payment-title">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="payment-title" className="text-lg font-black neo-ink sm:text-xl">{demoMode ? "Demo payment" : "Payment method"}</h2>
                  </div>

                  {demoMode && demoSucceeded ? (
                    <p role="status" aria-live="polite" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                      {nickyCheckout ? "Nicky demo payment succeeded." : "Demo payment succeeded."} No real payment was recorded.
                    </p>
                  ) : null}

                  <fieldset className="checkout-methods" aria-label="Choose payment method">
                    <legend className="sr-only">Choose a payment option</legend>

                    <label className="checkout-method" data-selected={activePaymentOption === "card"} data-disabled={nickyOrder ? "true" : undefined}>
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="card"
                        checked={activePaymentOption === "card"}
                        disabled={nickyOrder}
                        onChange={() => setPaymentOption("card")}
                        className="checkout-method__radio"
                      />
                      <div className="checkout-method__header">
                        <span className="checkout-method__icon" aria-hidden="true">
                          <CreditCard size={19} />
                        </span>
                        <div className="checkout-method__copy">
                          <div className="checkout-method__title-row">
                            <h3 className="checkout-method__title">Pay with Credit / Debit Card</h3>
                            <span className={nickyOrder ? "checkout-method__badge" : "checkout-method__badge checkout-method__badge--accent"}>
                              {nickyOrder ? "Unavailable for this order" : "Payment link"}
                            </span>
                          </div>
                          <p className="checkout-method__description">
                            {nickyOrder
                              ? "Cancel the previous order from your dashboard to change payment method."
                              : "Save your billing info to receive a secure card payment link."}
                          </p>
                        </div>
                        <span className="checkout-method__check" aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      </div>
                    </label>

                    <label className="checkout-method" data-selected={activePaymentOption === "crypto"}>
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="crypto"
                        checked={activePaymentOption === "crypto"}
                        onChange={() => setPaymentOption("crypto")}
                        className="checkout-method__radio"
                      />
                      <div className="checkout-method__header">
                        <span className="checkout-method__icon" aria-hidden="true">
                          <Wallet size={19} />
                        </span>
                        <div className="checkout-method__copy">
                          <div className="checkout-method__title-row">
                            <h3 className="checkout-method__title">Pay with Crypto</h3>
                            <span className="checkout-method__badge">{showCryptomusOption ? "Cryptomus / Nicky" : "Nicky"}</span>
                          </div>
                          <p className="checkout-method__description">
                            {nickyOrder
                              ? "This order is linked to Nicky. Open your saved payment link or check its status below."
                              : showCryptomusOption
                                ? "Choose a provider below, then select a coin and network on its payment page."
                                : "Select your coin and network on Nicky’s secure payment page."}
                          </p>
                        </div>
                        <span className="checkout-method__check" aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      </div>
                      {activePaymentOption === "crypto" && gatewayError ? (
                        <p id="gateway-notice" role="status" className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">Crypto checkout setup is still being completed. Try again later.</p>
                      ) : null}
                    </label>
                  </fieldset>

                  {nickyOrder && !demoMode && !nickyPaymentReported && savedSubscription?.status === "unpaid" ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border neo-line bg-white/75 px-3 py-2 text-xs neo-muted">
                      <span>Prefer paying by card instead?</span>
                      <button
                        type="button"
                        disabled={saving || switchToCardFetcher.state !== "idle"}
                        onClick={() => {
                          const form = new FormData();
                          form.set("intent", "switch-nicky-to-card");
                          form.set("packageSlug", editingPackage.slug);
                          form.set("subscriptionId", savedSubscription.id);
                          switchToCardFetcher.submit(form, { method: "post", encType: "application/x-www-form-urlencoded" });
                        }}
                        className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold neo-ink hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
                      >
                        {switchToCardFetcher.state !== "idle" ? "Canceling Nicky link…" : "Cancel Nicky link & switch to Card"}
                      </button>
                    </div>
                  ) : null}

                  {(activePaymentOption === "crypto" || nickyOrder) && showCryptomusOption ? (
                    <fieldset className="mt-4 grid gap-2" aria-describedby={lockedProvider ? "checkout-provider-lock" : undefined}>
                      <legend className="mb-2 text-sm font-bold neo-ink">Crypto payment provider</legend>
                      {([
                        { id: "cryptomus", label: "Cryptomus", available: canUseCryptomus },
                        { id: "nicky", label: "Nicky", available: canUseNicky },
                      ] as const).map(({ id, label, available }) => (
                        <label key={id} className="flex min-h-11 items-center gap-3 rounded-xl border neo-line px-3 py-2 text-sm neo-ink">
                          <input type="radio" name="cryptoProvider" value={id} checked={cryptoProvider === id}
                            onChange={() => setChosenProvider(id)} disabled={!available || Boolean(lockedProvider)} className="size-4 shrink-0 accent-violet-600" />
                          <span className="font-bold">{label}</span>
                          {!available && lockedProvider !== id ? <span className="ml-auto text-xs neo-muted">{lockedProvider ? "Unavailable for this order" : "Setup pending"}</span> : null}
                        </label>
                      ))}
                      {lockedProvider ? <p id="checkout-provider-lock" className="text-xs neo-muted">This order is linked to {nickyOrder ? "Nicky" : "Cryptomus"}. Choose a provider when starting a new order.</p> : null}
                    </fieldset>
                  ) : null}

                  <div className="mt-auto pt-4">
                    {activePaymentOption === "card" ? (
                      <>
                        {savedSubscription?.manualPaymentUrl && savedSubscription.status === "unpaid" ? (
                          <a href={savedSubscription.manualPaymentUrl} target="_blank" rel="noopener noreferrer" className="checkout-cta-primary">
                            <CreditCard size={16} aria-hidden="true" /> Open card payment link <ArrowRight size={16} aria-hidden="true" />
                          </a>
                        ) : (
                          <Link to={cardHref} className="checkout-cta-primary">
                            <CreditCard size={16} aria-hidden="true" /> Continue to card details <ArrowRight size={16} aria-hidden="true" />
                          </Link>
                        )}
                        <p className="mt-2.5 text-center text-xs neo-muted">
                          {savedSubscription?.manualPaymentUrl && savedSubscription.status === "unpaid"
                            ? "Or edit your saved billing details on the card step."
                            : "Automatic card gateway is under construction."}
                        </p>
                      </>
                    ) : demoMode ? (
                      <>
                        {nickyCheckout ? <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border neo-line px-3 py-2 text-sm leading-5 neo-ink">
                          <input type="checkbox" name="nickyDataConsent" value="yes" required className="size-[18px] shrink-0 accent-violet-600" />
                          <span>I agree to the demo consent step. The simulation does not share my information with Nicky.</span>
                        </label> : null}
                        <button type="submit" disabled={saving} className="checkout-cta-primary">
                          <Check size={16} aria-hidden="true" /> {saving ? "Simulating…" : nickyCheckout ? "Simulate Nicky payment" : demoSucceeded ? "Simulate again" : "Simulate successful payment"}
                        </button>
                      </>
                    ) : (
                      <>
                        {nickyCheckout && nickyEnabled && !hasActiveNicky ? (
                          <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border neo-line px-3 py-2 text-sm leading-5 neo-ink">
                            <input type="checkbox" name="nickyDataConsent" value="yes" required className="size-[18px] shrink-0 accent-violet-600" />
                            <span>I agree to share my EdiCut profile name and billing email with Nicky to identify this payment.</span>
                          </label>
                        ) : null}
                        {!selectedProviderAvailable ? (
                          <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                            {savedSubscription?.manualPaymentUrl && nickyCheckout
                              ? "This order already has a card payment link. Choose Pay with Credit / Debit Card above to open it."
                              : `${nickyCheckout ? "Nicky" : "Cryptomus"} needs a public HTTPS checkout and working provider settings. ${lockedProvider ? "If you already sent a payment, check its status before paying again." : "Choose an available payment option."}`}
                          </p>
                        ) : hasActiveNicky ? (
                          <div className="grid gap-3">
                            {paymentPending || nickyPaymentReported ? (
                              <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                                EdiCut is waiting for Nicky to confirm your payment. {autoPolling ? "Checking automatically every 10 seconds, or check manually below." : "You can check its status below."}
                              </p>
                            ) : null}
                            {!nickyPaymentReported ? <a href={savedSubscription!.nickyPaymentUrl!} target="_blank" rel="noopener noreferrer" className="checkout-cta-primary">
                              <Wallet size={16} aria-hidden="true" /> Open Nicky payment <ArrowRight size={16} aria-hidden="true" />
                            </a> : null}
                            <button type="submit" disabled={saving || nickyPollFetcher.state !== "idle"} className="min-h-11 rounded-xl border neo-line px-4 text-sm font-bold neo-ink focus-visible:outline-2 focus-visible:outline-primary">{saving || nickyPollFetcher.state !== "idle" ? "Checking…" : "Check payment status"}</button>
                          </div>
                        ) : hasActiveCryptomus ? (
                          <a href={savedSubscription!.cryptomusPaymentUrl!} target="_blank" rel="noopener noreferrer" className="checkout-cta-primary">
                            <Wallet size={16} aria-hidden="true" /> Open Cryptomus payment <ArrowRight size={16} aria-hidden="true" />
                          </a>
                        ) : (
                          <button type="submit" disabled={saving || savedSubscription?.status !== "unpaid"} className="checkout-cta-primary">
                            <Wallet size={16} aria-hidden="true" /> {saving ? "Preparing…" : nickyCheckout ? `Pay ${formatUsd(amountCents)} on Nicky` : savedSubscription?.cryptomusInvoiceUuid ? `Renew ${formatUsd(amountCents)} on Cryptomus` : `Pay ${formatUsd(amountCents)} on Cryptomus`} <ArrowRight size={16} aria-hidden="true" />
                          </button>
                        )}
                        {selectedProviderAvailable ? <p className="mt-2.5 text-center text-xs neo-muted">Hosted securely by {nickyCheckout ? "Nicky" : "Cryptomus"}.</p> : null}
                      </>
                    )}
                  </div>
                  {demoPaymentHref ? <Link to={demoPaymentHref} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-bold neo-ink underline underline-offset-4">Test both providers in demo checkout</Link> : null}
                </section>
              )}
            </>
          ) : (
            <>
              <section className="neo-surface checkout-panel rounded-2xl p-4 sm:rounded-3xl sm:p-6" aria-labelledby="plan-title">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="plan-title" className="text-xl font-black neo-ink sm:text-2xl">{editingPackage.name}</h2>
                  <Link to={planHref} className="inline-flex min-h-10 items-center rounded-md px-1 text-xs font-bold neo-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">Plan details</Link>
                </div>
                <p className="mt-1.5 text-sm leading-5 neo-muted">{editingPackage.description}</p>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t neo-line pt-4">
                  {editingPackage.packageType === "monthly" ? <>
                    <ScopeItem label="Editing hours / month" value={`${editingPackage.editingHoursPerMonth} hours`} />
                    <ScopeItem label="Est. videos / month" value={`${editingPackage.estimatedVideosPerMonth.minimum}–${editingPackage.estimatedVideosPerMonth.maximum} videos`} />
                    <ScopeItem label="Hours / workday" value={`${editingPackage.editingHoursPerWorkday} ${editingPackage.editingHoursPerWorkday === 1 ? "hour" : "hours"}`} />
                    <ScopeItem label="Planning basis" value={`${editingPackage.workingDaysPerMonth} workdays`} />
                    <ScopeItem label="Included editors" value={`${getIncludedEditorCount(editingPackage)} dedicated ${getIncludedEditorCount(editingPackage) === 1 ? "editor" : "editors"}`} />
                    <ScopeItem label="Unused hours" value="Do not roll over" />
                  </> : <>
                    <ScopeItem label="Deliverable" value={editingPackage.videoFormat} />
                    <ScopeItem label="Finished length" value={editingPackage.finishedLength} />
                    <ScopeItem label="Raw footage limit" value={editingPackage.rawFootageLimit} />
                    <ScopeItem label="Revision rounds" value={String(editingPackage.revisionRounds)} />
                  </>}
                </dl>
                <PackageAddOns editingPackage={editingPackage} selected={selectedAddOnIds} onChange={setSelectedAddOnIds} disabled={saving} />
              </section>

              <aside className="neo-surface checkout-panel rounded-2xl p-4 sm:rounded-3xl sm:p-6" aria-labelledby="summary-title">
                <h2 id="summary-title" className="text-lg font-black neo-ink">Order summary</h2>
                <div className="mt-3.5 flex items-start justify-between gap-3 border-b neo-line pb-4">
                  <div>
                    <p className="text-sm font-bold neo-ink">{editingPackage.name}</p>
                    <p className="mt-0.5 text-xs neo-muted">{purchaseLabel(editingPackage.packageType)}</p>
                    {editingPackage.regularPrice !== undefined && editingPackage.saleDiscountPercent !== undefined ? <p className="mt-0.5 text-xs font-semibold neo-muted"><del>{formatUsd(editingPackage.regularPrice * 100)}</del> · {editingPackage.saleDiscountPercent}% sale</p> : null}
                  </div>
                  <span className="text-sm font-bold neo-ink">{formatUsd(subtotalCents - addOnCents)}</span>
                </div>
                {addOns.length ? <ul aria-label="Selected add-ons" className="mt-3 grid gap-2 text-xs neo-muted">{addOns.map(item => <li key={item.id} className="flex justify-between gap-3"><span>{item.label} <span className="text-[10px]">· one time</span></span><strong className="neo-ink">{formatUsd(item.amountCents)}</strong></li>)}</ul> : null}
                {includedTeam.length ? <ul aria-label="Included team" className="mt-3.5 grid gap-1.5 text-xs font-bold neo-ink">
                  {includedTeam.map((member) => <li key={member} className="flex items-start gap-2"><Check size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{member}</li>)}
                </ul> : null}
                <p className="mt-3 rounded-xl border border-slate-200/90 bg-white/75 px-3 py-2 text-xs leading-5 neo-muted">
                  {MANAGER_ASSIGNMENT_NOTICE}
                </p>
                <div className="mt-4">
                  <label htmlFor="coupon-code" className="text-sm font-bold neo-ink">Coupon code</label>
                  <div className="mt-1.5 flex min-w-0 gap-2">
                    <input id="coupon-code" value={couponInput} onChange={event => setCouponInput(event.currentTarget.value)}
                      onKeyDown={event => { if (event.key === "Enter" && normalizedCode && !couponBusy) { event.preventDefault(); applyCoupon(); } }}
                      autoComplete="off" maxLength={32} placeholder="Enter code" aria-describedby="coupon-result" aria-invalid={Boolean(couponError)}
                      className="neo-inset h-10 min-w-0 flex-1 rounded-xl px-3 text-base font-semibold uppercase outline-none neo-ink placeholder:normal-case placeholder:font-medium placeholder:text-slate-500 focus:ring-2 focus:ring-primary/40 sm:text-sm" />
                    <button type="button" onClick={applyCoupon} disabled={!normalizedCode || couponBusy}
                      className="min-h-10 shrink-0 rounded-xl border border-slate-300 px-3 text-sm font-bold neo-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">
                      {couponBusy ? "Checking…" : appliedCoupon ? "Applied" : "Apply"}
                    </button>
                  </div>
                  <p id="coupon-result" aria-live="polite" className={`mt-1.5 text-xs leading-5 ${couponError ? "text-red-700" : "text-emerald-700"}`}>
                    {couponError || (appliedCoupon ? `${appliedCoupon.code} saves ${formatUsd(appliedCoupon.discountCents)}.` : normalizedCode && couponResult.couponPreview ? "Apply your coupon again after changing add-ons." : "")}
                  </p>
                </div>
                <div className="mt-auto grid gap-2 border-t neo-line pt-4">
                  {(appliedCoupon?.discountCents ?? 0) > 0 ? <div className="flex justify-between gap-3 text-xs neo-muted"><span>Coupon discount</span><span>−{formatUsd(appliedCoupon!.discountCents)}</span></div> : null}
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-bold neo-ink">{editingPackage.packageType === "monthly" ? addOns.length ? "First month total" : "Monthly total" : "One-time total"}</span>
                    <p aria-live="polite" aria-atomic="true" className="text-2xl font-black tracking-tight neo-ink">{formatUsd(amountCents)}<span className="ml-1 text-xs font-medium neo-muted">{editingPackage.packageType === "monthly" && !addOns.length ? "/month" : "one time"}</span></p>
                  </div>
                  <button type="submit" disabled={!canProceed} className="checkout-cta-primary mt-3">
                    {saving ? "Saving…" : demoMode ? "Proceed to demo checkout" : "Proceed to checkout"} <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </aside>
            </>
          )}
        </Form>
      </div>
    </main>
  );
}

function ScopeItem({ label, value }: { label: string; value: string }) {
  return <div className="flex min-w-0 flex-col"><dt className="mt-0.5 text-xs leading-4 neo-muted">{label}</dt><dd className="order-first text-lg font-black neo-ink sm:text-xl">{value}</dd></div>;
}

function formatUsd(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
