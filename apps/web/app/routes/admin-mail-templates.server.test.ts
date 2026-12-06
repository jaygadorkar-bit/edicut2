import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const settingsStore = new Map<string, string>();
  const where = vi.fn(async () => {
    const val = settingsStore.get("mail_event_templates");
    return val === undefined ? [] : [{ key: "mail_event_templates", value: val }];
  });
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const onConflictDoUpdate = vi.fn(async (args: { set?: { value?: string } }) => {
    if (args?.set?.value !== undefined) {
      settingsStore.set("mail_event_templates", args.set.value);
    }
  });
  const values = vi.fn((row: { key?: string; value?: string }) => {
    if (row?.key && row?.value !== undefined) {
      settingsStore.set(row.key, row.value);
    }
    return { onConflictDoUpdate };
  });
  const insert = vi.fn(() => ({ values }));

  return {
    settingsStore,
    db: { select, insert },
    configureGmailRuntimeEnv: vi.fn(),
    sendMailViaGmail: vi.fn(async () => ({ success: true })),
    requireAdminUser: vi.fn(async () => ({
      id: "admin-1",
      email: "admin@edicut.com",
      name: "Admin",
      role: "admin",
      active: true,
    })),
  };
});

vi.mock("@edicut/platform-core/lib/gmail", () => ({
  configureGmailRuntimeEnv: mocks.configureGmailRuntimeEnv,
  sendMailViaGmail: mocks.sendMailViaGmail,
  testGmailConnection: vi.fn(async () => ({ success: true })),
}));

vi.mock("../lib/db.server", () => ({
  getDbFromContext: () => mocks.db,
}));

vi.mock("../lib/session.server", () => ({
  requireAdminUser: mocks.requireAdminUser,
}));

import { DEFAULT_MAIL_TEMPLATES } from "../lib/mail-templates";
import { isLiveEdicutSiteEnvironment, sendEventEmailIfEnabled } from "../lib/mail-templates.server";
import { action, loader } from "./admin-mail-templates";

const gmailEnv = {
  GMAIL_SENDER_EMAIL: "edicutstudio@gmail.com",
  GMAIL_CLIENT_ID: "client-id",
  GMAIL_CLIENT_SECRET: "client-secret",
  GMAIL_REFRESH_TOKEN: "refresh-token",
  APP_URL: "https://edicut.com",
  APP_ENV: "production",
  NODE_ENV: "production",
  DEBUG_MODE: "false",
};

function makeContext(overrides: Record<string, unknown> = {}) {
  return {
    cf: {
      env: {
        ...gmailEnv,
        EMAIL_SEND_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
        USER_ACTION_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
        ...overrides,
      },
    },
  };
}

