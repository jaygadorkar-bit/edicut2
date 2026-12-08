import { sql } from "drizzle-orm";
import type { DatabaseClient } from "@edicut/db/client";
import type { LoaderContext } from "../types";
import { projectReviewAccessSql } from "./project-review-access.server";
import {
  beginGoogleDriveUpload,
  decryptGoogleDriveSecret,
  deleteGoogleDriveFile,
  downloadGoogleDriveFile,
  encryptGoogleDriveSecret,
  googleDriveAccessToken,
  googleDriveUploadStatusRange,
  safeGoogleDriveFileId,
  sendGoogleDriveUpload,
  verifyGoogleDriveFile,
} from "./google-drive-storage.server";
import { isWorkspaceRecordId } from "./workspace";
import {
  PROJECT_SOURCE_CLIENT_QUOTA_BYTES,
  PROJECT_SOURCE_MAX_FILES_PER_PROJECT,
  PROJECT_SOURCE_UPLOAD_CHUNK_BYTES,
  projectSourceDownloadPath,
  validateProjectSourceHeader,
  validateProjectSourceMetadata,
  type ProjectFileUploadAuditRecord,
  type ProjectSourceUploadRecord,
} from "./project-source-uploads";

const rows = <T>(result: unknown): T[] =>
  (Array.isArray(result) ? result : ((result as { rows?: T[] })?.rows ?? [])) as T[];

export type UploadActor = {
  id: string;
  key: string;
  name: string;
  role: string;
  admin: boolean;
};

export function canUploadSourcesBeforePayment(actor: UploadActor) {
  return actor.admin || actor.role === "project_manager";
}

async function resolveSourceUploadOwner(db: DatabaseClient, actor: UploadActor, projectId?: string | null) {
  if (!canUploadSourcesBeforePayment(actor)) return actor.id;
  if (!projectId || !isWorkspaceRecordId(projectId)) {
    throw new Response("Choose a project before uploading a file.", { status: 400 });
  }
  const project = rows<{ ownerId: string }>(await db.execute(sql`
    SELECT p.owner_id AS "ownerId"
    FROM workspace_projects p
    WHERE p.id = ${projectId}::uuid AND ${projectReviewAccessSql(actor)}
  `))[0];
  if (!project) throw new Response("Project not found in your workspace.", { status: 404 });
  return project.ownerId;
}

type StoredUploadRow = ProjectSourceUploadRecord & {
  sessionUri: string | null;
  leaseUntil: string | null;
  expiresAt: string;
};

const uploadColumns = sql`
  id,
  owner_id AS "ownerId",
  project_id AS "projectId",
  project_file_id AS "projectFileId",
  subscription_id AS "subscriptionId",
  actor_key AS "actorKey",
  file_name AS "fileName",
  mime,
  bytes::double precision AS bytes,
  received_bytes::double precision AS "receivedBytes",
  session_uri AS "sessionUri",
  drive_file_id AS "driveFileId",
  drive_verified AS "driveVerified",
  status,
  payment_confirmed AS "paymentConfirmed",
  payment_verification_source AS "paymentVerificationSource",
  lease_until AS "leaseUntil",
  expires_at AS "expiresAt",
  uploaded_at AS "uploadedAt",
  created_at AS "createdAt"
`;

export function isMissingProjectSourceUploadSchema(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;
  let context = false;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const detail = current as { code?: unknown; message?: unknown; cause?: unknown };
    const message = typeof detail.message === "string" ? detail.message : "";
    context ||= /project_source_uploads|project_file_upload_audits/i.test(message);
    if ((context && detail.code === "42P01") || (detail.code === "42703" && context)) {
      return true;
    }
    current = detail.cause;
  }
  return false;
}

export type PaymentConfirmationCheck =
  | { confirmed: true; ownerId: string; projectId: string | null; subscriptionId: string | null; source: string }
  | { confirmed: false; ownerId: string | null; projectId: string | null; subscriptionId: string | null; reason: string };

