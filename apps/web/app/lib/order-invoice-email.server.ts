import { configureGmailRuntimeEnv, sendMailViaGmail } from "@edicut/platform-core/lib/gmail";
import { normalizeOptionalHttpsUrl } from "./admin-email";
import { countryName } from "./checkout-contact";
import { getConfiguredContactEmail } from "./contact-email";
import {
  DEFAULT_MAIL_TEMPLATES,
  MAIL_ACCENT_COLOR_VALUES,
  renderMailTemplateMultiline,
  renderMailTemplateText,
  type MailEventTemplate,
} from "./mail-templates";
import { savedPackageAddOns } from "./package-addons";

export const EDICUT_EMAIL_LOGO_URL = "https://edicut.com/icons/edicut-email-logo.png";

export type OrderEmailBaseInput = {
  orderId: string;
  recipientEmail: string;
  customerName: string | null;
  accountEmail: string;
  billingEmail: string | null;
  country: string | null;
  phone: string | null;
  address: string | null;
  zipCode: string | null;
  planName: string;
  purchaseType: string;
  addOns: unknown;
  subtotalCents: number;
  discountCents: number;
  amountCents: number;
  currency: string;
  couponCode: string | null;
  createdAt: Date | string;
  supportEmail?: string;
  template?: MailEventTemplate;
  autoSubmitted?: boolean;
};

export type OrderInvoiceEmailInput = OrderEmailBaseInput & {
  paymentUrl: string;
};

export type PaymentReceivedEmailInput = OrderEmailBaseInput & {
  paidAt?: Date | string | null;
};

type RuntimeEnvContext = {
  cf?: { env?: Record<string, string | undefined> };
  cloudflare?: { env?: Record<string, string | undefined> };
  env?: Record<string, string | undefined>;
};

function runtimeEnv(context: unknown) {
  const runtimeContext = context as RuntimeEnvContext | undefined;
  const processEnv = (globalThis.process as { env?: Record<string, string | undefined> } | undefined)?.env;
  return {
    ...processEnv,
    ...runtimeContext?.env,
    ...runtimeContext?.cf?.env,
    ...runtimeContext?.cloudflare?.env,
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]!);
}

function formatMoney(cents: number, currency: string) {
  const code = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : "USD";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code,
  }).format(cents / 100);
}

