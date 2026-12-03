import { describe, expect, it } from "vitest";
import {
  CONTACT_WHATSAPP_APP_URL,
  CONTACT_WHATSAPP_NUMBER,
  CONTACT_WHATSAPP_URL,
  isAndroidWhatsAppClient,
  isMobileWhatsAppClient,
} from "./contact-details";

describe("WhatsApp contact details", () => {
  it("formats wa.me and whatsapp:// deep links without symbols in the phone number", () => {
    expect(CONTACT_WHATSAPP_NUMBER).toMatch(/^[1-9]\d{6,14}$/);
    expect(CONTACT_WHATSAPP_URL).toMatch(new RegExp(`^https://wa\\.me/${CONTACT_WHATSAPP_NUMBER}\\?text=`));
    expect(CONTACT_WHATSAPP_APP_URL).toMatch(new RegExp(`^whatsapp://send\\?phone=${CONTACT_WHATSAPP_NUMBER}&text=`));
  });

  it("distinguishes mobile and Android user agents from desktop browsers", () => {
    const androidUa = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
    const iosUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
    const desktopUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";

    expect(isMobileWhatsAppClient(androidUa)).toBe(true);
    expect(isAndroidWhatsAppClient(androidUa)).toBe(true);

    expect(isMobileWhatsAppClient(iosUa)).toBe(true);
    expect(isAndroidWhatsAppClient(iosUa)).toBe(false);

    expect(isMobileWhatsAppClient(desktopUa)).toBe(false);
    expect(isAndroidWhatsAppClient(desktopUa)).toBe(false);
  });
});
