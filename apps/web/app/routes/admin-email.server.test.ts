import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const selectLimit = vi.fn(async () => []);
  const selectOrderBy = vi.fn(() => ({ limit: selectLimit }));
  const selectWhere = vi.fn(() => ({ orderBy: selectOrderBy }));
  const selectFrom = vi.fn(() => ({
    where: selectWhere,
    catch: (fn: (err: unknown) => unknown) => Promise.resolve([]).catch(fn),
  }));
  const select = vi.fn(() => ({ from: selectFrom }));

  const insertValues = vi.fn(async () => undefined);
  const insert = vi.fn(() => ({ values: insertValues }));

  const deleteReturning = vi.fn(async () => [{ id: "11111111-1111-4111-8111-111111111111" }]);
  const deleteWhere = vi.fn(() => ({ returning: deleteReturning }));
  const remove = vi.fn(() => ({ where: deleteWhere }));

  return {
    db: { select, insert, delete: remove },
    selectLimit,
    insertValues,
    deleteReturning,
    configureGmailRuntimeEnv: vi.fn(),
    sendMailViaGmail: vi.fn(async () => ({ success: true })),
    testGmailConnection: vi.fn(async () => ({ success: true })),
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
  testGmailConnection: mocks.testGmailConnection,
}));

vi.mock("../lib/db.server", () => ({
  getDbFromContext: () => mocks.db,
}));

vi.mock("../lib/session.server", () => ({
  requireAdminUser: mocks.requireAdminUser,
}));

import { action, loader } from "./admin-email";

const gmailEnv = {
  GMAIL_SENDER_EMAIL: "edicutstudio@gmail.com",
  GMAIL_CLIENT_ID: "client-id",
  GMAIL_CLIENT_SECRET: "client-secret",
  GMAIL_REFRESH_TOKEN: "refresh-token",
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
  return new Request("https://edicut.com/site/node-logmin/email", {
    method: "POST",
    headers: { Origin: origin },
    body: form,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.selectLimit.mockResolvedValue([]);
  mocks.insertValues.mockResolvedValue(undefined);
  mocks.deleteReturning.mockResolvedValue([{ id: "11111111-1111-4111-8111-111111111111" }]);
  mocks.sendMailViaGmail.mockResolvedValue({ success: true });
  mocks.testGmailConnection.mockResolvedValue({ success: true });
});

describe("admin direct email route", () => {
  it("loads safely even when admin_sent_emails table is not migrated yet", async () => {
    mocks.selectLimit.mockRejectedValueOnce({
      code: "42P01",
      message: 'relation "admin_sent_emails" does not exist',
    });

    const result = await loader({
      request: new Request("https://edicut.com/site/node-logmin/email"),
      params: {},
      context: makeContext(),
    } as Parameters<typeof loader>[0]);

    expect(result.historyAvailable).toBe(false);
    expect(result.sentEmails).toEqual([]);
    expect(result.gmailStatus).toEqual({
      configured: true,
      senderEmail: "edicutstudio@gmail.com",
      missingKeys: [],
    });
  });

  it("rejects cross-site mutations before authenticating", async () => {
    const response = await action({
      request: makeActionRequest(
        { intent: "send-email", to: "creator@example.com", subject: "Hi", message: "Test" },
        "https://evil.example",
      ),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(403);
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();
    expect(mocks.sendMailViaGmail).not.toHaveBeenCalled();
  });

  it("enforces the email send rate limiter", async () => {
    const response = (await action({
      request: makeActionRequest({
        intent: "send-email",
        to: "creator@example.com",
        subject: "Hi",
        message: "Test message body",
      }),
      params: {},
      context: makeContext({
        EMAIL_SEND_LIMITER: { limit: vi.fn(async () => ({ success: false })) },
      }),
    } as Parameters<typeof action>[0])) as { init?: { status?: number }; data?: { error?: string } };

    expect(response.init?.status).toBe(429);
    expect(response.data?.error).toContain("limited to two per minute");
    expect(mocks.sendMailViaGmail).not.toHaveBeenCalled();
  });

  it("sends a direct YouTube creator email via Gmail and logs it", async () => {
    const result = await action({
      request: makeActionRequest({
        intent: "send-email",
        audience: "youtube_creator",
        to: "Creator@YouTube.test",
        recipientName: "Maya",
        channelName: "@mayacreates",
        channelUrl: "https://youtube.com/@mayacreates",
        subject: "Quick edit idea for @mayacreates",
        message: "Loved your latest upload and mocked up a tighter intro hook.",
        emailStyle: "personal",
        ctaLabel: "View EdiCut portfolio",
        ctaUrl: "https://edicut.com/portfolio",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(mocks.configureGmailRuntimeEnv).toHaveBeenCalledOnce();
    expect(mocks.sendMailViaGmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "creator@youtube.test",
        subject: "Quick edit idea for @mayacreates",
        fromName: "EdiCut",
        replyTo: "edicutstudio@gmail.com",
      }),
    );
    expect(mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientEmail: "creator@youtube.test",
        recipientName: "Maya",
        audience: "youtube_creator",
        channelName: "@mayacreates",
        channelUrl: "https://youtube.com/@mayacreates",
      }),
    );
    expect(result).toMatchObject({
      intent: "send-email",
      success: "Email sent to creator@youtube.test.",
      error: "",
      sentTo: "creator@youtube.test",
    });
  });

  it("still succeeds sending when admin_sent_emails table is not yet migrated", async () => {
    mocks.insertValues.mockRejectedValueOnce({
      code: "42P01",
      message: 'relation "admin_sent_emails" does not exist',
    });

    const result = await action({
      request: makeActionRequest({
        intent: "send-email",
        audience: "general",
        to: "anyone@example.com",
        subject: "Hello from EdiCut",
        message: "Direct email message body.",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);

    expect(mocks.sendMailViaGmail).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      intent: "send-email",
      sentTo: "anyone@example.com",
      error: "",
    });
  });

  it("verifies Gmail connection and deletes sent email logs", async () => {
    const testResult = await action({
      request: makeActionRequest({ intent: "test-gmail" }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);
    expect(mocks.testGmailConnection).toHaveBeenCalledOnce();
    expect(testResult).toMatchObject({
      intent: "test-gmail",
      error: "",
    });

    const deleteResult = await action({
      request: makeActionRequest({
        intent: "delete-sent-email",
        emailId: "11111111-1111-4111-8111-111111111111",
      }),
      params: {},
      context: makeContext(),
    } as Parameters<typeof action>[0]);
    expect(deleteResult).toMatchObject({
      intent: "delete-sent-email",
      success: "Removed email log entry.",
      error: "",
    });
  });
});
