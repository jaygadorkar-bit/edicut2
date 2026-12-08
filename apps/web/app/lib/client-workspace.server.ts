import { and, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { creatorProfiles, customerSubscriptions, projectIntakes, purchaseEntitlements, users, workspaceProjectFiles, workspaceProjects } from "@edicut/db/schema";
import type { DatabaseClient } from "@edicut/db/client";
import { getCatalogPackage, getCheckoutTotal, getFinishedLengthLimitSeconds, getProjectFulfillmentPackage, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "./subscriptions";
import { isActiveCryptomusInvoice } from "./cryptomus";
import { getUnpaidSubscriptionForPackage, isMissingCustomerSubscriptionSchema, saveUnpaidSubscription } from "./customer-subscriptions.server";
import { attachUploadedFilesToProject, recordProjectUploadAudit } from "./project-source-uploads.server";
import { isWorkspaceRecordId } from "./workspace";
import { hasReturnedRows } from "./db.server";
import { projectBriefNotes, type CreatorProfile, type ProjectBrief } from "./client-intake";

export type ClientPurchase = {
  id: string; name: string; slug: string; type: "monthly" | "single";
  granted: number; used: number; remaining: number; paidAt: string; expiresAt: string | null; active: boolean;
};
export type ClientSubscriptionSummary = {
  id: string;
  planName: string;
  packageSlug: string;
  purchaseType: "monthly" | "single";
  status: "paid" | "unpaid";
  packageStatus: "used" | "expired" | "active" | null;
  amountCents: number;
  currency: string;
  createdAt: string;
  paidAt: string | null;
  paymentProvider: string | null;
  manualPaymentUrl: string | null;
  paymentUrl?: string | null;
};
export function purchaseAllowance(slug: string, type: string) {
  const pack = getProjectFulfillmentPackage(slug);
  return pack?.packageType === type ? pack.packageType === "monthly" ? pack.editingHoursPerMonth * 60 : 1 : 0;
}
export function purchaseExpiry(paidAt: Date, type: string) {
  if (type !== "monthly") return null;
  // A calendar month, clamped to the last day of the following month.
  const end = new Date(paidAt);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(paidAt.getUTCDate(), lastDay));
  return end;
}
export const UNASSIGNED_PACKAGE_SLUG = "unassigned";

export function toClientPurchase(
  s: { id: string; planName: string; packageSlug: string; purchaseType: string; paidAt: Date },
  entitlement: { grantedUnits: number; usedUnits: number } | null | undefined,
  now = new Date(),
): ClientPurchase {
  const expiresAt = purchaseExpiry(s.paidAt, s.purchaseType);
  const granted = entitlement?.grantedUnits ?? purchaseAllowance(s.packageSlug, s.purchaseType);
  const used = entitlement?.usedUnits ?? 0;
  const active = s.paidAt <= now && (!expiresAt || expiresAt > now);
  return {
    id: s.id,
    name: s.planName,
    slug: s.packageSlug,
    type: s.purchaseType as "monthly" | "single",
    granted,
    used,
    remaining: active ? Math.max(0, granted - used) : 0,
    paidAt: s.paidAt.toISOString(),
    expiresAt: expiresAt?.toISOString() ?? null,
    active,
  };
}

function getPackageStatus(purchase: ClientPurchase | undefined, now: Date): ClientSubscriptionSummary["packageStatus"] {
  if (!purchase) return null;
  if (purchase.granted > 0 && purchase.used >= purchase.granted) return "used";
  if (purchase.expiresAt && Date.parse(purchase.expiresAt) <= now.getTime()) return "expired";
  return purchase.remaining > 0 ? "active" : null;
}

export async function loadActivePurchasesByOwners(
  db: DatabaseClient,
  ownerIds: string[],
  now = new Date(),
): Promise<Record<string, ClientPurchase[]>> {
  const validIds = [...new Set(ownerIds.filter(isWorkspaceRecordId))];
  if (!validIds.length) return {};
  try {
    const rows = await db.select({
      ownerId: customerSubscriptions.ownerId,
      id: customerSubscriptions.id,
      planName: customerSubscriptions.planName,
      packageSlug: customerSubscriptions.packageSlug,
      purchaseType: customerSubscriptions.purchaseType,
      paidAt: customerSubscriptions.paidAt,
      grantedUnits: purchaseEntitlements.grantedUnits,
      usedUnits: purchaseEntitlements.usedUnits,
    })
      .from(customerSubscriptions)
      .leftJoin(purchaseEntitlements, eq(customerSubscriptions.id, purchaseEntitlements.subscriptionId))
      .where(and(
        inArray(customerSubscriptions.ownerId, validIds),
        eq(customerSubscriptions.status, "paid"),
        isNull(customerSubscriptions.deletedAt),
      ))
      .orderBy(desc(customerSubscriptions.createdAt), desc(customerSubscriptions.id));
    const grouped: Record<string, ClientPurchase[]> = {};
    for (const row of rows) {
      if (!row.paidAt) continue;
      const purchase = toClientPurchase(
        { id: row.id, planName: row.planName, packageSlug: row.packageSlug, purchaseType: row.purchaseType, paidAt: row.paidAt },
        row.grantedUnits != null ? { grantedUnits: row.grantedUnits, usedUnits: row.usedUnits ?? 0 } : null,
        now,
      );
      if (!purchase.active || purchase.remaining <= 0) continue;
      (grouped[row.ownerId] ??= []).push(purchase);
    }
    return grouped;
  } catch (error) {
    if (isMissingClientWorkspaceSchema(error) || isMissingCustomerSubscriptionSchema(error)) return {};
    throw error;
  }
}

export async function loadAssignedSubscriptionsByProjects(
  db: DatabaseClient,
  projectIds: string[],
): Promise<Record<string, string>> {
  const validIds = [...new Set(projectIds.filter(isWorkspaceRecordId))];
  if (!validIds.length) return {};
  try {
    const rows = await db.select({
      projectId: projectIntakes.projectId,
      subscriptionId: projectIntakes.subscriptionId,
    }).from(projectIntakes).where(inArray(projectIntakes.projectId, validIds));
    return Object.fromEntries(rows.map((row) => [row.projectId, row.subscriptionId]));
  } catch (error) {
    if (isMissingClientWorkspaceSchema(error)) return {};
    throw error;
  }
}

export async function assignActivePackageToProject(
  db: DatabaseClient,
  input: { projectId: string; subscriptionId: string; expectedUpdatedAt?: string },
  now = new Date(),
): Promise<{ success?: string; error?: string; packageSlug?: string; subscriptionId?: string }> {
  const { projectId, subscriptionId, expectedUpdatedAt } = input;
  if (!isWorkspaceRecordId(projectId) || !isWorkspaceRecordId(subscriptionId)) {
    return { error: "Choose a valid project and active package." };
  }
  return await db.transaction(async (tx) => {
    const expectedClause = expectedUpdatedAt
      ? sql`AND date_trunc('milliseconds', updated_at) = ${expectedUpdatedAt}::timestamptz`
      : sql``;
    const projectResult = await tx.execute(sql`
      SELECT id, owner_id AS "ownerId", title, package_slug AS "packageSlug",
             estimated_amount_cents AS "estimatedAmountCents", final_amount_cents AS "finalAmountCents"
      FROM workspace_projects
      WHERE id = ${projectId}::uuid AND deleted_at IS NULL ${expectedClause}
      FOR UPDATE
    `);
    const projectRows = (Array.isArray(projectResult) ? projectResult : ((projectResult as { rows?: unknown[] }).rows ?? [])) as Array<{
      id: string;
      ownerId: string;
      title: string;
      packageSlug: string;
      estimatedAmountCents: number;
      finalAmountCents: number | null;
    }>;
    const project = projectRows[0];
    if (!project) {
      return { error: "This project changed or could not be found. Refresh and try again." };
    }

    const [existingIntake] = await tx.select({
      subscriptionId: projectIntakes.subscriptionId,
      reservedUnits: projectIntakes.reservedUnits,
    }).from(projectIntakes).where(eq(projectIntakes.projectId, projectId)).limit(1);

    if (existingIntake?.subscriptionId === subscriptionId) {
      return {
        success: "This active package is already assigned to the project.",
        packageSlug: project.packageSlug,
        subscriptionId,
      };
    }

    const [sub] = await tx.select({
      id: customerSubscriptions.id,
      ownerId: customerSubscriptions.ownerId,
      packageSlug: customerSubscriptions.packageSlug,
      planName: customerSubscriptions.planName,
      purchaseType: customerSubscriptions.purchaseType,
      status: customerSubscriptions.status,
      paidAt: customerSubscriptions.paidAt,
      amountCents: customerSubscriptions.amountCents,
    }).from(customerSubscriptions)
      .where(and(
        eq(customerSubscriptions.id, subscriptionId),
        eq(customerSubscriptions.ownerId, project.ownerId),
        eq(customerSubscriptions.status, "paid"),
        isNull(customerSubscriptions.deletedAt),
      ))
      .limit(1);

    if (!sub?.paidAt || sub.paidAt > now) {
      return { error: "Choose a paid package belonging to this client." };
    }
    const expiresAt = purchaseExpiry(sub.paidAt, sub.purchaseType);
    if (expiresAt && expiresAt <= now) {
      return { error: "That package has expired. Choose an active package." };
    }
    const pack = getProjectFulfillmentPackage(sub.packageSlug);
    if (!pack) {
      return { error: "That package cannot be assigned automatically." };
    }

    const granted = purchaseAllowance(sub.packageSlug, sub.purchaseType);
    await tx.execute(sql`
      INSERT INTO purchase_entitlements (subscription_id, granted_units)
      VALUES (${sub.id}::uuid, ${granted})
      ON CONFLICT (subscription_id) DO NOTHING
    `);

    if (existingIntake && existingIntake.reservedUnits > 0) {
      await tx.execute(sql`
        UPDATE purchase_entitlements
        SET used_units = GREATEST(0, used_units - ${existingIntake.reservedUnits})
        WHERE subscription_id = ${existingIntake.subscriptionId}::uuid
      `);
    }

    const units = sub.purchaseType === "monthly" ? 0 : 1;
    const charged = await tx.execute(sql`
      UPDATE purchase_entitlements
      SET used_units = used_units + ${units}
      WHERE subscription_id = ${sub.id}::uuid
        AND used_units < granted_units
        AND used_units + ${units} <= granted_units
      RETURNING subscription_id
    `);
    if (!hasReturnedRows(charged)) {
      return { error: "That package has no remaining balance available to assign." };
    }

    await tx.execute(sql`
      INSERT INTO project_intakes (project_id, owner_id, subscription_id, request_token, reserved_units, brief, channel_snapshot)
      VALUES (${project.id}::uuid, ${project.ownerId}::uuid, ${sub.id}::uuid, ${crypto.randomUUID()}::uuid, ${units}, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (project_id) DO UPDATE
      SET subscription_id = EXCLUDED.subscription_id,
          reserved_units = EXCLUDED.reserved_units
    `);

    await tx.update(workspaceProjects).set({
      packageSlug: sub.packageSlug,
      billingStatus: "paid",
      estimatedAmountCents: project.estimatedAmountCents === 0 ? sub.amountCents : project.estimatedAmountCents,
      finalAmountCents: project.finalAmountCents ?? sub.amountCents,
      updatedAt: new Date(),
    }).where(eq(workspaceProjects.id, project.id));

    return {
      success: `Assigned ${sub.planName} to “${project.title}”.`,
      packageSlug: sub.packageSlug,
      subscriptionId: sub.id,
    };
  });
}

export function isMissingClientWorkspaceSchema(error: unknown) {
  const seen = new Set<object>();
  let current = error;
  let context = false;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const item = current as { message?: string; code?: string; cause?: unknown };
    context ||= /creator_profiles|project_intakes|purchase_entitlements|customer_subscriptions/.test(item.message ?? "");
    if (context && (item.code === "42P01" || item.code === "42703" || /does not exist/.test(item.message ?? ""))) return true;
    current = item.cause;
  }
  return false;
}
export async function loadClientWorkspace(db: DatabaseClient, ownerId: string, now = new Date()) {
  const [profile, allRows] = await Promise.all([
    loadCreatorProfile(db, ownerId),
    db.select({
      subscription: {
        id: customerSubscriptions.id,
        planName: customerSubscriptions.planName,
        packageSlug: customerSubscriptions.packageSlug,
        purchaseType: customerSubscriptions.purchaseType,
        status: customerSubscriptions.status,
        amountCents: customerSubscriptions.amountCents,
        currency: customerSubscriptions.currency,
        createdAt: customerSubscriptions.createdAt,
        paidAt: customerSubscriptions.paidAt,
        paymentProvider: customerSubscriptions.paymentProvider,
        manualPaymentUrl: customerSubscriptions.manualPaymentUrl,
        cryptomusPaymentUrl: customerSubscriptions.cryptomusPaymentUrl,
        cryptomusInvoiceExpiresAt: customerSubscriptions.cryptomusInvoiceExpiresAt,
      },
      entitlement: { grantedUnits: purchaseEntitlements.grantedUnits, usedUnits: purchaseEntitlements.usedUnits },
    }).from(customerSubscriptions)
      .leftJoin(purchaseEntitlements, eq(customerSubscriptions.id, purchaseEntitlements.subscriptionId))
      .where(and(eq(customerSubscriptions.ownerId, ownerId), isNull(customerSubscriptions.deletedAt)))
      .orderBy(desc(customerSubscriptions.createdAt), desc(customerSubscriptions.id)),
  ]);
  const credits: ClientPurchase[] = allRows
    .filter(row => row.subscription.status === "paid" && row.subscription.paidAt)
    .map(({ subscription: s, entitlement: e }) => toClientPurchase(
      { id: s.id, planName: s.planName, packageSlug: s.packageSlug, purchaseType: s.purchaseType, paidAt: s.paidAt! },
      e,
      now,
    ));
  const creditsById = new Map(credits.map(credit => [credit.id, credit]));
  const subscriptions: ClientSubscriptionSummary[] = allRows.map(({ subscription: s }) => {
    const manualPaymentUrl = s.paymentProvider !== "cryptomus" ? (s.manualPaymentUrl ?? null) : null;
    const paymentUrl = s.status === "unpaid"
      ? s.paymentProvider === "cryptomus"
        ? (isActiveCryptomusInvoice(s.cryptomusPaymentUrl, s.cryptomusInvoiceExpiresAt) ? (s.cryptomusPaymentUrl ?? null) : null)
        : manualPaymentUrl
      : null;
    return {
      id: s.id,
      planName: s.planName,
      packageSlug: s.packageSlug,
      purchaseType: (s.purchaseType === "monthly" ? "monthly" : "single"),
      status: s.status === "paid" ? "paid" : "unpaid",
      packageStatus: getPackageStatus(creditsById.get(s.id), now),
      amountCents: s.amountCents ?? 0,
      currency: s.currency ?? "USD",
      createdAt: (s.createdAt ?? s.paidAt ?? now).toISOString(),
      paidAt: s.paidAt ? s.paidAt.toISOString() : null,
      paymentProvider: s.paymentProvider ?? null,
      manualPaymentUrl,
      paymentUrl,
    };
  });
  return { profile, purchases: credits, subscriptions };
}

