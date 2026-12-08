import { useEffect, useRef, useState } from "react";
import { Form, Link, useNavigation, useSearchParams } from "react-router";
import { ArrowUpRight, Check, ChevronDown, Download, ExternalLink, Link2, Mail, RotateCcw, Trash2 } from "lucide-react";
import { adminPath } from "../../lib/admin-paths";
import { clientMoney } from "../../lib/admin-clients";
import { countryName } from "../../lib/checkout-contact";
import { savedPackageAddOns } from "../../lib/package-addons";
import { isNickyPaymentUrl } from "../../lib/nicky";
import type { loadAdminOrders } from "../../lib/admin-orders.server";

export type AdminOrdersData = Omit<Awaited<ReturnType<typeof loadAdminOrders>>, "summary"> & {
  summary: { total: number; paid: number; unpaid: number; trashed?: number };
};
type OrderRow = AdminOrdersData["records"][number];
type Intent =
  | "mark-paid"
  | "mark-unpaid"
  | "delete-purchase"
  | "restore-purchase"
  | "permanently-delete-purchase";
const clientsPath = adminPath("/clients");
function date(value: Date | string | null) {
  return value
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(value))
    : "Not recorded";
}

function orderDateTime(value: Date | string | null) {
  if (!value) return "Not recorded";
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.valueOf())) return "Not recorded";
  return `${new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).format(timestamp)} UTC`;
}

function relativeAge(value: Date | string | null, now: string) {
  if (!value) return "Time unknown";
  const elapsed = new Date(now).valueOf() - new Date(value).valueOf();
  if (!Number.isFinite(elapsed)) return "Time unknown";
  if (Math.abs(elapsed) < 60_000) return "Just now";

  const units = [
    { unit: "year" as const, duration: 365 * 24 * 60 * 60 * 1000 },
    { unit: "month" as const, duration: 30 * 24 * 60 * 60 * 1000 },
    { unit: "day" as const, duration: 24 * 60 * 60 * 1000 },
    { unit: "hour" as const, duration: 60 * 60 * 1000 },
    { unit: "minute" as const, duration: 60 * 1000 },
  ];
  const elapsedMagnitude = Math.abs(elapsed);
  const unit = units.find(({ duration }) => elapsedMagnitude >= duration)!;
  const amount = Math.floor(elapsedMagnitude / unit.duration);
  return new Intl.RelativeTimeFormat("en", { numeric: "always" }).format(
    elapsed > 0 ? -amount : amount,
    unit.unit,
  );
}

