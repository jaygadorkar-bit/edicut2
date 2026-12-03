export const CONTACT_WHATSAPP_NUMBER = "8801625957738";
export const CONTACT_WHATSAPP_DISPLAY_NUMBER = "01625957738";
export const CONTACT_WHATSAPP_INTERNATIONAL_NUMBER = "+880 1625-957738";
const CONTACT_WHATSAPP_PREFILL = "Hi EdiCut, I'd like to ask about video editing.";

export const CONTACT_WHATSAPP_URL = `https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent(CONTACT_WHATSAPP_PREFILL)}`;
export const CONTACT_WHATSAPP_APP_URL = `whatsapp://send?phone=${CONTACT_WHATSAPP_NUMBER}&text=${encodeURIComponent(CONTACT_WHATSAPP_PREFILL)}`;

export function isMobileWhatsAppClient(userAgent: string) {
  return /Android|iPhone|iPad|iPod/i.test(userAgent);
}

export function isAndroidWhatsAppClient(userAgent: string) {
  return /Android/i.test(userAgent);
}
