import { Link } from "react-router";
import type { ClientPurchase, ClientSubscriptionSummary } from "../lib/client-workspace.server";

function formatMoney(cents: number, currency: string) {
  const code = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : "USD";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(cents / 100);
}

export function ClientBalance({
  purchases,
  subscriptions = [],
  hasProfile,
  canStartProjects,
}: {
  purchases: ClientPurchase[];
  subscriptions?: ClientSubscriptionSummary[];
  hasProfile: boolean;
  canStartProjects: boolean;
}) {
  const active = purchases.filter(p => p.active && p.granted > 0);
  const monthly = active.filter(p => p.type === "monthly");
  const hours = monthly.reduce((sum, p) => sum + p.remaining, 0) / 60;
  const videos = active.filter(p => p.type === "single").reduce((sum, p) => sum + p.remaining, 0);
  const hasBalance = hours > 0 || videos > 0;
  const paidSubs = subscriptions.filter(s => s.status === "paid");
  const unpaidSubs = subscriptions.filter(s => s.status === "unpaid");
  const recentSubs = subscriptions.slice(0, 3);
  const resolvePaymentUrl = (item: ClientSubscriptionSummary) =>
    item.status === "unpaid"
      ? (item.paymentUrl ?? (item.paymentProvider !== "cryptomus" ? (item.manualPaymentUrl ?? null) : null))
      : null;
  const hasGeneratedPaymentLink = unpaidSubs.some(s => Boolean(resolvePaymentUrl(s)));
  const statusPill = monthly.length
    ? { label: "Active · Paid", tone: "bg-emerald-100 text-emerald-900" }
    : paidSubs.length
      ? { label: "Paid", tone: "bg-emerald-100 text-emerald-900" }
      : hasGeneratedPaymentLink
        ? { label: "Payment verification pending", tone: "bg-amber-100 text-amber-900" }
        : unpaidSubs.length
          ? { label: "Unpaid", tone: "bg-amber-100 text-amber-900" }
          : { label: "No subscription", tone: "bg-slate-200/80 text-slate-700" };
  const subscriptionHeadline = monthly.length
    ? monthly.map(p => p.name).join(" + ")
    : paidSubs.length
      ? paidSubs[0].planName
      : unpaidSubs.length
        ? unpaidSubs[0].planName
        : "No active monthly plan";

  return <div className="mb-7 space-y-5">
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="neo-workspace__panel min-w-0 rounded-3xl p-6" aria-labelledby="subscription-title">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="neo-workspace__eyebrow">Your subscription</p>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPill.tone}`}>{statusPill.label}</span>
            </div>
            <h3 id="subscription-title" className="mt-3 text-xl font-bold">{subscriptionHeadline}</h3>
          </div>
          <span className="neo-icon-badge inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><span className="material-symbols-outlined" aria-hidden="true">calendar_month</span></span>
        </div>
        {recentSubs.length ? (
          <ul className="mt-4 space-y-2 border-t border-slate-200/80 pt-3" aria-label="Subscription status list">
            {recentSubs.map((item) => {
              const isPaid = item.status === "paid";
              const paymentLink = resolvePaymentUrl(item);
              const badge = isPaid
                ? { text: "Paid", cls: "bg-emerald-100 text-emerald-900" }
                : paymentLink
                  ? { text: "Payment verification pending", cls: "bg-amber-100 text-amber-900" }
                  : { text: "Unpaid", cls: "bg-amber-100 text-amber-900" };
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-semibold text-slate-800">
                    {item.planName} · {formatMoney(item.amountCents, item.currency)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 font-bold ${badge.cls}`}>{badge.text}</span>
                    {!isPaid ? (
                      paymentLink ? (
                        <a href={paymentLink} target="_blank" rel="noopener noreferrer" className="font-bold text-slate-900 underline">Pay</a>
                      ) : (
                        <Link to={`/checkout/${item.packageSlug}?step=payment&subscription=${item.id}`} className="font-bold text-slate-900 underline">Pay</Link>
                      )
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-600">{monthly.length ? "Your confirmed monthly editing capacity, with no automatic renewal or rollover." : "Choose a monthly plan for ongoing editing, or use a one-time video package."}</p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Link to="/dashboard/subscriptions" className="inline-flex min-h-11 items-center text-sm font-bold underline">View subscriptions →</Link>
          {subscriptions.length > 0 ? (
            <span className="text-xs font-semibold text-slate-600">
              {paidSubs.length} paid · {unpaidSubs.length} unpaid
            </span>
          ) : null}
        </div>
      </section>
      <section className="neo-workspace__panel rounded-3xl p-6" aria-labelledby="balance-title"><p className="neo-workspace__eyebrow">Credit balance</p><h3 id="balance-title" className="sr-only">Available editing balance</h3><div className="mt-4 grid grid-cols-2 gap-4"><div><p className="text-3xl font-black tracking-tight">{hours.toLocaleString("en-US", { maximumFractionDigits: 2 })}</p><p className="mt-1 text-xs font-bold text-slate-600">Editing hours</p></div><div className="border-l border-slate-200 pl-5"><p className="text-3xl font-black tracking-tight">{videos}</p><p className="mt-1 text-xs font-bold text-slate-600">Video credits</p></div></div><p className="mt-5 text-xs leading-5 text-slate-600">Confirmed paid packages only. Hours are reserved when a project is submitted; each one-time project uses one video credit.</p></section>
    </div>
    {canStartProjects ? <section className="neo-workspace__panel rounded-2xl p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-5"><div className="max-w-xl"><p className="neo-workspace__eyebrow">Your next step</p><h3 className="mt-2 text-lg font-bold">{hasBalance ? "Ready for your next video?" : "Ready to start a project?"}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{hasBalance ? (hasProfile ? "Your creator preferences are saved. Send the footage and brief to start an edit." : "Send your footage and brief to start an edit. Adding a creator profile is optional.") : "Start a project and submit your brief now before paying. Your project manager will be assigned after the payment is complete."}</p></div><div className="flex w-full flex-wrap items-center gap-3 sm:w-auto"><Link to="/dashboard/projects#new-project" className="neo-workspace__profile-submit inline-flex min-h-12 w-full shrink-0 items-center justify-center rounded-xl px-5 text-sm font-bold sm:w-auto">Start a project →</Link>{!hasBalance ? <Link to="/pricing" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white/75 px-4 text-sm font-bold text-slate-800 hover:bg-white">Explore packages →</Link> : null}</div></div></section> : null}
    {monthly.length ? <section aria-label="Monthly capacity periods" className="grid gap-4 sm:grid-cols-2">{monthly.map(p => <div key={p.id} className="neo-workspace__panel min-w-0 rounded-2xl p-5"><div className="flex flex-wrap justify-between gap-2 text-sm"><strong>{p.name}</strong><span>{p.remaining / 60} / {p.granted / 60} hours left</span></div><progress className="mt-4 h-2 w-full accent-slate-600" max={p.granted} value={p.used} aria-label={`${p.name}: ${p.used / 60} hours reserved of ${p.granted / 60}`} /><p className="mt-2 text-xs text-slate-600">{p.used / 60} hours reserved · Period ends {new Date(p.expiresAt!).toLocaleDateString("en-US", { timeZone: "UTC" })}</p></div>)}</section> : null}
  </div>;
}