function makeActionRequest(fields: Record<string, string>, origin = "https://edicut.com") {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return new Request("https://edicut.com/site/node-logmin/mail-templates", {
    method: "POST",
    headers: { Origin: origin },
    body: form,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settingsStore.clear();
  mocks.sendMailViaGmail.mockResolvedValue({ success: true });
});

describe("admin mail templates route", () => {
  it("loads default templates and Gmail status", async () => {
    const result = await loader({
      request: new Request("https://edicut.com/site/node-logmin/mail-templates?event=video_complete"),
      params: {},
      context: makeContext(),
    } as Parameters<typeof loader>[0]);

    expect(result.selectedEvent).toBe("video_complete");
    expect(result.templates.payment_received.enabled).toBe(true);
    expect(result.templates.video_complete.enabled).toBe(true);
    expect(result.gmailStatus.configured).toBe(true);
  });

  it("rejects cross-site mutations before authenticating", async () => {
    const response = await action({
      request: makeActionRequest(
        { intent: "toggle-mail-event", eventKey: "payment_received", enabled: "false" },
        "https://evil.example",
      ),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(403);
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();
  });

  it("toggles event mail off and suppresses sending when disabled", async () => {
    const toggleOff = await action({
      request: makeActionRequest({
        intent: "toggle-mail-event",
        eventKey: "video_complete",
        enabled: "false",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(toggleOff).toMatchObject({
      intent: "toggle-mail-event",
      eventKey: "video_complete",
      enabled: false,
      error: "",
    });

    const suppressed = await sendEventEmailIfEnabled(mocks.db as never, makeContext(), {
      eventKey: "video_complete",
      to: "client@example.com",
      variables: { name: "Alex", project_title: "Episode 1", channel: "Alex TV" },
    });
    expect(suppressed).toEqual({ sent: false, reason: "disabled" });
    expect(mocks.sendMailViaGmail).not.toHaveBeenCalled();

    await action({
      request: makeActionRequest({
        intent: "toggle-mail-event",
        eventKey: "video_complete",
        enabled: "true",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    const sent = await sendEventEmailIfEnabled(mocks.db as never, makeContext(), {
      eventKey: "video_complete",
      to: "client@example.com",
      variables: { name: "Alex", project_title: "Episode 1", channel: "Alex TV" },
    });
    expect(sent).toEqual({ sent: true });
    expect(mocks.sendMailViaGmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "client@example.com",
        subject: "Your video is complete: Episode 1",
      }),
    );
  });

  it("saves custom template copy, resets to defaults, and sends test emails", async () => {
    const saved = await action({
      request: makeActionRequest({
        intent: "save-mail-template",
        eventKey: "invoice_sent",
        enabled: "on",
        subject: "Custom invoice for {{plan}}",
        headerLabel: "Billing",
        headerStatus: "Ready",
        accentColor: "#5b44d3",
        greeting: "Hello {{name}},",
        body: "Please complete your payment of {{amount}}.",
        ctaLabel: "Pay invoice",
        ctaUrl: "{{payment_url}}",
        footerNote: "Custom footer note.",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(saved).toMatchObject({
      intent: "save-mail-template",
      eventKey: "invoice_sent",
      error: "",
    });

    const testResult = await action({
      request: makeActionRequest({
        intent: "send-test-mail",
        eventKey: "invoice_sent",
        testRecipient: "qa@edicut.com",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(testResult).toMatchObject({
      intent: "send-test-mail",
      eventKey: "invoice_sent",
      error: "",
    });
    expect(mocks.sendMailViaGmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "qa@edicut.com",
        subject: "[Test] Custom invoice for Creator Video",
      }),
    );

    const resetResult = await action({
      request: makeActionRequest({
        intent: "reset-mail-template",
        eventKey: "invoice_sent",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(resetResult).toMatchObject({
      intent: "reset-mail-template",
      eventKey: "invoice_sent",
      error: "",
    });
    const stored = JSON.parse(mocks.settingsStore.get("mail_event_templates") || "{}");
    expect(stored.invoice_sent.subject).toBe(DEFAULT_MAIL_TEMPLATES.invoice_sent.subject);
  });

  it("blocks automatic event emails in local/Docker environments while allowing manual test sends", async () => {
    const dockerContext = makeContext({
      APP_URL: "http://localhost:3002",
      NODE_ENV: "development",
      DEBUG_MODE: "true",
    });

    expect(isLiveEdicutSiteEnvironment(dockerContext)).toBe(false);
    expect(isLiveEdicutSiteEnvironment(makeContext())).toBe(true);

    const blockedAuto = await sendEventEmailIfEnabled(mocks.db as never, dockerContext, {
      eventKey: "payment_received",
      to: "client@example.com",
      variables: { name: "Alex", plan: "Pro Monthly", amount: "$1,499.00" },
    });
    expect(blockedAuto).toEqual({ sent: false, reason: "non_production" });
    expect(mocks.sendMailViaGmail).not.toHaveBeenCalled();

    const manualTestInDocker = await action({
      request: makeActionRequest({
        intent: "send-test-mail",
        eventKey: "payment_received",
        testRecipient: "qa@edicut.com",
      }),
      params: {},
      context: dockerContext,
    } as Parameters<typeof action>[0]);
    expect(manualTestInDocker).toMatchObject({
      intent: "send-test-mail",
      eventKey: "payment_received",
      error: "",
    });
    expect(mocks.sendMailViaGmail).toHaveBeenCalledTimes(1);
  });
});
