import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const textRows = vi.fn(async () => [{
    id: "00000000-0000-0000-0000-000000000001",
    title: "Intro email",
    category: "client-outreach",
    content: "Hello, we help creators publish consistently.",
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-01T00:00:00Z"),
  }]);
  const orderBy = vi.fn(() => textRows());
  const select = vi.fn(() => ({ from: () => ({ orderBy }) }));
  const insertReturning = vi.fn(async () => [{ id: "00000000-0000-0000-0000-000000000002" }]);
  const insertValues = vi.fn(() => ({ returning: insertReturning }));
  const insert = vi.fn(() => ({ values: insertValues }));
  const updateReturning = vi.fn(async () => [{ id: "00000000-0000-0000-0000-000000000001" }]);
  const updateWhere = vi.fn(() => ({ returning: updateReturning }));
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const deleteReturning = vi.fn(async () => [{ id: "00000000-0000-0000-0000-000000000001" }]);
  const deleteWhere = vi.fn(() => ({ returning: deleteReturning }));
  const remove = vi.fn(() => ({ where: deleteWhere }));
  const db = { select, insert, update, delete: remove };
  const admin = { id: "admin-1", name: "Admin", email: "admin@example.com", role: "admin", active: true };
  return {
    db,
    admin,
    textRows,
    orderBy,
    select,
    insert,
    insertValues,
    insertReturning,
    update,
    updateSet,
    updateWhere,
    updateReturning,
    remove,
    deleteWhere,
    deleteReturning,
    getDbFromContext: vi.fn(() => db),
    requireAdminUser: vi.fn(async () => admin),
    listCloudinaryMarketingImages: vi.fn(async () => [{ public_id: "edicut/marketing/logo/brand", secure_url: "https://cdn.example/brand.png", bytes: 5 }]),
    listCloudinaryMarketingVideos: vi.fn(async () => [{ public_id: "edicut/marketing/story-reel/intro", secure_url: "https://cdn.example/intro.mp4", bytes: 8 }]),
    uploadMarketingVideoToCloudinary: vi.fn(async () => ({ public_id: "edicut/marketing/story-reel/new", secure_url: "https://cdn.example/new.mp4", bytes: 8 })),
    updateCloudinaryMarketingVideo: vi.fn(async () => {}),
    deleteCloudinaryVideos: vi.fn(async () => {}),
  };
});

vi.mock("../lib/db.server", () => ({ getDbFromContext: mocks.getDbFromContext }));
vi.mock("../lib/session.server", () => ({ requireAdminUser: mocks.requireAdminUser }));
vi.mock("../lib/usage-protection.server", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/usage-protection.server")>(),
  consumeUsageLimit: async () => "allowed",
}));
vi.mock("../lib/cloudinary.server", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/cloudinary.server")>(),
  listCloudinaryMarketingImages: mocks.listCloudinaryMarketingImages,
  listCloudinaryMarketingVideos: mocks.listCloudinaryMarketingVideos,
  uploadMarketingVideoToCloudinary: mocks.uploadMarketingVideoToCloudinary,
  updateCloudinaryMarketingVideo: mocks.updateCloudinaryMarketingVideo,
  deleteCloudinaryVideos: mocks.deleteCloudinaryVideos,
}));

import { action, loader } from "./admin-marketing-materials";

const TEXT_ID = "00000000-0000-0000-0000-000000000001";
const NEW_TEXT_ID = "00000000-0000-0000-0000-000000000002";

function loaderArgs() {
  const request = new Request("https://edicut.test/site/node-logmin/marketing-materials");
  return { request, params: {}, context: {} } as Parameters<typeof loader>[0];
}

function actionArgs(intent: string, fields: Record<string, string | File> = {}) {
  const form = new FormData();
  form.set("intent", intent);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  const url = new URL("https://edicut.test/site/node-logmin/marketing-materials");
  const request = new Request(url, { method: "POST", headers: { Origin: url.origin }, body: form });
  return { request, params: {}, context: {} } as Parameters<typeof action>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.textRows.mockResolvedValue([{
    id: TEXT_ID,
    title: "Intro email",
    category: "client-outreach",
    content: "Hello, we help creators publish consistently.",
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-01T00:00:00Z"),
  }]);
  mocks.insertReturning.mockResolvedValue([{ id: NEW_TEXT_ID }]);
  mocks.updateReturning.mockResolvedValue([{ id: TEXT_ID }]);
  mocks.deleteReturning.mockResolvedValue([{ id: TEXT_ID }]);
  mocks.listCloudinaryMarketingImages.mockResolvedValue([{ public_id: "edicut/marketing/logo/brand", secure_url: "https://cdn.example/brand.png", bytes: 5 }]);
  mocks.listCloudinaryMarketingVideos.mockResolvedValue([{ public_id: "edicut/marketing/story-reel/intro", secure_url: "https://cdn.example/intro.mp4", bytes: 8 }]);
});

