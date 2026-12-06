import { useEffect, useMemo, useState } from "react";
import type { ActionFunctionArgs, LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { data, Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from "react-router";
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Mail,
  PlaySquare,
  Reply,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { Select } from "../components/Select";
import { toPublicAdminUser } from "../lib/admin-public";
import { adminPath } from "../lib/admin-paths";
import {
  ADMIN_EMAIL_AUDIENCES,
  ADMIN_EMAIL_STYLES,
  ADMIN_EMAIL_TEMPLATES,
  adminEmailAudienceLabels,
  adminEmailStyleLabels,
  applyEmailTemplatePlaceholders,
  type AdminEmailAudience,
  type AdminEmailStyle,
} from "../lib/admin-email";
import {
  deleteAdminSentEmail,
  loadAdminEmailWorkspace,
  normalizeHistoryFilter,
  sendAdminDirectEmail,
  verifyAdminGmailConnection,
} from "../lib/admin-email.server";
import { getDbFromContext } from "../lib/db.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { requireAdminUser } from "../lib/session.server";
import {
  consumeUsageLimit,
  MAX_SMALL_FORM_BODY_BYTES,
  requestBodyExceedsLimit,
} from "../lib/usage-protection.server";
import stylesheet from "../styles/admin-email.css?url";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: stylesheet }];

