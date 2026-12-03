import type { LoaderFunctionArgs } from "react-router";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { buildLlmsFullTxt } from "../lib/llms-txt.server";
import { getGeoSettings } from "../lib/geo-settings.server";
import { configuredPublicEditingPackages, getPricingPackages } from "../lib/pricing.server";
import { getCanonicalSiteOrigin } from "../lib/seo";
import { resolveWebEnv } from "../lib/context.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context ?? {});
  const [packages, geoSettings] = await Promise.all([
    getPricingPackages(db, context).then(configuredPublicEditingPackages),
    getGeoSettings(db, context).catch(() => undefined),
  ]);
  const origin = getCanonicalSiteOrigin(resolveWebEnv(context).APP_URL);
  const body = buildLlmsFullTxt(packages, origin, geoSettings?.entity);

  return new Response(body, {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Content-Type": "text/markdown; charset=utf-8",
    },
  });
}