function Order({
  row,
  selected,
  showClient,
  now,
}: {
  row: OrderRow;
  selected: boolean;
  showClient: boolean;
  now: string;
}) {
  const record = row.subscription;
  const [open, setOpen] = useState(selected);
  const [confirm, setConfirm] = useState<Intent | null>(null);
  const [confirmSource, setConfirmSource] = useState<"row" | "details">("details");
  const [paymentLinkDraft, setPaymentLinkDraft] = useState(
    record.manualPaymentUrl ?? "",
  );
  const confirmButton = useRef<HTMLButtonElement>(null),
    returnButton = useRef<HTMLButtonElement | null>(null);
  const returnIntent = useRef<Intent | null>(null);
  const returnSource = useRef<"row" | "details">("details");
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const sendingConfirmation =
    busy &&
    navigation.formData?.get("subscriptionId") === record.id &&
    navigation.formData?.get("intent") === "send-payment-confirmation-email";
  const trashed = Boolean(record.deletedAt);
  const unpaid = record.status === "unpaid",
    amount = clientMoney(record.amountCents, record.currency);
  const cryptomusOrder = record.paymentProvider === "cryptomus";
  const nickyOrder = record.paymentProvider === "nicky";
  const canDeleteOrder = !cryptomusOrder && (!nickyOrder || unpaid);
  const canTogglePayment =
    !trashed && (unpaid || (!cryptomusOrder && !nickyOrder) || Boolean(record.paidBy));
  const cryptomusInvoiceExpired = !record.cryptomusInvoiceExpiresAt
    ? new Date(record.updatedAt).valueOf() <= Date.now() - 12 * 60 * 60 * 1000
    : new Date(record.cryptomusInvoiceExpiresAt).valueOf() <= Date.now();
  const person = row.name || row.email || "Customer",
    extras = savedPackageAddOns(record.addOns);
  const effectiveCountry = record.country || row.accountCountry || null;
  const effectivePhone = record.phone || row.accountPhone || null;
  const recipientEmail = (row.billingEmail || row.email || "").trim();
  const trimmedDraft = paymentLinkDraft.trim();
  const hasAnyLink = Boolean(trimmedDraft || record.manualPaymentUrl);
  const id = `order-${record.id}`;
  useEffect(() => {
    if (selected) setOpen(true);
  }, [selected]);
  useEffect(() => {
    setPaymentLinkDraft(record.manualPaymentUrl ?? "");
  }, [record.manualPaymentUrl]);
  useEffect(() => {
    setConfirm(null);
  }, [record.status, record.deletedAt]);
  useEffect(() => {
    if (confirm) confirmButton.current?.focus();
    else returnButton.current?.focus();
  }, [confirm]);
  const ask = (
    intent: Intent,
    button: HTMLButtonElement,
    source: "row" | "details" = "details",
  ) => {
    returnIntent.current = intent;
    returnSource.current = source;
    returnButton.current = button;
    setConfirmSource(source);
    setConfirm(intent);
  };
  const confirmForm = confirm ? (
    <Form
      method="post"
      className="client-order-confirm"
      aria-label="Confirm order change"
    >
      <input type="hidden" name="intent" value={confirm} />
      <input type="hidden" name="subscriptionId" value={record.id} />
      <input
        type="hidden"
        name="expectedUpdatedAt"
        value={new Date(record.updatedAt).toISOString()}
      />
      <p>
        {confirm === "mark-paid"
          ? `Confirm that ${amount} has been received. This records payment; it does not charge a card.`
          : confirm === "mark-unpaid"
            ? "Set this order to unpaid? Paid access will be removed and coupon use released. This is blocked after project work starts."
            : confirm === "restore-purchase"
              ? "Restore this order from trash? It will return to active orders and reappear in the client's portal as unpaid."
              : confirm === "permanently-delete-purchase"
                ? "Permanently delete this order from the database? This cannot be undone."
                : nickyOrder && unpaid
                  ? "Delete this order from the client's portal and move it to Trash? This also cancels the outstanding Nicky payment request. You can restore or permanently delete it from Trash later. Blocked after project work starts."
                  : "Delete this order from the client's portal and move it to Trash? Paid access and coupon use will be removed. You can restore or permanently delete it from Trash later. Blocked after project work starts."}
      </p>
      <div>
        <button
          ref={confirmButton}
          disabled={busy}
          type="submit"
          className={`clients-button ${confirm === "delete-purchase" || confirm === "permanently-delete-purchase" ? "clients-button--danger" : "clients-button--primary"}`}
        >
          {busy
            ? "Saving…"
            : confirm === "mark-paid"
              ? "Confirm payment received"
              : confirm === "mark-unpaid"
                ? "Confirm unpaid"
                : confirm === "restore-purchase"
                  ? "Restore order"
                  : confirm === "permanently-delete-purchase"
                    ? "Delete permanently"
                    : "Move to trash"}
        </button>
        <button
          type="button"
          className="clients-button"
          disabled={busy}
          onClick={() => setConfirm(null)}
        >
          Cancel
        </button>
      </div>
    </Form>
  ) : null;
  return (
    <li className={`client-order ${open ? "is-open" : ""}`}>
      <div className="client-order-head">
        <button
          className="client-order-summary"
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-label={`Order details for ${person}'s ${record.planName}`}
          onClick={() => {
            setOpen(!open);
            setConfirm(null);
          }}
        >
          <span className="client-order-name">
            <strong>{record.planName}</strong>
            <span>
              {showClient ? `${person} · ` : ""}
              {record.purchaseType === "monthly"
                ? "Monthly package"
                : "Single video edit"}{" "}
              ·{" "}
              <time dateTime={new Date(record.createdAt).toISOString()}>
                {orderDateTime(record.createdAt)}
              </time>
              {" · "}
              <time
                className="client-order-age"
                dateTime={new Date(record.createdAt).toISOString()}
              >
                {relativeAge(record.createdAt, now)}
              </time>
            </span>
          </span>
          <strong className="client-order-amount">{amount}</strong>
          <span
            className={`clients-badge ${trashed ? "clients-badge--red" : unpaid ? "clients-badge--amber" : "clients-badge--green"}`}
          >
            {trashed ? "In trash" : unpaid ? "Unpaid" : "Paid"}
          </span>
          <ChevronDown
            size={16}
            className={open ? "is-rotated" : ""}
            aria-hidden="true"
          />
        </button>
        {!trashed && !unpaid ? (
          <Form method="post" className="client-order-quick-form">
            <input type="hidden" name="subscriptionId" value={record.id} />
            <input
              type="hidden"
              name="expectedUpdatedAt"
              value={new Date(record.updatedAt).toISOString()}
            />
            <button
              type="submit"
              name="intent"
              value="send-payment-confirmation-email"
              className="clients-button client-order-quick-toggle is-send-confirmation"
              disabled={busy || !recipientEmail}
              title={
                recipientEmail
                  ? `Send payment received confirmation email to ${recipientEmail}`
                  : "Customer has no email address on file"
              }
              aria-label={`Send payment received confirmation email to ${person}`}
              data-order-quick-action="send-payment-confirmation-email"
            >
              <Mail size={13} aria-hidden="true" />
              {sendingConfirmation ? "Sending…" : "Email confirmation"}
            </button>
          </Form>
        ) : null}
        {canTogglePayment ? (
          <button
            type="button"
            className={`clients-button client-order-quick-toggle ${unpaid ? "is-mark-paid" : "is-mark-unpaid"}`}
            disabled={busy}
            aria-label={`${unpaid ? "Set as paid" : "Set as unpaid"} for ${person}'s ${record.planName}`}
            data-order-quick-action={unpaid ? "mark-paid" : "mark-unpaid"}
            onClick={(event) =>
              ask(
                unpaid ? "mark-paid" : "mark-unpaid",
                event.currentTarget,
                "row",
              )
            }
          >
            {unpaid ? "Set as paid" : "Set as unpaid"}
          </button>
        ) : null}
      </div>
      {confirmForm && confirmSource === "row" ? (
        <div className="client-order-row-confirm">{confirmForm}</div>
      ) : null}
      {open ? (
        <div className="client-order-details" id={id}>
          <dl className="client-order-facts">
            <div>
              <dt>Full name</dt>
              <dd className={row.name ? undefined : "is-empty"}>
                {row.name || "Not provided"}
              </dd>
            </div>
            <div>
              <dt>Account email</dt>
              <dd>{row.email}</dd>
            </div>
            <div>
              <dt>Billing email</dt>
              <dd className={row.billingEmail ? undefined : "is-empty"}>
                {row.billingEmail || "Not provided"}
              </dd>
            </div>
            <div>
              <dt>Country</dt>
              <dd className={effectiveCountry ? undefined : "is-empty"}>
                {effectiveCountry ? countryName(effectiveCountry) : "Not provided"}
              </dd>
            </div>
            <div>
              <dt>Phone number</dt>
              <dd className={effectivePhone ? undefined : "is-empty"}>
                {effectivePhone || "Not provided"}
              </dd>
            </div>
            <div>
              <dt>ZIP / Postal code</dt>
              <dd className={row.zipCode ? undefined : "is-empty"}>
                {row.zipCode || "Not provided"}
              </dd>
            </div>
            <div className="client-order-fact--wide">
              <dt>Address</dt>
              <dd className={row.address ? undefined : "is-empty"}>
                {row.address || "Not provided"}
              </dd>
            </div>
            <div>
              <dt>{trashed ? "Deleted to trash" : "Payment recorded"}</dt>
              <dd>
                {trashed
                  ? orderDateTime(record.deletedAt)
                  : record.paidAt
                    ? date(record.paidAt)
                    : "Awaiting confirmation"}
              </dd>
              {trashed ? (
                <dd className="client-order-secondary">
                  Hidden from the client&apos;s portal. Restore or delete permanently below.
                </dd>
              ) : null}
              {!trashed && record.paidAt ? (
                <dd className="client-order-secondary">{(cryptomusOrder || nickyOrder) && !record.paidBy ? (nickyOrder ? "Nicky" : "Cryptomus") : "Manual confirmation"}</dd>
              ) : null}
              {!trashed && unpaid && cryptomusOrder ? (
                <dd className="client-order-secondary">
                  {record.cryptomusInvoiceExpiresAt
                    ? `Cryptomus invoice expires ${date(record.cryptomusInvoiceExpiresAt)}`
                    : "Cryptomus payment setup pending"}
                </dd>
              ) : null}
              {!trashed && unpaid && nickyOrder ? (
                <dd className="client-order-secondary">{record.nickyPaymentRequestId ? "Nicky payment request · awaiting confirmation" : "Nicky payment request setup pending"}</dd>
              ) : null}
              {!trashed && unpaid && !cryptomusOrder && !nickyOrder ? (
                <dd className="client-order-secondary">
                  {record.manualPaymentUrl
                    ? record.manualPaymentEmailSentAt
                      ? `Invoice emailed ${orderDateTime(record.manualPaymentEmailSentAt)}`
                      : "Payment link saved · Email not sent yet"
                    : "Manual card link not generated yet"}
                </dd>
              ) : null}
            </div>
            {record.couponCode ? (
              <div>
                <dt>Coupon</dt>
                <dd>{record.couponCode}</dd>
              </div>
            ) : null}
          </dl>
          {extras.length ? (
            <ul className="client-order-extras" aria-label="Purchased add-ons">
              {extras.map((extra) => (
                <li key={extra.id}>
                  {extra.label}{" "}
                  <span>
                    {clientMoney(extra.amountCents, record.currency)} one time
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {record.purchaseType === "monthly" ? (
            <p className="clients-help">
              {extras.length
                ? "This total includes the first month and the listed one-time extras."
                : "Monthly package amount. Renewals are confirmed separately."}
            </p>
          ) : null}
          {!trashed && unpaid && nickyOrder ? (
            <div className="client-order-payment-link" aria-label={`Nicky payment request for ${person}`}>
              <div className="client-order-payment-link__head">
                <span><Link2 size={14} aria-hidden="true" /> Nicky payment request</span>
                {isNickyPaymentUrl(record.nickyPaymentUrl) ? <a href={record.nickyPaymentUrl} target="_blank" rel="noopener noreferrer" className="client-order-payment-link__open">Open saved link <ExternalLink size={12} aria-hidden="true" /></a> : null}
              </div>
              <p className="clients-help">{record.nickyPaymentRequestId ? "Nicky checks payment status automatically. You can also sync status now or cancel from the client portal." : "Nicky is preparing the payment request."}</p>
              {record.nickyPaymentRequestId ? (
                <Form method="post" className="mt-2">
                  <input type="hidden" name="intent" value="reconcile-nicky-payment" />
                  <input type="hidden" name="subscriptionId" value={record.id} />
                  <input type="hidden" name="expectedUpdatedAt" value={new Date(record.updatedAt).toISOString()} />
                  <button type="submit" className="clients-button" disabled={busy}>
                    Sync Nicky status
                  </button>
                </Form>
              ) : null}
            </div>
          ) : null}
          {!trashed && unpaid && !cryptomusOrder && !nickyOrder ? (
            <Form
              method="post"
              className="client-order-payment-link"
              aria-label={`Manual payment link and invoice email for ${person}`}
            >
              <input type="hidden" name="subscriptionId" value={record.id} />
              <input
                type="hidden"
                name="expectedUpdatedAt"
                value={new Date(record.updatedAt).toISOString()}
              />
              <div className="client-order-payment-link__head">
                <label htmlFor={`payment-link-${record.id}`}>
                  <Link2 size={14} aria-hidden="true" />
                  Manual payment link
                </label>
                {record.manualPaymentUrl ? (
                  <a
                    href={record.manualPaymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="client-order-payment-link__open"
                  >
                    Open saved link <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
              <div className="client-order-payment-link__controls">
                <input
                  id={`payment-link-${record.id}`}
                  name="paymentUrl"
                  type="url"
                  maxLength={2048}
                  value={paymentLinkDraft}
                  onChange={(event) =>
                    setPaymentLinkDraft(event.currentTarget.value)
                  }
                  placeholder="https://checkout.stripe.com/..."
                  disabled={busy}
                />
                <button
                  type="submit"
                  name="intent"
                  value="save-payment-link"
                  className="clients-button"
                  disabled={busy || !trimmedDraft}
                >
                  {busy ? "Saving…" : record.manualPaymentUrl ? "Update link" : "Save link"}
                </button>
                {record.manualPaymentUrl ? (
                  <button
                    type="submit"
                    name="intent"
                    value="clear-payment-link"
                    className="clients-button clients-button--quiet-danger"
                    disabled={busy}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              {hasAnyLink ? (
                <div className="client-order-payment-link__email">
                  <p>
                    Send an email notification with the EdiCut invoice &amp; payment link to{" "}
                    <strong>{recipientEmail || "customer email"}</strong>
                    {record.manualPaymentEmailSentAt
                      ? ` (last sent ${orderDateTime(record.manualPaymentEmailSentAt)})`
                      : ""}
                    .
                  </p>
                  <button
                    type="submit"
                    name="intent"
                    value="send-payment-link-email"
                    className="clients-button clients-button--primary"
                    disabled={busy || !recipientEmail}
                  >
                    <Mail size={14} aria-hidden="true" />
                    {busy
                      ? "Sending…"
                      : record.manualPaymentEmailSentAt
                        ? "Resend invoice & link email"
                        : "Send invoice & link email"}
                  </button>
                </div>
              ) : (
                <p className="clients-help">
                  Paste your payment gateway link above to save it on this order and unlock email invoice delivery.
                </p>
              )}
            </Form>
          ) : null}
          {!trashed && !unpaid ? (
            <Form
              method="post"
              className="client-order-payment-link client-order-confirmation-email"
              aria-label={`Payment received confirmation email for ${person}`}
            >
              <input type="hidden" name="subscriptionId" value={record.id} />
              <input
                type="hidden"
                name="expectedUpdatedAt"
                value={new Date(record.updatedAt).toISOString()}
              />
              <div className="client-order-payment-link__head">
                <span className="client-order-confirmation-email__title">
                  <Mail size={14} aria-hidden="true" />
                  Payment received confirmation email
                </span>
              </div>
              <div className="client-order-payment-link__email client-order-confirmation-email__body">
                <p>
                  Send a payment received confirmation email to{" "}
                  <strong>{recipientEmail || "customer email"}</strong>.
                </p>
                <button
                  type="submit"
                  name="intent"
                  value="send-payment-confirmation-email"
                  className="clients-button clients-button--primary"
                  disabled={busy || !recipientEmail}
                  data-order-action="send-payment-confirmation-email"
                >
                  <Mail size={14} aria-hidden="true" />
                  {sendingConfirmation
                    ? "Sending…"
                    : "Send payment confirmation email"}
                </button>
              </div>
            </Form>
          ) : null}
          {confirmForm && confirmSource === "details" ? (
            confirmForm
          ) : (
            <div
              className="client-order-actions"
              ref={(element) => {
                if (
                  element &&
                  returnIntent.current &&
                  returnSource.current === "details"
                )
                  returnButton.current =
                    element.querySelector<HTMLButtonElement>(
                      `[data-order-action="${returnIntent.current}"]`,
                    );
              }}
            >
              <Link
                to={
                  showClient && row.isClient
                    ? `${clientsPath}?client=${record.ownerId}&section=orders${trashed ? "&status=trash" : ""}&event=${record.id}#client-detail`
                    : adminPath(`/users/${record.ownerId}`)
                }
              >
                <ArrowUpRight size={14} aria-hidden="true" />
                {showClient && row.isClient ? "Open client" : "Open account"}
              </Link>
              <div>
                {trashed ? <>
                {nickyOrder ? <span className="client-order-secondary">The canceled Nicky request stays closed. The client can start a new order.</span> : <button
                  type="button"
                  className="clients-button"
                  disabled={busy}
                  data-order-action="restore-purchase"
                  onClick={(event) =>
                    ask("restore-purchase", event.currentTarget)
                  }
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Restore
                </button>}
                <button
                  type="button"
                  className="clients-button clients-button--quiet-danger"
                  disabled={busy}
                  data-order-action="permanently-delete-purchase"
                  onClick={(event) =>
                    ask("permanently-delete-purchase", event.currentTarget)
                  }
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Delete permanently
                </button>
                </> : <>
                {canTogglePayment ? (
                  <button
                    type="button"
                    className="clients-button"
                    disabled={busy}
                    data-order-action={unpaid ? "mark-paid" : "mark-unpaid"}
                    onClick={(event) =>
                      ask(
                        unpaid ? "mark-paid" : "mark-unpaid",
                        event.currentTarget,
                      )
                    }
                  >
                    {unpaid ? "Record payment" : "Set unpaid"}
                  </button>
                ) : null}
                {canDeleteOrder ? (
                  <button
                    type="button"
                    className="clients-button clients-button--quiet-danger"
                    disabled={busy}
                    data-order-action="delete-purchase"
                    onClick={(event) =>
                      ask("delete-purchase", event.currentTarget)
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete
                  </button>
                ) : unpaid && cryptomusInvoiceExpired ? (
                  <button
                    type="button"
                    className="clients-button clients-button--quiet-danger"
                    disabled={busy}
                    data-order-action="delete-purchase"
                    onClick={(event) => ask("delete-purchase", event.currentTarget)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Move expired invoice to trash
                  </button>
                ) : unpaid ? (
                  <span className="client-order-secondary">
                    Waiting for Cryptomus payment
                  </span>
                ) : !record.paidBy ? (
                  <span className="client-order-secondary">
                    {nickyOrder ? "Nicky payment recorded" : "Cryptomus payment recorded"}
                  </span>
                ) : null}
                </>}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function AdminOrdersWorkspace({
  data,
  totals,
  now,
}: {
  data: AdminOrdersData;
  totals?: { currency: string; amountCents: number }[];
  now: string;
}) {
  const [params] = useSearchParams();
  const base = adminPath(data.ownerId ? "/clients" : "/orders");
  const href = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch))
      value === null ? next.delete(key) : next.set(key, value);
    return `${base}?${next}${data.ownerId ? "#client-detail" : ""}`;
  };
  const count =
    data.status === "paid"
      ? data.summary.paid
      : data.status === "unpaid"
        ? data.summary.unpaid
        : data.status === "trash"
          ? (data.summary.trashed ?? 0)
          : data.summary.total;
  const pages = Math.max(1, Math.ceil(count / 25));
  return (
    <section
      className="client-orders-workspace"
      aria-label={
        data.ownerId ? "Client orders and payments" : "All orders and payments"
      }
    >
      <div className="client-orders-toolbar">
        <nav className="client-order-filters" aria-label="Order payment status">
          {(
            [
              { id: "all", label: "All orders", count: data.summary.total },
              { id: "unpaid", label: "Unpaid", count: data.summary.unpaid },
              { id: "paid", label: "Paid", count: data.summary.paid },
              { id: "trash", label: "Trash", count: data.summary.trashed ?? 0 },
            ] as const
          ).map((tab) => (
            <Link
              key={tab.id}
              to={href({
                status: tab.id,
                page: null,
                orderPage: null,
                event: null,
              })}
              aria-current={data.status === tab.id ? "page" : undefined}
            >
              {tab.label}
              <span>{tab.count}</span>
            </Link>
          ))}
        </nav>
        {data.ownerId ? (
          <Link className="clients-button" to={adminPath("/orders")}>
            All clients' orders <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        ) : (
          <a
            className="clients-button"
            href={adminPath("/subscriptions/export")}
            download="orders.csv"
          >
            <Download size={14} aria-hidden="true" />
            Export all
          </a>
        )}
      </div>
      {totals?.length ? (
        <p className="clients-help client-orders-total">
          Paid package total{" "}
          <strong>
            {totals
              .map((total) => clientMoney(total.amountCents, total.currency))
              .join(" + ")}
          </strong>
        </p>
      ) : null}
      {data.eventId ? (
        <p className="clients-help">
          Showing the selected order.{" "}
          <Link to={href({ event: null, page: null, orderPage: null })}>
            Show all orders
          </Link>
        </p>
      ) : null}
      <ul className="client-order-list" aria-label="Order ledger">
        {data.records.map((row) => (
          <Order
            key={row.subscription.id}
            row={row}
            selected={data.eventId === row.subscription.id}
            showClient={!data.ownerId}
            now={now}
          />
        ))}
      </ul>
      {!data.records.length ? (
        <div className="clients-empty">
          <Check size={24} aria-hidden="true" />
          <h3>
            {data.eventId
              ? "Order unavailable"
              : data.status === "unpaid"
                ? "No unpaid orders"
                : data.status === "trash"
                  ? "Trash is empty"
                  : "No orders here yet"}
          </h3>
          <p>
            {data.eventId
              ? "This order may have been moved to trash, permanently deleted, or belongs to another client."
              : data.status === "unpaid"
                ? "There are no orders waiting for payment confirmation."
                : data.status === "trash"
                  ? "Deleted orders stay here so you can restore or permanently delete them."
                  : "Saved package selections will appear here."}
          </p>
        </div>
      ) : null}
      {!data.eventId && pages > 1 ? (
        <nav className="clients-pagination" aria-label="Order pages">
          <span>
            Page {data.page} of {pages}
          </span>
          <div>
            {data.page > 1 ? (
              <Link
                className="clients-button"
                to={href({
                  [data.ownerId ? "orderPage" : "page"]: String(data.page - 1),
                })}
              >
                Previous
              </Link>
            ) : null}
            {data.hasNext ? (
              <Link
                className="clients-button"
                to={href({
                  [data.ownerId ? "orderPage" : "page"]: String(data.page + 1),
                })}
              >
                Next
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </section>
  );
}
