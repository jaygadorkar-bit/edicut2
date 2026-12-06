import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionFunctionArgs, LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { data, Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, useSearchParams } from "react-router";
import { CheckCircle2, Edit3, Eye, LayoutGrid, Mail, RotateCcw, Send, Sparkles } from "lucide-react";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { toPublicAdminUser } from "../lib/admin-public";
import { adminPath } from "../lib/admin-paths";
import { getGmailConfigurationStatus } from "../lib/admin-email.server";
import { getDbFromContext } from "../lib/db.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { requireAdminUser } from "../lib/session.server";
import {
  consumeUsageLimit,
  MAX_SMALL_FORM_BODY_BYTES,
  requestBodyExceedsLimit,
} from "../lib/usage-protection.server";
import {
  ADMIN_EMAIL_TEMPLATES,
  adminEmailAudienceLabels,
  adminEmailStyleLabels,
  applyEmailTemplatePlaceholders,
  EDICUT_EMAIL_LOGO_URL,
  normalizeOptionalHttpsUrl,
} from "../lib/admin-email";
import {
  isMailEventKey,
  MAIL_ACCENT_COLORS,
  MAIL_EVENT_CATEGORIES,
  MAIL_EVENT_DEFINITION_MAP,
  MAIL_EVENT_DEFINITIONS,
  mailEventCategoryLabels,
  parseMailTemplateFormData,
  renderMailTemplateMultiline,
  renderMailTemplateText,
  sampleVariablesForEvent,
  type MailEventCategory,
  type MailEventKey,
  type MailEventTemplate,
} from "../lib/mail-templates";
import {
  getMailTemplates,
  isLiveEdicutSiteEnvironment,
  resetMailTemplate,
  saveMailTemplate,
  sendTestMailTemplate,
  setMailEventEnabled,
} from "../lib/mail-templates.server";
import stylesheet from "../styles/admin-mail-templates.css?url";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: stylesheet }];

