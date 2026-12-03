import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { MarketingTimePanel } from "../components/admin/MarketingTimePanel";
import { getDbFromContext } from "../lib/db.server";
import { requireAdminUser } from "../lib/session.server";

export const meta: MetaFunction = () => [
  { title: "Marketing Time | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() {
  return {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const admin = await requireAdminUser(request, getDbFromContext(context), context);
  return { account: { name: admin.name || admin.email, detail: admin.email }, initialNow: Date.now() };
}

export default function AdminMarketingTime() {
  const { account, initialNow } = useLoaderData<typeof loader>();
  return (
    <AdminPanelShell title="Marketing Time" activeTab="marketing-time" account={account}>
      <MarketingTimePanel initialNow={initialNow} />
    </AdminPanelShell>
  );
}