function formatUtcDate(value: Date | string) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function buildOrderEmailLayout(
  input: OrderEmailBaseInput,
  options: {
    subject: string;
    headerLabel: string;
    headerStatus: string;
    headerStatusColor?: string;
    preheaderText?: string;
    greetingText?: string;
    introHtml: string;
    actionsHtml: string;
    summaryHeading: string;
    summaryRowsHtml: string;
    totalLabel: string;
    footerNoteHtml: string;
  },
) {
  const referenceNumber = `INV-${input.orderId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}`;
  const isMonthly = input.purchaseType === "monthly";
  const addOns = savedPackageAddOns(input.addOns);
  const addOnsTotal = addOns.reduce((sum, item) => sum + item.amountCents, 0);
  const basePackageCents = Math.max(0, input.subtotalCents - addOnsTotal);
  const totalFormatted = formatMoney(input.amountCents, input.currency);
  const currencyCode = /^[A-Z]{3}$/i.test(input.currency) ? input.currency.toUpperCase() : "USD";
  const safePlanName = input.planName.replace(/[\r\n]+/g, " ").trim();
  const cleanCustomerName = input.customerName?.replace(/[\r\n]+/g, " ").trim() || "";
  const greetingText = options.greetingText?.trim()
    ? options.greetingText.trim()
    : cleanCustomerName
      ? `Hi ${cleanCustomerName},`
      : "Hi,";
  const customerGreeting = escapeHtml(greetingText);
  const supportEmail = input.supportEmail || "edicutstudio@gmail.com";

  const addOnRows = addOns.map((item) => `
    <tr>
      <td style="padding:12px 0;border-bottom:1px solid #e7edf3;color:#17202a;font-size:14px;">
        <div style="font-weight:600;">${escapeHtml(item.label)}</div>
        <div style="margin-top:2px;font-size:12px;color:#5b6b7c;">One-time add-on</div>
      </td>
      <td align="right" style="padding:12px 0;border-bottom:1px solid #e7edf3;color:#17202a;font-size:14px;font-weight:600;white-space:nowrap;">
        ${escapeHtml(formatMoney(item.amountCents, input.currency))}
      </td>
    </tr>
  `).join("");

  const discountRow = input.discountCents > 0 ? `
    <tr>
      <td style="padding:10px 0;color:#0f6b47;font-size:13px;">
        Coupon discount${input.couponCode ? ` (${escapeHtml(input.couponCode)})` : ""}
      </td>
      <td align="right" style="padding:10px 0;color:#0f6b47;font-size:13px;font-weight:600;white-space:nowrap;">
        -${escapeHtml(formatMoney(input.discountCents, input.currency))}
      </td>
    </tr>
  ` : "";

  const billingLines = [
    cleanCustomerName ? `<div><strong>${escapeHtml(cleanCustomerName)}</strong></div>` : "",
    `<div>${escapeHtml(input.billingEmail || input.accountEmail)}</div>`,
    input.phone ? `<div>${escapeHtml(input.phone)}</div>` : "",
    input.address ? `<div>${escapeHtml(input.address)}</div>` : "",
    input.zipCode || input.country
      ? `<div>${[input.zipCode ? escapeHtml(input.zipCode) : "", input.country ? escapeHtml(countryName(input.country)) : ""].filter(Boolean).join(" · ")}</div>`
      : "",
  ].filter(Boolean).join("");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
    <title>${escapeHtml(options.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#eef3f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17202a;">
    ${options.preheaderText ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef3f7;">${escapeHtml(options.preheaderText)}</div>` : ""}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eef3f7;padding:28px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background-color:#ffffff;border:1px solid #dce5ee;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px 18px;border-bottom:1px solid #e7edf3;background-color:#ffffff;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td align="left" valign="middle">
                      <a href="https://edicut.com" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
                        <img src="${EDICUT_EMAIL_LOGO_URL}" alt="EdiCut" width="144" height="66" style="display:block;border:0;outline:none;text-decoration:none;width:144px;height:auto;" />
                      </a>
                    </td>
                    <td align="right" valign="middle">
                      <div style="font-size:11px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#687583;">${escapeHtml(options.headerLabel)}</div>
                      <div style="margin-top:3px;font-size:15px;font-weight:700;color:#17202a;">${escapeHtml(referenceNumber)}</div>
                      <div style="margin-top:4px;font-size:12px;font-weight:600;color:${options.headerStatusColor || "#5b6b7c"};">${escapeHtml(options.headerStatus)}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:24px 28px 10px;">
                <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#17202a;">${customerGreeting}</p>
                ${options.introHtml}
                ${options.actionsHtml}
              </td>
            </tr>

            <tr>
              <td style="padding:0 28px 20px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f9fc;border:1px solid #e4ebf2;border-radius:12px;">
                  <tr>
                    <td width="52%" valign="top" style="padding:14px 16px;font-size:12px;line-height:1.6;color:#475767;">
                      <div style="margin-bottom:4px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#687583;">Customer</div>
                      ${billingLines}
                    </td>
                    <td width="48%" valign="top" style="padding:14px 16px;font-size:12px;line-height:1.6;color:#475767;">
                      <div style="margin-bottom:4px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#687583;">${escapeHtml(options.summaryHeading)}</div>
                      ${options.summaryRowsHtml}
                      <div><strong>Order ID:</strong> <span style="font-family:monospace;">${escapeHtml(input.orderId.slice(0, 8))}</span></div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:0 28px 22px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <th align="left" style="padding:0 0 8px;border-bottom:2px solid #e2e8f0;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#687583;">Item</th>
                    <th align="right" style="padding:0 0 8px;border-bottom:2px solid #e2e8f0;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#687583;">Amount</th>
                  </tr>
                  <tr>
                    <td style="padding:12px 0;border-bottom:1px solid #e7edf3;color:#17202a;font-size:14px;">
                      <div style="font-weight:700;">${escapeHtml(safePlanName)}</div>
                      <div style="margin-top:2px;font-size:12px;color:#5b6b7c;">${isMonthly ? "Monthly editing package" : "Single video edit"}</div>
                    </td>
                    <td align="right" style="padding:12px 0;border-bottom:1px solid #e7edf3;color:#17202a;font-size:14px;font-weight:600;white-space:nowrap;">
                      ${escapeHtml(formatMoney(basePackageCents, input.currency))}
                    </td>
                  </tr>
                  ${addOnRows}
                  <tr>
                    <td style="padding:12px 0 4px;font-size:13px;color:#5b6b7c;">Subtotal</td>
                    <td align="right" style="padding:12px 0 4px;font-size:13px;font-weight:600;color:#17202a;white-space:nowrap;">${escapeHtml(formatMoney(input.subtotalCents, input.currency))}</td>
                  </tr>
                  ${discountRow}
                  <tr>
                    <td style="padding:14px 0 0;border-top:2px solid #17202a;font-size:15px;font-weight:700;color:#17202a;">${escapeHtml(options.totalLabel)} (${escapeHtml(currencyCode)})</td>
                    <td align="right" style="padding:14px 0 0;border-top:2px solid #17202a;font-size:17px;font-weight:700;color:#17202a;white-space:nowrap;">${escapeHtml(totalFormatted)}</td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:18px 28px 24px;border-top:1px solid #e7edf3;background-color:#fafcfe;">
                ${options.footerNoteHtml}
                <p style="margin:0;font-size:12px;line-height:1.6;color:#687583;">
                  Need help? Reply to this email or contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#475767;">${escapeHtml(supportEmail)}</a> &middot; <a href="https://edicut.com" target="_blank" rel="noopener noreferrer" style="color:#475767;">edicut.com</a>.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { referenceNumber, safePlanName, cleanCustomerName, addOns, basePackageCents, totalFormatted, currencyCode, supportEmail, html };
}

function renderBodyParagraphsHtml(bodyText: string) {
  return bodyText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n").map((line) => escapeHtml(line)).join("<br>");
      return `<p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#475767;">${lines}</p>`;
    })
    .join("");
}

function resolveOrderGreeting(template: MailEventTemplate, variables: Record<string, string>, cleanCustomerName: string) {
  if (!cleanCustomerName && template.greeting.trim() === "Hi {{name}},") {
    return "Hi,";
  }
  const rendered = renderMailTemplateText(template.greeting, variables).trim();
  return !rendered || /^Hi\s*,$/i.test(rendered) ? "Hi," : rendered;
}

export function buildOrderInvoiceEmail(input: OrderInvoiceEmailInput) {
  const template = input.template ?? DEFAULT_MAIL_TEMPLATES.invoice_sent;
  const safePlanName = input.planName.replace(/[\r\n]+/g, " ").trim();
  const cleanCustomerName = input.customerName?.replace(/[\r\n]+/g, " ").trim() || "";
  const referenceNumber = `INV-${input.orderId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}`;
  const totalFormatted = formatMoney(input.amountCents, input.currency);
  const issueDate = formatUtcDate(new Date());
  const orderDate = formatUtcDate(input.createdAt);
  const subscriptionsUrl = `https://edicut.com/dashboard/subscriptions?event=${encodeURIComponent(input.orderId)}`;
  const supportEmail = input.supportEmail || "edicutstudio@gmail.com";

  const variables = {
    name: cleanCustomerName || "there",
    plan: safePlanName,
    amount: totalFormatted,
    reference: referenceNumber,
    order_id: input.orderId.slice(0, 8),
    payment_url: input.paymentUrl,
    order_url: subscriptionsUrl,
    dashboard_url: "https://edicut.com/dashboard",
    support_email: supportEmail,
  };

  const subject = renderMailTemplateText(template.subject, variables).trim()
    || `Payment link for your EdiCut order (${safePlanName})`;
  const headerLabel = renderMailTemplateText(template.headerLabel, variables).trim() || "Order Invoice";
  const headerStatus = renderMailTemplateText(template.headerStatus, variables).trim() || "Awaiting payment";
  const accentColor = MAIL_ACCENT_COLOR_VALUES.includes(template.accentColor)
    ? template.accentColor
    : "#17202a";
  const greetingText = resolveOrderGreeting(template, variables, cleanCustomerName);
  const bodyText = renderMailTemplateMultiline(template.body, variables).trim()
    || `Thank you for selecting ${safePlanName} with EdiCut. Your order invoice and payment link are ready below.`;
  const ctaLabel = renderMailTemplateText(template.ctaLabel, variables).trim() || "Open payment link";
  const ctaUrl = normalizeOptionalHttpsUrl(renderMailTemplateText(template.ctaUrl, variables)) ?? input.paymentUrl;
  const footerNote = renderMailTemplateMultiline(template.footerNote, variables).trim();

  const layout = buildOrderEmailLayout(input, {
    subject,
    headerLabel,
    headerStatus,
    headerStatusColor: accentColor,
    preheaderText: `Order invoice ${referenceNumber} for ${safePlanName} (${totalFormatted}).`,
    greetingText,
    introHtml: renderBodyParagraphsHtml(bodyText),
    actionsHtml: `
      <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;">
        <tr>
          <td align="left" style="border-radius:10px;background-color:${accentColor};">
            <a href="${escapeHtml(ctaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;border-radius:10px;background-color:${accentColor};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
              ${escapeHtml(ctaLabel)}
            </a>
          </td>
          <td style="padding-left:14px;">
            <a href="${escapeHtml(subscriptionsUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:13px;font-weight:600;color:#475767;text-decoration:underline;">
              View order in EdiCut
            </a>
          </td>
        </tr>
      </table>
    `,
    summaryHeading: "Order Summary",
    summaryRowsHtml: `
      <div><strong>Invoice Date:</strong> ${escapeHtml(issueDate)}</div>
      <div><strong>Selected:</strong> ${escapeHtml(orderDate)}</div>
    `,
    totalLabel: "Total",
    footerNoteHtml: `
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#475767;">Payment URL</p>
      <p style="margin:0 0 14px;padding:10px 12px;border:1px solid #dce5ee;border-radius:8px;background-color:#ffffff;font-size:12px;line-height:1.5;word-break:break-all;color:#17202a;">
        <a href="${escapeHtml(input.paymentUrl)}" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;text-decoration:underline;">${escapeHtml(input.paymentUrl)}</a>
      </p>
      ${footerNote ? `<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#687583;">${escapeHtml(footerNote)}</p>` : ""}
    `,
  });

  const isMonthly = input.purchaseType === "monthly";
  const text = [
    greetingText,
    "",
    bodyText,
    "",
    `Order reference: ${layout.referenceNumber}`,
    `Date: ${issueDate}`,
    `Package: ${layout.safePlanName} (${isMonthly ? "Monthly editing package" : "Single video edit"}) - ${formatMoney(layout.basePackageCents, input.currency)}`,
    ...layout.addOns.map((item) => `Add-on: ${item.label} - ${formatMoney(item.amountCents, input.currency)}`),
    `Subtotal: ${formatMoney(input.subtotalCents, input.currency)}`,
    ...(input.discountCents > 0
      ? [`Discount${input.couponCode ? ` (${input.couponCode})` : ""}: -${formatMoney(input.discountCents, input.currency)}`]
      : []),
    `Total (${layout.currencyCode}): ${layout.totalFormatted}`,
    "",
    `Complete payment here: ${input.paymentUrl}`,
    `View your order in EdiCut: ${subscriptionsUrl}`,
    "",
    "Once your payment is complete, we will unlock your EdiCut project workspace and assign your project manager.",
    ...(footerNote ? [footerNote] : []),
    `If you have any questions, reply to this email or write to ${layout.supportEmail}.`,
    "",
    "EdiCut - https://edicut.com",
  ].join("\n");

  return { subject, text, html: layout.html };
}

export function buildPaymentReceivedEmail(input: PaymentReceivedEmailInput) {
  const template = input.template ?? DEFAULT_MAIL_TEMPLATES.payment_received;
  const safePlanName = input.planName.replace(/[\r\n]+/g, " ").trim();
  const cleanCustomerName = input.customerName?.replace(/[\r\n]+/g, " ").trim() || "";
  const referenceNumber = `INV-${input.orderId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}`;
  const paidDate = formatUtcDate(input.paidAt ?? new Date());
  const orderDate = formatUtcDate(input.createdAt);
  const subscriptionsUrl = `https://edicut.com/dashboard/subscriptions?event=${encodeURIComponent(input.orderId)}`;
  const dashboardUrl = "https://edicut.com/dashboard";
  const totalFormatted = formatMoney(input.amountCents, input.currency);
  const supportEmail = input.supportEmail || "edicutstudio@gmail.com";

  const variables = {
    name: cleanCustomerName || "there",
    plan: safePlanName,
    amount: totalFormatted,
    reference: referenceNumber,
    order_id: input.orderId.slice(0, 8),
    dashboard_url: dashboardUrl,
    order_url: subscriptionsUrl,
    support_email: supportEmail,
  };

  const subject = renderMailTemplateText(template.subject, variables).trim()
    || `Payment received for your EdiCut order (${safePlanName})`;
  const headerLabel = renderMailTemplateText(template.headerLabel, variables).trim() || "Payment Receipt";
  const headerStatus = renderMailTemplateText(template.headerStatus, variables).trim() || "Payment confirmed";
  const accentColor = MAIL_ACCENT_COLOR_VALUES.includes(template.accentColor)
    ? template.accentColor
    : "#0f6b47";
  const greetingText = resolveOrderGreeting(template, variables, cleanCustomerName);
  const bodyText = renderMailTemplateMultiline(template.body, variables).trim()
    || `We have received your payment of ${totalFormatted} for ${safePlanName}. Your EdiCut workspace is active and ready for your project.`;
  const ctaLabel = renderMailTemplateText(template.ctaLabel, variables).trim() || "Open your dashboard";
  const ctaUrl = normalizeOptionalHttpsUrl(renderMailTemplateText(template.ctaUrl, variables)) ?? dashboardUrl;
  const footerNote = renderMailTemplateMultiline(template.footerNote, variables).trim();

  const layout = buildOrderEmailLayout(input, {
    subject,
    headerLabel,
    headerStatus,
    headerStatusColor: accentColor,
    preheaderText: `Payment receipt ${referenceNumber} for ${safePlanName} (${totalFormatted}).`,
    greetingText,
    introHtml: renderBodyParagraphsHtml(bodyText),
    actionsHtml: `
      <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;">
        <tr>
          <td align="left" style="border-radius:10px;background-color:${accentColor};">
            <a href="${escapeHtml(ctaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;border-radius:10px;background-color:${accentColor};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
              ${escapeHtml(ctaLabel)}
            </a>
          </td>
          <td style="padding-left:14px;">
            <a href="${escapeHtml(subscriptionsUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:13px;font-weight:600;color:#475767;text-decoration:underline;">
              View receipt in EdiCut
            </a>
          </td>
        </tr>
      </table>
    `,
    summaryHeading: "Payment Summary",
    summaryRowsHtml: `
      <div><strong>Payment Date:</strong> ${escapeHtml(paidDate)}</div>
      <div><strong>Order Date:</strong> ${escapeHtml(orderDate)}</div>
      <div><strong>Status:</strong> Paid</div>
    `,
    totalLabel: "Total Paid",
    footerNoteHtml: footerNote
      ? `<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#687583;">${escapeHtml(footerNote)}</p>`
      : "",
  });

  const isMonthly = input.purchaseType === "monthly";
  const text = [
    greetingText,
    "",
    bodyText,
    "",
    `Receipt reference: ${layout.referenceNumber}`,
    `Payment date: ${paidDate}`,
    `Package: ${layout.safePlanName} (${isMonthly ? "Monthly editing package" : "Single video edit"}) - ${formatMoney(layout.basePackageCents, input.currency)}`,
    ...layout.addOns.map((item) => `Add-on: ${item.label} - ${formatMoney(item.amountCents, input.currency)}`),
    `Subtotal: ${formatMoney(input.subtotalCents, input.currency)}`,
    ...(input.discountCents > 0
      ? [`Discount${input.couponCode ? ` (${input.couponCode})` : ""}: -${formatMoney(input.discountCents, input.currency)}`]
      : []),
    `Total Paid (${layout.currencyCode}): ${layout.totalFormatted}`,
    "",
    `Open your dashboard: ${ctaUrl}`,
    `View your order in EdiCut: ${subscriptionsUrl}`,
    "",
    `If you have any questions, reply to this email or write to ${layout.supportEmail}.`,
    "",
    "EdiCut - https://edicut.com",
  ].join("\n");

  return { subject, text, html: layout.html };
}

function sendBrandedOrderEmail(
  context: unknown,
  recipientEmail: string,
  supportEmailInput: string | undefined,
  autoSubmitted: boolean | undefined,
  build: (supportEmail: string) => { subject: string; text: string; html: string },
) {
  configureGmailRuntimeEnv(runtimeEnv(context));
  const supportEmail = supportEmailInput || getConfiguredContactEmail(context);
  const { subject, text, html } = build(supportEmail);
  return sendMailViaGmail({
    to: recipientEmail,
    subject,
    text,
    html,
    fromName: "EdiCut",
    replyTo: supportEmail,
    ...(autoSubmitted ? { autoSubmitted: true } : {}),
  });
}

export async function sendOrderInvoiceEmail(context: unknown, input: OrderInvoiceEmailInput) {
  return sendBrandedOrderEmail(context, input.recipientEmail, input.supportEmail, input.autoSubmitted, (supportEmail) =>
    buildOrderInvoiceEmail({ ...input, supportEmail }),
  );
}

export async function sendPaymentReceivedEmail(context: unknown, input: PaymentReceivedEmailInput) {
  return sendBrandedOrderEmail(context, input.recipientEmail, input.supportEmail, input.autoSubmitted, (supportEmail) =>
    buildPaymentReceivedEmail({ ...input, supportEmail }),
  );
}
