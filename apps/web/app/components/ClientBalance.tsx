import { Link } from "react-router";
import type { ClientPurchase, ClientSubscriptionSummary } from "../lib/client-workspace.server";

const balanceFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const expiryFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const packageStatusLabels = { used: "Used", expired: "Expired", active: "Active" } as const;

function formatMoney(cents: number, currency: string) {
  const code = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : "USD";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(cents / 100);
}

function resolvePaymentUrl(order: ClientSubscriptionSummary) {
  return order.paymentUrl ?? (order.paymentProvider !== "cryptomus" ? order.manualPaymentUrl : null);
}

export function ClientBalance({ purchases }: { purchases: ClientPurchase[] }) {
  const active = purchases.filter(purchase => purchase.active && purchase.granted > 0);
  const monthly = active.filter(purchase => purchase.type === "monthly");
  const hours = monthly.reduce((sum, purchase) => sum + purchase.remaining, 0) / 60;
  const videos = active.filter(purchase => purchase.type === "single").reduce((sum, purchase) => sum + purchase.remaining, 0);
  const hasBalance = hours > 0 || videos > 0;

  return (
    <section className="client-dashboard__panel client-dashboard__billing" aria-labelledby="client-billing-title">
      <header className="client-dashboard__panel-header">
        <h2 id="client-billing-title">Billing &amp; credits</h2>
        <Link to="/dashboard/subscriptions" className="client-dashboard__link">
          Subscriptions
          <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
        </Link>
      </header>
      <dl className="client-dashboard__credits" aria-label="Available credits">
        <div><dt>Editing hours</dt><dd>{balanceFormat.format(hours)}</dd></div>
        <div><dt>Video credits</dt><dd>{balanceFormat.format(videos)}</dd></div>
      </dl>
      {hasBalance ? (
        <p className="client-dashboard__credit-note">One-time projects use one video credit. Monthly projects reserve editing hours.</p>
      ) : (
        <Link to="/pricing" className="client-dashboard__link client-dashboard__packages-link">Explore packages</Link>
      )}

      {monthly.length ? (
        <div className="client-dashboard__billing-section">
          <h3>Monthly editing plans</h3>
          <ul className="client-dashboard__plans">
            {monthly.map(plan => (
              <li key={plan.id}>
                <div className="client-dashboard__plan-title">
                  <strong>{plan.name}</strong>
                  <span>{balanceFormat.format(plan.remaining / 60)} / {balanceFormat.format(plan.granted / 60)} hours left</span>
                </div>
                <progress
                  max={plan.granted}
                  value={plan.remaining}
                  aria-label={`${plan.name}, remaining editing hours`}
                  aria-valuetext={`${balanceFormat.format(plan.remaining / 60)} of ${balanceFormat.format(plan.granted / 60)} hours left`}
                />
                {plan.expiresAt ? <p>Period ends {expiryFormat.format(new Date(plan.expiresAt))}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function ClientRecentOrders({ subscriptions }: { subscriptions: ClientSubscriptionSummary[] }) {
  return (
    <section className="client-dashboard__panel" aria-labelledby="recent-orders-title">
      <header className="client-dashboard__panel-header">
        <h2 id="recent-orders-title">Recent orders</h2>
      </header>
      {subscriptions.length ? (
        <ul className="client-dashboard__orders">
          {subscriptions.slice(0, 3).map(order => {
            const isPaid = order.status === "paid";
            const paymentLink = isPaid ? null : resolvePaymentUrl(order);
            return (
              <li key={order.id}>
                <span className="client-dashboard__order-copy">
                  <strong>{order.planName}</strong>
                  <span>{formatMoney(order.amountCents, order.currency)}</span>
                </span>
                <span className="client-dashboard__order-statuses">
                  <span className="client-dashboard__status" data-status={order.status}>{isPaid ? "Paid" : "Unpaid"}</span>
                  {order.packageStatus ? (
                    <span className="client-dashboard__status" data-status={order.packageStatus}>{packageStatusLabels[order.packageStatus]}</span>
                  ) : null}
                </span>
                {isPaid ? null : paymentLink ? (
                  <a className="client-dashboard__link" href={paymentLink} target="_blank" rel="noopener noreferrer" aria-label={`Pay for ${order.planName} (opens in a new tab)`}>Pay</a>
                ) : (
                  <Link className="client-dashboard__link" to={`/checkout/${order.packageSlug}?step=payment&subscription=${order.id}`} aria-label={`Pay for ${order.planName}`}>Pay</Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="client-dashboard__credit-note">No package orders yet.</p>}
    </section>
  );
}
