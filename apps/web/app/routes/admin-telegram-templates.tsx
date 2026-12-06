import { useEffect, useRef, useState } from "react";
import { data, Form, Link, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LinksFunction, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { Edit3, LayoutGrid, RotateCcw, Send } from "lucide-react";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { adminPath } from "../lib/admin-paths";
import { toPublicAdminUser } from "../lib/admin-public";
import { getDbFromContext } from "../lib/db.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { requireAdminUser } from "../lib/session.server";
import { isTelegramNotificationConfigured } from "../lib/telegram-notifications.server";
import { getTelegramTemplate, getTelegramTemplates, saveTelegramTemplate } from "../lib/telegram-templates.server";
import {
  isTelegramTemplateKey, parseTelegramTemplate, renderTelegramTemplate, TELEGRAM_INBOX_LABEL, TELEGRAM_TEMPLATE_BODY_LIMIT,
  TELEGRAM_TEMPLATE_EVENTS, TELEGRAM_TEMPLATE_KEYS, TELEGRAM_TEMPLATE_TITLE_LIMIT, telegramTemplateError, telegramTemplateFields,
  type TelegramTemplate, type TelegramTemplateKey,
} from "../lib/telegram-templates";
import { consumeUsageLimit, MAX_SMALL_FORM_BODY_BYTES, requestBodyExceedsLimit } from "../lib/usage-protection.server";
import stylesheet from "../styles/admin-mail-templates.css?url";

const routePath = adminPath("/telegram-templates");
const editorPath = (key: TelegramTemplateKey) => `${routePath}?event=${key}`;

export const links: LinksFunction = () => [{ rel: "stylesheet", href: stylesheet }];
export const meta: MetaFunction = () => [
  { title: "Telegram templates | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];
export const headers = () => ({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive" });

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context);
  const event = new URL(request.url).searchParams.get("event");
  const templates = await getTelegramTemplates(db, context).catch(() => null);
  return {
    admin: toPublicAdminUser(admin),
    configured: isTelegramNotificationConfigured(context),
    templates,
    selected: isTelegramTemplateKey(event) ? event : null,
  };
}

type SaveResult = { eventKey?: TelegramTemplateKey; template?: TelegramTemplate; error?: string; success?: string };

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context);
  if (requestBodyExceedsLimit(request, MAX_SMALL_FORM_BODY_BYTES)) {
    return data<SaveResult>({ error: "This submission is too large." }, { status: 413 });
  }
  const form = await readMutationForm(request, MAX_SMALL_FORM_BODY_BYTES);
  const eventKey = form?.get("eventKey");
  const intent = form?.get("intent");
  if (!form || !isTelegramTemplateKey(eventKey) || (intent !== "save" && intent !== "reset")) {
    return data<SaveResult>({ error: "Choose a valid Telegram template and action." }, { status: 400 });
  }

  const limit = await consumeUsageLimit({ context, request, bindingName: "USER_ACTION_LIMITER", key: `admin-telegram-templates:${admin.id}`, localLimit: 60, localPeriodSeconds: 60 });
  if (limit !== "allowed") {
    return data<SaveResult>({ eventKey, error: "Wait a moment and try again." }, { status: limit === "limited" ? 429 : 503 });
  }

  const definition = TELEGRAM_TEMPLATE_EVENTS[eventKey];
  try {
    let template: TelegramTemplate;
    if (intent === "reset") {
      const current = await getTelegramTemplate(db, eventKey, context);
      template = { ...definition.defaultTemplate, enabled: current.enabled };
    } else {
      const title = form.get("title"), body = form.get("body");
      if (typeof title !== "string" || typeof body !== "string") {
        return data<SaveResult>({ eventKey, error: "Enter a title and message." }, { status: 400 });
      }
      const normalizedBody = body.replace(/\r\n?/g, "\n").trim();
      const error = telegramTemplateError(eventKey, title.trim(), normalizedBody);
      if (error) return data<SaveResult>({ eventKey, error }, { status: 400 });
      const enabled = form.get("enabled");
      const parsed = parseTelegramTemplate(eventKey, { enabled: enabled === "on", title, body });
      if (!parsed || (enabled !== null && enabled !== "on")) {
        return data<SaveResult>({ eventKey, error: "Check the template and delivery settings." }, { status: 400 });
      }
      template = parsed;
    }
    await saveTelegramTemplate(db, eventKey, template, context);
    return { eventKey, template, success: intent === "reset" ? "Default wording restored." : `${definition.label} template saved.` } satisfies SaveResult;
  } catch {
    return data<SaveResult>({ eventKey, error: "The template could not be saved. Try again." }, { status: 503 });
  }
}

function TelegramPreview({ eventKey, template }: { eventKey: TelegramTemplateKey; template: TelegramTemplate }) {
  const preview = renderTelegramTemplate(eventKey, template);
  return <div className="mail-templates-preview-shell">
    <div className="mail-templates-preview-meta"><strong>Sample Telegram message</strong></div>
    <div className="mail-templates-preview-wrap">
      <div className="mail-templates-preview-card">
        <div className="mail-templates-preview-card-body break-words">
          <strong className="block text-[color:var(--workspace-ink)]">{preview.title}</strong>
          <div className="whitespace-pre-wrap">{preview.body.map(({ text, style }, index) => style === "code"
            ? <code key={index}>{text}</code> : style === "bold" ? <strong key={index}>{text}</strong> : <span key={index}>{text}</span>)}</div>
          {eventKey === "inquiry" ? <span className="text-sky-800 underline">{TELEGRAM_INBOX_LABEL}</span> : null}
        </div>
      </div>
    </div>
  </div>;
}

function TemplateEditor({ eventKey, saved, result }: { eventKey: TelegramTemplateKey; saved: TelegramTemplate; result?: SaveResult }) {
  const [draft, setDraft] = useState(result?.template ?? saved);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const navigation = useNavigation();
  const submitting = navigation.formData?.get("eventKey") === eventKey;
  const pendingIntent = navigation.formData?.get("intent");
  const event = TELEGRAM_TEMPLATE_EVENTS[eventKey];
  const savedResult = result?.template;
  useEffect(() => { if (savedResult) setDraft(savedResult); }, [savedResult]);

  function insertField(name: string) {
    const field = bodyRef.current;
    if (!field) return;
    const token = `{{${name}}}`;
    const start = field.selectionStart, end = field.selectionEnd;
    const body = `${draft.body.slice(0, start)}${token}${draft.body.slice(end)}`;
    if (body.length > TELEGRAM_TEMPLATE_BODY_LIMIT) return;
    setDraft({ ...draft, body });
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(start + token.length, start + token.length));
  }

  return <div className="mail-templates-split">
    <section className="neo-workspace__panel mail-templates-panel" aria-labelledby="telegram-editor-title">
      <div className="mail-templates-panel-head"><div><h3 id="telegram-editor-title">{event.label}</h3><p>{event.description}</p></div></div>
      <Form method="post" action={editorPath(eventKey)} className="mail-templates-form">
        <input type="hidden" name="eventKey" value={eventKey} />
        <div className="mail-templates-toggle-row">
          <label className="min-h-11"><input type="checkbox" name="enabled" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> Send this alert</label>
        </div>
        <label className="mail-templates-field">Title
          <input name="title" required maxLength={TELEGRAM_TEMPLATE_TITLE_LIMIT} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
        </label>
        <label className="mail-templates-field">Message
          <textarea ref={bodyRef} name="body" required rows={6} maxLength={TELEGRAM_TEMPLATE_BODY_LIMIT} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
          <small>Use plain text. Variables fill in the details when Telegram sends the alert.</small>
        </label>
        <div className="mail-templates-tokens" role="group" aria-label="Insert a variable into the message">
          <div className="mail-templates-tokens-head">Insert a variable</div>
          <div className="mail-templates-tokens-list">{telegramTemplateFields(eventKey).map(({ name, label }) => (
            <button key={name} type="button" className="mail-templates-token-chip min-h-11" onClick={() => insertField(name)} disabled={submitting}><code>{`{{${name}}}`}</code><small>{label}</small></button>
          ))}</div>
        </div>
        {result?.error ? <p role="alert" className="mail-templates-notice mail-templates-notice--error">{result.error}</p> : null}
        {result?.success ? <p role="status" className="mail-templates-notice mail-templates-notice--success">{result.success}</p> : null}
        <div className="mail-templates-actions mail-templates-actions-group">
          <button type="submit" name="intent" value="save" disabled={submitting} className="neo-workspace__setup-cta min-h-11">{submitting && pendingIntent === "save" ? "Saving…" : "Save template"}</button>
          <button type="submit" name="intent" value="reset" formNoValidate disabled={submitting} className="mail-templates-filter min-h-11 gap-2"><RotateCcw size={14} aria-hidden="true" />{submitting && pendingIntent === "reset" ? "Restoring…" : "Restore default text"}</button>
        </div>
      </Form>
    </section>
    <section className="neo-workspace__panel mail-templates-panel mail-templates-panel--sticky" aria-labelledby="telegram-preview-title">
      <div className="mail-templates-panel-head"><h3 id="telegram-preview-title">Message preview</h3></div>
      <TelegramPreview eventKey={eventKey} template={draft} />
    </section>
  </div>;
}

