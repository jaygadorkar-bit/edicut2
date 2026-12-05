import { useState } from "react";
import { Form, Link } from "react-router";
import { PackageCheck } from "lucide-react";
import { Select } from "./Select";
import type { ClientPurchase } from "../lib/client-workspace.server";
import { getCatalogPackage } from "../lib/subscriptions";

function packageLabel(purchase: ClientPurchase) {
  return purchase.type === "monthly"
    ? `${purchase.name} · ${purchase.remaining / 60} editing hours available`
    : `${purchase.name} · ${purchase.remaining} video credit available`;
}

export function formatAssignedPackageLabel(packageSlug?: string | null) {
  if (!packageSlug || packageSlug === "unassigned") return "Awaiting active package";
  return getCatalogPackage(packageSlug)?.name ?? packageSlug;
}

export function AdminProjectPackageAssignment({
  projectId,
  currentPackageSlug,
  assignedSubscriptionId,
  activePurchases,
  expectedUpdatedAt,
  disabled = false,
  onAssign,
}: {
  projectId: string;
  currentPackageSlug?: string | null;
  assignedSubscriptionId?: string;
  activePurchases: ClientPurchase[];
  expectedUpdatedAt?: string;
  disabled?: boolean;
  onAssign?: (form: FormData) => Promise<{ error?: string; success?: string }>;
}) {
  const defaultSubscriptionId =
    (assignedSubscriptionId && activePurchases.some((item) => item.id === assignedSubscriptionId)
      ? assignedSubscriptionId
      : activePurchases[0]?.id) ?? "";
  const [selectedId, setSelectedId] = useState(defaultSubscriptionId);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; success?: string } | null>(null);
  const effectiveSelected = activePurchases.some((item) => item.id === selectedId)
    ? selectedId
    : defaultSubscriptionId;
  const isUnassigned = !currentPackageSlug || currentPackageSlug === "unassigned";

  const formContent = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-black text-[#17202a]">
          <PackageCheck size={15} className="text-[#5141a9]" aria-hidden="true" />
          Assign active package
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            isUnassigned ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {formatAssignedPackageLabel(currentPackageSlug)}
        </span>
      </div>

      {activePurchases.length ? (
        <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
          <input type="hidden" name="intent" value={onAssign ? "assign-package" : "workspace-project-assign-package"} />
          <input type="hidden" name="projectId" value={projectId} />
          {expectedUpdatedAt ? (
            <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
          ) : null}
          <label className="grid min-w-0 flex-1 basis-56 gap-1.5 text-xs font-bold text-[#536779]">
            Active client packages
            <Select
              name="subscriptionId"
              value={effectiveSelected}
              disabled={disabled || busy}
              onChange={(event) => setSelectedId(event.currentTarget.value)}
              className="neo-workspace__profile-input h-11 min-w-0 rounded-xl px-3 text-xs font-bold"
            >
              {activePurchases.map((purchase) => (
                <option key={purchase.id} value={purchase.id}>
                  {packageLabel(purchase)}
                </option>
              ))}
            </Select>
          </label>
          <button
            type="submit"
            disabled={disabled || busy || !effectiveSelected}
            className="neo-workspace__secondary-action inline-flex h-11 shrink-0 items-center rounded-xl px-4 text-xs font-black disabled:opacity-60"
          >
            {busy ? "Assigning…" : "Assign package"}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-xs leading-5 text-[#687583]">
          {isUnassigned
            ? "No active paid packages for this client yet. Confirm payment in Orders to assign a package here."
            : "No additional active paid packages available for this client."}{" "}
          <Link to="/site/node-logmin/orders" className="font-bold text-[#5141a9] underline">
            Open orders
          </Link>
        </p>
      )}
      {feedback?.error ? (
        <p className="mt-2 text-xs font-bold text-red-700" role="alert">
          {feedback.error}
        </p>
      ) : null}
      {feedback?.success ? (
        <p className="mt-2 text-xs font-bold text-emerald-700" role="status">
          {feedback.success}
        </p>
      ) : null}
    </>
  );

  if (!onAssign) {
    return (
      <Form method="post" className="mt-3 rounded-xl border border-[#e3e7ee] bg-[#f8f8fb] p-3.5 sm:p-4">
        {formContent}
      </Form>
    );
  }

  return (
    <form
      className="mt-3 rounded-xl border border-[#e3e7ee] bg-[#f8f8fb] p-3.5 sm:p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!effectiveSelected || busy) return;
        setBusy(true);
        setFeedback(null);
        const form = new FormData();
        form.set("intent", "assign-package");
        form.set("projectId", projectId);
        form.set("subscriptionId", effectiveSelected);
        if (expectedUpdatedAt) form.set("expectedUpdatedAt", expectedUpdatedAt);
        try {
          const result = await onAssign(form);
          setFeedback(result);
        } catch (error) {
          setFeedback({ error: error instanceof Error ? error.message : "Could not assign package." });
        } finally {
          setBusy(false);
        }
      }}
    >
      {formContent}
    </form>
  );
}
