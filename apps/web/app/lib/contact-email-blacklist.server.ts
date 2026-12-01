import { eq } from "drizzle-orm";
import type { DatabaseClient } from "@edicut/db/client";
import { contactEmailBlacklist } from "@edicut/db/schema";
import { contactIntakeSchema } from "@edicut/shared/contracts/operations";

export function normalizeContactEmail(value: string) {
  const parsed = contactIntakeSchema.shape.email.safeParse(value);
  return parsed.success && parsed.data.length <= 254 ? parsed.data.toLowerCase() : null;
}

export async function isContactEmailBlacklisted(db: DatabaseClient, value: string) {
  const email = normalizeContactEmail(value);
  if (!email) return false;

  const [blocked] = await db.select({ email: contactEmailBlacklist.email })
    .from(contactEmailBlacklist)
    .where(eq(contactEmailBlacklist.email, email))
    .limit(1);
  return Boolean(blocked);
}

export async function addContactEmailToBlacklist(db: DatabaseClient, email: string) {
  const normalizedEmail = normalizeContactEmail(email);
  if (!normalizedEmail) return null;

  await db.insert(contactEmailBlacklist).values({ email: normalizedEmail }).onConflictDoNothing();
  return normalizedEmail;
}

export async function removeContactEmailFromBlacklist(db: DatabaseClient, email: string) {
  const normalizedEmail = normalizeContactEmail(email);
  if (!normalizedEmail) return null;

  await db.delete(contactEmailBlacklist).where(eq(contactEmailBlacklist.email, normalizedEmail));
  return normalizedEmail;
}
