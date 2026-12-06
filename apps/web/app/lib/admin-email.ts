import { z } from "zod";

export const ADMIN_EMAIL_AUDIENCES = ["youtube_creator", "general", "client"] as const;
export type AdminEmailAudience = (typeof ADMIN_EMAIL_AUDIENCES)[number];

export const ADMIN_EMAIL_STYLES = ["personal", "branded"] as const;
export type AdminEmailStyle = (typeof ADMIN_EMAIL_STYLES)[number];

export const adminEmailAudienceLabels: Record<AdminEmailAudience, string> = {
  youtube_creator: "YouTube creator",
  general: "Anyone",
  client: "Client / lead",
};

export const adminEmailStyleLabels: Record<AdminEmailStyle, string> = {
  personal: "Personal outreach",
  branded: "Branded EdiCut",
};

export const EDICUT_EMAIL_LOGO_URL = "https://edicut.com/icons/edicut-email-logo.png";

export type AdminEmailTemplate = {
  id: string;
  label: string;
  audience: AdminEmailAudience;
  emailStyle: AdminEmailStyle;
  subject: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
};

export const ADMIN_EMAIL_TEMPLATES: AdminEmailTemplate[] = [
  {
    id: "yt-sample-hook",
    label: "YouTube: Sample hook edit pitch",
    audience: "youtube_creator",
    emailStyle: "personal",
    subject: "Quick edit idea for {{channel}}",
    body: [
      "I have been watching {{channel}} and really enjoyed your recent uploads.",
      "",
      "I run EdiCut, a YouTube editing studio focused on retention pacing, sound design, and clean storytelling. To show what we can do rather than just sending a generic pitch, I put together a quick 45-second sample pass / workflow idea for your style.",
      "",
      "If you are looking to take editing off your plate so you can focus on filming and strategy, take a look at our recent work below and reply if you'd like me to send over a custom test cut for your next upload.",
    ].join("\n"),
    ctaLabel: "View EdiCut portfolio",
    ctaUrl: "https://edicut.com/portfolio",
  },
  {
    id: "yt-shorts-repurpose",
    label: "YouTube: Shorts repurposing pitch",
    audience: "youtube_creator",
    emailStyle: "personal",
    subject: "Turning {{channel}} videos into Shorts",
    body: [
      "Love the long-form content you have been putting out on {{channel}}.",
      "",
      "I noticed your main videos have a lot of strong moments that aren't being clipped into YouTube Shorts / Reels yet. At EdiCut, we turn each long-form episode into retention-edited vertical clips with dynamic captions, sound design, and pacing built for discovery.",
      "",
      "Would you be open to us cutting 2–3 sample Shorts from one of your recent uploads so you can judge the quality firsthand?",
    ].join("\n"),
    ctaLabel: "See Shorts & packages",
    ctaUrl: "https://edicut.com/pricing",
  },
  {
    id: "yt-dedicated-editor",
    label: "YouTube: Full channel editing retainer",
    audience: "youtube_creator",
    emailStyle: "branded",
    subject: "Dedicated video editing for {{channel}}",
    body: [
      "We help growing YouTube creators keep a consistent upload schedule without spending 15+ hours a week inside the timeline.",
      "",
      "With EdiCut you get a dedicated editing team covering rough cuts, retention pacing, motion graphics, sound design, and thumbnail design with fast turnaround and frame-accurate review links.",
      "",
      "You can review our packages or request a tailored workflow for {{channel}} using the link below.",
    ].join("\n"),
    ctaLabel: "Explore monthly packages",
    ctaUrl: "https://edicut.com/pricing/monthly-packages",
  },
  {
    id: "yt-affiliate-partner",
    label: "YouTube: Creator affiliate invite",
    audience: "youtube_creator",
    emailStyle: "personal",
    subject: "Partnership idea for {{channel}}",
    body: [
      "I follow your work on {{channel}} and thought an EdiCut creator partnership could be a natural fit for your audience.",
      "",
      "Whenever other creators or brands in your circle ask who handles your editing—or if you feature production tools you recommend—our partner program offers recurring referral rewards on referred editing packages and custom projects.",
      "",
      "Happy to set up a custom referral code for {{channel}} or chat through how it works.",
    ].join("\n"),
    ctaLabel: "See partner details",
    ctaUrl: "https://edicut.com/contact",
  },
  {
    id: "general-intro",
    label: "Anyone: Direct introduction",
    audience: "general",
    emailStyle: "branded",
    subject: "Video editing support from EdiCut",
    body: [
      "Thanks for connecting with us. At EdiCut, we handle end-to-end YouTube, podcast, gaming, and short-form video editing along with thumbnail design.",
      "",
      "If you have an upcoming video or recurring channel schedule you'd like help with, reply directly to this email or share your brief via our custom quote page.",
    ].join("\n"),
    ctaLabel: "Request a custom quote",
    ctaUrl: "https://edicut.com/custom-quote",
  },
  {
    id: "general-followup",
    label: "Anyone: Quick follow-up",
    audience: "general",
    emailStyle: "personal",
    subject: "Quick follow-up from EdiCut",
    body: [
      "Just circling back to see if you are still looking for editing support this month.",
      "",
      "No rush at all—if it helps, feel free to reply with a link to your footage or channel and I can suggest the best turnaround and package fit.",
    ].join("\n"),
  },
];

