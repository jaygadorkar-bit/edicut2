import { describe, expect, it } from "vitest";
import {
  applyEmailTemplatePlaceholders,
  buildAdminDirectEmail,
  parseAdminDirectEmailForm,
} from "./admin-email";

function makeForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return form;
}

describe("admin direct email validation and formatting", () => {
  it("parses valid YouTube creator email submissions and normalizes email case", () => {
    const result = parseAdminDirectEmailForm(
      makeForm({
        to: " Creator@Example.COM ",
        recipientName: "Alex",
        audience: "youtube_creator",
        channelName: "@alexedits",
        channelUrl: "https://youtube.com/@alexedits",
        fromName: "EdiCut Studio",
        replyTo: "Reply@EdiCut.com",
        subject: "Quick edit idea for @alexedits",
        message: "Loved your latest upload.\n\nWant a 45s sample hook cut?",
        emailStyle: "personal",
        ctaLabel: "View portfolio",
        ctaUrl: "https://edicut.com/portfolio",
      }),
    );

    expect(result).toEqual({
      ok: true,
      data: {
        to: "creator@example.com",
        recipientName: "Alex",
        audience: "youtube_creator",
        channelName: "@alexedits",
        channelUrl: "https://youtube.com/@alexedits",
        fromName: "EdiCut Studio",
        replyTo: "reply@edicut.com",
        subject: "Quick edit idea for @alexedits",
        message: "Loved your latest upload.\n\nWant a 45s sample hook cut?",
        emailStyle: "personal",
        ctaLabel: "View portfolio",
        ctaUrl: "https://edicut.com/portfolio",
      },
    });
  });

  it("rejects header injection line breaks and non-HTTPS URLs", () => {
    const injectedSubject = parseAdminDirectEmailForm(
      makeForm({
        to: "creator@example.com",
        subject: "Hello\r\nBcc: attacker@evil.test",
        message: "Valid body here.",
      }),
    );
    expect(injectedSubject).toEqual({
      ok: false,
      error: "Subject cannot contain line breaks.",
    });

    const insecureChannelUrl = parseAdminDirectEmailForm(
      makeForm({
        to: "creator@example.com",
        audience: "youtube_creator",
        channelUrl: "http://youtube.com/@insecure",
        subject: "Hello",
        message: "Valid body here.",
      }),
    );
    expect(insecureChannelUrl).toEqual({
      ok: false,
      error: "YouTube channel URL must start with https://.",
    });

    const insecureCta = parseAdminDirectEmailForm(
      makeForm({
        to: "creator@example.com",
        subject: "Hello",
        message: "Valid body here.",
        ctaUrl: "javascript:alert(1)",
      }),
    );
    expect(insecureCta).toEqual({
      ok: false,
      error: "Link URL must start with https://.",
    });
  });

  it("replaces template placeholders with fallback values", () => {
    expect(
      applyEmailTemplatePlaceholders("Hey {{name}}, edit idea for {{channel}}", {
        recipientName: "Sam",
        channelName: "@samfilms",
      }),
    ).toBe("Hey Sam, edit idea for @samfilms");

    expect(
      applyEmailTemplatePlaceholders("Hey {{name}}, edit idea for {{channel}}", {}),
    ).toBe("Hey there, edit idea for your channel");
  });

  it("escapes HTML in both personal and branded email styles", () => {
    const personal = buildAdminDirectEmail({
      recipientName: "<script>Alex</script>",
      subject: "Test",
      message: 'First <img src=x onerror=alert(1)>\n\nSecond paragraph',
      fromName: 'EdiCut "Team"',
      emailStyle: "personal",
      ctaLabel: "Portfolio >",
      ctaUrl: "https://edicut.com/portfolio",
    });

    expect(personal.html).not.toContain("<script>");
    expect(personal.html).not.toContain("<img src=x");
    expect(personal.html).toContain("&lt;script&gt;Alex&lt;/script&gt;");
    expect(personal.html).toContain("https://edicut.com/portfolio");
    expect(personal.text).toContain("Portfolio >: https://edicut.com/portfolio");

    const branded = buildAdminDirectEmail({
      recipientName: "Sam",
      subject: "Branded subject",
      message: "Hello world",
      emailStyle: "branded",
      ctaLabel: "Get started",
      ctaUrl: "https://edicut.com/pricing",
    });
    expect(branded.html).toContain("https://edicut.com/icons/edicut-email-logo.png");
    expect(branded.html).toContain("Get started");
  });
});