export async function verifyPaymentConfirmedForUpload(
  db: DatabaseClient,
  ownerId: string,
  options: { projectId?: string | null; subscriptionId?: string | null },
): Promise<PaymentConfirmationCheck> {
  const projectId = options.projectId?.trim() || null;
  const subscriptionId = options.subscriptionId?.trim() || null;

  if (projectId) {
    if (!isWorkspaceRecordId(projectId)) {
      return { confirmed: false, ownerId, projectId: null, subscriptionId: null, reason: "Invalid project reference." };
    }
    const projectRows = rows<{ id: string; ownerId: string; billingStatus: string }>(
      await db.execute(sql`
        SELECT id, owner_id AS "ownerId", billing_status AS "billingStatus"
        FROM workspace_projects
        WHERE id = ${projectId}::uuid
        LIMIT 1
      `),
    );
    const project = projectRows[0];
    if (!project || project.ownerId !== ownerId) {
      return { confirmed: false, ownerId, projectId, subscriptionId: null, reason: "Project not found in your workspace." };
    }
    if (project.billingStatus === "paid") {
      return { confirmed: true, ownerId, projectId, subscriptionId: null, source: "project_billing" };
    }
    const intakeRows = rows<{ subscriptionId: string }>(
      await db.execute(sql`
        SELECT s.id AS "subscriptionId"
        FROM project_intakes pi
        JOIN customer_subscriptions s ON s.id = pi.subscription_id
        WHERE pi.project_id = ${projectId}::uuid
          AND s.owner_id = ${ownerId}::uuid
          AND s.status = 'paid'
          AND s.deleted_at IS NULL
        LIMIT 1
      `),
    );
    if (intakeRows[0]) {
      return {
        confirmed: true,
        ownerId,
        projectId,
        subscriptionId: intakeRows[0].subscriptionId,
        source: `project_intake:${intakeRows[0].subscriptionId}`,
      };
    }
    const activeSubRows = rows<{ id: string }>(
      await db.execute(sql`
        SELECT s.id
        FROM customer_subscriptions s
        WHERE s.owner_id = ${ownerId}::uuid
          AND s.status = 'paid'
          AND s.deleted_at IS NULL
          AND s.paid_at IS NOT NULL
          AND s.paid_at <= now()
          AND (
            (s.purchase_type = 'monthly' AND (s.paid_at AT TIME ZONE 'UTC' + interval '1 month') AT TIME ZONE 'UTC' > now())
            OR (s.purchase_type = 'single' AND COALESCE((SELECT e.used_units FROM purchase_entitlements e WHERE e.subscription_id = s.id), 0) < 1)
          )
        ORDER BY s.paid_at DESC
        LIMIT 1
      `),
    );
    if (activeSubRows[0]) {
      return {
        confirmed: true,
        ownerId,
        projectId,
        subscriptionId: activeSubRows[0].id,
        source: `subscription:${activeSubRows[0].id}`,
      };
    }
    return {
      confirmed: false,
      ownerId,
      projectId,
      subscriptionId: null,
      reason: "File upload is available after payment is confirmed.",
    };
  }

  if (!subscriptionId || !isWorkspaceRecordId(subscriptionId)) {
    return {
      confirmed: false,
      ownerId,
      projectId: null,
      subscriptionId: null,
      reason: "File upload is available after payment is confirmed.",
    };
  }

  const paidSubs = rows<{ id: string }>(
    await db.execute(sql`
      SELECT s.id
      FROM customer_subscriptions s
      WHERE s.id = ${subscriptionId}::uuid
        AND s.owner_id = ${ownerId}::uuid
        AND s.status = 'paid'
        AND s.deleted_at IS NULL
        AND s.paid_at IS NOT NULL
        AND s.paid_at <= now()
        AND (
          (s.purchase_type = 'monthly' AND (s.paid_at AT TIME ZONE 'UTC' + interval '1 month') AT TIME ZONE 'UTC' > now())
          OR (s.purchase_type = 'single' AND COALESCE((SELECT e.used_units FROM purchase_entitlements e WHERE e.subscription_id = s.id), 0) < 1)
        )
      LIMIT 1
    `),
  );
  if (!paidSubs[0]) {
    return {
      confirmed: false,
      ownerId,
      projectId: null,
      subscriptionId,
      reason: "File upload is available after payment is confirmed.",
    };
  }
  return {
    confirmed: true,
    ownerId,
    projectId: null,
    subscriptionId,
    source: `subscription:${paidSubs[0].id}`,
  };
}

export async function recordProjectUploadAudit(
  db: DatabaseClient,
  input: {
    uploadId?: string | null;
    ownerId: string;
    projectId?: string | null;
    actorId?: string | null;
    actorKey: string;
    actorRole: string;
    eventType: "upload_started" | "upload_completed" | "upload_attached" | "upload_rejected" | "upload_failed" | "upload_deleted";
    status: "allowed" | "denied" | "completed" | "attached" | "failed" | "deleted";
    fileName: string;
    mime: string;
    bytes: number;
    driveFileId?: string | null;
    paymentConfirmed: boolean;
    paymentSource?: string | null;
    reason?: string | null;
  },
) {
  const safeName = (input.fileName || "unknown-file").slice(0, 200);
  const safeMime = (input.mime || "application/octet-stream").slice(0, 120);
  const safeBytes = Number.isSafeInteger(input.bytes) && input.bytes >= 0 ? input.bytes : 0;
  try {
    await db.execute(sql`
      INSERT INTO project_file_upload_audits (
        upload_id, owner_id, project_id, actor_id, actor_key, actor_role,
        event_type, status, file_name, mime, bytes, storage_provider,
        drive_file_id, payment_confirmed, payment_source, reason
      ) VALUES (
        ${input.uploadId ?? null}::uuid,
        ${input.ownerId}::uuid,
        ${input.projectId ?? null}::uuid,
        ${input.actorId ?? null}::uuid,
        ${input.actorKey},
        ${input.actorRole},
        ${input.eventType},
        ${input.status},
        ${safeName},
        ${safeMime},
        ${safeBytes},
        'google_drive',
        ${input.driveFileId ?? null},
        ${input.paymentConfirmed},
        ${input.paymentSource ?? null},
        ${input.reason ?? null}
      )
    `);
  } catch (error) {
    if (!isMissingProjectSourceUploadSchema(error)) {
      console.error("Failed to record project upload audit event");
    }
  }
}

