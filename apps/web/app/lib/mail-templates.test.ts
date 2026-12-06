import { describe, expect, it } from "vitest";
import {
  ADMIN_EMAIL_TEMPLATES,
  applyEmailTemplatePlaceholders,
  buildAdminDirectEmail,
} from "./admin-email";
import {
  auditEmailDeliverability,
  buildEventMail,
  DEFAULT_MAIL_TEMPLATES,
  MAIL_EVENT_DEFINITIONS,
  parseMailTemplateFormData,
  sampleVariablesForEvent,
  sanitizeMailTemplatesConfig,
} from "./mail-templates";

describe("mail templates model", () => {
  it("exposes defaults for the complete order cycle and other events", () => {
    const keys = MAIL_EVENT_DEFINITIONS.map((item) => item.key);
    expect(keys).toEqual(
      expect.arrayContaining([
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
      ]),
    );
    expect(DEFAULT_MAIL_TEMPLATES.quote_requested.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.quote_approved.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.order_created.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.payment_received.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.invoice_sent.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.payment_failed.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.order_cancelled.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.editing_started.enabled).toBe(true);
    expect(DEFAULT_MAIL_TEMPLATES.video_complete.enabled).toBe(true);
  });

  it("validates form submissions and rejects unsafe CTA URLs or header line breaks", () => {
    const badUrl = new FormData();
    badUrl.set("enabled", "on");
    badUrl.set("subject", "Video ready: {{project_title}}");
    badUrl.set("headerLabel", "Video Delivered");
    badUrl.set("headerStatus", "Completed");
    badUrl.set("accentColor", "#0f6b47");
    badUrl.set("greeting", "Hi {{name}},");
    badUrl.set("body", "Your video is ready.");
    badUrl.set("ctaLabel", "Open");
    badUrl.set("ctaUrl", "javascript:alert(1)");
    expect(parseMailTemplateFormData(badUrl)).toEqual({
      ok: false,
      error: expect.stringContaining("https://"),
    });

    const goodForm = new FormData();
    goodForm.set("enabled", "true");
    goodForm.set("subject", "Final cut complete: {{project_title}}");
    goodForm.set("headerLabel", "Video Delivered");
    goodForm.set("headerStatus", "Completed");
    goodForm.set("accentColor", "#5b44d3");
    goodForm.set("greeting", "Hi {{name}},");
    goodForm.set("body", "Your video {{project_title}} is finished.");
    goodForm.set("ctaLabel", "Watch video");
    goodForm.set("ctaUrl", "{{project_url}}");
    goodForm.set("footerNote", "Thanks for working with EdiCut.");
    const parsed = parseMailTemplateFormData(goodForm);
    expect(parsed).toMatchObject({
      ok: true,
      data: {
        enabled: true,
        subject: "Final cut complete: {{project_title}}",
        accentColor: "#5b44d3",
        ctaUrl: "{{project_url}}",
      },
    });
  });

  it("merges partial stored JSON safely with defaults", () => {
    const sanitized = sanitizeMailTemplatesConfig({
      video_complete: {
        ...DEFAULT_MAIL_TEMPLATES.video_complete,
        enabled: false,
        subject: "Custom subject for {{project_title}}",
      },
      unknown_event: { enabled: false },
    });

    expect(sanitized.video_complete.enabled).toBe(false);
    expect(sanitized.video_complete.subject).toBe("Custom subject for {{project_title}}");
    expect(sanitized.payment_received).toEqual(DEFAULT_MAIL_TEMPLATES.payment_received);
  });

  it("renders placeholders safely and escapes HTML in rendered event emails", () => {
    const { subject, html, text } = buildEventMail({
      eventKey: "video_complete",
      template: DEFAULT_MAIL_TEMPLATES.video_complete,
      variables: {
        name: "Alex <script>alert(1)</script>",
        project_title: "Launch Cut",
        channel: "Alex TV",
        project_url: "https://edicut.com/dashboard/projects/123",
      },
    });

    expect(subject).toBe("Your video is complete: Launch Cut");
    expect(text).toContain("Launch Cut");
    expect(text).toContain("https://edicut.com/dashboard/projects/123");
    expect(html).toContain("Alex &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Open completed project");
  });

  it("passes deliverability and anti-spam checks across all 16 event templates and 6 outreach templates", () => {
    for (const def of MAIL_EVENT_DEFINITIONS) {
      const rendered = buildEventMail({
        eventKey: def.key,
        template: def.defaultTemplate,
        variables: sampleVariablesForEvent(def.key),
      });
      const issues = auditEmailDeliverability(rendered);
      expect(issues, `Deliverability issues for event ${def.key}`).toEqual([]);
    }

    for (const outreach of ADMIN_EMAIL_TEMPLATES) {
      const subject = applyEmailTemplatePlaceholders(outreach.subject, {
        recipientName: "Alex Morgan",
        channelName: "@alexcreates",
      });
      const message = applyEmailTemplatePlaceholders(outreach.body, {
        recipientName: "Alex Morgan",
        channelName: "@alexcreates",
      });
      const rendered = buildAdminDirectEmail({
        recipientName: "Alex Morgan",
        subject,
        message,
        emailStyle: outreach.emailStyle,
        ctaLabel: outreach.ctaLabel,
        ctaUrl: outreach.ctaUrl,
      });
      const issues = auditEmailDeliverability({ subject, ...rendered });
      expect(issues, `Deliverability issues for outreach ${outreach.id}`).toEqual([]);
    }
  });
});