const NO_NEWLINES_REGEX = /^[^\r\n]*$/;
const STRICT_EMAIL_REGEX = /^[^\s@<>;"'()]+@[^\s@<>;"'()]+\.[^\s@<>;"'()]{2,}$/;

export function normalizeStrictEmail(value: string) {
  const cleaned = value.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || /[\r\n]/.test(cleaned) || !STRICT_EMAIL_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function normalizeOptionalHttpsUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 512 || /[\r\n\s]/.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const adminDirectEmailSchema = z.object({
  to: z
    .string()
    .trim()
    .min(3, "Enter a recipient email address.")
    .max(254, "Recipient email must be 254 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Recipient email cannot contain line breaks.")
    .transform((val) => val.toLowerCase())
    .refine((val) => STRICT_EMAIL_REGEX.test(val), "Enter a valid recipient email address."),
  recipientName: z
    .string()
    .trim()
    .max(120, "Recipient name must be 120 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Recipient name cannot contain line breaks.")
    .optional()
    .default(""),
  audience: z.enum(ADMIN_EMAIL_AUDIENCES).default("general"),
  channelName: z
    .string()
    .trim()
    .max(120, "Channel name must be 120 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Channel name cannot contain line breaks.")
    .optional()
    .default(""),
  channelUrl: z
    .string()
    .trim()
    .max(512, "Channel URL must be 512 characters or fewer.")
    .optional()
    .default(""),
  fromName: z
    .string()
    .trim()
    .max(80, "Sender name must be 80 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Sender name cannot contain line breaks.")
    .optional()
    .default("EdiCut"),
  replyTo: z
    .string()
    .trim()
    .max(254, "Reply-To email must be 254 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Reply-To email cannot contain line breaks.")
    .optional()
    .default(""),
  subject: z
    .string()
    .trim()
    .min(1, "Enter an email subject.")
    .max(160, "Subject must be 160 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Subject cannot contain line breaks."),
  message: z
    .string()
    .trim()
    .min(2, "Enter an email message (at least 2 characters).")
    .max(10_000, "Message must be 10,000 characters or fewer."),
  emailStyle: z.enum(ADMIN_EMAIL_STYLES).default("personal"),
  ctaLabel: z
    .string()
    .trim()
    .max(60, "Button label must be 60 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Button label cannot contain line breaks.")
    .optional()
    .default(""),
  ctaUrl: z
    .string()
    .trim()
    .max(512, "Button URL must be 512 characters or fewer.")
    .optional()
    .default(""),
});

export type ParsedAdminDirectEmail = {
  to: string;
  recipientName: string | null;
  audience: AdminEmailAudience;
  channelName: string | null;
  channelUrl: string | null;
  fromName: string;
  replyTo: string | null;
  subject: string;
  message: string;
  emailStyle: AdminEmailStyle;
  ctaLabel: string | null;
  ctaUrl: string | null;
};

export function parseAdminDirectEmailForm(
  formData: FormData,
): { ok: true; data: ParsedAdminDirectEmail } | { ok: false; error: string } {
  const raw = {
    to: String(formData.get("to") || ""),
    recipientName: String(formData.get("recipientName") || ""),
    audience: String(formData.get("audience") || "general"),
    channelName: String(formData.get("channelName") || ""),
    channelUrl: String(formData.get("channelUrl") || ""),
    fromName: String(formData.get("fromName") || "EdiCut"),
    replyTo: String(formData.get("replyTo") || ""),
    subject: String(formData.get("subject") || ""),
    message: String(formData.get("message") || ""),
    emailStyle: String(formData.get("emailStyle") || "personal"),
    ctaLabel: String(formData.get("ctaLabel") || ""),
    ctaUrl: String(formData.get("ctaUrl") || ""),
  };

  const parsed = adminDirectEmailSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || "Please check the email fields and try again." };
  }

  const normalizedChannelUrl = normalizeOptionalHttpsUrl(parsed.data.channelUrl);
  if (normalizedChannelUrl === undefined) {
    return { ok: false, error: "YouTube channel URL must start with https://." };
  }

  const normalizedCtaUrl = normalizeOptionalHttpsUrl(parsed.data.ctaUrl);
  if (normalizedCtaUrl === undefined) {
    return { ok: false, error: "Link URL must start with https://." };
  }

  let normalizedReplyTo: string | null = null;
  if (parsed.data.replyTo) {
    normalizedReplyTo = normalizeStrictEmail(parsed.data.replyTo);
    if (!normalizedReplyTo) {
      return { ok: false, error: "Enter a valid Reply-To email address." };
    }
  }

  const cleanFromName = parsed.data.fromName.replace(/["<>]/g, "").trim() || "EdiCut";
  const effectiveCtaLabel = normalizedCtaUrl ? parsed.data.ctaLabel || "View link" : null;

  return {
    ok: true,
    data: {
      to: parsed.data.to,
      recipientName: parsed.data.recipientName || null,
      audience: parsed.data.audience,
      channelName: parsed.data.channelName || null,
      channelUrl: normalizedChannelUrl,
      fromName: cleanFromName,
      replyTo: normalizedReplyTo,
      subject: parsed.data.subject,
      message: parsed.data.message,
      emailStyle: parsed.data.emailStyle,
      ctaLabel: effectiveCtaLabel,
      ctaUrl: normalizedCtaUrl,
    },
  };
}

export function applyEmailTemplatePlaceholders(
  template: string,
  { recipientName, channelName }: { recipientName?: string; channelName?: string },
) {
  const cleanChannel = channelName?.trim() || "your channel";
  const cleanName = recipientName?.trim() || "there";
  return template
    .replace(/\{\{channel\}\}/gi, cleanChannel)
    .replace(/\{\{name\}\}/gi, cleanName);
}

export function escapeEmailHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]!);
}