async function findUpload(db: DatabaseClient, actor: UploadActor, uploadId: string) {
  if (!isWorkspaceRecordId(uploadId)) throw new Response("Upload not found.", { status: 404 });
  const uploadAccess = canUploadSourcesBeforePayment(actor)
    ? sql`EXISTS (
        SELECT 1 FROM workspace_projects p
        WHERE p.id = project_source_uploads.project_id
          AND p.owner_id = project_source_uploads.owner_id
          AND ${projectReviewAccessSql(actor)}
      )`
    : sql`owner_id = ${actor.id}::uuid AND payment_confirmed = true`;
  const found = rows<StoredUploadRow>(
    await db.execute(sql`
      SELECT ${uploadColumns}
      FROM project_source_uploads
      WHERE id = ${uploadId}::uuid AND actor_key = ${actor.key} AND ${uploadAccess}
      LIMIT 1
    `),
  )[0];
  if (!found) throw new Response("Upload not found or expired. Choose the file again.", { status: 404 });
  return found;
}

async function claimUpload(db: DatabaseClient, ownerId: string, uploadId: string) {
  const claimed = rows<{ id: string }>(
    await db.execute(sql`
      UPDATE project_source_uploads
      SET lease_until = now() + interval '180 seconds', updated_at = clock_timestamp()
      WHERE id = ${uploadId}::uuid
        AND owner_id = ${ownerId}::uuid
        AND status = 'uploading'
        AND expires_at > now()
        AND (lease_until IS NULL OR lease_until < now())
      RETURNING id
    `),
  );
  if (!claimed.length) {
    throw new Response("This upload is still transferring. Wait a moment and retry.", { status: 409 });
  }
}

async function releaseUpload(db: DatabaseClient, ownerId: string, uploadId: string) {
  await db.execute(sql`
    UPDATE project_source_uploads
    SET lease_until = NULL
    WHERE id = ${uploadId}::uuid AND owner_id = ${ownerId}::uuid
  `);
}

function parseDriveOffset(rangeHeader: string | null, previous: number, bytes: number) {
  if (rangeHeader && !/^bytes=0-\d+$/.test(rangeHeader)) {
    throw new Response("Google Drive returned an invalid upload position.", { status: 502 });
  }
  const offset = rangeHeader ? Number(rangeHeader.slice(8)) + 1 : 0;
  if (!Number.isSafeInteger(offset) || offset < previous || offset > bytes) {
    throw new Response("Google Drive could not confirm this upload's progress.", { status: 502 });
  }
  return offset;
}

async function saveDriveProgress(db: DatabaseClient, session: StoredUploadRow, response: Response) {
  let offset = session.receivedBytes;
  let driveFileId = session.driveFileId;
  if (response.status === 308) {
    offset = parseDriveOffset(response.headers.get("Range"), session.receivedBytes, session.bytes);
  } else if (response.ok) {
    const file = (await response.json()) as { id?: string; mimeType?: string; size?: string };
    if (!safeGoogleDriveFileId(file.id) || (file.size && Number(file.size) !== session.bytes)) {
      throw new Response("Google Drive could not confirm the uploaded file.", { status: 502 });
    }
    driveFileId = file.id;
    offset = session.bytes;
  } else {
    throw new Response(
      response.status === 404
        ? "This Google Drive upload session expired. Choose the file again."
        : "Google Drive could not receive this part of the file. Retry to resume.",
      { status: 502 },
    );
  }
  const nextStatus = driveFileId ? "uploaded" : "uploading";
  const saved = rows<{ id: string }>(
    await db.execute(sql`
      UPDATE project_source_uploads
      SET received_bytes = ${offset},
          drive_file_id = ${driveFileId},
          status = ${nextStatus},
          session_uri = CASE WHEN ${driveFileId !== null} THEN NULL ELSE session_uri END,
          uploaded_at = CASE WHEN ${driveFileId !== null} THEN COALESCE(uploaded_at, clock_timestamp()) ELSE uploaded_at END,
          updated_at = clock_timestamp()
      WHERE id = ${session.id}::uuid
        AND owner_id = ${session.ownerId}::uuid
        AND status = 'uploading'
        AND expires_at > now()
      RETURNING id
    `),
  );
  if (!saved.length) {
    throw new Response("The upload expired before Google Drive confirmed it.", { status: 409 });
  }
  return { uploadId: session.id, offset, status: nextStatus };
}