export async function loadCreatorProfile(db: DatabaseClient, ownerId: string): Promise<CreatorProfile | null> {
  const [record] = await db.select({ details: creatorProfiles.details }).from(creatorProfiles).where(eq(creatorProfiles.ownerId, ownerId)).limit(1);
  const details = record?.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  const stored = details as Record<string, unknown>;
  const profile: CreatorProfile = {};
  for (const key of ["channelName", "platform", "channelUrl", "brandUrl", "brandNotes", "referenceUrl", "editingStyle"] as const) {
    if (typeof stored[key] === "string") profile[key] = stored[key];
  }
  return profile && Object.values(profile).some(value => typeof value === "string" && value.trim()) ? profile : null;
}
export async function saveCreatorProfile(db: DatabaseClient, ownerId: string, profile: CreatorProfile) {
  const result = await db.execute(sql`
    INSERT INTO creator_profiles (owner_id, details)
    VALUES (${ownerId}::uuid, ${JSON.stringify(profile)}::jsonb)
    ON CONFLICT (owner_id) DO UPDATE SET details = creator_profiles.details || EXCLUDED.details, updated_at = now()
    RETURNING owner_id
  `);
  return hasReturnedRows(result);
}
export async function resetCreatorProfile(db: DatabaseClient, ownerId: string) {
  const [deleted] = await db.delete(creatorProfiles)
    .where(eq(creatorProfiles.ownerId, ownerId))
    .returning();
  return Boolean(deleted);
}
function validateBriefForPackage(pack: EditingPackage, brief: ProjectBrief) {
  if (pack.packageType === "single") {
    const maxFinishedSeconds = getFinishedLengthLimitSeconds(pack);
    // Editors check the footage allowance when reviewing the shared folder.
    if (brief.finishedMinutes * 60 > maxFinishedSeconds) {
      return `This package allows ${pack.finishedLength.toLowerCase()} of finished runtime. Choose a larger package or request a custom quote.`;
    }
    if (pack.slug === SHORT_FORM_PACKAGE_SLUG && brief.aspectRatio !== "9:16") {
      return "This short-form package is delivered in a vertical 9:16 format.";
    }
  }
  return null;
}

