import { z } from "zod";
import { EDICUT_EMAIL_LOGO_URL, escapeEmailHtml, normalizeOptionalHttpsUrl } from "./admin-email";

export const MAIL_EVENT_KEYS = [
  "quote_requested",
  "quote_approved",
  "order_created",
  "admin_new_order",
  "invoice_sent",
  "payment_received",
  "payment_failed",
  "order_cancelled",
  "project_submitted",
  "editing_started",
  "editor_assigned",
  "video_ready_for_review",
  "revision_requested",
  "video_complete",
  "enquiry_received",
  "affiliate_reviewed",
] as const;

export type MailEventKey = (typeof MAIL_EVENT_KEYS)[number];

export const MAIL_EVENT_CATEGORIES = [
  "billing",
  "projects",
  "support",
  "affiliates",
] as const;

export type MailEventCategory = (typeof MAIL_EVENT_CATEGORIES)[number];

export const mailEventCategoryLabels: Record<MailEventCategory, string> = {
  billing: "Billing & Invoices",
  projects: "Projects & Video Review",
  support: "Leads & Support",
  affiliates: "Affiliates",
};

export const MAIL_ACCENT_COLORS = [
  { value: "#0f6b47", label: "Forest Green" },
  { value: "#17202a", label: "Studio Ink" },
  { value: "#5b44d3", label: "EdiCut Purple" },
  { value: "#1d4ed8", label: "Cobalt Blue" },
  { value: "#b45309", label: "Warm Amber" },
] as const;

export const MAIL_ACCENT_COLOR_VALUES = MAIL_ACCENT_COLORS.map((item) => item.value) as [
  string,
  ...string[],
];

export type MailPlaceholderDefinition = {
  token: string;
  description: string;
  sampleValue: string;
};

export type MailEventTemplate = {
  enabled: boolean;
  subject: string;
  headerLabel: string;
  headerStatus: string;
  accentColor: string;
  greeting: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
};

export type MailTemplatesConfig = Record<MailEventKey, MailEventTemplate>;

export type MailEventDefinition = {
  key: MailEventKey;
  label: string;
  category: MailEventCategory;
  recipientRole: string;
  triggerLabel: string;
  description: string;
  placeholders: MailPlaceholderDefinition[];
  defaultTemplate: MailEventTemplate;
};