describe("marketing materials page data", () => {
  it("loads images, videos, and saved text through their existing stores", async () => {
    const result = await loader(loaderArgs());
    expect(result).toMatchObject({
      assets: [{ public_id: "edicut/marketing/logo/brand" }],
      videos: [{ public_id: "edicut/marketing/story-reel/intro" }],
      textMaterials: [{ id: TEXT_ID, title: "Intro email" }],
      errors: [],
    });
    expect(mocks.requireAdminUser).toHaveBeenCalledOnce();
  });

  it("keeps other materials available if one media connection is unavailable", async () => {
    mocks.listCloudinaryMarketingVideos.mockRejectedValueOnce(new Error("video account offline"));

    const result = await loader(loaderArgs());
    expect(result).toMatchObject({
      assets: [{ public_id: "edicut/marketing/logo/brand" }],
      videos: [],
      textMaterials: [{ id: TEXT_ID }],
      errors: ["Videos could not be loaded. Check the video media connection and refresh."],
    });
  });
});

describe("marketing text actions", () => {
  it("creates trimmed text materials", async () => {
    const result = await action(actionArgs("create-text-material", {
      title: "  Intro email  ",
      category: "client-outreach",
      content: "  Hello, we help creators publish consistently.  ",
    }));

    expect(result).toMatchObject({ success: "Note saved.", savedTextMaterialId: NEW_TEXT_ID });
    expect(mocks.insertValues).toHaveBeenCalledWith({ title: "Intro email", category: "client-outreach", content: "Hello, we help creators publish consistently." });
  });

  it("names pasted notes from the first line when the title is omitted", async () => {
    const content = "Follow-up after the call\n\nHere's the agreed next step.";
    const result = await action(actionArgs("create-text-material", { category: "email", content }));
    expect(result).toMatchObject({ success: "Note saved.", savedTextMaterialId: NEW_TEXT_ID });
    expect(mocks.insertValues).toHaveBeenCalledWith({ title: "Follow-up after the call", category: "email", content });
  });

  it("rejects invalid text before writing", async () => {
    const result = await action(actionArgs("create-text-material", {
      title: " ",
      category: "unknown",
      content: " ",
    }));

    expect(result).toMatchObject({ error: expect.stringContaining("Enter note text") });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("updates and deletes only valid material IDs", async () => {
    const updated = await action(actionArgs("update-text-material", {
      id: TEXT_ID,
      title: "Follow-up",
      category: "email",
      content: "A short follow-up note.",
    }));
    expect(updated).toMatchObject({ success: "Note updated.", savedTextMaterialId: TEXT_ID });
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({ title: "Follow-up", category: "email", content: "A short follow-up note." }));

    const invalidDelete = await action(actionArgs("delete-text-material", { id: "not-a-uuid" }));
    expect(invalidDelete).toMatchObject({ error: expect.stringContaining("valid text material") });
    expect(mocks.remove).not.toHaveBeenCalled();

    const deleted = await action(actionArgs("delete-text-material", { id: TEXT_ID }));
    expect(deleted).toMatchObject({ success: "Text material deleted." });
    expect(mocks.deleteWhere).toHaveBeenCalledOnce();
  });
});

describe("marketing video actions", () => {
  it("uploads one video and deletes only videos from the marketing folder", async () => {
    const file = new File(["video"], "intro.mp4", { type: "video/mp4" });
    const uploaded = await action(actionArgs("upload-marketing-video", { category: "story-reel", file }));
    expect(uploaded).toMatchObject({ success: "Marketing video uploaded." });
    expect(mocks.uploadMarketingVideoToCloudinary).toHaveBeenCalledOnce();
    expect(mocks.uploadMarketingVideoToCloudinary.mock.calls[0][0]).toMatchObject({ name: "intro.mp4", type: "video/mp4", size: file.size });
    expect(mocks.uploadMarketingVideoToCloudinary.mock.calls[0].slice(1)).toEqual(["story-reel", {}]);

    const updated = await action(actionArgs("update-marketing-video", {
      publicId: "edicut/marketing/story-reel/intro",
      title: "Client introduction",
      category: "post",
    }));
    expect(updated).toMatchObject({ success: "Marketing video details saved." });
    expect(mocks.updateCloudinaryMarketingVideo).toHaveBeenCalledWith("edicut/marketing/story-reel/intro", "Client introduction", "post", {});

    const outsideFolder = await action(actionArgs("delete-marketing-video", { publicId: "edicut/portfolio/intro" }));
    expect(outsideFolder).toMatchObject({ error: expect.stringContaining("marketing library") });
    expect(mocks.deleteCloudinaryVideos).not.toHaveBeenCalled();

    const deleted = await action(actionArgs("delete-marketing-video", { publicId: "edicut/marketing/story-reel/intro" }));
    expect(deleted).toMatchObject({ success: "Marketing video deleted." });
    expect(mocks.deleteCloudinaryVideos).toHaveBeenCalledWith(["edicut/marketing/story-reel/intro"], {});
  });
});