export async function startProjectSourceUpload(args: {
  db: DatabaseClient;
  context: LoaderContext;
  actor: UploadActor;
  uploadId: string;
  projectId?: string | null;
  subscriptionId?: string | null;
  rawName: string;
  rawMime: string;
  bytes: number;
}) {
  const { db, context, actor, uploadId } = args;
  if (!isWorkspaceRecordId(uploadId)) throw new Response("Refresh the form and choose the file again.", { status: 400 });

  const ownerId = await resolveSourceUploadOwner(db, actor, args.projectId);
  const validated = validateProjectSourceMetadata(args.rawName, args.rawMime, args.bytes);
  if ("error" in validated) {
    await recordProjectUploadAudit(db, {
      ownerId,
      projectId: args.projectId && isWorkspaceRecordId(args.projectId) ? args.projectId : null,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: args.rawName || "invalid-file",
      mime: args.rawMime || "unknown",
      bytes: args.bytes,
      paymentConfirmed: false,
      reason: validated.error,
    });
    throw new Response(validated.error, { status: 400 });
  }

  const payment = await verifyPaymentConfirmedForUpload(db, ownerId, {
    projectId: args.projectId,
    subscriptionId: args.subscriptionId,
  });
  if (!payment.confirmed && !canUploadSourcesBeforePayment(actor)) {
    await recordProjectUploadAudit(db, {
      ownerId,
      projectId: payment.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: validated.fileName,
      mime: validated.mime,
      bytes: validated.bytes,
      paymentConfirmed: false,
      reason: payment.reason,
    });
    throw new Response(payment.reason, { status: 403 });
  }

  const paymentSource = payment.confirmed ? payment.source : null;

  const existing = rows<StoredUploadRow>(
    await db.execute(sql`SELECT ${uploadColumns} FROM project_source_uploads WHERE id = ${uploadId}::uuid LIMIT 1`),
  )[0];
  if (existing) {
    if (
      existing.ownerId !== ownerId ||
      existing.actorKey !== actor.key ||
      existing.projectId !== payment.projectId ||
      (!payment.projectId && existing.subscriptionId !== payment.subscriptionId) ||
      existing.bytes !== validated.bytes ||
      existing.mime !== validated.mime
    ) {
      throw new Response("This upload ID belongs to a different file. Choose the file again.", { status: 409 });
    }
    if (["uploaded", "saved"].includes(existing.status)) {
      return { uploadId: existing.id, offset: existing.bytes, status: existing.status };
    }
    if (existing.status === "uploading" && Date.parse(existing.expiresAt) > Date.now()) {
      return { uploadId: existing.id, offset: existing.receivedBytes, status: existing.status };
    }
    throw new Response("This upload expired or failed. Choose the file again.", { status: 410 });
  }

  const quotaRows = rows<{ totalBytes: string | number; projectCount: string | number }>(
    await db.execute(sql`
      SELECT
        COALESCE(SUM(bytes) FILTER (
          WHERE status IN ('saved', 'uploaded') OR (status IN ('starting', 'uploading') AND expires_at > now())
        ), 0)::text AS "totalBytes",
        COALESCE(COUNT(*) FILTER (
          WHERE ${payment.projectId}::uuid IS NOT NULL
            AND project_id = ${payment.projectId}::uuid
            AND (status IN ('saved', 'uploaded') OR (status IN ('starting', 'uploading') AND expires_at > now()))
        ), 0)::text AS "projectCount"
      FROM project_source_uploads
      WHERE owner_id = ${ownerId}::uuid
    `),
  );
  const usedBytes = Number(quotaRows[0]?.totalBytes ?? 0);
  const projectCount = Number(quotaRows[0]?.projectCount ?? 0);
  if (payment.projectId && projectCount >= PROJECT_SOURCE_MAX_FILES_PER_PROJECT) {
    const reason = `This project reached the ${PROJECT_SOURCE_MAX_FILES_PER_PROJECT}-file upload limit.`;
    await recordProjectUploadAudit(db, {
      ownerId,
      projectId: payment.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: validated.fileName,
      mime: validated.mime,
      bytes: validated.bytes,
      paymentConfirmed: payment.confirmed,
      paymentSource,
      reason,
    });
    throw new Response(reason, { status: 409 });
  }
  if (!Number.isSafeInteger(usedBytes) || usedBytes + validated.bytes > PROJECT_SOURCE_CLIENT_QUOTA_BYTES) {
    const reason = "This upload would exceed your 50 GB project storage limit.";
    await recordProjectUploadAudit(db, {
      ownerId,
      projectId: payment.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: validated.fileName,
      mime: validated.mime,
      bytes: validated.bytes,
      paymentConfirmed: payment.confirmed,
      paymentSource,
      reason,
    });
    throw new Response(reason, { status: 413 });
  }

  await db.execute(sql`
    INSERT INTO project_source_uploads (
      id, owner_id, project_id, subscription_id, actor_key, file_name, mime, bytes,
      status, payment_confirmed, payment_verification_source
    ) VALUES (
      ${uploadId}::uuid,
      ${ownerId}::uuid,
      ${payment.projectId}::uuid,
      ${payment.subscriptionId}::uuid,
      ${actor.key},
      ${validated.fileName},
      ${validated.mime},
      ${validated.bytes},
      'starting',
      ${payment.confirmed},
      ${paymentSource}
    )
  `);

  try {
    const token = await googleDriveAccessToken(db, context);
    const driveDisplayName = `EdiCut source - ${validated.fileName}`;
    const sessionUri = await beginGoogleDriveUpload(
      token,
      validated.bytes,
      validated.mime,
      driveDisplayName,
      `Private EdiCut source upload for client ${ownerId}${payment.projectId ? ` for project ${payment.projectId}` : ""}.`,
    );
    const encrypted = await encryptGoogleDriveSecret(sessionUri, context);
    await db.execute(sql`
      UPDATE project_source_uploads
      SET session_uri = ${encrypted}, status = 'uploading', updated_at = clock_timestamp()
      WHERE id = ${uploadId}::uuid AND owner_id = ${ownerId}::uuid AND status = 'starting'
    `);
    await recordProjectUploadAudit(db, {
      uploadId,
      ownerId,
      projectId: payment.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_started",
      status: "allowed",
      fileName: validated.fileName,
      mime: validated.mime,
      bytes: validated.bytes,
      paymentConfirmed: payment.confirmed,
      paymentSource,
    });
    return { uploadId, offset: 0, status: "uploading" as const };
  } catch (error) {
    await db.execute(sql`
      UPDATE project_source_uploads
      SET status = 'failed', session_uri = NULL, updated_at = clock_timestamp()
      WHERE id = ${uploadId}::uuid AND owner_id = ${ownerId}::uuid
    `);
    await recordProjectUploadAudit(db, {
      uploadId,
      ownerId,
      projectId: payment.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_failed",
      status: "failed",
      fileName: validated.fileName,
      mime: validated.mime,
      bytes: validated.bytes,
      paymentConfirmed: payment.confirmed,
      paymentSource,
      reason: error instanceof Response ? await error.clone().text().catch(() => "Drive start failed") : "Google Drive upload could not start.",
    });
    throw error;
  }
}

