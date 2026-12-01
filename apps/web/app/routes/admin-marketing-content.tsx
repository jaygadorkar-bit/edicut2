import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { desc, eq } from "drizzle-orm";
import { ArrowDownToLine, Check, Copy, FileImage, FileText, Pencil, Plus, Search, Trash2, Upload, Video, X } from "lucide-react";
import { AdminPanelShell } from "../components/AdminPanelShell";
import { Select } from "../components/Select";
import { marketingTextMaterials } from "@edicut/db/schema";
import { getDbFromContext } from "../lib/db.server";
import { toPublicAdminUser } from "../lib/admin-public";
import { requireAdminUser } from "../lib/session.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import {
  deleteCloudinaryImages,
  deleteCloudinaryVideos,
  listCloudinaryMarketingImages,
  listCloudinaryMarketingVideos,
  updateCloudinaryMarketingImage,
  uploadMarketingImageToCloudinary,
  uploadMarketingVideoToCloudinary,
  type CloudinaryImageResource,
  type CloudinaryVideoResource,
} from "../lib/cloudinary.server";
import { MARKETING_ASSET_CATEGORIES, type MarketingAssetCategory } from "../lib/marketing-assets";
import { MARKETING_TEXT_CATEGORIES, marketingTextCategoryLabels, marketingTextMaterialSchema, type MarketingTextCategory } from "../lib/marketing-text-materials";
import { optimizeCloudinaryUrl } from "../lib/cloudinary";
import { MAX_MARKETING_UPLOAD_BODY_BYTES } from "../lib/usage-protection.server";
import "../styles/admin-marketing-content.css";

const MAX_UPLOAD_COUNT = 8;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BATCH_BYTES = 40 * 1024 * 1024;
const MAX_VIDEO_FILE_BYTES = 40 * 1024 * 1024;
const MAX_FORM_BYTES = MAX_MARKETING_UPLOAD_BODY_BYTES;
const MARKETING_FOLDER_PREFIX = "edicut/marketing/";

const categoryLabels: Record<MarketingAssetCategory, string> = {
  logo: "Logo",
  banner: "Banner",
  post: "Social post",
  "story-reel": "Story / Reel",
  thumbnail: "Video thumbnail",
  other: "Other",
};

const knownAssetTitles: Record<string, string> = {
  g8tmlbnscbltk5gnodc8: "Homepage banner — Video editing for your next YouTube upload",
  tsakxlef2ivr6sre6ebb: "YouTube channel cover — Your next YouTube upload",
  zfnib0dppganawstsfzz: "Profile picture — EdiCut logo",
  atbk4ecsa3kvkfaawaet: "Facebook post — More creating, less managing",
  ublrmjfc3f7ktecxhvwx: "Instagram post — Your story, well told",
  vgyro6qnxutpsumn6srx: "TikTok Reel cover — Raw footage, ready to share",
  i1rdaxkdoigbfsoydxpc: "YouTube thumbnail — Make every frame count",
  jb0yx5gmkbqi2cyflqyz: "Profile picture — Black background",
  pmpdh6kyl9cegzsmypux: "Profile picture — Red Cut, white clapper",
  sz6cjh5itkiahpouffji: "Profile picture — Black Cut, white clapper",
};

export const meta: MetaFunction = () => [
  { title: "Marketing materials | EdiCut Admin" },
  { name: "robots", content: "noindex,nofollow" },
];

