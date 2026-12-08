const SHORT_ID_PATTERN = /^[a-z0-9]{3,32}$/iu;

export function isNickyPaymentUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    const receiver = url.pathname.match(/^\/payment-order\/([a-z0-9]{3,32})$/iu)?.[1];
    const ids = url.searchParams.getAll("paymentId");
    return url.origin === "https://pay.nicky.me" && !url.username && !url.password
      && !url.hash && url.searchParams.size === 1 && ids.length === 1 && SHORT_ID_PATTERN.test(ids[0] || "")
      && Boolean(receiver && SHORT_ID_PATTERN.test(receiver));
  } catch {
    return false;
  }
}