export async function reconcileProjectSourceUploadStatus(
  db: DatabaseClient,
  context: LoaderContext,
  actor: UploadActor,
  uploadId: string,
) {
  const session = await findUpload(db, actor, uploadId);
  if (["uploaded", "saved"].includes(session.status)) {
    return { uploadId: session.id, offset: session.bytes, status: session.status };
  }
  if (session.status !== "uploading" || !session.sessionUri || Date.parse(session.expiresAt) <= Date.now()) {
    throw new Response("The upload session expired or is not ready. Choose the file again.", { status: 410 });
  }
  await claimUpload(db, session.ownerId, uploadId);
  try {
    const token = await googleDriveAccessToken(db, context);
    const response = await sendGoogleDriveUpload(
      await decryptGoogleDriveSecret(session.sessionUri, context),
      token,
      googleDriveUploadStatusRange(session.bytes),
      null,
      session.mime,
    );
    return await saveDriveProgress(db, session, response);
  } finally {
    await releaseUpload(db, session.ownerId, uploadId);
  }
}

async function readBoundedChunk(request: Request, maximum: number) {
  if (!request.body) throw new Response("Send a file part to continue the upload.", { status: 400 });
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new Response("This file part exceeds its expected size.", { status: 413 });
      }
      parts.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (size !== maximum) throw new Response("This file part was incomplete. Retry the upload.", { status: 400 });
  const body = new Uint8Array(size);
  let cursor = 0;
  for (const part of parts) {
    body.set(part, cursor);
    cursor += part.byteLength;
  }
  return body;
}

export async function receiveProjectSourceUploadChunk(args: {
  request: Request;
  db: DatabaseClient;
  context: LoaderContext;
  actor: UploadActor;
  uploadId: string;
}) {
  const { request, db, context, actor, uploadId } = args;
  if (!isWorkspaceRecordId(uploadId)) throw new Response("Upload not found.", { status: 404 });
  if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/octet-stream") {
    throw new Response("Send a file part to continue the upload.", { status: 400 });
  }
  const offsetHeader = request.headers.get("X-Project-Upload-Offset") ?? "";
  if (!/^\d+$/.test(offsetHeader) || !Number.isSafeInteger(Number(offsetHeader))) {
    throw new Response("Invalid upload position.", { status: 400 });
  }
  const offset = Number(offsetHeader);
  const session = await findUpload(db, actor, uploadId);
  if (!session.sessionUri || session.status !== "uploading" || Date.parse(session.expiresAt) <= Date.now()) {
    throw new Response("This upload session is no longer active. Choose the file again.", { status: 409 });
  }
  if (offset !== session.receivedBytes) {
    throw new Response("Upload progress changed. Retry to resume from the last confirmed byte.", { status: 409 });
  }
  const maximum = Math.min(PROJECT_SOURCE_UPLOAD_CHUNK_BYTES, session.bytes - offset);
  if (maximum < 1) return { uploadId, offset: session.bytes, status: "uploaded" as const };
  const body = await readBoundedChunk(request, maximum);
  if (offset === 0 && !validateProjectSourceHeader(body.slice(0, 16), session.mime)) {
    const reason = "Uploaded file content does not match its declared file format.";
    await db.execute(sql`
      UPDATE project_source_uploads SET status = 'failed', session_uri = NULL, updated_at = clock_timestamp()
      WHERE id = ${uploadId}::uuid AND owner_id = ${session.ownerId}::uuid
    `);
    await recordProjectUploadAudit(db, {
      uploadId,
      ownerId: session.ownerId,
      projectId: session.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: session.fileName,
      mime: session.mime,
      bytes: session.bytes,
      paymentConfirmed: session.paymentConfirmed,
      paymentSource: session.paymentVerificationSource,
      reason,
    });
    throw new Response(reason, { status: 400 });
  }

  await claimUpload(db, session.ownerId, uploadId);
  try {
    const token = await googleDriveAccessToken(db, context);
    const response = await sendGoogleDriveUpload(
      await decryptGoogleDriveSecret(session.sessionUri, context),
      token,
      `bytes ${offset}-${offset + body.byteLength - 1}/${session.bytes}`,
      body.buffer,
      session.mime,
    );
    return await saveDriveProgress(db, session, response);
  } finally {
    await releaseUpload(db, session.ownerId, uploadId);
  }
}