export function headers() {
  return { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive" };
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context, new URL(request.url).pathname);
  const [imagesResult, videosResult, textResult] = await Promise.allSettled([
    listCloudinaryMarketingImages(context),
    listCloudinaryMarketingVideos(context),
    db.select().from(marketingTextMaterials).orderBy(desc(marketingTextMaterials.updatedAt)),
  ]);
  const errors: string[] = [];
  if (imagesResult.status === "rejected") {
    console.error("Marketing image library load failed:", imagesResult.reason);
    errors.push("Images could not be loaded. Check the image media connection and refresh.");
  }
  if (videosResult.status === "rejected") {
    console.error("Marketing video library load failed:", videosResult.reason);
    errors.push("Videos could not be loaded. Check the video media connection and refresh.");
  }
  if (textResult.status === "rejected") {
    console.error("Marketing text library load failed:", textResult.reason);
    errors.push("Text materials could not be loaded. Check the database setup and refresh.");
  }

  return {
    admin: toPublicAdminUser(admin),
    assets: imagesResult.status === "fulfilled" ? imagesResult.value : [] as CloudinaryImageResource[],
    videos: videosResult.status === "fulfilled" ? videosResult.value : [] as CloudinaryVideoResource[],
    textMaterials: textResult.status === "fulfilled" ? textResult.value : [],
    errors,
  };
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) return forbiddenMutation();
  const db = getDbFromContext(context);
  await requireAdminUser(request, db, context, new URL(request.url).pathname);
  const form = await readMutationForm(request, MAX_FORM_BYTES);
  if (!form) return { error: "The request was too large or could not be read. Choose fewer or smaller files and retry." };

  const intent = String(form.get("intent") || "");
  if (intent === "upload-marketing-assets") {
    const category = String(form.get("category") || "") as MarketingAssetCategory;
    if (!MARKETING_ASSET_CATEGORIES.includes(category)) return { error: "Choose an asset type before uploading." };

    const files = form.getAll("files").filter((value): value is File => value instanceof File && value.size > 0);
    if (!files.length) return { error: "Choose at least one image to upload." };
    if (files.length > MAX_UPLOAD_COUNT) return { error: `Upload up to ${MAX_UPLOAD_COUNT} images at a time.` };
    if (files.some((file) => file.size > MAX_FILE_BYTES) || files.reduce((total, file) => total + file.size, 0) > MAX_BATCH_BYTES) {
      return { error: "Each image must be 10 MB or smaller, with at most 40 MB total per upload." };
    }

    const results = await Promise.allSettled(files.map((file) => uploadMarketingImageToCloudinary(file, category, context)));
    const uploaded = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    if (results.some((result) => result.status === "rejected")) {
      try {
        if (uploaded.length) await deleteCloudinaryImages(uploaded.map((asset) => asset.public_id), context);
        return { error: "Some images could not be uploaded. Successful uploads were removed; check the file types and try again." };
      } catch (error) {
        console.error("Marketing image rollback failed:", error);
        return { error: "Some images could not be uploaded, and cleanup was incomplete. Check the marketing library for unused uploads." };
      }
    }
    return { success: `Uploaded ${uploaded.length} ${categoryLabels[category].toLowerCase()} asset${uploaded.length === 1 ? "" : "s"}.` };
  }

  if (intent === "upload-marketing-video") {
    const category = String(form.get("category") || "") as MarketingAssetCategory;
    const file = form.get("file");
    if (!MARKETING_ASSET_CATEGORIES.includes(category)) return { error: "Choose an asset type before uploading." };
    if (!(file instanceof File) || !file.size) return { error: "Choose a video to upload." };
    if (file.size > MAX_VIDEO_FILE_BYTES) return { error: "Marketing videos must be 40 MB or smaller." };

    try {
      const asset = await uploadMarketingVideoToCloudinary(file, category, context);
      return { success: "Marketing video uploaded.", uploadedVideoId: asset.public_id };
    } catch (error) {
      console.error("Marketing video upload failed:", error);
      return { error: error instanceof Error ? error.message : "Marketing video upload failed." };
    }
  }

  if (intent === "create-text-material" || intent === "update-text-material") {
    const parsed = marketingTextMaterialSchema.safeParse({
      title: form.get("title"),
      category: form.get("category"),
      content: form.get("content"),
    });
    if (!parsed.success) return { error: "Add a title, choose a category, and enter text up to 20,000 characters.", intent };

    try {
      if (intent === "create-text-material") {
        const [saved] = await db.insert(marketingTextMaterials).values(parsed.data).returning({ id: marketingTextMaterials.id });
        if (!saved) return { error: "The text material could not be saved. Try again.", intent };
        return { success: "Text material saved.", savedTextMaterialId: saved.id, intent };
      }

      const id = String(form.get("id") || "");
      if (!isUuid(id)) return { error: "Choose a valid text material to update.", intent };
      const [saved] = await db.update(marketingTextMaterials)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(marketingTextMaterials.id, id))
        .returning({ id: marketingTextMaterials.id });
      if (!saved) return { error: "This text material was not found. Refresh and try again.", intent };
      return { success: "Text material updated.", savedTextMaterialId: saved.id, intent };
    } catch (error) {
      console.error("Marketing text material save failed:", error);
      return { error: "The text material could not be saved. Check the database setup and try again.", intent };
    }
  }

  if (intent === "delete-text-material") {
    const id = String(form.get("id") || "");
    if (!isUuid(id)) return { error: "Choose a valid text material to delete." };
    try {
      const deleted = await db.delete(marketingTextMaterials).where(eq(marketingTextMaterials.id, id)).returning({ id: marketingTextMaterials.id });
      if (!deleted.length) return { error: "This text material was not found. Refresh and try again." };
      return { success: "Text material deleted.", deletedTextMaterialId: id };
    } catch (error) {
      console.error("Marketing text material delete failed:", error);
      return { error: "The text material could not be deleted. Refresh and try again." };
    }
  }

  if (intent === "update-marketing-asset") {
    const publicId = String(form.get("publicId") || "");
    const title = String(form.get("title") || "").trim();
    const category = String(form.get("category") || "") as MarketingAssetCategory;
    if (!publicId.startsWith(MARKETING_FOLDER_PREFIX)) return { error: "Select an image from the marketing library.", intent };
    if (!title || title.length > 120 || /[\u0000-\u001F\u007F]/.test(title)) {
      return { error: "Enter a title between 1 and 120 characters.", intent, errorPublicId: publicId };
    }
    if (!MARKETING_ASSET_CATEGORIES.includes(category)) return { error: "Choose an asset type from the list.", intent, errorPublicId: publicId };

    try {
      const available = await listCloudinaryMarketingImages(context);
      if (!available.some((asset) => asset.public_id === publicId && asset.public_id.startsWith(MARKETING_FOLDER_PREFIX))) {
        return { error: "This image is no longer in the marketing library. Refresh and try again.", intent, errorPublicId: publicId };
      }
      await updateCloudinaryMarketingImage(publicId, title, category, context);
      return { success: "Marketing asset details saved.", updatedPublicId: publicId, intent };
    } catch (error) {
      console.error("Marketing asset update failed:", error);
      return { error: "The marketing asset details could not be saved. Refresh and try again.", intent, errorPublicId: publicId };
    }
  }

  if (intent === "delete-marketing-assets") {
    const publicIds = Array.from(new Set(form.getAll("publicIds").map(String).filter(Boolean)));
    if (!publicIds.length) return { error: "Select at least one asset to delete." };
    if (publicIds.length > 100) return { error: "Delete up to 100 assets at a time." };

    try {
      const available = await listCloudinaryMarketingImages(context);
      const selected = publicIds.map((publicId) => available.find((asset) => asset.public_id === publicId));
      if (selected.some((asset) => !asset || !asset.public_id.startsWith(MARKETING_FOLDER_PREFIX))) {
        return { error: "Some selected assets are no longer in this library. Refresh and select them again." };
      }
      await deleteCloudinaryImages(publicIds, context);
      return { success: `Deleted ${publicIds.length} asset${publicIds.length === 1 ? "" : "s"}.` };
    } catch (error) {
      console.error("Marketing asset delete failed:", error);
      return { error: "The selected assets could not be deleted. Refresh and try again." };
    }
  }

  if (intent === "delete-marketing-video") {
    const publicId = String(form.get("publicId") || "");
    if (!publicId.startsWith(MARKETING_FOLDER_PREFIX)) return { error: "Select a video from the marketing library." };
    try {
      const available = await listCloudinaryMarketingVideos(context);
      if (!available.some((asset) => asset.public_id === publicId && asset.public_id.startsWith(MARKETING_FOLDER_PREFIX))) {
        return { error: "This video is no longer in the marketing library. Refresh and try again." };
      }
      await deleteCloudinaryVideos([publicId], context);
      return { success: "Marketing video deleted." };
    } catch (error) {
      console.error("Marketing video delete failed:", error);
      return { error: "The marketing video could not be deleted. Refresh and try again." };
    }
  }

  return { error: "Unknown marketing library action." };
}

