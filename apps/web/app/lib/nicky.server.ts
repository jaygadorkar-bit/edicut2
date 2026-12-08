import { isNickyPaymentUrl } from "./nicky";

type RuntimeEnv = Record<string, string | undefined>;
type RuntimeContext = {
  cf?: { env?: RuntimeEnv };
  cloudflare?: { env?: RuntimeEnv };
  env?: RuntimeEnv;
};

const NICKY_API = "https://api-public.pay.nicky.me";
const NICKY_WEB = "https://pay.nicky.me";
const MAX_RESPONSE_BYTES = 32 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const NICKY_GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const SHORT_ID_PATTERN = /^[a-z0-9]{3,32}$/iu;
const WEBHOOK_TOKEN_PATTERN = /^[a-z0-9_-]{32,128}$/iu;

export type NickyConfig = {
  apiKey: string;
  appUrl: string;
  receiverShortId: string;
  webhookToken: string;
};

export type NickyPaymentRequest = {
  id: string;
  shortId: string;
  assetId: string;
  url: string;
};

type Fetcher = typeof fetch;

function readEnv(context: RuntimeContext | undefined, key: string) {
  const nodeEnv = globalThis.process?.env as RuntimeEnv | undefined;
  return context?.cloudflare?.env?.[key]
    ?? context?.cf?.env?.[key]
    ?? context?.env?.[key]
    ?? nodeEnv?.[key]
    ?? "";
}

export function getNickyConfig(context?: RuntimeContext): NickyConfig | null {
  const apiKey = readEnv(context, "NICKY_API_KEY").trim();
  const appUrl = readEnv(context, "APP_URL").trim();
  const receiverShortId = readEnv(context, "NICKY_RECEIVER_SHORT_ID").trim();
  const webhookToken = readEnv(context, "NICKY_WEBHOOK_TOKEN").trim();
  if (!apiKey || !appUrl || !receiverShortId || !webhookToken) return null;
  if (apiKey.length > 4096 || /[\u0000-\u001f\u007f]/u.test(apiKey)
    || !SHORT_ID_PATTERN.test(receiverShortId) || !WEBHOOK_TOKEN_PATTERN.test(webhookToken)) {
    throw new Error("Nicky payment settings are invalid.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(appUrl);
  } catch {
    throw new Error("Nicky requires a valid APP_URL.");
  }
  const isLocalhost = ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash
    || parsedUrl.pathname !== "/" || parsedUrl.protocol !== "https:" || isLocalhost) {
    throw new Error("Nicky requires a publicly reachable HTTPS APP_URL for payment callbacks.");
  }
  return { apiKey, appUrl: parsedUrl.origin, receiverShortId, webhookToken };
}

export function getNickyWebhookUrl(config: NickyConfig) {
  return new URL(`/api/nicky/webhook/${config.webhookToken}`, config.appUrl).toString();
}

export function isNickyWebhookTokenValid(expected: string, received: string | undefined) {
  if (!received || expected.length !== received.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ received.charCodeAt(index);
  }
  return difference === 0;
}

export function buildNickyPaymentUrl(receiverShortId: string, requestShortId: string) {
  if (!SHORT_ID_PATTERN.test(receiverShortId) || !SHORT_ID_PATTERN.test(requestShortId)) {
    throw new Error("Nicky returned an invalid payment link.");
  }
  const url = new URL(`/payment-order/${encodeURIComponent(receiverShortId)}`, NICKY_WEB);
  url.searchParams.set("paymentId", requestShortId);
  return url.toString();
}

async function readJsonResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Nicky returned an empty response.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Nicky returned an oversized response.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new Error("Nicky returned an invalid response.");
  }
}