export async function attachUploadedFilesToProject(
  db: DatabaseClient,
  args: {
    projectId: string;
    ownerId: string;
    uploadIds: string[];
    actor: UploadActor;
  },
) {
  const uniqueIds = [...new Set(args.uploadIds.filter(isWorkspaceRecordId))];
  const attached: { uploadId: string; projectFileId: string; fileName: string }[] = [];

  for (const uploadId of uniqueIds) {
    const paymentAccess = canUploadSourcesBeforePayment(args.actor)
      ? sql`project_id = ${args.projectId}::uuid AND actor_key = ${args.actor.key}
            AND EXISTS (SELECT 1 FROM workspace_projects p WHERE p.id = ${args.projectId}::uuid AND ${projectReviewAccessSql(args.actor)})`
      : sql`payment_confirmed = true`;
    const upload = rows<StoredUploadRow>(
      await db.execute(sql`
        SELECT ${uploadColumns}
        FROM project_source_uploads
        WHERE id = ${uploadId}::uuid
          AND owner_id = ${args.ownerId}::uuid
          AND status IN ('uploaded', 'saved')
          AND drive_verified = true
          AND drive_file_id IS NOT NULL
          AND ${paymentAccess}
          AND received_bytes = bytes
          AND (project_id IS NULL OR project_id = ${args.projectId}::uuid)
        LIMIT 1
      `),
    )[0];
    if (!upload) {
      await recordProjectUploadAudit(db, {
        uploadId,
        ownerId: args.ownerId,
        projectId: args.projectId,
        actorId: args.actor.id,
        actorKey: args.actor.key,
        actorRole: args.actor.role,
        eventType: "upload_rejected",
        status: "denied",
        fileName: "unknown-upload",
        mime: "unknown",
        bytes: 0,
        paymentConfirmed: false,
        reason: "Uploaded file was incomplete, unverified, or not eligible for this project.",
      });
      return { error: "One of the uploaded files could not be verified. Please upload it again." } as const;
    }

    if (upload.status === "saved" && upload.projectId === args.projectId && upload.projectFileId) {
      attached.push({ uploadId: upload.id, projectFileId: upload.projectFileId, fileName: upload.fileName });
      continue;
    }

    const shareUrl = projectSourceDownloadPath(upload.id);
    const shortName = upload.fileName.slice(0, 160);
    const fileRows = rows<{ id: string }>(
      await db.execute(sql`
        WITH pending_upload AS (
          SELECT id FROM project_source_uploads
          WHERE id = ${upload.id}::uuid AND owner_id = ${args.ownerId}::uuid
            AND project_file_id IS NULL AND status IN ('uploaded', 'saved') AND ${paymentAccess}
          FOR UPDATE
        ), added_file AS (
          INSERT INTO workspace_project_files (owner_id, project_id, kind, file_name, share_url)
          SELECT ${args.ownerId}::uuid, ${args.projectId}::uuid, 'source', ${shortName}, ${shareUrl}
          FROM pending_upload
          WHERE (SELECT count(*) FROM workspace_project_files f WHERE f.project_id = ${args.projectId}::uuid) < 100
          RETURNING id
        )
        UPDATE project_source_uploads AS upload
        SET project_id = ${args.projectId}::uuid,
            project_file_id = added_file.id,
            status = 'saved',
            updated_at = clock_timestamp()
        FROM added_file
        WHERE upload.id = ${upload.id}::uuid
        RETURNING added_file.id
      `),
    );
    const projectFileId = fileRows[0]?.id;
    if (!projectFileId) {
      const saved = rows<{ projectFileId: string }>(await db.execute(sql`
        SELECT project_file_id AS "projectFileId"
        FROM project_source_uploads
        WHERE id = ${upload.id}::uuid AND owner_id = ${args.ownerId}::uuid
          AND project_id = ${args.projectId}::uuid AND status = 'saved' AND ${paymentAccess}
      `))[0];
      if (saved?.projectFileId) {
        attached.push({ uploadId: upload.id, projectFileId: saved.projectFileId, fileName: upload.fileName });
        continue;
      }
      return { error: "This project has reached the 100-file limit." } as const;
    }
    await recordProjectUploadAudit(db, {
      uploadId: upload.id,
      ownerId: args.ownerId,
      projectId: args.projectId,
      actorId: args.actor.id,
      actorKey: args.actor.key,
      actorRole: args.actor.role,
      eventType: "upload_attached",
      status: "attached",
      fileName: upload.fileName,
      mime: upload.mime,
      bytes: upload.bytes,
      driveFileId: upload.driveFileId,
      paymentConfirmed: upload.paymentConfirmed,
      paymentSource: upload.paymentVerificationSource,
    });
    attached.push({ uploadId: upload.id, projectFileId, fileName: upload.fileName });
  }
  return { attached } as const;
}

