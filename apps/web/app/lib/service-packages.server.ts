import { getSupabaseClient, type SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { getDbFromContext } from "./db.server";
import { configuredPublicEditingPackages, getPricingPackages } from "./pricing.server";
import type { EditingPackage } from "./subscriptions";

export async function loadServicePackages(context: SupabaseRuntimeContext): Promise<EditingPackage[]> {
  try {
    const db = getSupabaseClient(context) ? null : getDbFromContext(context);
    return configuredPublicEditingPackages(await getPricingPackages(db, context));
  } catch {
    console.error("Unable to load current pricing for the services page.");
    return [];
  }
}