async function apiRequest(config: NickyConfig, path: string, init: RequestInit = {}, fetcher: Fetcher = fetch) {
  const response = await fetcher(new URL(path, NICKY_API), {
    ...init,
    redirect: "manual",
    headers: {
      Accept: "application/json",
      "User-Agent": "EdiCut/1.0 (+https://edicut.com)",
      "X-Api-Key": config.apiKey,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Nicky API request failed (${response.status}) for ${path.split("?")[0]}.`);
  return readJsonResponse(response);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function centsFromApiAmount(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value);
  const match = text.match(/^(\d+)(?:\.(\d+))?$/u);
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (/[^0]/u.test(fraction.slice(2))) return null;
  const cents = Number(match[1]) * 100 + Number((fraction.slice(0, 2) + "00").slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

function isSettledOpenAmount(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return false;
  const text = String(value).trim();
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(text)) return false;
  const numeric = Number(text);
  return Number.isFinite(numeric) && numeric <= 0;
}

async function ensureStatusWebhook(config: NickyConfig, fetcher: Fetcher) {
  const callbackUrl = getNickyWebhookUrl(config);
  const existing = await apiRequest(config, "/api/public/WebHookApi/list", { method: "GET" }, fetcher);
  if (!Array.isArray(existing)) throw new Error("Nicky webhook settings could not be checked.");
  const alreadyRegistered = existing.some(item => isRecord(item)
    && item.webHookType === "PaymentRequest_StatusChanged" && item.url === callbackUrl);
  if (alreadyRegistered) return;

  const created = await apiRequest(config, "/api/public/WebHookApi/create", {
    method: "POST",
    body: JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", url: callbackUrl }),
  }, fetcher);
  if (!isRecord(created) || created.webHookType !== "PaymentRequest_StatusChanged" || created.url !== callbackUrl) {
    throw new Error("Nicky could not confirm the payment webhook.");
  }
}

export async function createNickyPaymentRequest(input: {
  config: NickyConfig;
  orderId: string;
  amountCents: number;
  packageName: string;
  customerName: string;
  customerEmail: string;
  packageSlug: string;
  fetcher?: Fetcher;
}): Promise<NickyPaymentRequest> {
  const { config, orderId, amountCents, packageName, customerName, customerEmail, packageSlug } = input;
  if (!UUID_PATTERN.test(orderId) || !Number.isSafeInteger(amountCents) || amountCents < 1
    || !customerEmail.trim() || customerEmail.trim().length > 255 || /[\r\n]/u.test(customerEmail)
    || customerName.length > 255 || /[\r\n]/u.test(customerName)) {
    throw new Error("Nicky payment details are invalid.");
  }
  const fetcher = input.fetcher ?? fetch;
  const acceptedAssets = await apiRequest(config, "/AcceptedAsset/get-for-user", { method: "GET" }, fetcher);
  if (!Array.isArray(acceptedAssets)) throw new Error("Nicky USD pricing is not configured.");
  const usdAssets = acceptedAssets.filter(item => isRecord(item)
    && item.isFiat === true && String(item.assetTicker || "").toUpperCase() === "USD"
    && typeof item.id === "string" && /^[a-z0-9._-]{1,64}$/iu.test(item.id));
  if (usdAssets.length !== 1) throw new Error("Nicky must have exactly one accepted USD pricing asset.");
  const assetId = String((usdAssets[0] as Record<string, unknown>).id);

  await ensureStatusWebhook(config, fetcher);
  const successUrl = new URL(`/checkout/${encodeURIComponent(packageSlug)}?step=payment&subscription=${encodeURIComponent(orderId)}&payment=reported`, config.appUrl).toString();
  const cancelUrl = new URL(`/checkout/${encodeURIComponent(packageSlug)}?step=payment&subscription=${encodeURIComponent(orderId)}`, config.appUrl).toString();
  const result = await apiRequest(config, "/api/public/PaymentRequestPublicApi/create", {
    method: "POST",
    body: JSON.stringify({
      blockchainAssetId: assetId,
      amountExpectedNative: (amountCents / 100).toFixed(2),
      billDetails: { invoiceReference: orderId, description: packageName.slice(0, 120) },
      requester: { email: customerEmail.trim(), name: customerName.trim() || null },
      sendNotification: false,
      successUrl,
      cancelUrl,
    }),
  }, fetcher);
  if (!isRecord(result) || typeof result.id !== "string" || !NICKY_GUID_PATTERN.test(result.id)
    || result.blockchainAssetId !== assetId || centsFromApiAmount(result.amountNative) !== amountCents
    || !isRecord(result.bill) || result.bill.invoiceReference !== orderId
    || typeof result.bill.shortId !== "string" || !SHORT_ID_PATTERN.test(result.bill.shortId)) {
    throw new Error("Nicky did not return a valid payment request.");
  }
  const shortId = result.bill.shortId;
  const url = buildNickyPaymentUrl(config.receiverShortId, shortId);
  if (!isNickyPaymentUrl(url)) throw new Error("Nicky did not return a valid payment link.");
  return { id: result.id.toLowerCase(), shortId, assetId, url };
}

type SavedNickyRequest = {
  config: NickyConfig;
  orderId: string;
  requestId: string;
  requestShortId: string;
  assetId: string;
  amountCents: number;
  fetcher?: Fetcher;
};

async function readSavedNickyRequest(input: SavedNickyRequest) {
  const { config, orderId, requestId, requestShortId, assetId, amountCents } = input;
  if (!UUID_PATTERN.test(orderId) || !NICKY_GUID_PATTERN.test(requestId) || !SHORT_ID_PATTERN.test(requestShortId) || !assetId
    || !Number.isSafeInteger(amountCents) || amountCents < 1) return null;
  const query = new URLSearchParams({ id: requestId });
  const result = await apiRequest(config, `/api/public/PaymentRequestPublicApi/get-by-id?${query}`, { method: "GET" }, input.fetcher ?? fetch);
  if (!isRecord(result) || typeof result.id !== "string" || result.id.toLowerCase() !== requestId.toLowerCase() || result.blockchainAssetId !== assetId
    || centsFromApiAmount(result.amountNative) !== amountCents || !isRecord(result.bill)
    || result.bill.shortId !== requestShortId || result.bill.invoiceReference !== orderId) return null;
  return result;
}

export async function isNickyPaymentFullySettled(input: SavedNickyRequest) {
  // The callback itself is not a payment proof. Nicky's authenticated read-back
  // must show both a finished request and no outstanding positive balance.
  const result = await readSavedNickyRequest(input);
  return result?.status === "Finished" && isSettledOpenAmount(result.openAmountNative);
}

export async function cancelUnpaidNickyPaymentRequest(input: SavedNickyRequest) {
  const result = await readSavedNickyRequest(input);
  const noFunds = result && centsFromApiAmount(result.openAmountNative) === input.amountCents;
  if (!noFunds) return false;
  if (result.status === "Canceled") return true;
  if (result.status !== "PaymentPending") return false;
  return cancelNickyPaymentRequest(input);
}

export async function cancelNickyPaymentRequest(input: {
  config: NickyConfig;
  requestShortId: string;
  fetcher?: Fetcher;
}) {
  if (!SHORT_ID_PATTERN.test(input.requestShortId)) return false;
  const query = new URLSearchParams({ shortId: input.requestShortId });
  const result = await apiRequest(input.config, `/api/public/PaymentRequestPublicApi/cancel?${query}`, {
    method: "POST",
  }, input.fetcher ?? fetch);
  return result === true;
}

export function getNickyWebhookRequestId(body: string) {
  let event: unknown;
  try {
    event = JSON.parse(body) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(event)) return null;
  const type = event.webHookType ?? event.WebHookType ?? event.webhookType;
  const id = event.itemId ?? event.ItemId;
  return type === "PaymentRequest_StatusChanged" && typeof id === "string" && NICKY_GUID_PATTERN.test(id) ? id.toLowerCase() : null;
}