export async function finalizeProjectSourceUpload(
  db: DatabaseClient,
  context: LoaderContext,
  actor: UploadActor,
  uploadId: string,
) {
  let session = await findUpload(db, actor, uploadId);
  if (session.status === "uploading") {
    await reconcileProjectSourceUploadStatus(db, context, actor, uploadId);
    session = await findUpload(db, actor, uploadId);
  }
  if (
    !["uploaded", "saved"].includes(session.status) ||
    session.receivedBytes !== session.bytes ||
    !safeGoogleDriveFileId(session.driveFileId)
  ) {
    throw new Response("The file is still uploading to Google Drive. Retry in a moment.", { status: 409 });
  }

  const payment = await verifyPaymentConfirmedForUpload(db, session.ownerId, {
    projectId: session.projectId,
    subscriptionId: session.subscriptionId,
  });
  if (!payment.confirmed && !canUploadSourcesBeforePayment(actor)) {
    await recordProjectUploadAudit(db, {
      uploadId: session.id,
      ownerId: session.ownerId,
      projectId: session.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_rejected",
      status: "denied",
      fileName: session.fileName,
      mime: session.mime,
      bytes: session.bytes,
      driveFileId: session.driveFileId,
      paymentConfirmed: false,
      reason: payment.reason,
    });
    throw new Response(payment.reason, { status: 403 });
  }

  const paymentSource = payment.confirmed ? payment.source : null;
  const token = await googleDriveAccessToken(db, context);
  await verifyGoogleDriveFile(session.driveFileId, session.bytes, session.mime, token);

  if (!session.driveVerified) {
    await db.execute(sql`
      UPDATE project_source_uploads
      SET drive_verified = true,
          payment_confirmed = ${payment.confirmed},
          payment_verification_source = ${paymentSource},
          uploaded_at = COALESCE(uploaded_at, clock_timestamp()),
          updated_at = clock_timestamp()
      WHERE id = ${session.id}::uuid AND owner_id = ${session.ownerId}::uuid
    `);
    await recordProjectUploadAudit(db, {
      uploadId: session.id,
      ownerId: session.ownerId,
      projectId: session.projectId,
      actorId: actor.id,
      actorKey: actor.key,
      actorRole: actor.role,
      eventType: "upload_completed",
      status: "completed",
      fileName: session.fileName,
      mime: session.mime,
      bytes: session.bytes,
      driveFileId: session.driveFileId,
      paymentConfirmed: payment.confirmed,
      paymentSource,
    });
  }

  let projectFileId = session.projectFileId;
  if (session.projectId && !projectFileId) {
    const attached = await attachUploadedFilesToProject(db, {
      projectId: session.projectId,
      ownerId: session.ownerId,
      uploadIds: [session.id],
      actor,
    });
    if ("error" in attached) throw new Response(attached.error, { status: 409 });
    projectFileId = attached.attached[0]?.projectFileId ?? null;
  }

  return {
    uploadId: session.id,
    projectId: session.projectId,
    projectFileId,
    fileName: session.fileName,
    mime: session.mime,
    bytes: session.bytes,
    driveFileId: session.driveFileId,
    driveVerified: true,
    paymentConfirmed: payment.confirmed,
    paymentVerificationSource: paymentSource,
    downloadUrl: projectSourceDownloadPath(session.id, actor.admin),
    status: session.projectId ? "saved" : "uploaded",
  };
}

export async function deleteProjectSourceUpload(
  db: DatabaseClient,
  context: LoaderContext,
  actor: UploadActor,
  uploadId: string,
) {
  if (!isWorkspaceRecordId(uploadId)) throw new Response("Upload not found.", { status: 404 });
  const upload = rows<StoredUploadRow>(
    await db.execute(sql`
      SELECT ${uploadColumns}
      FROM project_source_uploads
      WHERE id = ${uploadId}::uuid
        AND (${actor.admin} OR owner_id = ${actor.id}::uuid)
      LIMIT 1
    `),
  )[0];
  if (!upload) throw new Response("Uploaded file not found.", { status: 404 });

  if (upload.driveFileId && safeGoogleDriveFileId(upload.driveFileId)) {
    const token = await googleDriveAccessToken(db, context);
    await deleteGoogleDriveFile(upload.driveFileId, token);
  }
  if (upload.projectFileId) {
    await db.execute(sql`DELETE FROM workspace_project_files WHERE id = ${upload.projectFileId}::uuid`);
  }
  await db.execute(sql`
    UPDATE project_source_uploads
    SET status = 'deleted',
        drive_file_id = NULL,
        session_uri = NULL,
        lease_until = NULL,
        updated_at = clock_timestamp()
    WHERE id = ${upload.id}::uuid
  `);
  await recordProjectUploadAudit(db, {
    uploadId: upload.id,
    ownerId: upload.ownerId,
    projectId: upload.projectId,
    actorId: actor.id,
    actorKey: actor.key,
    actorRole: actor.role,
    eventType: "upload_deleted",
    status: "deleted",
    fileName: upload.fileName,
    mime: upload.mime,
    bytes: upload.bytes,
    driveFileId: upload.driveFileId,
    paymentConfirmed: upload.paymentConfirmed,
    paymentSource: upload.paymentVerificationSource,
  });
  return { deleted: true, uploadId: upload.id };
}

