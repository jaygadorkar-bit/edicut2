import type { ActionFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { z } from "zod";
import { contactIntakeSchema } from "@edicut/shared/contracts/operations";
import { contactMessages } from "@edicut/db/schema";
import { getDbFromContext } from "./db.server";
import { isContactEmailBlacklisted } from "./contact-email-blacklist.server";
import { verifyRecaptchaToken } from "./recaptcha.server";
import { queueTelegramContactInquiryNotice } from "./telegram-notifications.server";
import { notifyEnquiryReceivedEvent, runMailTask } from "./mail-templates.server";
import { consumeUsageLimit, hashUsageLimitKey, requestBodyExceedsLimit } from "./usage-protection.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "./mutation-request.server";
import { CONTACT_LEAD_RECEIPT_FIELD, contactLeadCookie, contactLeadCookieName } from "./contact-lead-receipt";

type ContactReturnPath = "/" | "/contact" | "/video-editor-partner";

export async function submitContactInquiry({
  request,
  context,
  returnTo,
  briefMaxLength = 1200,
}: {
  request: Request;
  context: ActionFunctionArgs["context"];
  returnTo: ContactReturnPath;
  briefMaxLength?: number;
}) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  if (requestBodyExceedsLimit(request, 64 * 1024)) {
    return redirect(`${returnTo}?error=invalid#contact`);
  }

  const formData = await readMutationForm(request, 64 * 1024);
  if (!formData) return redirect(`${returnTo}?error=invalid#contact`);
  const parsed = contactIntakeSchema.extend({
    brief: z.string().trim().min(20).max(briefMaxLength),
  }).safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    projectType: formData.get("projectType") || undefined,
    monthlyVolume: formData.get("monthlyVolume") || undefined,
    brief: formData.get("brief"),
  });

  if (!parsed.success || parsed.data.email.length > 254) {
    return redirect(`${returnTo}?error=invalid#contact`);
  }

  const identityKey = await hashUsageLimitKey(parsed.data.email.trim().toLowerCase());
  const contactLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "AUTH_IDENTITY_LIMITER",
    key: `contact:${identityKey}`,
    localLimit: 3,
    localPeriodSeconds: 60,
  });
  if (contactLimit !== "allowed") {
    return redirect(`${returnTo}?error=security#contact`);
  }

  const captcha = await verifyRecaptchaToken({
    context,
    token: formData.get("g-recaptcha-response"),
  });

  if (!captcha.success) {
    return redirect(`${returnTo}?error=security#contact`);
  }

  let messageId: string;
  let db: ReturnType<typeof getDbFromContext>;
  try {
    db = getDbFromContext(context);
    if (await isContactEmailBlacklisted(db, parsed.data.email)) {
      return redirect(`${returnTo}?error=blocked#contact`);
    }
    const [savedMessage] = await db.insert(contactMessages).values({
      name: parsed.data.name,
      email: parsed.data.email,
      projectType: parsed.data.projectType || null,
      monthlyVolume: parsed.data.monthlyVolume || null,
      message: parsed.data.brief,
    }).returning();

    if (!savedMessage?.id) throw new Error("Contact inquiry insert returned no record.");
    messageId = savedMessage.id;
  } catch {
    console.error("Unable to save contact inquiry");
    return redirect(`${returnTo}?error=delivery#contact`);
  }

  queueTelegramContactInquiryNotice(context, { messageId }, db);
  await runMailTask(context, () =>
    notifyEnquiryReceivedEvent(db, context, {
      to: parsed.data.email,
      name: parsed.data.name,
      projectType: parsed.data.projectType,
    }),
  );
  // Echo a short-lived, per-submission receipt only after persistence succeeds.
  // The browser uses it to report success without sending any inquiry fields.
  const receipt = returnTo === "/video-editor-partner" ? null : contactLeadCookieName(formData.get(CONTACT_LEAD_RECEIPT_FIELD));
  if (receipt && new URL(request.url).protocol === "https:") {
    return redirect(`${returnTo}?sent=1#contact`, { headers: { "Set-Cookie": contactLeadCookie(receipt, true) } });
  }
  return redirect(`${returnTo}?sent=1#contact`);
}