async function resolveProjectChannelName(db: DatabaseClient, ownerId: string, profile: CreatorProfile | null) {
  let channelName = profile?.channelName?.trim() || "";
  if (!channelName) {
    const [ownerRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, ownerId)).limit(1);
    channelName = (ownerRow?.name?.trim() || "Personal").slice(0, 120);
  }
  return channelName;
}

export async function createUnpaidProject(db: DatabaseClient, ownerId: string, packageSlug: string, token: string, brief: ProjectBrief, uploadedFileIds: string[] = []) {
  if (uploadedFileIds.length) {
    await recordProjectUploadAudit(db, {
      ownerId,
      actorId: ownerId,
      actorKey: `user:${ownerId}`,
      actorRole: "customer",
      eventType: "upload_rejected",
      status: "denied",
      fileName: `${uploadedFileIds.length} staged upload(s)`,
      mime: "application/octet-stream",
      bytes: 0,
      paymentConfirmed: false,
      reason: "Direct file upload is available only after payment is confirmed.",
    });
    return { error: "Direct file upload is available only after payment is confirmed." };
  }
  const requestedSlug = packageSlug.trim();
  const isUnassigned = !requestedSlug || requestedSlug === UNASSIGNED_PACKAGE_SLUG;
  const pack = isUnassigned ? undefined : getCatalogPackage(requestedSlug);
  if (!isUnassigned && !pack) return { error: "Choose a valid editing package before submitting." };
  if (pack) {
    const briefError = validateBriefForPackage(pack, brief);
    if (briefError) return { error: briefError };
  }
  const existing = await db.select({ id: workspaceProjects.id }).from(workspaceProjects)
    .where(and(eq(workspaceProjects.ownerId, ownerId), isNull(workspaceProjects.deletedAt), ilike(workspaceProjects.notes, `%Request reference: ${token}%`))).limit(1);
  if (existing[0]) return { id: existing[0].id };
  const state = await loadClientWorkspace(db, ownerId);
  const channelName = await resolveProjectChannelName(db, ownerId, state.profile);
  const sanitizedBrief = { ...brief, editingMinutes: 0 };
  const estimatedAmountCents = pack ? Math.round(getCheckoutTotal(pack) * 100) : 0;
  const resolvedPackageSlug = pack ? pack.slug : UNASSIGNED_PACKAGE_SLUG;
  const id = crypto.randomUUID();
  const notes = [
    pack
      ? "Order status: Payment pending (project started before payment)"
      : "Order status: No active packages yet (awaiting admin package assignment once a package becomes active)",
    `Request reference: ${token}`,
    projectBriefNotes(state.profile, sanitizedBrief, pack?.packageType ?? "single"),
  ].join("\n\n");

  await db.insert(workspaceProjects).values({
    id,
    ownerId,
    title: sanitizedBrief.title,
    channelName,
    packageSlug: resolvedPackageSlug,
    deadline: sanitizedBrief.deadline,
    notes,
    estimatedAmountCents,
    currency: "USD",
    billingStatus: "quote_requested",
  });
  if (sanitizedBrief.footageUrl) {
    await db.insert(workspaceProjectFiles).values({
      ownerId,
      projectId: id,
      kind: "source",
      fileName: "Project footage",
      shareUrl: sanitizedBrief.footageUrl,
    });
  }

  if (pack) {
    try {
      const existingOrder = await getUnpaidSubscriptionForPackage(db, ownerId, pack.slug);
      if (!existingOrder) {
        await saveUnpaidSubscription(db, {
          ownerId,
          packageSlug: pack.slug,
          planName: pack.name,
          purchaseType: pack.packageType,
          addOns: [],
          country: null,
          phone: null,
          subtotalCents: estimatedAmountCents,
          discountCents: 0,
          amountCents: estimatedAmountCents,
          couponCode: null,
          affiliateId: null,
          affiliateCode: null,
          affiliateCommissionBps: 0,
        });
      }
    } catch (error) {
      if (!isMissingCustomerSubscriptionSchema(error)) {
        console.error("Unable to link unpaid order for pre-payment project");
      }
    }
  }
  return { id };
}