export async function downloadProjectSourceUpload(args: {
  db: DatabaseClient;
  context: LoaderContext;
  actor: UploadActor;
  uploadId: string;
  download?: boolean;
  range?: string | null;
  signal?: AbortSignal;
}) {
  const { db, context, actor, uploadId, download = false, range, signal } = args;
  if (!isWorkspaceRecordId(uploadId)) throw new Response("File not found.", { status: 404 });
  const upload = rows<StoredUploadRow>(
    await db.execute(sql`
      SELECT ${uploadColumns}
      FROM project_source_uploads
      WHERE id = ${uploadId}::uuid
        AND status IN ('uploaded', 'saved')
        AND drive_verified = true
        AND drive_file_id IS NOT NULL
        AND (
          ${actor.admin}
          OR (project_id IS NULL AND owner_id = ${actor.id}::uuid)
          OR (
            project_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM workspace_projects p
              WHERE p.id = project_source_uploads.project_id
                AND p.deleted_at IS NULL
                AND (
                  p.owner_id = ${actor.id}::uuid
                  OR (
                    EXISTS (
                      SELECT 1
                      FROM project_review_members m
                      JOIN users staff ON staff.id = m.user_id
                      WHERE m.project_id = p.id
                        AND m.user_id = ${actor.id}::uuid
                        AND staff.active
                        AND staff.deleted_at IS NULL
                        AND staff.role IN ('editor', 'project_manager')
                    )
                  )
                  OR (
                    EXISTS (
                      SELECT 1
                      FROM client_project_managers cpm
                      JOIN users manager ON manager.id = cpm.manager_id
                      WHERE cpm.client_id = p.owner_id
                        AND cpm.manager_id = ${actor.id}::uuid
                        AND manager.active
                        AND manager.deleted_at IS NULL
                        AND manager.role = 'project_manager'
                    )
                  )
                )
            )
          )
        )
      LIMIT 1
    `),
  )[0];
  if (!upload || !safeGoogleDriveFileId(upload.driveFileId)) {
    throw new Response("Uploaded file not found.", { status: 404 });
  }
  const paidAfterUpload = !upload.paymentConfirmed && upload.projectId && (
    await verifyPaymentConfirmedForUpload(db, upload.ownerId, { projectId: upload.projectId })
  ).confirmed;
  if (!upload.paymentConfirmed && !paidAfterUpload) {
    throw new Response("Files are locked until payment is confirmed.", { status: 403 });
  }
  const token = await googleDriveAccessToken(db, context);
  const response = await downloadGoogleDriveFile(upload.driveFileId, token, range, signal);
  const encodedName = encodeURIComponent(upload.fileName).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const previewable = !download && (upload.mime.startsWith("image/") || upload.mime.startsWith("video/") || upload.mime.startsWith("audio/") || upload.mime === "application/pdf");
  const headers = new Headers({
    "Content-Type": upload.mime,
    "Content-Disposition": `${previewable ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; media-src 'self'; img-src 'self' data:",
    "Referrer-Policy": "no-referrer",
    "Accept-Ranges": "bytes",
  });
  for (const header of ["Content-Range", "Content-Length"]) {
    const value = response.headers.get(header);
    if (value && /^[\x20-\x7e]+$/.test(value)) headers.set(header, value);
  }
  return new Response(response.body, { status: response.status, headers });
}

export async function loadProjectSourceUploadDetails(db: DatabaseClient, projectIds: string[]) {
  const validIds = projectIds.filter(isWorkspaceRecordId);
  if (!validIds.length) {
    return { uploads: [] as ProjectSourceUploadRecord[], audits: [] as ProjectFileUploadAuditRecord[] };
  }
  try {
    const idList = sql.join(validIds.map(id => sql`${id}::uuid`), sql`, `);
    const [uploads, audits] = await Promise.all([
      db.execute(sql`
        SELECT
          id,
          owner_id AS "ownerId",
          project_id AS "projectId",
          project_file_id AS "projectFileId",
          subscription_id AS "subscriptionId",
          actor_key AS "actorKey",
          file_name AS "fileName",
          mime,
          bytes::double precision AS bytes,
          received_bytes::double precision AS "receivedBytes",
          drive_file_id AS "driveFileId",
          drive_verified AS "driveVerified",
          status,
          payment_confirmed AS "paymentConfirmed",
          payment_verification_source AS "paymentVerificationSource",
          uploaded_at AS "uploadedAt",
          created_at AS "createdAt"
        FROM project_source_uploads
        WHERE project_id IN (${idList})
        ORDER BY created_at DESC
        LIMIT 250
      `).then(rows<ProjectSourceUploadRecord>),
      db.execute(sql`
        SELECT
          id,
          upload_id AS "uploadId",
          owner_id AS "ownerId",
          project_id AS "projectId",
          actor_id AS "actorId",
          actor_key AS "actorKey",
          actor_role AS "actorRole",
          event_type AS "eventType",
          status,
          file_name AS "fileName",
          mime,
          bytes::double precision AS bytes,
          storage_provider AS "storageProvider",
          drive_file_id AS "driveFileId",
          payment_confirmed AS "paymentConfirmed",
          payment_source AS "paymentSource",
          reason,
          created_at AS "createdAt"
        FROM project_file_upload_audits
        WHERE project_id IN (${idList})
        ORDER BY created_at DESC
        LIMIT 500
      `).then(rows<ProjectFileUploadAuditRecord>),
    ]);
    return { uploads, audits };
  } catch (error) {
    if (isMissingProjectSourceUploadSchema(error)) {
      return { uploads: [], audits: [] };
    }
    throw error;
  }
}