export default function AdminMarketingContentPage() {
  const { admin, assets, videos, textMaterials, errors: loaderErrors } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState("");
  const [copiedTextMaterialId, setCopiedTextMaterialId] = useState("");
  const [copyError, setCopyError] = useState(false);
  const [lightboxAsset, setLightboxAsset] = useState<CloudinaryImageResource | null>(null);
  const [editAsset, setEditAsset] = useState<CloudinaryImageResource | null>(null);
  const [editingTextMaterial, setEditingTextMaterial] = useState<typeof marketingTextMaterials.$inferSelect | null>(null);
  const [textEditorOpen, setTextEditorOpen] = useState(false);
  const lightboxDialogRef = useRef<HTMLDialogElement>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const textDialogRef = useRef<HTMLDialogElement>(null);
  const editTitleRef = useRef<HTMLInputElement>(null);
  const textTitleRef = useRef<HTMLInputElement>(null);
  const busy = navigation.state !== "idle";

  useEffect(() => {
    const dialog = lightboxDialogRef.current;
    if (lightboxAsset && dialog && !dialog.open) dialog.showModal();
  }, [lightboxAsset]);

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (editAsset && dialog && !dialog.open) {
      dialog.showModal();
      editTitleRef.current?.focus();
    }
  }, [editAsset]);

  useEffect(() => {
    const dialog = textDialogRef.current;
    if (textEditorOpen && dialog && !dialog.open) {
      dialog.showModal();
      textTitleRef.current?.focus();
    }
  }, [textEditorOpen]);

  useEffect(() => {
    if (actionData && "updatedPublicId" in actionData) {
      if (editDialogRef.current?.open) editDialogRef.current.close();
      setEditAsset(null);
    }
  }, [actionData]);

  useEffect(() => {
    if (actionData && "savedTextMaterialId" in actionData) {
      if (textDialogRef.current?.open) textDialogRef.current.close();
      setTextEditorOpen(false);
      setEditingTextMaterial(null);
    }
  }, [actionData]);

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();
    return assets.filter((asset) => {
      const category = assetCategory(asset);
      const title = titleForAsset(asset).toLowerCase();
      return (categoryFilter === "all" || category === categoryFilter)
        && (!query || title.includes(query) || asset.public_id.toLowerCase().includes(query));
    });
  }, [assets, categoryFilter, search]);

  function toggleAsset(publicId: string) {
    setSelectedIds((previous) => previous.includes(publicId) ? previous.filter((id) => id !== publicId) : [...previous, publicId]);
  }

  function toggleVisibleAssets() {
    const visibleIds = filteredAssets.map((asset) => asset.public_id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds((previous) => allVisibleSelected
      ? previous.filter((id) => !visibleIds.includes(id))
      : Array.from(new Set([...previous, ...visibleIds])));
  }

  async function copyAssetUrl(asset: CloudinaryImageResource) {
    try {
      await navigator.clipboard.writeText(asset.secure_url);
      setCopiedId(asset.public_id);
      setCopyError(false);
      window.setTimeout(() => setCopiedId((current) => current === asset.public_id ? "" : current), 1800);
    } catch {
      setCopyError(true);
      setCopiedId("");
    }
  }

  async function copyVideoUrl(asset: CloudinaryVideoResource) {
    try {
      await navigator.clipboard.writeText(asset.secure_url);
      setCopiedId(asset.public_id);
      setCopyError(false);
      window.setTimeout(() => setCopiedId((current) => current === asset.public_id ? "" : current), 1800);
    } catch {
      setCopyError(true);
      setCopiedId("");
    }
  }

  async function copyTextMaterial(material: typeof textMaterials[number]) {
    try {
      await navigator.clipboard.writeText(material.content);
      setCopiedTextMaterialId(material.id);
      setCopyError(false);
      window.setTimeout(() => setCopiedTextMaterialId((current) => current === material.id ? "" : current), 1800);
    } catch {
      setCopyError(true);
      setCopiedTextMaterialId("");
    }
  }

  function openTextEditor(material: typeof textMaterials[number] | null = null) {
    setEditingTextMaterial(material);
    setTextEditorOpen(true);
  }

  function closeTextEditor() {
    if (textDialogRef.current?.open) textDialogRef.current.close();
    setTextEditorOpen(false);
    setEditingTextMaterial(null);
  }

  function closeLightbox() {
    if (lightboxDialogRef.current?.open) lightboxDialogRef.current.close();
    else setLightboxAsset(null);
  }

  return (
    <AdminPanelShell title="Marketing materials" activeTab="marketing-materials" account={{ name: admin.name || admin.email, detail: admin.email }}>
      <main className="admin-mobile-route admin-mobile-route--marketing marketing-content-page">
        <header className="marketing-content-heading">
          <div>
            <p className="marketing-content-eyebrow">Client outreach workspace</p>
            <h1>Marketing materials</h1>
          </div>
          <div className="marketing-content-heading__actions">
            <div className="marketing-content-count" aria-label={`${assets.length} images, ${videos.length} videos, and ${textMaterials.length} text materials`}>
              <FileImage size={17} aria-hidden="true" />
              <Video size={17} aria-hidden="true" />
              <FileText size={17} aria-hidden="true" />
              <span><strong>{assets.length + videos.length + textMaterials.length}</strong> saved materials</span>
            </div>
            <button type="button" className="marketing-primary-button marketing-add-text-button" onClick={() => openTextEditor()}>
              <Plus size={17} aria-hidden="true" />Add text
            </button>
          </div>
        </header>

        {loaderErrors.map((error) => <p key={error} className="marketing-content-notice marketing-content-notice--error" role="alert">{error}</p>)}
        {actionData && "error" in actionData ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">{actionData.error}</p> : null}
        {actionData && "success" in actionData ? <p className="marketing-content-notice marketing-content-notice--success" role="status">{actionData.success}</p> : null}
        {copyError ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">Could not copy that material. Try again or select the text manually.</p> : null}

        <div className="marketing-content-toolbar" role="group" aria-label="Marketing content controls">
          <Form method="post" encType="multipart/form-data" className="marketing-upload-form">
            <input type="hidden" name="intent" value="upload-marketing-assets" />
            <label className="marketing-control marketing-control--upload-type">
              <span className="sr-only">Asset type for new images</span>
              <Select name="category" defaultValue="post" required aria-label="Asset type for new images">
                {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
              </Select>
            </label>
            <label className="marketing-control marketing-control--file" title={`JPG, PNG, WebP, AVIF, or GIF · up to ${MAX_FILE_BYTES / 1024 / 1024} MB each · ${MAX_UPLOAD_COUNT} images and ${MAX_BATCH_BYTES / 1024 / 1024} MB per batch`}>
              <span className="sr-only" id="marketing-upload-help">JPG, PNG, WebP, AVIF, or GIF. Up to {MAX_FILE_BYTES / 1024 / 1024} MB each, {MAX_UPLOAD_COUNT} images and {MAX_BATCH_BYTES / 1024 / 1024} MB per batch.</span>
              <input name="files" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple required aria-label="Choose images to upload" aria-describedby="marketing-upload-help" />
            </label>
            <button type="submit" className="marketing-primary-button" disabled={busy} aria-label={busy && navigation.formData?.get("intent") === "upload-marketing-assets" ? "Uploading assets" : "Upload assets"}>
              <Upload size={16} aria-hidden="true" />{busy && navigation.formData?.get("intent") === "upload-marketing-assets" ? "Uploading" : "Upload"}
            </button>
          </Form>
          <div className="marketing-library__filters">
            <label className="marketing-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Search assets</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.currentTarget.value)} placeholder="Search" />
            </label>
            <Select id="marketing-category-filter" aria-label="Filter by asset type" value={categoryFilter} onChange={(event) => setCategoryFilter(event.currentTarget.value)}>
              <option value="all">All types</option>
              {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
            </Select>
          </div>
          {assets.length ? (
            <Form method="post" className="marketing-library__bulk-form" onSubmit={(event) => {
              if (!window.confirm(`Permanently delete ${selectedIds.length} marketing asset${selectedIds.length === 1 ? "" : "s"}?`)) event.preventDefault();
              else setSelectedIds([]);
            }}>
              <input type="hidden" name="intent" value="delete-marketing-assets" />
              {selectedIds.map((id) => <input key={id} type="hidden" name="publicIds" value={id} />)}
              <button type="button" className="marketing-text-button" onClick={toggleVisibleAssets} disabled={!filteredAssets.length} aria-label={filteredAssets.length && filteredAssets.every((asset) => selectedIds.includes(asset.public_id)) ? "Clear visible selection" : "Select all visible assets"}>
                {filteredAssets.length && filteredAssets.every((asset) => selectedIds.includes(asset.public_id)) ? "Clear" : "Select"}
              </button>
              <button type="submit" className="marketing-delete-button" disabled={!selectedIds.length || busy} aria-label="Delete selected assets">
                <Trash2 size={15} aria-hidden="true" />Delete
              </button>
            </Form>
          ) : null}
        </div>

        <section className="marketing-video-upload" aria-labelledby="marketing-video-upload-title">
          <div>
            <p className="marketing-content-eyebrow"><Video size={14} aria-hidden="true" />Video library</p>
            <h2 id="marketing-video-upload-title">Add a marketing video</h2>
            <p>Keep short-form promos, ad clips, and examples together with your image assets.</p>
          </div>
          <Form method="post" encType="multipart/form-data" className="marketing-video-upload-form">
            <input type="hidden" name="intent" value="upload-marketing-video" />
            <label className="marketing-upload-field">
              <span>Video type</span>
              <Select name="category" defaultValue="story-reel" required aria-label="Video type">
                {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
              </Select>
            </label>
            <label className="marketing-upload-field">
              <span>Choose a video</span>
              <input name="file" type="file" accept="video/mp4,video/webm,video/quicktime" required aria-describedby="marketing-video-upload-help" />
              <small id="marketing-video-upload-help">MP4, WebM, or MOV · up to {MAX_VIDEO_FILE_BYTES / 1024 / 1024} MB</small>
            </label>
            <button type="submit" className="marketing-primary-button" disabled={busy}>
              <Upload size={16} aria-hidden="true" />{busy && navigation.formData?.get("intent") === "upload-marketing-video" ? "Uploading…" : "Upload video"}
            </button>
          </Form>
        </section>

        <section className="marketing-library" aria-labelledby="marketing-library-title">
          <h2 id="marketing-library-title" className="sr-only">Asset library</h2>
          {assets.length ? (
            filteredAssets.length ? (
                <div className="marketing-asset-grid">
                  {filteredAssets.map((asset) => {
                    const category = assetCategory(asset);
                    const title = titleForAsset(asset);
                    return (
                      <article className="marketing-asset-card" key={asset.public_id}>
                        <div className="marketing-asset-card__preview">
                          <button
                            type="button"
                            className="marketing-asset-card__open"
                            onClick={() => setLightboxAsset(asset)}
                            aria-label={`Open image preview: ${title}`}
                            aria-haspopup="dialog"
                          >
                            <img src={optimizeCloudinaryUrl(asset.secure_url)} alt="" loading="lazy" decoding="async" width={asset.width || undefined} height={asset.height || undefined} />
                          </button>
                          <span className="marketing-asset-card__type" aria-hidden="true">{categoryLabels[category]}</span>
                          <label className="marketing-asset-card__select">
                            <input type="checkbox" checked={selectedIds.includes(asset.public_id)} onChange={() => toggleAsset(asset.public_id)} aria-label={`Select ${title}`} />
                          </label>
                        </div>
                        <div className="marketing-asset-card__body">
                          <h3 title={title}>{title}</h3>
                          <p>{asset.width && asset.height ? `${asset.width} × ${asset.height}` : "Image"} <span aria-hidden="true">·</span> {formatBytes(asset.bytes)}</p>
                          <div className="marketing-asset-card__actions">
                            <button type="button" onClick={() => setEditAsset(asset)} className="marketing-edit-button" aria-label={`Edit details for ${title}`} title={`Edit details for ${title}`}>
                              <Pencil size={14} aria-hidden="true" /><span className="marketing-action-label">Edit</span>
                            </button>
                            <button type="button" onClick={() => void copyAssetUrl(asset)} className="marketing-copy-button" aria-label={copiedId === asset.public_id ? "Link copied" : `Copy link for ${title}`} title={copiedId === asset.public_id ? "Link copied" : `Copy link for ${title}`}>
                              {copiedId === asset.public_id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                              <span className="marketing-action-label">{copiedId === asset.public_id ? "Copied" : "Copy link"}</span>
                            </button>
                            <a href={attachmentUrl(asset.secure_url)} target="_blank" rel="noreferrer" className="marketing-download-link" aria-label={`Download ${title}`} title={`Download ${title}`}>
                              <ArrowDownToLine size={15} aria-hidden="true" /><span className="marketing-action-label">Download</span>
                            </a>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="marketing-library__empty"><Search size={24} aria-hidden="true" /><h3>No assets match those filters</h3><p>Clear the search or choose another asset type.</p></div>
              )
          ) : (
            <div className="marketing-library__empty"><FileImage size={25} aria-hidden="true" /><h3>Your library is ready</h3><p>Upload a logo, banner, or post to see its preview here.</p></div>
          )}
        </section>

        <section className="marketing-video-library" aria-labelledby="marketing-video-library-title">
          <header className="marketing-material-section-heading">
            <div><Video size={18} aria-hidden="true" /><h2 id="marketing-video-library-title">Videos</h2></div>
            <span>{videos.length} {videos.length === 1 ? "video" : "videos"}</span>
          </header>
          {videos.length ? (
            <div className="marketing-video-grid">
              {videos.map((asset) => {
                const title = titleForVideo(asset);
                return <article className="marketing-video-card" key={asset.public_id}>
                  <div className="marketing-video-card__preview">
                    <video controls preload="none" aria-label={`Preview ${title}`}>
                      <source src={asset.secure_url} />
                      Your browser does not support the video preview.
                    </video>
                  </div>
                  <div className="marketing-video-card__body">
                    <span className="marketing-asset-card__type">{categoryLabels[videoCategory(asset)]}</span>
                    <h3 title={title}>{title}</h3>
                    <p>{asset.duration ? formatDuration(asset.duration) : "Video"} <span aria-hidden="true">·</span> {formatBytes(asset.bytes)}</p>
                    <div className="marketing-asset-card__actions">
                      <button type="button" onClick={() => void copyVideoUrl(asset)} className="marketing-copy-button" aria-label={copiedId === asset.public_id ? "Video link copied" : `Copy link for ${title}`}>
                        {copiedId === asset.public_id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                        <span className="marketing-action-label">{copiedId === asset.public_id ? "Copied" : "Copy link"}</span>
                      </button>
                      <a href={attachmentUrl(asset.secure_url)} target="_blank" rel="noreferrer" className="marketing-download-link" aria-label={`Download ${title}`}>
                        <ArrowDownToLine size={15} aria-hidden="true" /><span className="marketing-action-label">Download</span>
                      </a>
                      <Form method="post" onSubmit={(event) => {
                        if (!window.confirm(`Permanently delete “${title}” from marketing materials?`)) event.preventDefault();
                      }}>
                        <input type="hidden" name="intent" value="delete-marketing-video" />
                        <input type="hidden" name="publicId" value={asset.public_id} />
                        <button type="submit" className="marketing-delete-button" disabled={busy} aria-label={`Delete ${title}`}>
                          <Trash2 size={15} aria-hidden="true" /><span className="marketing-action-label">Delete</span>
                        </button>
                      </Form>
                    </div>
                  </div>
                </article>;
              })}
            </div>
          ) : <div className="marketing-library__empty"><Video size={25} aria-hidden="true" /><h3>No marketing videos yet</h3><p>Upload an MP4, WebM, or MOV clip to keep it here.</p></div>}
        </section>

        <section className="marketing-text-library" aria-labelledby="marketing-text-library-title">
          <header className="marketing-material-section-heading">
            <div><FileText size={18} aria-hidden="true" /><h2 id="marketing-text-library-title">Saved text</h2></div>
            <span>{textMaterials.length} {textMaterials.length === 1 ? "snippet" : "snippets"}</span>
          </header>
          {textMaterials.length ? (
            <div className="marketing-text-grid">
              {textMaterials.map((material) => <article className="marketing-text-card" key={material.id}>
                <header>
                  <span>{marketingTextCategoryLabels[material.category as MarketingTextCategory] || "Other"}</span>
                  <h3>{material.title}</h3>
                </header>
                <p>{material.content}</p>
                <footer>
                  <button type="button" className="marketing-copy-button" onClick={() => void copyTextMaterial(material)} aria-label={copiedTextMaterialId === material.id ? "Text copied" : `Copy ${material.title}`}>
                    {copiedTextMaterialId === material.id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    {copiedTextMaterialId === material.id ? "Copied" : "Copy text"}
                  </button>
                  <button type="button" className="marketing-edit-button" onClick={() => openTextEditor(material)} disabled={busy}>
                    <Pencil size={14} aria-hidden="true" />Edit
                  </button>
                  <Form method="post" onSubmit={(event) => {
                    if (!window.confirm(`Permanently delete “${material.title}”?`)) event.preventDefault();
                  }}>
                    <input type="hidden" name="intent" value="delete-text-material" />
                    <input type="hidden" name="id" value={material.id} />
                    <button type="submit" className="marketing-delete-button" disabled={busy} aria-label={`Delete ${material.title}`}>
                      <Trash2 size={15} aria-hidden="true" />Delete
                    </button>
                  </Form>
                </footer>
              </article>)}
            </div>
          ) : <div className="marketing-library__empty"><FileText size={25} aria-hidden="true" /><h3>No saved text yet</h3><p>Add client outreach, social captions, email copy, or ad text.</p></div>}
        </section>

        {textEditorOpen ? (
          <dialog
            ref={textDialogRef}
            className="marketing-edit-dialog"
            aria-labelledby="marketing-text-editor-title"
            onClose={() => { setTextEditorOpen(false); setEditingTextMaterial(null); }}
            onClick={(event) => {
              if (event.target === event.currentTarget) closeTextEditor();
            }}
          >
            <div className="marketing-edit-dialog__surface">
              <header className="marketing-edit-dialog__header">
                <div>
                  <p className="marketing-content-eyebrow">Reusable copy</p>
                  <h2 id="marketing-text-editor-title">{editingTextMaterial ? "Edit text material" : "Add text material"}</h2>
                  <p>Save outreach messages and marketing copy so the team can find and reuse them.</p>
                </div>
                <button type="button" className="marketing-lightbox__close" onClick={closeTextEditor} aria-label="Close text editor">
                  <X size={21} aria-hidden="true" />
                </button>
              </header>
              <Form method="post" key={editingTextMaterial?.id ?? "new-text-material"} className="marketing-edit-form marketing-text-edit-form">
                <input type="hidden" name="intent" value={editingTextMaterial ? "update-text-material" : "create-text-material"} />
                {editingTextMaterial ? <input type="hidden" name="id" value={editingTextMaterial.id} /> : null}
                {actionData && "error" in actionData && "intent" in actionData && actionData.intent?.includes("text-material")
                  ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">{actionData.error}</p>
                  : null}
                <label className="marketing-upload-field" htmlFor="marketing-text-title-input">
                  <span>Title</span>
                  <input ref={textTitleRef} id="marketing-text-title-input" name="title" type="text" defaultValue={editingTextMaterial?.title ?? ""} maxLength={120} required />
                </label>
                <label className="marketing-upload-field" htmlFor="marketing-text-category">
                  <span>Category</span>
                  <Select id="marketing-text-category" name="category" defaultValue={editingTextMaterial?.category ?? "client-outreach"} required>
                    {MARKETING_TEXT_CATEGORIES.map((category) => <option key={category} value={category}>{marketingTextCategoryLabels[category]}</option>)}
                  </Select>
                </label>
                <label className="marketing-upload-field" htmlFor="marketing-text-content">
                  <span>Text</span>
                  <textarea id="marketing-text-content" name="content" defaultValue={editingTextMaterial?.content ?? ""} maxLength={20_000} rows={9} required />
                  <small>Up to 20,000 characters. Text is saved privately in the admin library.</small>
                </label>
                <footer className="marketing-edit-form__actions">
                  <button type="button" className="marketing-text-button" onClick={closeTextEditor} disabled={busy}>Cancel</button>
                  <button type="submit" className="marketing-primary-button" disabled={busy}>
                    <Check size={16} aria-hidden="true" />{busy ? "Saving…" : editingTextMaterial ? "Save changes" : "Save text"}
                  </button>
                </footer>
              </Form>
            </div>
          </dialog>
        ) : null}
        {editAsset ? (
          <dialog
            ref={editDialogRef}
            className="marketing-edit-dialog"
            aria-labelledby="marketing-edit-title"
            onClose={() => setEditAsset(null)}
            onClick={(event) => {
              if (event.target === event.currentTarget) event.currentTarget.close();
            }}
          >
            <div className="marketing-edit-dialog__surface">
              <header className="marketing-edit-dialog__header">
                <div>
                  <p className="marketing-content-eyebrow">Marketing content</p>
                  <h2 id="marketing-edit-title">Edit asset details</h2>
                  <p>Update the title and asset type. The image link will stay the same.</p>
                </div>
                <button type="button" className="marketing-lightbox__close" onClick={() => editDialogRef.current?.close()} aria-label="Close asset editor">
                  <X size={21} aria-hidden="true" />
                </button>
              </header>
              <Form method="post" key={editAsset.public_id} className="marketing-edit-form">
                <input type="hidden" name="intent" value="update-marketing-asset" />
                <input type="hidden" name="publicId" value={editAsset.public_id} />
                {actionData && "error" in actionData && "errorPublicId" in actionData && actionData.errorPublicId === editAsset.public_id
                  ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">{actionData.error}</p>
                  : null}
                <label className="marketing-upload-field" htmlFor="marketing-edit-title-input">
                  <span>Title</span>
                  <input
                    ref={editTitleRef}
                    id="marketing-edit-title-input"
                    name="title"
                    type="text"
                    defaultValue={titleForAsset(editAsset)}
                    maxLength={120}
                    autoComplete="off"
                    required
                  />
                </label>
                <label className="marketing-upload-field" htmlFor="marketing-edit-category">
                  <span>Asset type</span>
                  <Select id="marketing-edit-category" name="category" defaultValue={assetCategory(editAsset)} required>
                    {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
                  </Select>
                </label>
                <footer className="marketing-edit-form__actions">
                  <button type="button" className="marketing-text-button" onClick={() => editDialogRef.current?.close()} disabled={busy}>Cancel</button>
                  <button type="submit" className="marketing-primary-button" disabled={busy}>
                    <Check size={16} aria-hidden="true" />{busy && navigation.formData?.get("intent") === "update-marketing-asset" ? "Saving…" : "Save changes"}
                  </button>
                </footer>
              </Form>
            </div>
          </dialog>
        ) : null}
        {lightboxAsset ? (
          <dialog
            ref={lightboxDialogRef}
            className="marketing-lightbox"
            aria-labelledby="marketing-lightbox-title"
            aria-describedby="marketing-lightbox-details"
            onClose={() => setLightboxAsset(null)}
            onClick={(event) => {
              if (event.target === event.currentTarget) closeLightbox();
            }}
          >
            <div className="marketing-lightbox__surface">
              <header className="marketing-lightbox__header">
                <div>
                  <p className="marketing-lightbox__category">{categoryLabels[assetCategory(lightboxAsset)]}</p>
                  <h2 id="marketing-lightbox-title">{titleForAsset(lightboxAsset)}</h2>
                  <p id="marketing-lightbox-details">
                    {lightboxAsset.width && lightboxAsset.height ? `${lightboxAsset.width} × ${lightboxAsset.height}` : "Image"}
                    <span aria-hidden="true"> · </span>{formatBytes(lightboxAsset.bytes)}
                  </p>
                </div>
                <button type="button" className="marketing-lightbox__close" onClick={closeLightbox} aria-label="Close image preview">
                  <X size={21} aria-hidden="true" />
                </button>
              </header>
              <div className="marketing-lightbox__image-stage">
                <img src={lightboxAsset.secure_url} alt={titleForAsset(lightboxAsset)} />
              </div>
              <footer className="marketing-lightbox__footer">
                <span className="marketing-lightbox__copy-status" aria-live="polite">
                  {copyError ? "Could not copy the image link." : copiedId === lightboxAsset.public_id ? "Image link copied." : ""}
                </span>
                <button type="button" onClick={() => void copyAssetUrl(lightboxAsset)} className="marketing-copy-button marketing-lightbox__action">
                  {copiedId === lightboxAsset.public_id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                  {copiedId === lightboxAsset.public_id ? "Copied" : "Copy link"}
                </button>
                <a href={attachmentUrl(lightboxAsset.secure_url)} target="_blank" rel="noreferrer" className="marketing-download-link marketing-lightbox__action">
                  <ArrowDownToLine size={16} aria-hidden="true" />Download original
                </a>
              </footer>
            </div>
          </dialog>
        ) : null}
      </main>
    </AdminPanelShell>
  );
}

function titleForAsset(asset: CloudinaryImageResource) {
  const savedTitleValue: unknown = asset.context?.custom?.marketing_title;
  const savedTitle = typeof savedTitleValue === "string" ? savedTitleValue.trim() : "";
  if (savedTitle) return savedTitle;

  const assetId = asset.public_id.split("/").at(-1) || asset.public_id;
  const knownTitle = knownAssetTitles[assetId];
  if (knownTitle) return knownTitle;

  const readableName = (asset.original_filename || assetId).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  return readableName || `${categoryLabels[categoryFromPublicId(asset.public_id)]} asset`;
}

function assetCategory(asset: CloudinaryImageResource): MarketingAssetCategory {
  const savedCategory: unknown = asset.context?.custom?.marketing_category;
  if (MARKETING_ASSET_CATEGORIES.includes(savedCategory as MarketingAssetCategory)) return savedCategory as MarketingAssetCategory;
  return categoryFromPublicId(asset.public_id);
}

function categoryFromPublicId(publicId: string): MarketingAssetCategory {
  const category = publicId.split("/")[2];
  return MARKETING_ASSET_CATEGORIES.includes(category as MarketingAssetCategory) ? category as MarketingAssetCategory : "other";
}

function attachmentUrl(url: string) {
  return url.replace("/upload/", "/upload/fl_attachment/");
}

function formatBytes(bytes: number) {
  if (!bytes) return "Size unavailable";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