export function buildAdminDirectEmail({
  recipientName,
  subject,
  message,
  fromName = "EdiCut",
  emailStyle = "personal",
  ctaLabel,
  ctaUrl,
}: {
  recipientName?: string | null;
  subject: string;
  message: string;
  fromName?: string;
  emailStyle?: AdminEmailStyle;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}) {
  const cleanName = recipientName?.replace(/[\r\n]+/g, " ").trim() || "";
  const greetingText = cleanName ? `Hi ${cleanName},` : "Hi,";
  const greetingHtml = escapeEmailHtml(greetingText);
  const safeFromName = fromName.replace(/[\r\n"<>]+/g, " ").trim() || "EdiCut";
  const safeCtaUrl = ctaUrl ? normalizeOptionalHttpsUrl(ctaUrl) ?? null : null;
  const safeCtaLabel = safeCtaUrl ? (ctaLabel?.trim() || "View link") : null;

  const paragraphs = message
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  const paragraphHtml = paragraphs
    .map((block) => {
      const lines = block.split("\n").map((line) => escapeEmailHtml(line)).join("<br>");
      return `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#17202a;">${lines}</p>`;
    })
    .join("");

  const textParts = [
    greetingText,
    "",
    message.trim(),
    ...(safeCtaUrl && safeCtaLabel ? ["", `${safeCtaLabel}: ${safeCtaUrl}`] : []),
    "",
    `— ${safeFromName}`,
    "https://edicut.com",
  ];
  const text = textParts.join("\n");

  const preheader = paragraphs[0]?.replace(/\s+/g, " ").slice(0, 120) || subject;

  if (emailStyle === "personal") {
    const ctaHtml = safeCtaUrl && safeCtaLabel
      ? `<p style="margin:18px 0 18px;"><a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="color:#1b4d7e;font-weight:600;text-decoration:underline;">${escapeEmailHtml(safeCtaLabel)}</a> &rarr; <span style="color:#475569;font-size:13px;">${escapeEmailHtml(safeCtaUrl)}</span></p>`
      : "";
    const html = [
      `<!doctype html><html lang="en"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeEmailHtml(subject)}</title></head>`,
      `<body style="margin:0;padding:24px;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17202a;">`,
      `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#ffffff;">${escapeEmailHtml(preheader)}</div>`,
      `<div style="max-width:620px;">`,
      `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#17202a;">${greetingHtml}</p>`,
      paragraphHtml,
      ctaHtml,
      `<p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#475569;">Best,<br><strong>${escapeEmailHtml(safeFromName)}</strong><br><a href="https://edicut.com" target="_blank" rel="noopener noreferrer" style="color:#475569;text-decoration:none;">edicut.com</a></p>`,
      `</div></body></html>`,
    ].join("");
    return { html, text };
  }

  const ctaButtonHtml = safeCtaUrl && safeCtaLabel
    ? `<div style="margin:24px 0 8px;"><a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#17202a;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">${escapeEmailHtml(safeCtaLabel)}</a></div>`
    : "";

  const html = [
    `<!doctype html><html lang="en"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeEmailHtml(subject)}</title></head>`,
    `<body style="margin:0;padding:28px 16px;background:#eef3f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17202a;">`,
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef3f7;">${escapeEmailHtml(preheader)}</div>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #d9e2ea;border-radius:18px;overflow:hidden;">`,
    `<tr><td style="padding:22px 28px;border-bottom:1px solid #e7edf3;background:#f8fbfd;">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>`,
    `<td style="vertical-align:middle;"><img src="${EDICUT_EMAIL_LOGO_URL}" alt="EdiCut" width="120" height="55" style="display:block;border:0;width:120px;height:auto;"></td>`,
    `<td align="right" style="vertical-align:middle;font-size:12px;color:#475569;">YouTube &amp; Creator Video Editing</td>`,
    `</tr></table>`,
    `</td></tr>`,
    `<tr><td style="padding:28px;">`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;font-weight:600;color:#17202a;">${greetingHtml}</p>`,
    paragraphHtml,
    ctaButtonHtml,
    `</td></tr>`,
    `<tr><td style="padding:18px 28px;border-top:1px solid #e7edf3;background:#f8fbfd;font-size:12px;line-height:1.6;color:#475569;">`,
    `Sent by <strong>${escapeEmailHtml(safeFromName)}</strong> &middot; <a href="https://edicut.com" target="_blank" rel="noopener noreferrer" style="color:#1b4d7e;text-decoration:none;">edicut.com</a> &middot; <a href="https://edicut.com/portfolio" target="_blank" rel="noopener noreferrer" style="color:#1b4d7e;text-decoration:none;">Portfolio</a> &middot; <a href="https://edicut.com/custom-quote" target="_blank" rel="noopener noreferrer" style="color:#1b4d7e;text-decoration:none;">Custom quote</a>`,
    `</td></tr>`,
    `</table></body></html>`,
  ].join("");

  return { html, text };
}
