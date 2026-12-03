export const CONTACT_LEAD_RECEIPT_FIELD = "_edicut_contact_lead_receipt";

export function contactLeadCookieName(receipt: unknown) {
  return typeof receipt === "string" && /^[a-f0-9]{32}$/.test(receipt) ? `__Host-edicut-contact-${receipt}` : null;
}

export function contactLeadCookie(name: string, confirmed: boolean) {
  const lifetime = confirmed ? "Max-Age=120" : "Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  return `${name}=${confirmed ? "1" : ""}; Path=/; Secure; SameSite=Strict; ${lifetime}`;
}