export const meta: MetaFunction = () => [
  { title: "Direct email & outreach | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() {
  return {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const url = new URL(request.url);
  const admin = await requireAdminUser(request, db, context, url.pathname + url.search);
  const audienceFilter = normalizeHistoryFilter(url.searchParams.get("audience"));
  const search = url.searchParams.get("q") || "";

  const workspace = await loadAdminEmailWorkspace(db, context, { audienceFilter, search });
  return {
    admin: toPublicAdminUser(admin),
    audienceFilter,
    search,
    ...workspace,
  };
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  if (requestBodyExceedsLimit(request, MAX_SMALL_FORM_BODY_BYTES)) {
    return data({ intent: "send-email", error: "This email submission is too large.", success: "" }, { status: 413 });
  }

  const db = getDbFromContext(context);
  const url = new URL(request.url);
  const admin = await requireAdminUser(request, db, context, url.pathname + url.search);
  const formData = await readMutationForm(request, MAX_SMALL_FORM_BODY_BYTES);
  if (!formData) {
    return data({ intent: "send-email", error: "The email form could not be read.", success: "" }, { status: 400 });
  }

  const intent = String(formData.get("intent") || "");

  if (intent === "send-email") {
    const result = await sendAdminDirectEmail({ db, context, request, admin, formData });
    if (!result.ok) {
      return data({ intent, error: result.error, success: "" }, { status: result.status });
    }
    return {
      intent,
      success: result.historyRecorded
        ? result.success
        : `${result.success} (Sent email history table is not migrated yet.)`,
      error: "",
      sentTo: result.recipientEmail,
    };
  }

  const actionLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin-email-action:${admin.id}`,
    localLimit: 60,
    localPeriodSeconds: 60,
  });
  if (actionLimit !== "allowed") {
    return data(
      {
        intent,
        error: "You have submitted several requests. Wait a minute and try again.",
        success: "",
      },
      { status: 429 },
    );
  }

  if (intent === "test-gmail") {
    const check = await verifyAdminGmailConnection(context);
    if (!check.success) {
      return data({ intent, error: check.error || "Gmail connection test failed.", success: "" }, { status: 502 });
    }
    return { intent, success: "Gmail connection verified. Direct email sending is ready.", error: "" };
  }

  if (intent === "delete-sent-email") {
    const emailId = String(formData.get("emailId") || "");
    const deleted = await deleteAdminSentEmail(db, emailId);
    if (!deleted.ok) {
      return data({ intent, error: deleted.error, success: "" }, { status: 400 });
    }
    return { intent, success: deleted.success, error: "" };
  }

  return data({ intent, error: "Unknown email action.", success: "" }, { status: 400 });
}

const QUICK_CTA_LINKS = [
  { label: "Portfolio", ctaLabel: "View EdiCut portfolio", ctaUrl: "https://edicut.com/portfolio" },
  { label: "Pricing", ctaLabel: "View editing packages", ctaUrl: "https://edicut.com/pricing" },
  { label: "Monthly packages", ctaLabel: "Explore monthly packages", ctaUrl: "https://edicut.com/pricing/monthly-packages" },
  { label: "Custom quote", ctaLabel: "Request a custom quote", ctaUrl: "https://edicut.com/custom-quote" },
] as const;

export default function AdminEmailPage() {
  const {
    admin,
    gmailStatus,
    sentEmails,
    historyAvailable,
    quickContacts,
    blacklistedEmails,
    savedNotes,
    audienceFilter,
    search,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [params] = useSearchParams();

  const [audience, setAudience] = useState<AdminEmailAudience>("youtube_creator");
  const [to, setTo] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelUrl, setChannelUrl] = useState("");
  const [fromName, setFromName] = useState("EdiCut");
  const [replyTo, setReplyTo] = useState("");
  const [emailStyle, setEmailStyle] = useState<AdminEmailStyle>("personal");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [selectedContact, setSelectedContact] = useState("");

  const busy = navigation.state !== "idle";
  const submittingIntent = navigation.formData?.get("intent");
  const sending = busy && submittingIntent === "send-email";
  const testingGmail = busy && submittingIntent === "test-gmail";

  useEffect(() => {
    if (actionData?.intent === "send-email" && actionData.success) {
      setTo("");
      setRecipientName("");
      setChannelName("");
      setChannelUrl("");
      setSubject("");
      setMessage("");
      setCtaLabel("");
      setCtaUrl("");
      setSelectedContact("");
    }
  }, [actionData]);

  const normalizedTo = to.trim().toLowerCase();
  const isBlacklisted = Boolean(normalizedTo && blacklistedEmails.includes(normalizedTo));

  const previewParagraphs = useMemo(() => {
    return message
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);
  }, [message]);

  function applyContact(value: string) {
    setSelectedContact(value);
    const match = quickContacts.find((item) => item.email === value);
    if (!match) return;
    setTo(match.email);
    setRecipientName(match.name === match.email ? "" : match.name);
    setAudience(match.source === "client" ? "client" : "general");
  }

  function applyTemplate(templateId: string) {
    const template = ADMIN_EMAIL_TEMPLATES.find((item) => item.id === templateId);
    if (!template) return;
    setAudience(template.audience);
    setEmailStyle(template.emailStyle);
    setSubject(applyEmailTemplatePlaceholders(template.subject, { recipientName, channelName }));
    setMessage(applyEmailTemplatePlaceholders(template.body, { recipientName, channelName }));
    setCtaLabel(template.ctaLabel || "");
    setCtaUrl(template.ctaUrl || "");
  }

  function applySavedNote(note: { title: string; content: string }) {
    if (!subject.trim()) setSubject(note.title);
    setMessage(note.content);
  }

  function loadFollowUp(entry: (typeof sentEmails)[number]) {
    setAudience((ADMIN_EMAIL_AUDIENCES.includes(entry.audience as AdminEmailAudience) ? entry.audience : "general") as AdminEmailAudience);
    setTo(entry.recipientEmail);
    setRecipientName(entry.recipientName || "");
    setChannelName(entry.channelName || "");
    setChannelUrl(entry.channelUrl || "");
    setEmailStyle((ADMIN_EMAIL_STYLES.includes(entry.emailStyle as AdminEmailStyle) ? entry.emailStyle : "personal") as AdminEmailStyle);
    setReplyTo(entry.replyTo || "");
    setSubject(entry.subject.startsWith("Re:") ? entry.subject : `Re: ${entry.subject}`);
    setMessage("");
    setCtaLabel(entry.ctaLabel || "");
    setCtaUrl(entry.ctaUrl || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetComposer() {
    setTo("");
    setRecipientName("");
    setChannelName("");
    setChannelUrl("");
    setReplyTo("");
    setSubject("");
    setMessage("");
    setCtaLabel("");
    setCtaUrl("");
    setSelectedContact("");
  }

  function historyHref(filter: string) {
    const next = new URLSearchParams(params);
    if (filter === "all") next.delete("audience");
    else next.set("audience", filter);
    const qs = next.toString();
    return `${adminPath("/email")}${qs ? `?${qs}` : ""}`;
  }

  return (
    <AdminPanelShell
      title="Direct email"
      activeTab="email"
      account={{ name: admin.name || admin.email, detail: admin.email }}
    >
      <div className="admin-email-page">
        <div className="admin-email-header">
          <div>
            <h2 className="site-section-title">Direct email &amp; YouTube outreach</h2>
            <p>Email any recipient, client, or YouTube creator directly from EdiCut via Gmail.</p>
          </div>
          <div className="admin-email-status-bar">
            <span className={`admin-email-pill${gmailStatus.configured ? "" : " is-warning"}`}>
              <Mail size={15} aria-hidden="true" />
              {gmailStatus.configured
                ? `Sending via ${gmailStatus.senderEmail}`
                : `Missing Gmail config: ${gmailStatus.missingKeys.join(", ")}`}
            </span>
            <Link to={adminPath("/mail-templates")} className="neo-button">
              <Sparkles size={16} aria-hidden="true" />
              Mail templates
            </Link>
            <Form method="post">
              <input type="hidden" name="intent" value="test-gmail" />
              <button type="submit" className="neo-button" disabled={busy}>
                <CheckCircle2 size={16} aria-hidden="true" />
                {testingGmail ? "Checking…" : "Verify Gmail"}
              </button>
            </Form>
          </div>
        </div>

        {actionData?.success ? (
          <p role="status" className="admin-email-notice admin-email-notice--success">{actionData.success}</p>
        ) : null}
        {actionData?.error ? (
          <p role="alert" className="admin-email-notice admin-email-notice--error">{actionData.error}</p>
        ) : null}
        {!historyAvailable ? (
          <p className="admin-email-notice admin-email-notice--info">
            Direct email sending is active. Run the latest database migration (`0038_admin_sent_emails`) when ready to store sent-email history.
          </p>
        ) : null}

        <div className="admin-email-workspace">
          <section className="neo-workspace__panel admin-email-panel" aria-label="Compose email">
            <div className="admin-email-panel-title">
              <h3>Compose message</h3>
              <span>{adminEmailAudienceLabels[audience]}</span>
            </div>

            <Form method="post" className="admin-email-form">
              <input type="hidden" name="intent" value="send-email" />
              <input type="hidden" name="audience" value={audience} />

              <div className="admin-email-audience-tabs" role="group" aria-label="Recipient category">
                <button
                  type="button"
                  onClick={() => setAudience("youtube_creator")}
                  className={`admin-email-audience-tab${audience === "youtube_creator" ? " is-active" : ""}`}
                >
                  <PlaySquare size={15} aria-hidden="true" />
                  YouTube creator
                </button>
                <button
                  type="button"
                  onClick={() => setAudience("general")}
                  className={`admin-email-audience-tab${audience === "general" ? " is-active" : ""}`}
                >
                  <Mail size={15} aria-hidden="true" />
                  Anyone
                </button>
                <button
                  type="button"
                  onClick={() => setAudience("client")}
                  className={`admin-email-audience-tab${audience === "client" ? " is-active" : ""}`}
                >
                  <UserCheck size={15} aria-hidden="true" />
                  Client / lead
                </button>
              </div>

              {quickContacts.length > 0 ? (
                <label className="admin-email-field">
                  <span>Quick-fill existing contact <small>(optional — or type any email below)</small></span>
                  <Select
                    aria-label="Quick-fill existing contact"
                    value={selectedContact}
                    onChange={(event) => applyContact(event.target.value)}
                  >
                    <option value="">Type any email address manually…</option>
                    {quickContacts.map((contact) => (
                      <option key={contact.email} value={contact.email}>
                        {contact.name} ({contact.email}) — {contact.source === "client" ? "Client" : "Enquiry"}
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}

              <div className="admin-email-grid">
                <label className="admin-email-field">
                  <span>To email *</span>
                  <input
                    name="to"
                    type="email"
                    required
                    maxLength={254}
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                    placeholder="creator@channel.com"
                  />
                </label>
                <label className="admin-email-field">
                  <span>Recipient / Creator name</span>
                  <input
                    name="recipientName"
                    type="text"
                    maxLength={120}
                    value={recipientName}
                    onChange={(event) => setRecipientName(event.target.value)}
                    placeholder="Alex"
                  />
                </label>
              </div>

              {isBlacklisted ? (
                <p role="status" className="admin-email-notice admin-email-notice--error">
                  Note: {normalizedTo} is currently in your blocked enquiries blacklist.
                </p>
              ) : null}

              {audience === "youtube_creator" ? (
                <div className="admin-email-creator-box">
                  <div className="admin-email-creator-box-head">
                    <span><PlaySquare size={15} aria-hidden="true" />YouTube creator details (optional)</span>
                    {channelUrl.startsWith("https://") ? (
                      <a href={channelUrl} target="_blank" rel="noreferrer noopener" className="underline">
                        Open channel
                      </a>
                    ) : null}
                  </div>
                  <div className="admin-email-grid">
                    <label className="admin-email-field">
                      <span>Channel name or @handle</span>
                      <input
                        name="channelName"
                        type="text"
                        maxLength={120}
                        value={channelName}
                        onChange={(event) => setChannelName(event.target.value)}
                        placeholder="@creatorchannel"
                      />
                    </label>
                    <label className="admin-email-field">
                      <span>YouTube channel URL</span>
                      <input
                        name="channelUrl"
                        type="url"
                        maxLength={512}
                        value={channelUrl}
                        onChange={(event) => setChannelUrl(event.target.value)}
                        placeholder="https://youtube.com/@creatorchannel"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <>
                  <input type="hidden" name="channelName" value="" />
                  <input type="hidden" name="channelUrl" value="" />
                </>
              )}

              <div className="admin-email-grid">
                <label className="admin-email-field">
                  <span>From display name</span>
                  <input
                    name="fromName"
                    type="text"
                    maxLength={80}
                    value={fromName}
                    onChange={(event) => setFromName(event.target.value)}
                    placeholder="EdiCut"
                  />
                </label>
                <label className="admin-email-field">
                  <span>Reply-To <small>(optional)</small></span>
                  <input
                    name="replyTo"
                    type="email"
                    maxLength={254}
                    value={replyTo}
                    onChange={(event) => setReplyTo(event.target.value)}
                    placeholder={gmailStatus.senderEmail}
                  />
                </label>
              </div>

              <label className="admin-email-field">
                <span>Email style</span>
                <Select
                  name="emailStyle"
                  value={emailStyle}
                  onChange={(event) => setEmailStyle(event.target.value as AdminEmailStyle)}
                >
                  {ADMIN_EMAIL_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {adminEmailStyleLabels[style]} {style === "personal" ? "(best for YouTube outreach)" : "(logo & card layout)"}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="admin-email-field">
                <span>Subject *</span>
                <input
                  name="subject"
                  type="text"
                  required
                  maxLength={160}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="Quick edit idea for your next upload"
                />
              </label>

              <label className="admin-email-field">
                <span>Message *</span>
                <textarea
                  name="message"
                  required
                  minLength={2}
                  maxLength={10_000}
                  rows={9}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Write your message here…"
                />
              </label>

              <div className="admin-email-creator-box">
                <div className="admin-email-creator-box-head">
                  <span>Call-to-action link (optional)</span>
                </div>
                <div className="admin-email-cta-chips">
                  {QUICK_CTA_LINKS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      className="admin-email-chip"
                      onClick={() => {
                        setCtaLabel(item.ctaLabel);
                        setCtaUrl(item.ctaUrl);
                      }}
                    >
                      + {item.label}
                    </button>
                  ))}
                  {ctaUrl || ctaLabel ? (
                    <button
                      type="button"
                      className="admin-email-chip"
                      onClick={() => {
                        setCtaLabel("");
                        setCtaUrl("");
                      }}
                    >
                      Clear link
                    </button>
                  ) : null}
                </div>
                <div className="admin-email-grid">
                  <label className="admin-email-field">
                    <span>Button / link label</span>
                    <input
                      name="ctaLabel"
                      type="text"
                      maxLength={60}
                      value={ctaLabel}
                      onChange={(event) => setCtaLabel(event.target.value)}
                      placeholder="View EdiCut portfolio"
                    />
                  </label>
                  <label className="admin-email-field">
                    <span>HTTPS URL</span>
                    <input
                      name="ctaUrl"
                      type="url"
                      maxLength={512}
                      value={ctaUrl}
                      onChange={(event) => setCtaUrl(event.target.value)}
                      placeholder="https://edicut.com/portfolio"
                    />
                  </label>
                </div>
              </div>

              <div className="admin-email-form-actions">
                <div className="admin-email-form-actions-left">
                  <button
                    type="submit"
                    className="neo-button neo-button--primary"
                    disabled={busy || !gmailStatus.configured}
                  >
                    <Send size={16} aria-hidden="true" />
                    {sending ? "Sending email…" : "Send email"}
                  </button>
                  <button type="button" className="neo-button" onClick={resetComposer} disabled={busy}>
                    Reset
                  </button>
                </div>
                <span style={{ fontSize: "12px", color: "var(--workspace-muted)" }}>
                  Sent immediately via Gmail API
                </span>
              </div>
            </Form>
          </section>

          <aside className="admin-email-sidebar">
            <section className="neo-workspace__panel admin-email-panel" aria-label="Outreach templates">
              <div className="admin-email-panel-title">
                <h3><Sparkles size={16} aria-hidden="true" style={{ display: "inline", marginRight: "6px" }} />Templates</h3>
                <span>Click to fill</span>
              </div>
              <div className="admin-email-template-list">
                {ADMIN_EMAIL_TEMPLATES.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className="admin-email-template-btn"
                    onClick={() => applyTemplate(template.id)}
                  >
                    <strong>{template.label}</strong>
                    <span>{template.subject}</span>
                  </button>
                ))}
              </div>

              {savedNotes.length > 0 ? (
                <div style={{ marginTop: "18px" }}>
                  <div className="admin-email-panel-title" style={{ marginBottom: "10px" }}>
                    <h3 style={{ fontSize: "14px" }}>Saved marketing notes</h3>
                    <Link to={adminPath("/marketing-materials")} className="underline" style={{ fontSize: "12px" }}>
                      Manage
                    </Link>
                  </div>
                  <div className="admin-email-template-list">
                    {savedNotes.map((note) => (
                      <button
                        key={note.id}
                        type="button"
                        className="admin-email-template-btn"
                        onClick={() => applySavedNote(note)}
                      >
                        <strong>{note.title}</strong>
                        <span>{note.content.replace(/\s+/g, " ").trim()}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="neo-workspace__panel admin-email-panel" aria-label="Live email preview">
              <div className="admin-email-panel-title">
                <h3>Live preview</h3>
                <span>{adminEmailStyleLabels[emailStyle]}</span>
              </div>
              <div className="admin-email-preview-frame">
                <div className="admin-email-preview-meta">
                  <div><strong>From:</strong> {fromName.trim() || "EdiCut"} &lt;{gmailStatus.senderEmail}&gt;</div>
                  <div><strong>To:</strong> {to.trim() || "recipient@example.com"}</div>
                  {replyTo.trim() ? <div><strong>Reply-To:</strong> {replyTo.trim()}</div> : null}
                  <div><strong>Subject:</strong> {subject.trim() || "Your subject line"}</div>
                </div>
                <div className={`admin-email-preview-body${emailStyle === "branded" ? " is-branded" : ""}`}>
                  <div className={emailStyle === "branded" ? "admin-email-preview-card" : undefined}>
                    <p style={{ marginBottom: "12px", fontWeight: 600 }}>
                      {recipientName.trim() ? `Hi ${recipientName.trim()},` : "Hi,"}
                    </p>
                    {previewParagraphs.length ? (
                      previewParagraphs.map((paragraph, index) => (
                        <p key={index} style={{ marginBottom: "12px", whiteSpace: "pre-line" }}>{paragraph}</p>
                      ))
                    ) : (
                      <p style={{ color: "#6b7280" }}>Your message will appear here as you type…</p>
                    )}
                    {ctaUrl.trim() ? (
                      <span className="admin-email-preview-cta">{ctaLabel.trim() || "View link"}</span>
                    ) : null}
                    <p style={{ marginTop: "16px", fontSize: "12px", color: "#5b6b7c" }}>
                      — {fromName.trim() || "EdiCut"} · edicut.com
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </aside>
        </div>

        <section className="neo-workspace__panel admin-email-history" aria-label="Sent emails">
          <div className="admin-email-history-toolbar">
            <nav className="admin-email-history-filters" aria-label="Filter sent emails">
              <Link
                to={historyHref("all")}
                className={`admin-email-history-filter${audienceFilter === "all" ? " is-active" : ""}`}
              >
                All sent
              </Link>
              {ADMIN_EMAIL_AUDIENCES.map((item) => (
                <Link
                  key={item}
                  to={historyHref(item)}
                  className={`admin-email-history-filter${audienceFilter === item ? " is-active" : ""}`}
                >
                  {adminEmailAudienceLabels[item]}
                </Link>
              ))}
            </nav>

            <Form method="get" className="admin-email-history-search">
              {audienceFilter !== "all" ? <input type="hidden" name="audience" value={audienceFilter} /> : null}
              <input
                type="search"
                name="q"
                defaultValue={search}
                placeholder="Search recipient, channel, subject…"
                aria-label="Search sent emails"
              />
              <button type="submit" className="neo-button">
                <Search size={15} aria-hidden="true" />
                Filter
              </button>
            </Form>
          </div>

          {sentEmails.length === 0 ? (
            <div className="admin-email-log-empty">
              <Users size={26} aria-hidden="true" style={{ margin: "0 auto 10px", display: "block" }} />
              {search || audienceFilter !== "all"
                ? "No sent emails match this filter."
                : "No direct emails logged yet. Send your first outreach or direct email above."}
            </div>
          ) : (
            <div>
              {sentEmails.map((entry) => (
                <details key={entry.id} className="admin-email-log-item">
                  <summary>
                    <div className="admin-email-log-main">
                      <strong>{entry.subject}</strong>
                      <div className="admin-email-log-sub">
                        <span>{entry.recipientName ? `${entry.recipientName} <${entry.recipientEmail}>` : entry.recipientEmail}</span>
                        <span className={`admin-email-badge${entry.audience === "youtube_creator" ? " is-youtube" : ""}`}>
                          {adminEmailAudienceLabels[(entry.audience as AdminEmailAudience) || "general"] ?? entry.audience}
                        </span>
                        {entry.channelName ? <span>{entry.channelName}</span> : null}
                      </div>
                    </div>
                    <div className="admin-email-log-meta">
                      <time dateTime={new Date(entry.createdAt).toISOString()}>{formatDate(entry.createdAt)}</time>
                      <ChevronDown size={16} className="admin-email-chevron" aria-hidden="true" />
                    </div>
                  </summary>
                  <div className="admin-email-log-body">
                    <p className="admin-email-log-text">{entry.body}</p>
                    {entry.ctaUrl ? (
                      <p style={{ fontSize: "13px" }}>
                        <strong>Link:</strong>{" "}
                        <a href={entry.ctaUrl} target="_blank" rel="noreferrer noopener" className="underline">
                          {entry.ctaLabel || entry.ctaUrl}
                        </a>
                      </p>
                    ) : null}
                    <div className="admin-email-log-actions">
                      <button type="button" className="neo-button" onClick={() => loadFollowUp(entry)}>
                        <Reply size={15} aria-hidden="true" />
                        Follow up
                      </button>
                      {entry.channelUrl ? (
                        <a href={entry.channelUrl} target="_blank" rel="noreferrer noopener" className="neo-button">
                          <ExternalLink size={15} aria-hidden="true" />
                          Open channel
                        </a>
                      ) : null}
                      <Form
                        method="post"
                        onSubmit={(event) => {
                          if (!window.confirm(`Remove the log entry for ${entry.recipientEmail}?`)) {
                            event.preventDefault();
                          }
                        }}
                      >
                        <input type="hidden" name="intent" value="delete-sent-email" />
                        <input type="hidden" name="emailId" value={entry.id} />
                        <button type="submit" className="neo-button" disabled={busy}>
                          <Trash2 size={15} aria-hidden="true" />
                          Delete log
                        </button>
                      </Form>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminPanelShell>
  );
}

function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}
