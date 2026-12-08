import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import type { DatabaseClient } from "@edicut/db/client";
import { validateProjectBrief } from "./client-intake";

const mocks = vi.hoisted(() => ({
  accessToken: vi.fn(),
  beginUpload: vi.fn(),
  encryptSecret: vi.fn(),
  decryptSecret: vi.fn(),
  sendUpload: vi.fn(),
  verifyFile: vi.fn(),
  downloadFile: vi.fn(),
  deleteFile: vi.fn(),
}));

vi.mock("./google-drive-storage.server", async (original) => ({
  ...(await original<typeof import("./google-drive-storage.server")>()),
  googleDriveAccessToken: mocks.accessToken,
  beginGoogleDriveUpload: mocks.beginUpload,
  encryptGoogleDriveSecret: mocks.encryptSecret,
  decryptGoogleDriveSecret: mocks.decryptSecret,
  sendGoogleDriveUpload: mocks.sendUpload,
  verifyGoogleDriveFile: mocks.verifyFile,
  downloadGoogleDriveFile: mocks.downloadFile,
  deleteGoogleDriveFile: mocks.deleteFile,
}));

import {
  downloadProjectSourceUpload,
  finalizeProjectSourceUpload,
  receiveProjectSourceUploadChunk,
  reconcileProjectSourceUploadStatus,
  startProjectSourceUpload,
  verifyPaymentConfirmedForUpload,
} from "./project-source-uploads.server";
import {
  extractProjectSourceUploadId,
  projectSourceDownloadPath,
  validateProjectSourceHeader,
  validateProjectSourceMetadata,
} from "./project-source-uploads";

const ownerId = "11111111-1111-4111-8111-111111111111";
const projectId = "22222222-2222-4222-8222-222222222222";
const subscriptionId = "33333333-3333-4333-8333-333333333333";
const uploadId = "44444444-4444-4444-8444-444444444444";
const projectFileId = "55555555-5555-4555-8555-555555555555";

const actor = {
  id: ownerId,
  key: `user:${ownerId}`,
  name: "Client User",
  role: "customer",
  admin: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.accessToken.mockResolvedValue("drive-token");
  mocks.beginUpload.mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc");
  mocks.encryptSecret.mockResolvedValue("v1.iv.cipher");
  mocks.decryptSecret.mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc");
  mocks.verifyFile.mockResolvedValue(undefined);
});