export async function createPurchasedProject(
  db: DatabaseClient,
  ownerId: string,
  subscriptionId: string,
  token: string,
  brief: ProjectBrief,
  uploadedFileIds: string[] = [],
  actorRole = "customer",
) {
  const validUploadIds = uploadedFileIds.filter(isWorkspaceRecordId);
  if (uploadedFileIds.length && validUploadIds.length !== uploadedFileIds.length) {
    return { error: "One of the uploaded files is invalid. Please upload it again." };
  }
  if (validUploadIds.length) {
    const idList = sql.join(validUploadIds.map(id => sql`${id}::uuid`), sql`, `);
    const readyRows = await db.execute(sql`
      SELECT id FROM project_source_uploads
      WHERE id IN (${idList})
        AND owner_id = ${ownerId}::uuid
        AND status IN ('uploaded', 'saved')
        AND drive_verified = true
        AND drive_file_id IS NOT NULL
        AND payment_confirmed = true
        AND received_bytes = bytes
        AND project_id IS NULL
    `);
    const count = Array.isArray(readyRows) ? readyRows.length : ((readyRows as { rows?: unknown[] }).rows?.length ?? 0);
    if (count !== [...new Set(validUploadIds)].length) {
      return { error: "One of the uploaded files expired or could not be verified. Please upload it again." };
    }
  }
  const state = await loadClientWorkspace(db, ownerId);
  const existing = await db.select({ id: projectIntakes.projectId }).from(projectIntakes)
    .where(and(eq(projectIntakes.ownerId, ownerId), eq(projectIntakes.requestToken, token))).limit(1);
  if (existing[0]) return { id: existing[0].id };
  const purchase = state.purchases.find(p => p.id === subscriptionId);
  if (!purchase?.active || !purchase.remaining) return { error: "Choose a paid package with an available balance." };
  const pack = getProjectFulfillmentPackage(purchase.slug);
  if (!pack) return { error: "Contact us to confirm the allowance for this package." };
  const briefError = validateBriefForPackage(pack, brief);
  if (briefError) return { error: briefError };
  // Hours are confirmed by the editor, never supplied or charged by intake.
  brief = { ...brief, editingMinutes: 0 };
  const units = purchase.type === "monthly" ? 0 : 1;
  if (units > purchase.remaining) return { error: "Choose a package with an available balance." };
  const channelName = await resolveProjectChannelName(db, ownerId, state.profile);
  const channelSnapshot = state.profile ?? {};
  // Initialize once. Concurrent requests converge on this same balance row.
  await db.execute(sql`INSERT INTO purchase_entitlements (subscription_id, granted_units)
    SELECT id, ${purchase.granted} FROM customer_subscriptions
    WHERE id = ${subscriptionId} AND owner_id = ${ownerId} AND status = 'paid' AND deleted_at IS NULL
    ON CONFLICT (subscription_id) DO NOTHING`);
  const id = crypto.randomUUID();
  try {
    const result = await db.execute(sql`
      WITH eligible AS MATERIALIZED (
        SELECT s.id, s.owner_id, s.package_slug FROM customer_subscriptions s
        WHERE s.id = ${subscriptionId} AND s.owner_id = ${ownerId} AND s.status = 'paid' AND s.deleted_at IS NULL
          AND s.paid_at <= now()
          AND (s.purchase_type = 'single' OR (s.paid_at AT TIME ZONE 'UTC' + interval '1 month') AT TIME ZONE 'UTC' > now())
        FOR UPDATE OF s
      ), charged AS (
        UPDATE purchase_entitlements e SET used_units = used_units + ${units}
        FROM eligible s
        WHERE e.subscription_id = s.id
          AND e.used_units < e.granted_units AND e.used_units + ${units} <= e.granted_units
        RETURNING s.package_slug
      ), project AS (
        INSERT INTO workspace_projects (id, owner_id, title, channel_name, package_slug, category, cadence, deadline, notes, billing_status)
        SELECT ${id}::uuid, ${ownerId}::uuid, ${brief.title}, ${channelName}, package_slug,
        NULL::varchar, NULL::varchar, ${brief.deadline}, ${`Purchase: ${subscriptionId}\n\n${projectBriefNotes(state.profile, brief, purchase.type)}`}, 'paid'
        FROM charged RETURNING id
      ), intake AS (
        INSERT INTO project_intakes (project_id, owner_id, subscription_id, request_token, reserved_units, brief, channel_snapshot)
        SELECT id, ${ownerId}::uuid, ${subscriptionId}::uuid, ${token}::uuid, ${units}, ${JSON.stringify(brief)}::jsonb, ${JSON.stringify(channelSnapshot)}::jsonb
        FROM project RETURNING project_id
      ), link_file AS (
        INSERT INTO workspace_project_files (owner_id, project_id, kind, file_name, share_url)
        SELECT ${ownerId}::uuid, project_id, 'source', 'Project footage', ${brief.footageUrl}
        FROM intake
        WHERE ${Boolean(brief.footageUrl)}
        RETURNING project_id
      ) SELECT project_id FROM intake
    `);
    if (!hasReturnedRows(result)) {
      return { error: "This package balance changed or expired. Refresh and choose an available package." };
    }
    if (validUploadIds.length) {
      const attached = await attachUploadedFilesToProject(db, {
        projectId: id,
        ownerId,
        uploadIds: validUploadIds,
        actor: {
          id: ownerId,
          key: `user:${ownerId}`,
          name: channelName,
          role: actorRole,
          admin: false,
        },
      });
      if ("error" in attached) {
        return { error: attached.error };
      }
    }
    return { id };
  } catch (error) {
    // The unique token aborts the entire statement, rolling back any debit.
    let cause: unknown = error;
    const seen = new Set<object>();
    while (cause && typeof cause === "object" && !seen.has(cause)) {
      seen.add(cause);
      if ((cause as { code?: string; constraint?: string }).code === "23514" && (cause as { constraint?: string }).constraint === "project_intakes_reserved_check") {
        return { error: "Monthly project submission is temporarily unavailable while setup is updated. Your balance was not charged. Your brief is still here." };
      }
      if ((cause as { code?: string }).code === "23505") {
        const replay = await db.select({ id: projectIntakes.projectId }).from(projectIntakes)
          .where(and(eq(projectIntakes.ownerId, ownerId), eq(projectIntakes.requestToken, token))).limit(1);
        if (replay[0]) return { id: replay[0].id };
        break;
      }
      cause = (cause as { cause?: unknown }).cause;
    }
    throw error;
  }
}
