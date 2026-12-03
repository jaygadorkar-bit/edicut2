import type { LoaderFunctionArgs } from "react-router";
import { getDbFromContext } from "../lib/db.server";
import { getSiteSettingsSnapshot } from "../lib/site-settings.server";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { resolveWebEnv } from "../lib/context.server";
import { isProductionSiteUrl } from "../lib/seo";
import { buildRobotsTxtWithGeo } from "../lib/geo";
import { getGeoSettings } from "../lib/geo-settings.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context ?? {});
  const [{ searchCrawlingEnabled, maintenanceModeEnabled }, geoSettings] = await Promise.all([
    getSiteSettingsSnapshot(db, context),
    getGeoSettings(db, context).catch(() => undefined),
  ]);
  const appUrl = resolveWebEnv(context).APP_URL;
  const disallowCrawling = !searchCrawlingEnabled || maintenanceModeEnabled || !isProductionSiteUrl(appUrl);
  const body = buildRobotsTxtWithGeo({
    crawlingEnabled: searchCrawlingEnabled,
    maintenanceModeEnabled,
    appUrl,
    geoSettings,
  });

  return new Response(body, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": disallowCrawling ? "noindex, nofollow, noarchive" : "index, follow",
    },
  });
}