export const MAIL_EVENT_DEFINITIONS: MailEventDefinition[] = [
  {
    key: "quote_requested",
    label: "Custom quote requested",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the customer right after they submit a custom editing quote request.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{quote_title}}", description: "Quote request title", sampleValue: "Weekly Documentary Series (4 Videos)" },
      { token: "{{reference}}", description: "Quote reference", sampleValue: "QT-9A14C2E0" },
      { token: "{{dashboard_url}}", description: "Client dashboard URL", sampleValue: "https://edicut.com/dashboard" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "We received your custom quote request: {{quote_title}}",
      headerLabel: "Custom Quote",
      headerStatus: "Request received",
      accentColor: "#5b44d3",
      greeting: "Hi {{name}},",
      body: [
        "Thanks for submitting your custom quote request for \"{{quote_title}}\" (Ref: {{reference}}).",
        "",
        "Our production team is reviewing your scope, deliverables, and timeline and will follow up with your tailored quote shortly.",
      ].join("\n"),
      ctaLabel: "Open your dashboard",
      ctaUrl: "{{dashboard_url}}",
      footerNote: "Questions before we send your quote? Reply to this email or write to {{support_email}}.",
    },
  },
  {
    key: "quote_approved",
    label: "Custom quote ready",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when an admin saves and approves the final quote amount on a project.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Project or quote title", sampleValue: "Channel Documentary Cut" },
      { token: "{{amount}}", description: "Approved quote amount", sampleValue: "$650.00" },
      { token: "{{reference}}", description: "Project reference", sampleValue: "PRJ-4C20B11A" },
      { token: "{{project_url}}", description: "Project link", sampleValue: "https://edicut.com/dashboard/projects" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Your EdiCut quote is ready ({{plan}} — {{amount}})",
      headerLabel: "Quote Approved",
      headerStatus: "Ready for invoice",
      accentColor: "#1d4ed8",
      greeting: "Hi {{name}},",
      body: [
        "Your custom quote for \"{{plan}}\" has been finalized at {{amount}} (Ref: {{reference}}).",
        "",
        "Our billing team will share your payment link next, or you can review your project details in your dashboard.",
      ].join("\n"),
      ctaLabel: "View project details",
      ctaUrl: "{{project_url}}",
      footerNote: "Need any adjustments to the scope? Reply to this email or write to {{support_email}}.",
    },
  },
  {
    key: "order_created",
    label: "Order placed / checkout started",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when they start checkout for a package or submit billing details for a payment link.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Selected package", sampleValue: "Pro Monthly" },
      { token: "{{amount}}", description: "Order total", sampleValue: "$1,499.00" },
      { token: "{{order_id}}", description: "Short order ID", sampleValue: "8f3a19c2" },
      { token: "{{order_url}}", description: "Client orders URL", sampleValue: "https://edicut.com/dashboard/subscriptions" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Order received for {{plan}} ({{amount}})",
      headerLabel: "Order Placed",
      headerStatus: "Awaiting payment",
      accentColor: "#17202a",
      greeting: "Hi {{name}},",
      body: [
        "We have saved your order for {{plan}} ({{amount}}, Order #{{order_id}}).",
        "",
        "Complete payment using your checkout link or requested invoice to unlock your editing workspace and project manager assignment.",
      ].join("\n"),
      ctaLabel: "View order status",
      ctaUrl: "{{order_url}}",
      footerNote: "Questions about your order? Reply to this email or write to {{support_email}}.",
    },
  },
  {
    key: "admin_new_order",
    label: "New order alert (Admin)",
    category: "billing",
    recipientRole: "Studio Admin",
    triggerLabel: "Automatic",
    description:
      "Internal email alert sent to the studio support address whenever a customer starts an order or requests a card link.",
    placeholders: [
      { token: "{{customer_name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{customer_email}}", description: "Customer email", sampleValue: "alex@example.com" },
      { token: "{{plan}}", description: "Selected package", sampleValue: "Pro Monthly" },
      { token: "{{amount}}", description: "Order total", sampleValue: "$1,499.00" },
      { token: "{{order_id}}", description: "Short order ID", sampleValue: "8f3a19c2" },
      { token: "{{admin_orders_url}}", description: "Admin orders URL", sampleValue: "https://edicut.com/site/node-logmin/orders" },
    ],
    defaultTemplate: {
      enabled: false,
      subject: "New EdiCut order: {{plan}} ({{amount}})",
      headerLabel: "Admin Order Alert",
      headerStatus: "New order",
      accentColor: "#5b44d3",
      greeting: "Hi Studio Team,",
      body: [
        "{{customer_name}} ({{customer_email}}) placed a new order for {{plan}} totaling {{amount}} (Order #{{order_id}}).",
        "",
        "Open Admin Orders to review billing details or send a payment link.",
      ].join("\n"),
      ctaLabel: "Open Admin Orders",
      ctaUrl: "{{admin_orders_url}}",
      footerNote: "Internal EdiCut order notification.",
    },
  },
  {
    key: "invoice_sent",
    label: "Invoice sent",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Auto + Manual",
    description:
      "Sent when an admin emails a payment link from Orders, generates a hosted crypto invoice, or marks a project invoice sent.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Package or project title", sampleValue: "Creator Video" },
      { token: "{{amount}}", description: "Formatted invoice total", sampleValue: "$499.00" },
      { token: "{{reference}}", description: "Invoice reference", sampleValue: "INV-4C20B11A" },
      { token: "{{payment_url}}", description: "Hosted payment link", sampleValue: "https://pay.stripe.com/c/pay/example" },
      { token: "{{order_url}}", description: "Client order URL", sampleValue: "https://edicut.com/dashboard/subscriptions" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Payment link for your EdiCut order ({{plan}})",
      headerLabel: "Order Invoice",
      headerStatus: "Awaiting payment",
      accentColor: "#17202a",
      greeting: "Hi {{name}},",
      body: "Thank you for selecting {{plan}} with EdiCut. Your order invoice and payment link are ready below.",
      ctaLabel: "Open payment link",
      ctaUrl: "{{payment_url}}",
      footerNote: "You received this email because you requested a manual payment link for your EdiCut order. Your project manager will be assigned after the payment is complete.",
    },
  },
  {
    key: "payment_received",
    label: "Payment received",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Auto + Manual",
    description:
      "Sent when a Cryptomus webhook confirms payment, an admin marks an order/project paid, or a receipt is emailed from Orders.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Package or plan name", sampleValue: "Pro Monthly" },
      { token: "{{amount}}", description: "Formatted amount paid", sampleValue: "$1,499.00" },
      { token: "{{reference}}", description: "Invoice/receipt reference", sampleValue: "INV-8F3A19C2" },
      { token: "{{order_id}}", description: "Short order ID", sampleValue: "8f3a19c2" },
      { token: "{{dashboard_url}}", description: "Client dashboard URL", sampleValue: "https://edicut.com/dashboard" },
      { token: "{{order_url}}", description: "Client order URL", sampleValue: "https://edicut.com/dashboard/subscriptions" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Payment received for your EdiCut order ({{plan}})",
      headerLabel: "Payment Receipt",
      headerStatus: "Payment confirmed",
      accentColor: "#0f6b47",
      greeting: "Hi {{name}},",
      body: "We have received your payment of {{amount}} for {{plan}}. Your EdiCut workspace is active and ready for your project.",
      ctaLabel: "Open your dashboard",
      ctaUrl: "{{dashboard_url}}",
      footerNote: "Thank you for choosing EdiCut. You can submit project details and track edits directly from your dashboard.",
    },
  },
  {
    key: "payment_failed",
    label: "Payment failed / underpaid",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when a Cryptomus payment callback reports a failed, cancelled, or underpaid invoice.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Package name", sampleValue: "Pro Monthly" },
      { token: "{{amount}}", description: "Expected order total", sampleValue: "$1,499.00" },
      { token: "{{status_reason}}", description: "Gateway status detail", sampleValue: "Underpaid / wrong amount" },
      { token: "{{order_id}}", description: "Short order ID", sampleValue: "8f3a19c2" },
      { token: "{{order_url}}", description: "Client order URL", sampleValue: "https://edicut.com/dashboard/subscriptions" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Payment update for your EdiCut order ({{plan}})",
      headerLabel: "Payment Notice",
      headerStatus: "Payment incomplete",
      accentColor: "#b45309",
      greeting: "Hi {{name}},",
      body: [
        "Your payment for {{plan}} ({{amount}}, Order #{{order_id}}) did not complete ({{status_reason}}).",
        "",
        "Your order remains unpaid and has not been activated yet. Open your subscriptions page to review the order or retry payment, or reply to this email if you already sent funds.",
      ].join("\n"),
      ctaLabel: "Review order status",
      ctaUrl: "{{order_url}}",
      footerNote: "Need help reconciling this payment? Reply to this email or write to {{support_email}}.",
    },
  },
  {
    key: "order_cancelled",
    label: "Order cancelled / marked unpaid",
    category: "billing",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when an unpaid order is cancelled/removed or an admin reverts an order back to unpaid.",
    placeholders: [
      { token: "{{name}}", description: "Customer name", sampleValue: "Alex Morgan" },
      { token: "{{plan}}", description: "Package name", sampleValue: "Creator Video" },
      { token: "{{amount}}", description: "Order amount", sampleValue: "$499.00" },
      { token: "{{order_id}}", description: "Short order ID", sampleValue: "8f3a19c2" },
      { token: "{{reason}}", description: "Update summary", sampleValue: "Order removed from active billing" },
      { token: "{{pricing_url}}", description: "Pricing page URL", sampleValue: "https://edicut.com/pricing" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Update on your EdiCut order ({{plan}})",
      headerLabel: "Order Update",
      headerStatus: "Cancelled / unpaid",
      accentColor: "#b45309",
      greeting: "Hi {{name}},",
      body: [
        "Your EdiCut order for {{plan}} ({{amount}}, Order #{{order_id}}) has been updated: {{reason}}.",
        "",
        "If you still need editing support or would like to start a new package, you can choose a plan anytime below.",
      ].join("\n"),
      ctaLabel: "View EdiCut packages",
      ctaUrl: "{{pricing_url}}",
      footerNote: "Think this was a mistake? Reply to this email or contact {{support_email}}.",
    },
  },
  {
    key: "project_submitted",
    label: "Project brief submitted",
    category: "projects",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client as confirmation right after they submit a new project brief in their dashboard.",
    placeholders: [
      { token: "{{name}}", description: "Client name", sampleValue: "Alex Morgan" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "New Product Launch Video" },
      { token: "{{channel}}", description: "Channel name", sampleValue: "Alex Creates" },
      { token: "{{deadline}}", description: "Requested deadline", sampleValue: "2026-12-14" },
      { token: "{{project_url}}", description: "Project workspace URL", sampleValue: "https://edicut.com/dashboard/projects" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Project brief received: {{project_title}}",
      headerLabel: "Project Brief",
      headerStatus: "Intake received",
      accentColor: "#5b44d3",
      greeting: "Hi {{name}},",
      body: [
        "Thanks for submitting your project brief for \"{{project_title}}\" ({{channel}}).",
        "",
        "Target delivery date: {{deadline}}. Our team is reviewing your footage and brief and will update you as soon as editing begins.",
      ].join("\n"),
      ctaLabel: "View project brief",
      ctaUrl: "{{project_url}}",
      footerNote: "You can add additional reference notes or source files anytime in your EdiCut dashboard.",
    },
  },
  {
    key: "editing_started",
    label: "Editing started",
    category: "projects",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when an editor is assigned and their project moves into active Editing.",
    placeholders: [
      { token: "{{name}}", description: "Client name", sampleValue: "Alex Morgan" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "How I Built a Studio Desk" },
      { token: "{{channel}}", description: "Channel name", sampleValue: "Alex Creates" },
      { token: "{{project_url}}", description: "Project workspace URL", sampleValue: "https://edicut.com/dashboard/projects" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Editing has started on {{project_title}}",
      headerLabel: "In Production",
      headerStatus: "Editing started",
      accentColor: "#1d4ed8",
      greeting: "Hi {{name}},",
      body: [
        "Your editor has picked up \"{{project_title}}\" for {{channel}} and editing is now underway.",
        "",
        "We will email you as soon as the first cut is uploaded for your review.",
      ].join("\n"),
      ctaLabel: "Track project progress",
      ctaUrl: "{{project_url}}",
      footerNote: "Have last-minute notes? Drop them in your project chat or reply to {{support_email}}.",
    },
  },
  {
    key: "editor_assigned",
    label: "Editor / manager assigned",
    category: "projects",
    recipientRole: "Assigned Team",
    triggerLabel: "Automatic",
    description:
      "Sent to an editor or project manager when an admin assigns them to a client project.",
    placeholders: [
      { token: "{{name}}", description: "Assigned staff name", sampleValue: "Jordan Lee" },
      { token: "{{role}}", description: "Assigned role", sampleValue: "Editor" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "Channel Documentary Cut" },
      { token: "{{channel}}", description: "Client channel", sampleValue: "Alex Creates" },
      { token: "{{project_url}}", description: "Project workspace URL", sampleValue: "https://edicut.com/dashboard/projects" },
    ],
    defaultTemplate: {
      enabled: false,
      subject: "You were assigned to {{project_title}}",
      headerLabel: "Project Assignment",
      headerStatus: "Assigned",
      accentColor: "#1d4ed8",
      greeting: "Hi {{name}},",
      body: [
        "You have been assigned as {{role}} on \"{{project_title}}\" for {{channel}}.",
        "",
        "Open the project workspace to review the brief, source footage links, and deadline.",
      ].join("\n"),
      ctaLabel: "Open project",
      ctaUrl: "{{project_url}}",
      footerNote: "EdiCut Production Workspace notification.",
    },
  },
  {
    key: "video_ready_for_review",
    label: "Video ready for review",
    category: "projects",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when an editor or admin uploads a new video cut or moves a project to Client Review.",
    placeholders: [
      { token: "{{name}}", description: "Client name", sampleValue: "Alex Morgan" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "Weekly Podcast Ep. 42" },
      { token: "{{channel}}", description: "Channel name", sampleValue: "Alex Creates" },
      { token: "{{version_title}}", description: "Uploaded cut title", sampleValue: "Cut v2 — Tighter Intro" },
      { token: "{{project_url}}", description: "Direct review link", sampleValue: "https://edicut.com/dashboard/projects" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "New cut ready for review: {{project_title}}",
      headerLabel: "Video Review",
      headerStatus: "Ready for review",
      accentColor: "#5b44d3",
      greeting: "Hi {{name}},",
      body: [
        "A new edit ({{version_title}}) for \"{{project_title}}\" on {{channel}} is ready for your review.",
        "",
        "Watch the video, leave timestamped comments or voice notes, and approve or request revisions directly in EdiCut.",
      ].join("\n"),
      ctaLabel: "Review video cut",
      ctaUrl: "{{project_url}}",
      footerNote: "Frame-accurate feedback helps your editor turn revisions around quickly.",
    },
  },
  {
    key: "revision_requested",
    label: "Revision requested",
    category: "projects",
    recipientRole: "Assigned Team",
    triggerLabel: "Automatic",
    description:
      "Sent to the assigned editor and project manager (or studio support email) when a client requests changes on a video.",
    placeholders: [
      { token: "{{name}}", description: "Assigned editor or recipient name", sampleValue: "Editor Team" },
      { token: "{{client_name}}", description: "Client name", sampleValue: "Alex Morgan" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "Weekly Podcast Ep. 42" },
      { token: "{{channel}}", description: "Channel name", sampleValue: "Alex Creates" },
      { token: "{{feedback}}", description: "Revision note summary", sampleValue: "Trim the intro by 5 seconds and boost music at 02:15." },
      { token: "{{project_url}}", description: "Review workspace link", sampleValue: "https://edicut.com/dashboard/projects" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Revision requested on {{project_title}}",
      headerLabel: "Revision Update",
      headerStatus: "Changes requested",
      accentColor: "#b45309",
      greeting: "Hi {{name}},",
      body: [
        "{{client_name}} has requested revisions on \"{{project_title}}\" ({{channel}}).",
        "",
        "Summary: {{feedback}}",
        "",
        "Open the review workspace to inspect timestamped feedback and upload the next cut.",
      ].join("\n"),
      ctaLabel: "View revision feedback",
      ctaUrl: "{{project_url}}",
      footerNote: "Sent automatically when revision feedback is submitted in EdiCut.",
    },
  },
  {
    key: "video_complete",
    label: "Video complete",
    category: "projects",
    recipientRole: "Client",
    triggerLabel: "Automatic",
    description:
      "Sent to the client when a video is approved in review or an admin marks the project status as Delivered.",
    placeholders: [
      { token: "{{name}}", description: "Client name", sampleValue: "Alex Morgan" },
      { token: "{{project_title}}", description: "Project title", sampleValue: "How I Built a Studio Desk" },
      { token: "{{channel}}", description: "Channel name", sampleValue: "Alex Creates" },
      { token: "{{project_url}}", description: "Direct link to project", sampleValue: "https://edicut.com/dashboard/projects" },
      { token: "{{dashboard_url}}", description: "Client dashboard URL", sampleValue: "https://edicut.com/dashboard" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Your video is complete: {{project_title}}",
      headerLabel: "Video Delivered",
      headerStatus: "Completed",
      accentColor: "#0f6b47",
      greeting: "Hi {{name}},",
      body: [
        "Your video project \"{{project_title}}\" for {{channel}} is complete and marked as delivered.",
        "",
        "You can open your project workspace anytime to download or review the final files.",
      ].join("\n"),
      ctaLabel: "Open completed project",
      ctaUrl: "{{project_url}}",
      footerNote: "Thank you for creating with EdiCut. Reply to this email anytime if you need help with your next upload.",
    },
  },
  {
    key: "enquiry_received",
    label: "Contact enquiry auto-reply",
    category: "support",
    recipientRole: "Enquirer",
    triggerLabel: "Automatic",
    description:
      "Sent automatically to visitors who submit the public contact or partner enquiry form.",
    placeholders: [
      { token: "{{name}}", description: "Enquirer name", sampleValue: "Taylor Brooks" },
      { token: "{{project_type}}", description: "Selected project type", sampleValue: "YouTube Long-Form" },
      { token: "{{support_email}}", description: "Studio support email", sampleValue: "edicutstudio@gmail.com" },
    ],
    defaultTemplate: {
      enabled: false,
      subject: "We received your message — EdiCut",
      headerLabel: "Enquiry Received",
      headerStatus: "We'll reply soon",
      accentColor: "#17202a",
      greeting: "Hi {{name}},",
      body: [
        "Thanks for reaching out to EdiCut regarding {{project_type}}.",
        "",
        "We have received your message and our team will review your details and reply shortly.",
      ].join("\n"),
      ctaLabel: "Explore our portfolio",
      ctaUrl: "https://edicut.com/portfolio",
      footerNote: "Need to add extra details? Reply directly to this email or contact {{support_email}}.",
    },
  },
  {
    key: "affiliate_reviewed",
    label: "Affiliate application reviewed",
    category: "affiliates",
    recipientRole: "Applicant",
    triggerLabel: "Automatic",
    description:
      "Sent to an affiliate applicant when an admin approves or declines their partner application.",
    placeholders: [
      { token: "{{name}}", description: "Applicant name", sampleValue: "Sam Rivera" },
      { token: "{{decision}}", description: "Decision (approved or rejected)", sampleValue: "approved" },
      { token: "{{referral_code}}", description: "Assigned referral code", sampleValue: "SAMCREATES" },
      { token: "{{note}}", description: "Admin review note", sampleValue: "Welcome to the EdiCut creator partner program!" },
      { token: "{{dashboard_url}}", description: "Partner dashboard URL", sampleValue: "https://edicut.com/dashboard" },
    ],
    defaultTemplate: {
      enabled: true,
      subject: "Your EdiCut affiliate application has been {{decision}}",
      headerLabel: "Partner Program",
      headerStatus: "Status: {{decision}}",
      accentColor: "#5b44d3",
      greeting: "Hi {{name}},",
      body: [
        "Your EdiCut affiliate partner application has been reviewed and marked as {{decision}}.",
        "",
        "{{note}}",
        "",
        "Referral code: {{referral_code}}",
      ].join("\n"),
      ctaLabel: "Open partner dashboard",
      ctaUrl: "{{dashboard_url}}",
      footerNote: "Thank you for partnering with EdiCut.",
    },
  },
];

export const MAIL_EVENT_DEFINITION_MAP: Record<MailEventKey, MailEventDefinition> =
  Object.fromEntries(MAIL_EVENT_DEFINITIONS.map((def) => [def.key, def])) as Record<
    MailEventKey,
    MailEventDefinition
  >;

export const DEFAULT_MAIL_TEMPLATES: MailTemplatesConfig = Object.fromEntries(
  MAIL_EVENT_DEFINITIONS.map((def) => [def.key, { ...def.defaultTemplate }]),
) as MailTemplatesConfig;

export function isMailEventKey(value: unknown): value is MailEventKey {
  return typeof value === "string" && (MAIL_EVENT_KEYS as readonly string[]).includes(value);
}

const NO_NEWLINES_REGEX = /^[^\r\n]*$/;

export const mailTemplateEditSchema = z.object({
  enabled: z.boolean(),
  subject: z
    .string()
    .trim()
    .min(1, "Enter an email subject.")
    .max(160, "Subject must be 160 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Subject cannot contain line breaks."),
  headerLabel: z
    .string()
    .trim()
    .min(1, "Enter a header badge label.")
    .max(48, "Header badge must be 48 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Header badge cannot contain line breaks."),
  headerStatus: z
    .string()
    .trim()
    .min(1, "Enter a header status.")
    .max(48, "Header status must be 48 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Header status cannot contain line breaks."),
  accentColor: z.enum(MAIL_ACCENT_COLOR_VALUES).default("#17202a"),
  greeting: z
    .string()
    .trim()
    .min(1, "Enter a greeting line.")
    .max(120, "Greeting must be 120 characters or fewer.")
    .regex(NO_NEWLINES_REGEX, "Greeting cannot contain line breaks."),
  body: z
    .string()
    .trim()
    .min(2, "Enter an email message body.")
    .max(6000, "Message body must be 6,000 characters or fewer."),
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
    .regex(NO_NEWLINES_REGEX, "Button URL cannot contain line breaks.")
    .optional()
    .default(""),
  footerNote: z
    .string()
    .trim()
    .max(1000, "Footer note must be 1,000 characters or fewer.")
    .optional()
    .default(""),
});

export function isValidTemplateCtaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\{\{[a-z0-9_]+\}\}$/i.test(trimmed)) return true;
  return normalizeOptionalHttpsUrl(trimmed) !== undefined;
}

export function parseMailTemplateFormData(
  formData: FormData,
): { ok: true; data: MailEventTemplate } | { ok: false; error: string } {
  const raw = {
    enabled: formData.get("enabled") === "on" || formData.get("enabled") === "true",
    subject: String(formData.get("subject") || ""),
    headerLabel: String(formData.get("headerLabel") || ""),
    headerStatus: String(formData.get("headerStatus") || ""),
    accentColor: String(formData.get("accentColor") || "#17202a"),
    greeting: String(formData.get("greeting") || ""),
    body: String(formData.get("body") || ""),
    ctaLabel: String(formData.get("ctaLabel") || ""),
    ctaUrl: String(formData.get("ctaUrl") || ""),
    footerNote: String(formData.get("footerNote") || ""),
  };

  const parsed = mailTemplateEditSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Check the template fields and try again.",
    };
  }

  if (!isValidTemplateCtaUrl(parsed.data.ctaUrl)) {
    return {
      ok: false,
      error: "Button URL must start with https:// or use a link placeholder like {{project_url}}.",
    };
  }

  return { ok: true, data: parsed.data };
}

export function sanitizeMailTemplatesConfig(raw: unknown): MailTemplatesConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = {} as MailTemplatesConfig;

  for (const def of MAIL_EVENT_DEFINITIONS) {
    const candidate = input[def.key];
    if (!candidate || typeof candidate !== "object") {
      result[def.key] = { ...def.defaultTemplate };
      continue;
    }
    const parsed = mailTemplateEditSchema.safeParse({
      ...def.defaultTemplate,
      ...(candidate as Record<string, unknown>),
    });
    if (parsed.success && isValidTemplateCtaUrl(parsed.data.ctaUrl)) {
      result[def.key] = parsed.data;
    } else {
      result[def.key] = { ...def.defaultTemplate };
    }
  }

  return result;
}

