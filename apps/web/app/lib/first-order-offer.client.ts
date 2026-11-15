export const FIRST_ORDER_OFFER_COOLDOWN_MS = 30 * 60 * 1000;
export const FIRST_ORDER_OFFER_LAST_SHOWN_KEY = "edicut:first-order-offer:last-shown-at";

export function isFirstOrderOfferCoolingDown(lastShownAt: string | null, now = Date.now()) {
  if (!lastShownAt) return false;

  const timestamp = Number(lastShownAt);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) return false;

  const elapsed = now - timestamp;
  return elapsed < FIRST_ORDER_OFFER_COOLDOWN_MS;
}