export default function AdminTelegramTemplates() {
  const { admin, configured, templates, selected } = useLoaderData<typeof loader>();
  const actionResult = useActionData<SaveResult>();
  return <AdminPanelShell title="Telegram templates" activeTab="telegram-templates" account={{ name: admin.name || "EdiCut Admin", detail: admin.email }}>
    <div className="mail-templates-page telegram-templates-page">
      <header className="mail-templates-header">
        <div><h2 className="site-section-title">Telegram templates</h2><p>Edit the automatic alerts sent to your configured Telegram chat.</p></div>
        <span className={`mail-templates-pill${configured ? "" : " is-warning"}`}><Send size={15} aria-hidden="true" />{configured ? "Bot configured" : "Bot not configured"}</span>
      </header>
      {templates ? <>
        {selected ? <div className="mail-templates-editor-layout">
          <Link to={routePath} className="mail-templates-filter min-h-11 w-fit gap-2"><LayoutGrid size={16} aria-hidden="true" />All templates</Link>
          <nav className="mail-templates-event-strip" aria-label="Select a Telegram template">{TELEGRAM_TEMPLATE_KEYS.map(key => (
            <Link key={key} to={editorPath(key)} aria-current={key === selected ? "page" : undefined} className={`mail-templates-event-chip min-h-11${key === selected ? " is-selected" : ""}`}>
              {TELEGRAM_TEMPLATE_EVENTS[key].label}
            </Link>
          ))}</nav>
          <TemplateEditor key={selected} eventKey={selected} saved={templates[selected]} result={actionResult?.eventKey === selected || !actionResult?.eventKey ? actionResult : undefined} />
        </div> : <section className="mail-templates-gallery" aria-label="Telegram templates">{TELEGRAM_TEMPLATE_KEYS.map(key => {
          const event = TELEGRAM_TEMPLATE_EVENTS[key], template = templates[key];
          return <article key={key} className="neo-workspace__panel mail-templates-gallery-card">
            <header className="mail-templates-gallery-head"><div><h3>{event.label}</h3><p>{event.description}</p></div>
              <span className={`mail-templates-tag shrink-0${template.enabled ? " is-on" : " is-off"}`}>{template.enabled ? "Enabled" : "Off"}</span>
            </header>
            <TelegramPreview eventKey={key} template={template} />
            <div className="mail-templates-gallery-foot"><Link to={editorPath(key)} className="mail-templates-filter min-h-11 gap-2" aria-label={`Edit ${event.label}`}><Edit3 size={15} aria-hidden="true" />Edit template</Link></div>
          </article>;
        })}</section>}
      </> : <p className="mail-templates-notice mail-templates-notice--error" role="alert">Telegram templates are temporarily unavailable. Refresh to try again.</p>}
    </div>
  </AdminPanelShell>;
}