export type MailTemplateVariables = Record<string, string | number | null | undefined>;

export function renderMailTemplateText(template: string, variables: MailTemplateVariables): string {
  return template.replace(/\{\{([a-z0-9_]+)\}\}/gi, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const direct = variables[rawKey] ?? variables[key];
    if (direct === null || direct === undefined) return "";
    return String(direct).replace(/[\r\n]+/g, " ").trim();
  });
}

export function renderMailTemplateMultiline(template: string, variables: MailTemplateVariables): string {
  return template.replace(/\{\{([a-z0-9_]+)\}\}/gi, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const direct = variables[rawKey] ?? variables[key];
    if (direct === null || direct === undefined) return "";
    return String(direct).trim();
  });
}

export function sampleVariablesForEvent(eventKey: MailEventKey): Record<string, string> {
  const def = MAIL_EVENT_DEFINITION_MAP[eventKey];
  const vars: Record<string, string> = {};
  for (const item of def.placeholders) {
    const key = item.token.replace(/^\{\{|\}\}$/g, "");
    vars[key] = item.sampleValue;
  }
  return vars;
}

export function buildPreheaderText(bodyText: string, maxLength = 120): string {
  const firstLine = bodyText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean) || "";
  if (firstLine.length <= maxLength) return firstLine;
  return `${firstLine.slice(0, maxLength - 1).trimEnd()}…`;
}