export const meta: MetaFunction = () => [
  { title: "Mail templates & event notifications | EdiCut Admin" },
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
  const templates = await getMailTemplates(db, context);
  const gmailStatus = getGmailConfigurationStatus(context);
  const isLiveSite = isLiveEdicutSiteEnvironment(context);
  const rawEvent = url.searchParams.get("event");
  const selectedEvent: MailEventKey = isMailEventKey(rawEvent) ? rawEvent : "payment_received";
  const viewMode: "editor" | "gallery" =
    url.searchParams.get("view") === "editor" || isMailEventKey(rawEvent) ? "editor" : "gallery";

  return {
    admin: toPublicAdminUser(admin),
    gmailStatus,
    isLiveSite,
    templates,
    selectedEvent,
    viewMode,
  };
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  if (requestBodyExceedsLimit(request, MAX_SMALL_FORM_BODY_BYTES)) {
    return data({ intent: "save-mail-template", error: "This submission is too large.", success: "" }, { status: 413 });
  }

  const db = getDbFromContext(context);
  const url = new URL(request.url);
  const admin = await requireAdminUser(request, db, context, url.pathname + url.search);
  const formData = await readMutationForm(request, MAX_SMALL_FORM_BODY_BYTES);
  if (!formData) {
    return data({ intent: "save-mail-template", error: "The mail template form could not be read.", success: "" }, { status: 400 });
  }

  const intent = String(formData.get("intent") || "");
  const rawEventKey = formData.get("eventKey");
  if (!isMailEventKey(rawEventKey)) {
    return data({ intent, error: "Choose a valid mail event.", success: "" }, { status: 400 });
  }
  const eventKey: MailEventKey = rawEventKey;
  const def = MAIL_EVENT_DEFINITION_MAP[eventKey];

  if (intent === "send-test-mail") {
    const recipient = String(formData.get("testRecipient") || "");
    const result = await sendTestMailTemplate({
      db,
      context,
      request,
      admin,
      eventKey,
      to: recipient,
    });
    if (!result.ok) {
      return data({ intent, eventKey, error: result.error, success: "" }, { status: result.status });
    }
    return { intent, eventKey, success: result.success, error: "" };
  }

  const actionLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin-mail-templates:${admin.id}`,
    localLimit: 60,
    localPeriodSeconds: 60,
  });
  if (actionLimit !== "allowed") {
    return data(
      { intent, eventKey, error: "You have made several updates. Wait a minute and try again.", success: "" },
      { status: 429 },
    );
  }

  if (intent === "toggle-mail-event") {
    const enabledValue = String(formData.get("enabled") || "");
    const enabled = enabledValue === "true" || enabledValue === "on";
    try {
      await setMailEventEnabled(db, eventKey, enabled, context);
      return {
        intent,
        eventKey,
        enabled,
        success: `${def.label} emails turned ${enabled ? "on" : "off"}.`,
        error: "",
      };
    } catch {
      return data(
        { intent, eventKey, error: `Could not update ${def.label} mail status. Refresh and try again.`, success: "" },
        { status: 503 },
      );
    }
  }

  if (intent === "save-mail-template") {
    const parsed = parseMailTemplateFormData(formData);
    if (!parsed.ok) {
      return data({ intent, eventKey, error: parsed.error, success: "" }, { status: 400 });
    }
    try {
      await saveMailTemplate(db, eventKey, parsed.data, context);
      return {
        intent,
        eventKey,
        success: `Saved "${def.label}" mail template (${parsed.data.enabled ? "enabled" : "turned off"}).`,
        error: "",
      };
    } catch {
      return data(
        { intent, eventKey, error: `Could not save "${def.label}" template. Refresh and try again.`, success: "" },
        { status: 503 },
      );
    }
  }

  if (intent === "reset-mail-template") {
    try {
      await resetMailTemplate(db, eventKey, context);
      return {
        intent,
        eventKey,
        success: `Reset "${def.label}" template to its default wording.`,
        error: "",
      };
    } catch {
      return data(
        { intent, eventKey, error: `Could not reset "${def.label}" template. Refresh and try again.`, success: "" },
        { status: 503 },
      );
    }
  }

  return data({ intent, eventKey, error: "Unknown mail template action.", success: "" }, { status: 400 });
}

function renderEventPreviewData(eventKey: MailEventKey, template: MailEventTemplate, senderEmail: string) {
  const def = MAIL_EVENT_DEFINITION_MAP[eventKey];
  const sampleVars = {
    ...sampleVariablesForEvent(eventKey),
    support_email: senderEmail,
  };
  const subject = renderMailTemplateText(template.subject, sampleVars).trim() || def.defaultTemplate.subject;
  const headerLabel = renderMailTemplateText(template.headerLabel, sampleVars).trim() || def.defaultTemplate.headerLabel;
  const headerStatus = renderMailTemplateText(template.headerStatus, sampleVars).trim() || def.defaultTemplate.headerStatus;
  const greeting = renderMailTemplateText(template.greeting, sampleVars).trim() || "Hi,";
  const bodyText = renderMailTemplateMultiline(template.body, sampleVars).trim();
  const paragraphs = bodyText.replace(/\r\n/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const ctaUrl = normalizeOptionalHttpsUrl(renderMailTemplateText(template.ctaUrl, sampleVars)) ?? null;
  const ctaLabel = ctaUrl ? renderMailTemplateText(template.ctaLabel, sampleVars).trim() || "Open EdiCut" : null;
  const footerNote = renderMailTemplateMultiline(template.footerNote, sampleVars).trim();
  return { subject, headerLabel, headerStatus, greeting, paragraphs, ctaUrl, ctaLabel, footerNote };
}

function EventMailPreviewFrame({
  eventKey,
  template,
  senderEmail,
}: {
  eventKey: MailEventKey;
  template: MailEventTemplate;
  senderEmail: string;
}) {
  const def = MAIL_EVENT_DEFINITION_MAP[eventKey];
  const preview = useMemo(
    () => renderEventPreviewData(eventKey, template, senderEmail),
    [eventKey, template, senderEmail],
  );

  return (
    <div className="mail-templates-preview-shell">
      <div className="mail-templates-preview-meta">
        <div><strong>From:</strong> EdiCut &lt;{senderEmail}&gt;</div>
        <div><strong>Subject:</strong> {preview.subject}</div>
        <div><strong>Recipient:</strong> {def.recipientRole}</div>
      </div>
      <div className="mail-templates-preview-wrap">
        <div className="mail-templates-preview-card">
          <div className="mail-templates-preview-card-head">
            <img src={EDICUT_EMAIL_LOGO_URL} alt="EdiCut" width={108} height={50} style={{ height: "auto" }} />
            <div className="mail-templates-preview-card-head-right">
              <div className="mail-templates-preview-card-label">{preview.headerLabel}</div>
              <div className="mail-templates-preview-card-status" style={{ color: template.accentColor }}>
                {preview.headerStatus}
              </div>
            </div>
          </div>
          <div className="mail-templates-preview-card-body">
            <p style={{ margin: "0 0 10px", fontWeight: 600, color: "#17202a" }}>{preview.greeting}</p>
            {preview.paragraphs.map((paragraph, index) => (
              <p key={index} style={{ margin: "0 0 10px", whiteSpace: "pre-line" }}>{paragraph}</p>
            ))}
            {preview.ctaUrl && preview.ctaLabel ? (
              <span className="mail-templates-preview-cta" style={{ backgroundColor: template.accentColor }}>
                {preview.ctaLabel}
              </span>
            ) : null}
          </div>
          <div className="mail-templates-preview-card-foot">
            {preview.footerNote ? <p style={{ margin: "0 0 5px" }}>{preview.footerNote}</p> : null}
            <p style={{ margin: 0 }}>
              Need help? Reply to this email or contact {senderEmail} &middot; edicut.com
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminMailTemplatesPage() {
  const {
    admin,
    gmailStatus,
    isLiveSite,
    templates,
    selectedEvent: initialSelectedEvent,
    viewMode: initialViewMode,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const toggleFetcher = useFetcher<typeof action>();
  const [searchParams, setSearchParams] = useSearchParams();
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const selectedFromUrl = searchParams.get("event");
  const selectedKey: MailEventKey = isMailEventKey(selectedFromUrl) ? selectedFromUrl : initialSelectedEvent;
  const viewParam = searchParams.get("view");
  const viewMode: "gallery" | "editor" =
    viewParam === "editor"
      ? "editor"
      : viewParam === "gallery"
        ? "gallery"
        : initialViewMode;
  const [categoryFilter, setCategoryFilter] = useState<"all" | MailEventCategory | "outreach">("all");

  const activeTemplate = templates[selectedKey];
  const activeDef = MAIL_EVENT_DEFINITION_MAP[selectedKey];

  const [draft, setDraft] = useState<MailEventTemplate>(activeTemplate);
  const [testRecipient, setTestRecipient] = useState(admin.email);

  useEffect(() => {
    setDraft(templates[selectedKey]);
  }, [selectedKey, templates]);

  const busy = navigation.state !== "idle";
  const savingTemplate = busy && navigation.formData?.get("intent") === "save-mail-template";
  const resettingTemplate = busy && navigation.formData?.get("intent") === "reset-mail-template";
  const sendingTest = busy && navigation.formData?.get("intent") === "send-test-mail";

  const enabledCount = useMemo(
    () => MAIL_EVENT_DEFINITIONS.filter((def) => templates[def.key]?.enabled).length,
    [templates],
  );

  const visibleEventDefinitions = useMemo(
    () =>
      categoryFilter === "all"
        ? MAIL_EVENT_DEFINITIONS
        : categoryFilter === "outreach"
          ? []
          : MAIL_EVENT_DEFINITIONS.filter((def) => def.category === categoryFilter),
    [categoryFilter],
  );

  const visibleOutreachTemplates = useMemo(
    () => (categoryFilter === "all" || categoryFilter === "outreach" ? ADMIN_EMAIL_TEMPLATES : []),
    [categoryFilter],
  );

  function switchView(nextView: "gallery" | "editor", eventKey?: MailEventKey) {
    const next = new URLSearchParams(searchParams);
    next.set("view", nextView);
    if (eventKey) {
      next.set("event", eventKey);
    } else if (nextView === "gallery") {
      next.delete("event");
    }
    setSearchParams(next, { preventScrollReset: true });
  }

  function insertToken(token: string) {
    const textarea = bodyTextareaRef.current;
    if (!textarea) {
      setDraft((prev) => ({ ...prev, body: `${prev.body}${prev.body.endsWith(" ") || !prev.body ? "" : " "}${token}` }));
      return;
    }
    const start = textarea.selectionStart ?? draft.body.length;
    const end = textarea.selectionEnd ?? draft.body.length;
    const nextBody = draft.body.slice(0, start) + token + draft.body.slice(end);
    setDraft((prev) => ({ ...prev, body: nextBody }));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const noticeSuccess = toggleFetcher.data?.success || actionData?.success;
  const noticeError = toggleFetcher.data?.error || actionData?.error;

  return (
    <AdminPanelShell
      title="Mail templates"
      activeTab="mail-templates"
      account={{ name: admin.name || admin.email, detail: admin.email }}
    >
      <div className="mail-templates-page">
        <header className="mail-templates-header">
          <div>
            <h2 className="site-section-title">Mail templates &amp; event notifications</h2>
            <p>
              Preview every automated event and outreach email template, turn event emails on or off, and customize wording.
            </p>
          </div>
          <div className="mail-templates-status-bar">
            <span className={`mail-templates-pill${isLiveSite ? "" : " is-warning"}`}>
              {isLiveSite
                ? "Live production site — auto mails active"
                : "Local / Docker — auto event mails paused (manual sends enabled)"}
            </span>
            <span className="mail-templates-pill is-neutral">
              {enabledCount} of {MAIL_EVENT_DEFINITIONS.length} events enabled
            </span>
            <span className={`mail-templates-pill${gmailStatus.configured ? "" : " is-warning"}`}>
              <Mail size={15} aria-hidden="true" />
              {gmailStatus.configured
                ? `Sending via ${gmailStatus.senderEmail}`
                : `Missing Gmail config: ${gmailStatus.missingKeys.join(", ")}`}
            </span>
            <Link to={adminPath("/email")} className="neo-button">
              <Send size={15} aria-hidden="true" />
              Direct email
            </Link>
          </div>
        </header>

        {noticeSuccess ? (
          <p role="status" className="mail-templates-notice mail-templates-notice--success">
            {noticeSuccess}
          </p>
        ) : null}
        {noticeError ? (
          <p role="alert" className="mail-templates-notice mail-templates-notice--error">
            {noticeError}
          </p>
        ) : null}

        <div className="mail-templates-toolbar">
          <div className="mail-templates-view-tabs" role="tablist" aria-label="Mail templates view">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "gallery"}
              className={`mail-templates-view-tab${viewMode === "gallery" ? " is-active" : ""}`}
              onClick={() => switchView("gallery")}
            >
              <LayoutGrid size={15} aria-hidden="true" />
              All templates &amp; previews ({MAIL_EVENT_DEFINITIONS.length + ADMIN_EMAIL_TEMPLATES.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "editor"}
              className={`mail-templates-view-tab${viewMode === "editor" ? " is-active" : ""}`}
              onClick={() => switchView("editor", selectedKey)}
            >
              <Edit3 size={15} aria-hidden="true" />
              Edit &amp; live preview
            </button>
          </div>

          {viewMode === "gallery" ? (
            <div className="mail-templates-filters" role="group" aria-label="Filter mail templates by category">
              <button
                type="button"
                className={`mail-templates-filter${categoryFilter === "all" ? " is-active" : ""}`}
                onClick={() => setCategoryFilter("all")}
              >
                All ({MAIL_EVENT_DEFINITIONS.length + ADMIN_EMAIL_TEMPLATES.length})
              </button>
              {MAIL_EVENT_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  className={`mail-templates-filter${categoryFilter === category ? " is-active" : ""}`}
                  onClick={() => setCategoryFilter(category)}
                >
                  {mailEventCategoryLabels[category]}
                </button>
              ))}
              <button
                type="button"
                className={`mail-templates-filter${categoryFilter === "outreach" ? " is-active" : ""}`}
                onClick={() => setCategoryFilter("outreach")}
              >
                Direct Outreach ({ADMIN_EMAIL_TEMPLATES.length})
              </button>
            </div>
          ) : null}
        </div>

        {viewMode === "gallery" ? (
          <section className="mail-templates-gallery" aria-label="All mail template previews">
            {visibleEventDefinitions.map((def) => {
              const current = templates[def.key];
              const pendingToggle =
                toggleFetcher.state !== "idle" &&
                toggleFetcher.formData?.get("intent") === "toggle-mail-event" &&
                toggleFetcher.formData?.get("eventKey") === def.key
                  ? toggleFetcher.formData.get("enabled") === "true"
                  : current.enabled;

              return (
                <article
                  key={def.key}
                  className={`neo-workspace__panel mail-templates-gallery-card${pendingToggle ? "" : " is-disabled"}`}
                >
                  <div className="mail-templates-gallery-head">
                    <div>
                      <h3>{def.label}</h3>
                      <p>{def.description}</p>
                    </div>
                    <toggleFetcher.Form method="post">
                      <input type="hidden" name="intent" value="toggle-mail-event" />
                      <input type="hidden" name="eventKey" value={def.key} />
                      <input type="hidden" name="enabled" value={pendingToggle ? "false" : "true"} />
                      <button
                        type="submit"
                        role="switch"
                        aria-checked={pendingToggle}
                        aria-label={`Turn ${def.label} mail ${pendingToggle ? "off" : "on"}`}
                        className={`mail-switch-btn${pendingToggle ? " is-on" : ""}`}
                      >
                        <span className="mail-switch-track" aria-hidden="true">
                          <span className="mail-switch-thumb" />
                        </span>
                        <span>{pendingToggle ? "ON" : "OFF"}</span>
                      </button>
                    </toggleFetcher.Form>
                  </div>

                  <EventMailPreviewFrame
                    eventKey={def.key}
                    template={current}
                    senderEmail={gmailStatus.senderEmail}
                  />

                  <div className="mail-templates-gallery-foot">
                    <div className="mail-templates-event-meta">
                      <span className={`mail-templates-tag${pendingToggle ? " is-on" : " is-off"}`}>
                        {pendingToggle ? "Active" : "Paused"}
                      </span>
                      <span className="mail-templates-tag">{mailEventCategoryLabels[def.category]}</span>
                      <span className="mail-templates-tag">{def.triggerLabel}</span>
                    </div>
                    <button
                      type="button"
                      className="neo-button"
                      onClick={() => switchView("editor", def.key)}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                      Customize template
                    </button>
                  </div>
                </article>
              );
            })}

            {visibleOutreachTemplates.map((template) => {
              const renderedSubject = applyEmailTemplatePlaceholders(template.subject, {
                recipientName: "Alex Morgan",
                channelName: "@alexcreates",
              });
              const renderedBody = applyEmailTemplatePlaceholders(template.body, {
                recipientName: "Alex Morgan",
                channelName: "@alexcreates",
              });
              const paragraphs = renderedBody.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

              return (
                <article key={template.id} className="neo-workspace__panel mail-templates-gallery-card">
                  <div className="mail-templates-gallery-head">
                    <div>
                      <h3>{template.label}</h3>
                      <p>
                        Direct outreach template ({adminEmailAudienceLabels[template.audience]} &middot; {adminEmailStyleLabels[template.emailStyle]}).
                      </p>
                    </div>
                    <span className="mail-templates-tag">Direct outreach</span>
                  </div>

                  <div className="mail-templates-preview-shell">
                    <div className="mail-templates-preview-meta">
                      <div><strong>From:</strong> EdiCut &lt;{gmailStatus.senderEmail}&gt;</div>
                      <div><strong>Subject:</strong> {renderedSubject}</div>
                      <div><strong>Style:</strong> {adminEmailStyleLabels[template.emailStyle]}</div>
                    </div>
                    <div className="mail-templates-preview-wrap">
                      <div className="mail-templates-preview-card">
                        {template.emailStyle === "branded" ? (
                          <div className="mail-templates-preview-card-head">
                            <img src={EDICUT_EMAIL_LOGO_URL} alt="EdiCut" width={108} height={50} style={{ height: "auto" }} />
                            <div className="mail-templates-preview-card-head-right">
                              <div className="mail-templates-preview-card-label">Direct Outreach</div>
                              <div className="mail-templates-preview-card-status" style={{ color: "#17202a" }}>
                                YouTube &amp; Creator Editing
                              </div>
                            </div>
                          </div>
                        ) : null}
                        <div className="mail-templates-preview-card-body">
                          <p style={{ margin: "0 0 10px", fontWeight: 600, color: "#17202a" }}>Hi Alex Morgan,</p>
                          {paragraphs.map((paragraph, index) => (
                            <p key={index} style={{ margin: "0 0 10px", whiteSpace: "pre-line" }}>{paragraph}</p>
                          ))}
                          {template.ctaUrl && template.ctaLabel ? (
                            <span className="mail-templates-preview-cta" style={{ backgroundColor: "#17202a" }}>
                              {template.ctaLabel}
                            </span>
                          ) : null}
                        </div>
                        <div className="mail-templates-preview-card-foot">
                          <p style={{ margin: 0 }}>— EdiCut &middot; edicut.com</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mail-templates-gallery-foot">
                    <div className="mail-templates-event-meta">
                      <span className="mail-templates-tag">{adminEmailAudienceLabels[template.audience]}</span>
                      <span className="mail-templates-tag">{adminEmailStyleLabels[template.emailStyle]}</span>
                    </div>
                    <Link to={adminPath("/email")} className="neo-button">
                      <Send size={14} aria-hidden="true" />
                      Use in Direct email
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="mail-templates-editor-layout">
            <div className="mail-templates-event-strip" role="group" aria-label="Select event template to edit">
              {MAIL_EVENT_DEFINITIONS.map((def) => {
                const enabled = templates[def.key]?.enabled;
                const isSelected = def.key === selectedKey;
                return (
                  <button
                    key={def.key}
                    type="button"
                    className={`mail-templates-event-chip${isSelected ? " is-selected" : ""}`}
                    onClick={() => switchView("editor", def.key)}
                    aria-current={isSelected ? "true" : undefined}
                  >
                    <span className={`mail-templates-dot${enabled ? "" : " is-off"}`} aria-hidden="true" />
                    <span>{def.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mail-templates-split">
              <section className="neo-workspace__panel mail-templates-panel" aria-label={`Edit ${activeDef.label} template`}>
                <div className="mail-templates-panel-head">
                  <div>
                    <h3>{activeDef.label}</h3>
                    <p>{activeDef.description}</p>
                  </div>
                  <Form method="post">
                    <input type="hidden" name="intent" value="reset-mail-template" />
                    <input type="hidden" name="eventKey" value={selectedKey} />
                    <button
                      type="submit"
                      className="neo-button"
                      disabled={busy}
                      onClick={(event) => {
                        if (!window.confirm(`Reset "${activeDef.label}" back to its default subject, message, and settings?`)) {
                          event.preventDefault();
                        }
                      }}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      {resettingTemplate ? "Resetting…" : "Reset to default"}
                    </button>
                  </Form>
                </div>

                <Form method="post" className="mail-templates-form">
                  <input type="hidden" name="intent" value="save-mail-template" />
                  <input type="hidden" name="eventKey" value={selectedKey} />
                  <input type="hidden" name="accentColor" value={draft.accentColor} />

                  <div className="mail-templates-toggle-row">
                    <label htmlFor="mail-template-enabled">
                      <input
                        id="mail-template-enabled"
                        name="enabled"
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(event) => setDraft((prev) => ({ ...prev, enabled: event.target.checked }))}
                      />
                      <span>Send email when "{activeDef.label}" occurs</span>
                    </label>
                    <span className={`mail-templates-tag${draft.enabled ? " is-on" : " is-off"}`}>
                      {draft.enabled ? "Mail enabled" : "Mail disabled"}
                    </span>
                  </div>

                  <label className="mail-templates-field">
                    <span>Email subject *</span>
                    <input
                      name="subject"
                      type="text"
                      required
                      maxLength={160}
                      value={draft.subject}
                      onChange={(event) => setDraft((prev) => ({ ...prev, subject: event.target.value }))}
                    />
                  </label>

                  <div className="mail-templates-grid">
                    <label className="mail-templates-field">
                      <span>Header badge</span>
                      <input
                        name="headerLabel"
                        type="text"
                        required
                        maxLength={48}
                        value={draft.headerLabel}
                        onChange={(event) => setDraft((prev) => ({ ...prev, headerLabel: event.target.value }))}
                      />
                    </label>
                    <label className="mail-templates-field">
                      <span>Header status</span>
                      <input
                        name="headerStatus"
                        type="text"
                        required
                        maxLength={48}
                        value={draft.headerStatus}
                        onChange={(event) => setDraft((prev) => ({ ...prev, headerStatus: event.target.value }))}
                      />
                    </label>
                  </div>

                  <div className="mail-templates-field">
                    <span>Accent color</span>
                    <div className="mail-templates-colors" role="radiogroup" aria-label="Email accent color">
                      {MAIL_ACCENT_COLORS.map((color) => (
                        <button
                          key={color.value}
                          type="button"
                          role="radio"
                          aria-checked={draft.accentColor === color.value}
                          className={`mail-templates-color-option${draft.accentColor === color.value ? " is-selected" : ""}`}
                          onClick={() => setDraft((prev) => ({ ...prev, accentColor: color.value }))}
                        >
                          <span className="mail-templates-color-swatch" style={{ backgroundColor: color.value }} />
                          {color.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="mail-templates-field">
                    <span>Greeting line *</span>
                    <input
                      name="greeting"
                      type="text"
                      required
                      maxLength={120}
                      value={draft.greeting}
                      onChange={(event) => setDraft((prev) => ({ ...prev, greeting: event.target.value }))}
                    />
                  </label>

                  <label className="mail-templates-field">
                    <span>Message body * <small>(blank line starts a new paragraph)</small></span>
                    <textarea
                      ref={bodyTextareaRef}
                      name="body"
                      required
                      minLength={2}
                      maxLength={6000}
                      rows={5}
                      value={draft.body}
                      onChange={(event) => setDraft((prev) => ({ ...prev, body: event.target.value }))}
                    />
                  </label>

                  <div className="mail-templates-tokens">
                    <div className="mail-templates-tokens-head">
                      <Sparkles size={14} aria-hidden="true" style={{ display: "inline", marginRight: "6px" }} />
                      Insert placeholder into body
                    </div>
                    <div className="mail-templates-tokens-list">
                      {activeDef.placeholders.map((item) => (
                        <button
                          key={item.token}
                          type="button"
                          className="mail-templates-token-chip"
                          onClick={() => insertToken(item.token)}
                          title={`${item.description} (e.g. ${item.sampleValue})`}
                        >
                          <span>{item.token}</span>
                          <small>{item.description}</small>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mail-templates-grid">
                    <label className="mail-templates-field">
                      <span>Button label <small>(optional)</small></span>
                      <input
                        name="ctaLabel"
                        type="text"
                        maxLength={60}
                        value={draft.ctaLabel}
                        onChange={(event) => setDraft((prev) => ({ ...prev, ctaLabel: event.target.value }))}
                      />
                    </label>
                    <label className="mail-templates-field">
                      <span>Button URL <small>(https:// or {"{{placeholder}}"})</small></span>
                      <input
                        name="ctaUrl"
                        type="text"
                        maxLength={512}
                        value={draft.ctaUrl}
                        onChange={(event) => setDraft((prev) => ({ ...prev, ctaUrl: event.target.value }))}
                      />
                    </label>
                  </div>

                  <label className="mail-templates-field">
                    <span>Footer note <small>(optional)</small></span>
                    <input
                      name="footerNote"
                      type="text"
                      maxLength={1000}
                      value={draft.footerNote}
                      onChange={(event) => setDraft((prev) => ({ ...prev, footerNote: event.target.value }))}
                    />
                  </label>

                  <div className="mail-templates-actions">
                    <div className="mail-templates-actions-group">
                      <button type="submit" className="neo-button neo-button--primary" disabled={busy}>
                        <CheckCircle2 size={16} aria-hidden="true" />
                        {savingTemplate ? "Saving template…" : "Save template"}
                      </button>
                      <button
                        type="button"
                        className="neo-button"
                        disabled={busy}
                        onClick={() => setDraft(activeTemplate)}
                      >
                        Discard edits
                      </button>
                    </div>
                  </div>
                </Form>

                <Form method="post" className="mail-templates-test-box" style={{ marginTop: "16px" }}>
                  <input type="hidden" name="intent" value="send-test-mail" />
                  <input type="hidden" name="eventKey" value={selectedKey} />
                  <input
                    type="email"
                    name="testRecipient"
                    required
                    maxLength={254}
                    value={testRecipient}
                    onChange={(event) => setTestRecipient(event.target.value)}
                    placeholder="Send saved template test to email…"
                    aria-label="Test email recipient"
                  />
                  <button
                    type="submit"
                    className="neo-button"
                    disabled={busy || !gmailStatus.configured}
                  >
                    <Send size={15} aria-hidden="true" />
                    {sendingTest ? "Sending test…" : "Send test email"}
                  </button>
                </Form>
              </section>

              <section className="neo-workspace__panel mail-templates-panel mail-templates-panel--sticky" aria-label="Live template preview">
                <div className="mail-templates-panel-head">
                  <div>
                    <h3><Eye size={16} aria-hidden="true" style={{ display: "inline", marginRight: "6px" }} />Live email preview</h3>
                    <p>Updates live as you edit {activeDef.label}.</p>
                  </div>
                  <button
                    type="button"
                    className="neo-button"
                    onClick={() => switchView("gallery")}
                  >
                    <LayoutGrid size={14} aria-hidden="true" />
                    All previews
                  </button>
                </div>

                <EventMailPreviewFrame
                  eventKey={selectedKey}
                  template={draft}
                  senderEmail={gmailStatus.senderEmail}
                />
              </section>
            </div>
          </div>
        )}
      </div>
    </AdminPanelShell>
  );
}
