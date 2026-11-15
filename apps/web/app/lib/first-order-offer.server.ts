import type { DatabaseClient } from "@edicut/db/client";
import { customerSubscriptions } from "@edicut/db/schema";
import { and, eq } from "drizzle-orm";
import type { LoaderFunctionArgs } from "react-router";
import { getDbFromContext } from "./db.server";
import { getSession } from "./session.server";

export async function hasPaidPackagePurchase(db: DatabaseClient, userId: string) {
  const [purchase] = await db.select({ id: customerSubscriptions.id })
    .from(customerSubscriptions)
    .where(and(
      eq(customerSubscriptions.ownerId, userId),
      eq(customerSubscriptions.status, "paid"),
    ))
    .limit(1);

  return Boolean(purchase);
}

/**
 * Suppress the offer for signed-in customers with an existing paid order.
 * If identity or purchase state cannot be verified, fail closed and hide it.
 */
export async function shouldSuppressFirstOrderOffer(
  request: Request,
  context: LoaderFunctionArgs["context"],
) {
  try {
    const session = await getSession(request.headers.get("Cookie"), context);
    const userId = session.get("userId");
    if (typeof userId !== "string" || !userId) return false;

    return await hasPaidPackagePurchase(getDbFromContext(context), userId);
  } catch {
    return true;
  }
}
