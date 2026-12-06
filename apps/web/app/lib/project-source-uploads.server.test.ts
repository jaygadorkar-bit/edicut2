import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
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
      execute: vi.fn(async () => [{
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