describe("project source uploads metadata, payment gate, Google Drive upload, and audit", () => {
  it("validates supported metadata, MIME aliases, and binary signatures", () => {
    const valid = validateProjectSourceMetadata("raw-clip.mov", "", 1024);
    expect(valid).toEqual({ fileName: "raw-clip.mov", mime: "video/quicktime", bytes: 1024 });
    const rejected = validateProjectSourceMetadata("script.exe", "application/x-msdownload", 1024);
    expect("error" in rejected).toBe(true);

    expect(validateProjectSourceHeader(new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]), "video/mp4")).toBe(true);
    expect(validateProjectSourceHeader(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00]), "video/mp4")).toBe(false);
    expect(projectSourceDownloadPath(uploadId, true)).toBe(`/api/project-source-uploads?operation=download&fileId=${uploadId}&scope=admin`);
    expect(extractProjectSourceUploadId(projectSourceDownloadPath(uploadId))).toBe(uploadId);
  });

  it("allows omitting footageUrl on brief only when uploadedFileIds are present", () => {
    const base = {
      projectType: "Video",
      title: "Product launch edit",
      objective: "Explain our launch features clearly for new users.",
      finishedMinutes: "5",
      footageUrl: "",
      instructions: "Clean pacing and crisp titles throughout.",
      aspectRatio: "16:9",
      resolution: "1080p",
      captions: "Burned-in",
      deadline: "2099-12-20",
    };
    const withoutFiles = new FormData();
    Object.entries(base).forEach(([k, v]) => withoutFiles.set(k, v));
    expect(validateProjectBrief(withoutFiles).errors?.footageUrl).toBeTruthy();

    const withFiles = new FormData();
    Object.entries(base).forEach(([k, v]) => withFiles.set(k, v));
    withFiles.append("uploadedFileIds", uploadId);
    const parsed = validateProjectBrief(withFiles);
    expect(parsed.errors).toBeUndefined();
    expect(parsed.value?.footageUrl).toBe("");
  });

  it("rejects file upload start before payment is confirmed and records a denied audit log", async () => {
    const executed: string[] = [];
    const db = {
      execute: vi.fn(async (query: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(query);
        executed.push(text);
        if (text.includes("FROM workspace_projects")) return [{ id: projectId, ownerId, billingStatus: "quote_requested" }];
        return [];
      }),
    } as unknown as Parameters<typeof verifyPaymentConfirmedForUpload>[0];

    await expect(
      startProjectSourceUpload({
        db,
        context: {} as never,
        actor,
        uploadId,
        projectId,
        rawName: "footage.mp4",
        rawMime: "video/mp4",
        bytes: 2048,
      }),
    ).rejects.toMatchObject({ status: 403 });

    expect(executed.some(q => q.includes("INSERT INTO project_file_upload_audits") && q.includes("upload_rejected"))).toBe(true);
  });

  it("starts upload in Google Drive and audits upload completion + project attachment when payment is confirmed", async () => {
    const executed: string[] = [];
    let stage: "start" | "finalize" = "start";
    const db = {
      execute: vi.fn(async (query: unknown) => {
        const text = JSON.stringify(query);
        executed.push(text);
        if (stage === "start") {
          if (text.includes("FROM workspace_projects")) return [{ id: projectId, ownerId, billingStatus: "paid" }];
          if (text.includes("totalBytes")) return [{ totalBytes: "0", projectCount: "0" }];
          if (text.includes("FROM project_source_uploads")) return [];
          return [{ id: uploadId }];
        }
        if (text.includes("FROM project_source_uploads") && !text.includes("INSERT")) {
          return [{
            id: uploadId,
            ownerId,
            projectId,
            projectFileId: null,
            subscriptionId: null,
            actorKey: actor.key,
            fileName: "footage.mp4",
            mime: "video/mp4",
            bytes: 2048,
            receivedBytes: 2048,
            sessionUri: null,
            driveFileId: "drive_file_123456",
            driveVerified: false,
            status: "uploaded",
            paymentConfirmed: true,
            paymentVerificationSource: "project_billing",
            leaseUntil: null,
            expiresAt: "2099-01-01T00:00:00.000Z",
            uploadedAt: "2026-12-05T15:00:00.000Z",
            createdAt: "2026-12-05T15:00:00.000Z",
          }];
        }
        if (text.includes("FROM workspace_projects")) return [{ id: projectId, ownerId, billingStatus: "paid" }];
        if (text.includes("INSERT INTO workspace_project_files")) return [{ id: projectFileId }];
        return [{ id: uploadId }];
      }),
    } as unknown as Parameters<typeof startProjectSourceUpload>[0]["db"];

    const started = await startProjectSourceUpload({
      db,
      context: {} as never,
      actor,
      uploadId,
      projectId,
      rawName: "footage.mp4",
      rawMime: "video/mp4",
      bytes: 2048,
    });
    expect(started).toEqual({ uploadId, offset: 0, status: "uploading" });
    expect(mocks.beginUpload).toHaveBeenCalledWith(
      "drive-token",
      2048,
      "video/mp4",
      "EdiCut source - footage.mp4",
      expect.stringContaining(projectId),
    );
    expect(executed.some(q => q.includes("INSERT INTO project_file_upload_audits") && q.includes("upload_started"))).toBe(true);

    stage = "finalize";
    const finalized = await finalizeProjectSourceUpload(db, {} as never, actor, uploadId);
    expect(finalized.driveVerified).toBe(true);
    expect(finalized.projectFileId).toBe(projectFileId);
    expect(finalized.downloadUrl).toBe(projectSourceDownloadPath(uploadId));
    expect(mocks.verifyFile).toHaveBeenCalledWith("drive_file_123456", 2048, "video/mp4", "drive-token");
    expect(executed.some(q => q.includes("INSERT INTO workspace_project_files"))).toBe(true);
    expect(executed.some(q => q.includes("INSERT INTO project_file_upload_audits") && q.includes("upload_completed"))).toBe(true);
    expect(executed.some(q => q.includes("INSERT INTO project_file_upload_audits") && q.includes("upload_attached"))).toBe(true);
  });

  it("downloads saved Drive uploads without SQL ambiguity and forces attachment when download=true", async () => {
    mocks.accessToken.mockResolvedValue("drive-token");
    mocks.downloadFile.mockResolvedValue(
      new Response("video-bytes", { status: 200, headers: { "Content-Length": "11" } }),
    );
    const executed: string[] = [];
    const db = {
      execute: vi.fn(async (statement: unknown) => {
        const text = new PgDialect().sqlToQuery(statement as never).sql;
        executed.push(text);
        return [{
          id: uploadId,
          ownerId,
          projectId,
          projectFileId: null,
          subscriptionId,
          actorKey: `user:${ownerId}`,
          fileName: "footage clip.mp4",
          mime: "video/mp4",
          bytes: 11,
          receivedBytes: 11,
          sessionUri: null,
          driveFileId: "drive_file_123456",
          driveVerified: true,
          status: "saved",
          paymentConfirmed: true,
          paymentVerificationSource: `subscription:${subscriptionId}`,
          leaseUntil: null,
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          uploadedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        }];
      }),
    } as unknown as Parameters<typeof downloadProjectSourceUpload>[0]["db"];

    const attachmentResponse = await downloadProjectSourceUpload({
      db,
      context: {} as never,
      actor: { id: ownerId, key: "admin:1", name: "Admin", role: "admin", admin: true },
      uploadId,
      download: true,
    });
    expect(executed[0]).not.toContain("LEFT JOIN workspace_projects");
    expect(attachmentResponse.status).toBe(200);
    expect(attachmentResponse.headers.get("Content-Disposition")).toContain("attachment;");
    expect(attachmentResponse.headers.get("Content-Disposition")).toContain("footage%20clip.mp4");

    const inlineResponse = await downloadProjectSourceUpload({
      db,
      context: {} as never,
      actor: { id: ownerId, key: "admin:1", name: "Admin", role: "admin", admin: true },
      uploadId,
    });
    expect(inlineResponse.headers.get("Content-Disposition")).toContain("inline;");
  });

  it("blocks downloading source uploads when payment is not confirmed", async () => {
    const db = {
      execute: vi.fn(async (statement: unknown) => !JSON.stringify(statement).includes("FROM project_source_uploads") ? [] : [{
        id: uploadId,
        ownerId,
        projectId,
        projectFileId: null,
        subscriptionId: null,
        actorKey: `user:${ownerId}`,
        fileName: "unpaid-footage.mp4",
        mime: "video/mp4",
        bytes: 11,
        receivedBytes: 11,
        sessionUri: null,
        driveFileId: "drive_file_123456",
        driveVerified: true,
        status: "saved",
        paymentConfirmed: false,
        paymentVerificationSource: null,
        leaseUntil: null,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        uploadedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      }]),
    } as unknown as Parameters<typeof downloadProjectSourceUpload>[0]["db"];

    await expect(
      downloadProjectSourceUpload({
        db,
        context: {} as never,
        actor: { id: "editor-1", key: "user:editor-1", name: "Editor", role: "editor", admin: false },
        uploadId,
        download: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

const sourceUploadDatabase = process.env.SOURCE_UPLOAD_TEST_DATABASE_URL;

describe.skipIf(!sourceUploadDatabase)("source upload authorization in PostgreSQL", () => {
  let sql: ReturnType<typeof postgres>;
  let db: DatabaseClient;

  beforeAll(async () => {
    const target = new URL(sourceUploadDatabase!);
    if (target.hostname !== "127.0.0.1" || target.pathname !== "/edicut_source_upload_test") {
      throw new Error("Source upload tests require the dedicated local disposable database.");
    }
    sql = postgres(sourceUploadDatabase!);
    db = drizzle(sql) as DatabaseClient;
    await sql.unsafe(`
      CREATE TABLE users (id uuid PRIMARY KEY, role text, active boolean DEFAULT true, deleted_at timestamptz);
      CREATE TABLE admin_users (id uuid PRIMARY KEY, role text, active boolean DEFAULT true);
      CREATE TABLE workspace_projects (id uuid PRIMARY KEY, owner_id uuid REFERENCES users(id), billing_status text);
      CREATE TABLE workspace_project_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid REFERENCES users(id), project_id uuid REFERENCES workspace_projects(id), kind text, file_name text, share_url text);
      CREATE TABLE customer_subscriptions (id uuid PRIMARY KEY, owner_id uuid, status text, deleted_at timestamptz, paid_at timestamptz, purchase_type text);
      CREATE TABLE project_intakes (project_id uuid, subscription_id uuid);
      CREATE TABLE purchase_entitlements (subscription_id uuid, used_units integer);
      CREATE TABLE client_project_managers (client_id uuid PRIMARY KEY, manager_id uuid);
      CREATE TABLE project_review_members (project_id uuid, user_id uuid);
    `);
    const migration = readFileSync(new URL("../../../../packages/db/drizzle/0039_project_source_uploads.sql", import.meta.url), "utf8");
    for (const statement of migration.split("--> statement-breakpoint")) await sql.unsafe(statement);
  });

  afterAll(async () => { await sql?.end(); });

  it("limits unpaid uploads to authorized staff and attaches each file once", async () => {
    const managerId = crypto.randomUUID(), adminId = crypto.randomUUID();
    const manager = { id: managerId, key: `user:${managerId}`, name: "Manager", role: "project_manager", admin: false };
    const admin = { id: adminId, key: `admin:${adminId}`, name: "Admin", role: "admin", admin: true };
    await sql`INSERT INTO users (id, role) VALUES (${ownerId}, 'customer'), (${managerId}, 'project_manager')`;
    await sql`INSERT INTO admin_users (id, role) VALUES (${adminId}, 'admin')`;
    await sql`INSERT INTO workspace_projects VALUES (${projectId}, ${ownerId}, 'quote_requested')`;
    const bytes = Uint8Array.of(0, 0, 0, 16, 102, 116, 121, 112, 0, 0, 0, 0, 0, 0, 0, 0);
    const upload = { db, context: {} as never, projectId, rawName: "footage.mp4", rawMime: "video/mp4", bytes: bytes.length };

    await expect(startProjectSourceUpload({ ...upload, actor, uploadId })).rejects.toMatchObject({ status: 403 });
    await expect(startProjectSourceUpload({ ...upload, actor: manager, uploadId })).rejects.toMatchObject({ status: 404 });
    await sql`INSERT INTO client_project_managers VALUES (${ownerId}, ${managerId})`;

    for (const uploader of [admin, manager]) {
      const id = crypto.randomUUID();
      await expect(startProjectSourceUpload({ ...upload, actor: uploader, uploadId: id })).resolves.toMatchObject({ status: "uploading" });
      await expect(reconcileProjectSourceUploadStatus(db, upload.context, actor, id)).rejects.toMatchObject({ status: 404 });
      if (!uploader.admin) {
        await sql`DELETE FROM client_project_managers WHERE client_id = ${ownerId}`;
        await expect(reconcileProjectSourceUploadStatus(db, upload.context, uploader, id)).rejects.toMatchObject({ status: 404 });
        await sql`INSERT INTO client_project_managers VALUES (${ownerId}, ${managerId})`;
      }

      mocks.sendUpload.mockResolvedValueOnce(Response.json({ id: `file_${id}`, size: String(bytes.length) }));
      const request = new Request("https://example.test/upload", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-Project-Upload-Offset": "0" },
        body: bytes,
      });
      await expect(receiveProjectSourceUploadChunk({ db, context: upload.context, actor: uploader, uploadId: id, request })).resolves.toMatchObject({ status: "uploaded" });
      const completed = await Promise.all([
        finalizeProjectSourceUpload(db, upload.context, uploader, id),
        finalizeProjectSourceUpload(db, upload.context, uploader, id),
      ]);
      expect(completed[0]).toMatchObject({ status: "saved", paymentConfirmed: false });
      expect(completed[0].projectFileId).toBeTruthy();
      expect(completed[1].projectFileId).toBe(completed[0].projectFileId);
      expect(await sql`SELECT owner_id, actor_key, payment_confirmed FROM project_source_uploads WHERE id = ${id}`).toMatchObject([
        { owner_id: ownerId, actor_key: uploader.key, payment_confirmed: false },
      ]);
      await expect(downloadProjectSourceUpload({ db, context: upload.context, actor, uploadId: id })).rejects.toMatchObject({ status: 403 });
    }

    expect(await sql`SELECT id FROM workspace_project_files WHERE project_id = ${projectId}`).toHaveLength(2);
    await sql`UPDATE workspace_projects SET billing_status = 'paid' WHERE id = ${projectId}`;
    const [saved] = await sql`SELECT id FROM project_source_uploads WHERE project_id = ${projectId} LIMIT 1`;
    mocks.downloadFile.mockResolvedValueOnce(new Response(bytes));
    await expect(downloadProjectSourceUpload({ db, context: upload.context, actor, uploadId: saved.id })).resolves.toMatchObject({ status: 200 });
  });
});
