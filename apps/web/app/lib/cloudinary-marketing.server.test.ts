import { afterEach, describe, expect, it, vi } from "vitest";
import { MARKETING_ASSET_CATEGORIES } from "./marketing-assets";
import {
  listCloudinaryMarketingImages,
  listCloudinaryMarketingVideos,
  MAX_MARKETING_VIDEO_BYTES,
  updateCloudinaryMarketingImage,
  updateCloudinaryMarketingVideo,
  uploadMarketingImageToCloudinary,
  uploadMarketingVideoToCloudinary,
} from "./cloudinary.server";

const context = { cf: { env: {
  CLOUDINARY_CLOUD_NAME: "test-cloud",
  CLOUDINARY_API_KEY: "test-key",
  CLOUDINARY_API_SECRET: "test-secret",
} } };
const videoContext = { cf: { env: {
  CLOUDINARY_VIDEO_CLOUD_NAME: "test-video-cloud",
  CLOUDINARY_VIDEO_API_KEY: "test-video-key",
  CLOUDINARY_VIDEO_API_SECRET: "test-video-secret",
} } };

afterEach(() => vi.unstubAllGlobals());

describe("marketing image uploads", () => {
  it("offers the supported social asset categories", () => {
    expect(MARKETING_ASSET_CATEGORIES).toEqual(["logo", "banner", "post", "story-reel", "thumbnail", "other"]);
  });

  it("rejects SVG files before reaching Cloudinary", async () => {
    const file = new File(["<svg></svg>"], "logo.svg", { type: "image/svg+xml" });
    await expect(uploadMarketingImageToCloudinary(file, "logo")).rejects.toThrow("Use a JPG, PNG, WebP, AVIF, or GIF image.");
  });

  it("rejects unknown asset categories before reaching Cloudinary", async () => {
    const file = new File(["image"], "post.png", { type: "image/png" });
    await expect(uploadMarketingImageToCloudinary(file, "untrusted" as never)).rejects.toThrow("Choose a valid marketing asset type.");
  });

  it("stores an initial readable title and type with new uploads", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      public_id: "edicut/marketing/logo/brand-mark",
      secure_url: "https://res.cloudinary.com/test-cloud/image/upload/brand-mark.png",
      bytes: 5,
    }));
    vi.stubGlobal("fetch", fetch);
    const file = new File(["image"], "brand_mark.final.png", { type: "image/png" });

    const asset = await uploadMarketingImageToCloudinary(file, "logo", context);
    const [, options] = fetch.mock.calls[0];
    const requestBody = options.body as FormData;

    expect(requestBody.get("context")).toBe("marketing_title=brand mark.final|marketing_category=logo");
    expect(asset.context?.custom).toEqual({ marketing_title: "brand mark.final", marketing_category: "logo" });
  });

  it("lists contextual metadata so edits survive reloads", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ resources: [{
      public_id: "edicut/marketing/logo/brand-mark",
      secure_url: "https://res.cloudinary.com/test-cloud/image/upload/brand-mark.png",
      bytes: 5,
      context: { custom: { marketing_title: "Brand mark", marketing_category: "logo" } },
    }] }));
    vi.stubGlobal("fetch", fetch);

    const assets = await listCloudinaryMarketingImages(context);
    expect(String(fetch.mock.calls[0][0])).toContain("context=true");
    expect(assets[0].context?.custom?.marketing_title).toBe("Brand mark");
  });

  it("loads assets beyond the first Cloudinary page", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ resources: [{ public_id: "first" }], next_cursor: "second+page" }))
      .mockResolvedValueOnce(Response.json({ resources: [{ public_id: "second" }] }));
    vi.stubGlobal("fetch", fetch);

    const assets = await listCloudinaryMarketingImages(context);
    expect(assets.map((asset) => asset.public_id)).toEqual(["first", "second"]);
    expect(new URL(String(fetch.mock.calls[1][0])).searchParams.get("next_cursor")).toBe("second+page");
  });

  it("updates only allow-listed marketing assets and safely encodes title metadata", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ public_id: "edicut/marketing/post/brand" }));
    vi.stubGlobal("fetch", fetch);

    await updateCloudinaryMarketingImage("edicut/marketing/logo/brand mark", "Brand | story = final", "post", context);

    const [url, options] = fetch.mock.calls[0];
    const params = new URLSearchParams(options.body as URLSearchParams);
    expect(url).toContain("/resources/image/upload/edicut/marketing/logo/brand%20mark");
    expect(options.method).toBe("POST");
    expect(params.get("context")).toBe("marketing_title=Brand \\| story \\= final|marketing_category=post");
  });

  it("rejects invalid metadata and assets outside the marketing folder before contacting Cloudinary", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await expect(updateCloudinaryMarketingImage("edicut/packages/cover", "Title", "logo", context)).rejects.toThrow("Only marketing library images can be updated.");
    await expect(updateCloudinaryMarketingImage("edicut/marketing/logo/mark", " ", "logo", context)).rejects.toThrow("Enter a title between 1 and 120 characters.");
    await expect(updateCloudinaryMarketingImage("edicut/marketing/logo/mark", "Title", "unknown" as never, context)).rejects.toThrow("Choose a valid marketing asset type.");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("marketing video uploads", () => {
  it("accepts only supported video files within the marketing size limit", async () => {
    await expect(uploadMarketingVideoToCloudinary(new File(["svg"], "image.svg", { type: "image/svg+xml" }), "other", videoContext))
      .rejects.toThrow("Use an MP4, WebM, or MOV video.");
    const oversized = new File(["video"], "long.mp4", { type: "video/mp4" });
    Object.defineProperty(oversized, "size", { value: MAX_MARKETING_VIDEO_BYTES + 1 });
    await expect(uploadMarketingVideoToCloudinary(oversized, "other", videoContext))
      .rejects.toThrow("Marketing videos must be 40 MB or smaller.");
  });

  it("uploads a video to the marketing folder with a signed category and title", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      public_id: "edicut/marketing/story-reel/client-intro",
      secure_url: "https://res.cloudinary.com/test-video-cloud/video/upload/client-intro.mp4",
      bytes: 5,
      duration: 2.4,
    }));
    vi.stubGlobal("fetch", fetch);
    const file = new File(["video"], "client_intro.mp4", { type: "video/mp4" });

    const asset = await uploadMarketingVideoToCloudinary(file, "story-reel", videoContext);
    const [url, options] = fetch.mock.calls[0];
    const requestBody = options.body as FormData;

    expect(String(url)).toContain("test-video-cloud/video/upload");
    expect(requestBody.get("folder")).toBe("edicut/marketing/story-reel");
    expect(requestBody.get("context")).toBe("marketing_title=client intro|marketing_category=story-reel");
    expect(asset.duration).toBe(2.4);
    expect(asset.context?.custom?.marketing_title).toBe("client intro");
  });

  it("lists and updates marketing videos through the video account", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ resources: [{
        public_id: "edicut/marketing/story-reel/client-intro",
        secure_url: "https://res.cloudinary.com/test-video-cloud/video/upload/client-intro.mp4",
        bytes: 5,
        context: { custom: { marketing_title: "Client intro", marketing_category: "story-reel" } },
      }] }))
      .mockResolvedValueOnce(Response.json({ public_id: "edicut/marketing/post/client-intro" }));
    vi.stubGlobal("fetch", fetch);

    const assets = await listCloudinaryMarketingVideos(videoContext);
    await updateCloudinaryMarketingVideo("edicut/marketing/story-reel/client intro", "New title", "post", videoContext);

    expect(String(fetch.mock.calls[0][0])).toContain("/resources/video/upload?prefix=edicut/marketing/");
    expect(assets[0].context?.custom?.marketing_title).toBe("Client intro");
    expect(String(fetch.mock.calls[1][0])).toContain("/resources/video/upload/edicut/marketing/story-reel/client%20intro");
  });

  it("rejects video metadata updates outside the marketing folder before contacting Cloudinary", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await expect(updateCloudinaryMarketingVideo("edicut/portfolio/video", "Title", "other", videoContext))
      .rejects.toThrow("Only marketing library videos can be updated.");
    expect(fetch).not.toHaveBeenCalled();
  });
});