export function buildEventMail({
  eventKey,
  template,
  variables,
  supportEmail = "edicutstudio@gmail.com",
  metadataRows = [],
}: {
  eventKey: MailEventKey;
  template: MailEventTemplate;
  variables: MailTemplateVariables;
  supportEmail?: string;
  metadataRows?: Array<{ label: string; value: string }>;
}) {
  const mergedVars: MailTemplateVariables = {
    support_email: supportEmail,
    dashboard_url: "https://edicut.com/dashboard",
    ...variables,
  };

  const def = MAIL_EVENT_DEFINITION_MAP[eventKey];
  const rawSubject = renderMailTemplateText(template.subject, mergedVars).trim();
  const subject = rawSubject || renderMailTemplateText(def.defaultTemplate.subject, mergedVars);
  const headerLabel = renderMailTemplateText(template.headerLabel, mergedVars).trim() || def.defaultTemplate.headerLabel;
  const headerStatus = renderMailTemplateText(template.headerStatus, mergedVars).trim() || def.defaultTemplate.headerStatus;
  const accentColor = MAIL_ACCENT_COLOR_VALUES.includes(template.accentColor)
    ? template.accentColor
    : def.defaultTemplate.accentColor;

  const rawGreeting = renderMailTemplateText(template.greeting, mergedVars).trim();
  const greeting = !rawGreeting || /^Hi\s*,$/i.test(rawGreeting) ? "Hi," : rawGreeting;

  const bodyText = renderMailTemplateMultiline(template.body, mergedVars).trim();
  const preheaderText = buildPreheaderText(bodyText);
  const paragraphs = bodyText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  const paragraphHtml = paragraphs
    .map((block) => {
      const lines = block.split("\n").map((line) => escapeEmailHtml(line)).join("<br>");
      return `<p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">${lines}</p>`;
    })
    .join("");

  const renderedCtaUrl = renderMailTemplateText(template.ctaUrl, mergedVars);
  const safeCtaUrl = normalizeOptionalHttpsUrl(renderedCtaUrl) ?? null;
  const safeCtaLabel = safeCtaUrl
    ? renderMailTemplateText(template.ctaLabel, mergedVars).trim() || "Open EdiCut"
    : null;

  const footerNote = renderMailTemplateMultiline(template.footerNote, mergedVars).trim();
  const cleanMetaRows = metadataRows.filter((row) => row.label.trim() && row.value.trim());

  const metadataHtml = cleanMetaRows.length
    ? `<tr>
        <td style="padding:0 28px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f9fc;border:1px solid #e4ebf2;border-radius:12px;">
            <tr>
              <td style="padding:14px 16px;font-size:12px;line-height:1.7;color:#334155;">
                ${cleanMetaRows
                  .map(
                    (row) =>
                      `<div><strong>${escapeEmailHtml(row.label)}:</strong> ${escapeEmailHtml(row.value)}</div>`,
                  )
                  .join("")}
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : "";

  const actionsHtml =
    safeCtaUrl && safeCtaLabel
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 18px;">
          <tr>
            <td align="left" style="border-radius:10px;background-color:${accentColor};">
              <a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;border-radius:10px;background-color:${accentColor};color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
                ${escapeEmailHtml(safeCtaLabel)}
              </a>
            </td>
          </tr>
        </table>`
      : "";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
    <title>${escapeEmailHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#eef3f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17202a;">
    ${preheaderText ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef3f7;">${escapeEmailHtml(preheaderText)}</div>` : ""}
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
                      <div style="font-size:11px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#475569;">${escapeEmailHtml(headerLabel)}</div>
                      <div style="margin-top:4px;font-size:12px;font-weight:700;color:${accentColor};">${escapeEmailHtml(headerStatus)}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px 10px;">
                <p style="margin:0 0 12px;font-size:15px;font-weight:600;line-height:1.6;color:#17202a;">${escapeEmailHtml(greeting)}</p>
                ${paragraphHtml}
                ${actionsHtml}
              </td>
            </tr>
            ${metadataHtml}
            <tr>
              <td style="padding:18px 28px 24px;border-top:1px solid #e7edf3;background-color:#fafcfe;">
                ${footerNote ? `<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#475569;">${escapeEmailHtml(footerNote)}</p>` : ""}
                <p style="margin:0;font-size:12px;line-height:1.6;color:#475569;">
                  EdiCut Studio &middot; Need help? Reply to this email or contact <a href="mailto:${escapeEmailHtml(supportEmail)}" style="color:#334155;">${escapeEmailHtml(supportEmail)}</a> &middot; <a href="https://edicut.com" target="_blank" rel="noopener noreferrer" style="color:#334155;">edicut.com</a>.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    greeting,
    "",
    bodyText,
    ...(cleanMetaRows.length ? ["", ...cleanMetaRows.map((row) => `${row.label}: ${row.value}`)] : []),
    ...(safeCtaUrl && safeCtaLabel ? ["", `${safeCtaLabel}: ${safeCtaUrl}`] : []),
    ...(footerNote ? ["", footerNote] : []),
    "",
    `EdiCut Studio · Need help? Reply to this email or write to ${supportEmail}.`,
    "https://edicut.com",
  ].join("\n");

  return { subject, text, html };
}

const SPAM_TRIGGER_PHRASE_REGEX = /\b(act now|buy now|cash bonus|click here|earn money|free money|guaranteed|limited time|make money|no obligation|risk free|urgent|winner|100% free)\b/i;

export function auditEmailDeliverability(email: {
  subject: string;
  html: string;
  text: string;
}): string[] {
  const issues: string[] = [];
  const subject = email.subject.trim();
  if (!subject) issues.push("Subject is empty.");
  if (subject.length > 120) issues.push("Subject exceeds 120 characters.");
  if (/[\r\n]/.test(subject)) issues.push("Subject contains line breaks.");
  if (/[!]{2,}|\$\$\$/.test(subject)) issues.push("Subject contains excessive punctuation.");
  if (SPAM_TRIGGER_PHRASE_REGEX.test(subject)) issues.push("Subject matches common spam-trigger phrasing.");

  const plain = email.text.trim();
  if (plain.length < 20) issues.push("Plain-text fallback is too short.");
  if (SPAM_TRIGGER_PHRASE_REGEX.test(plain)) issues.push("Body matches common spam-trigger phrasing.");

  const html = email.html;
  if (!/^<!doctype html>/i.test(html.trim())) issues.push("HTML missing DOCTYPE.");
  if (!/<html[^>]+lang="en"/i.test(html)) issues.push("HTML missing lang attribute.");
  if (!/<meta[^>]+charset=[^>]*utf-8/i.test(html)) issues.push("HTML missing UTF-8 meta charset.");
  if (!/<title>/i.test(html)) issues.push("HTML missing <title>.");
  if (/http:\/\//i.test(html)) issues.push("HTML contains insecure http:// link.");
  if (/<script|<iframe|<form/i.test(html)) issues.push("HTML contains active script/iframe/form tags.");
  if (!/edicut\.com/i.test(html)) issues.push("HTML missing edicut.com domain identity.");

  return issues;
}
