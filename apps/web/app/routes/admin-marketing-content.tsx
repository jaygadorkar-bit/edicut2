import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { desc, eq } from "drizzle-orm";
import { ArrowDownToLine, Check, ChevronLeft, ChevronRight, Copy, FileImage, FileText, Pencil, Plus, Search, Trash2, Upload, Video, X } from "lucide-react";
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
  updateCloudinaryMarketingVideo,
  uploadMarketingImageToCloudinary,
  uploadMarketingVideoToCloudinary,
  type CloudinaryImageResource,
  type CloudinaryVideoResource,
} from "../lib/cloudinary.server";
import { MARKETING_ASSET_CATEGORIES, type MarketingAssetCategory } from "../lib/marketing-assets";
import { MARKETING_TEXT_CATEGORIES, marketingTextCategoryLabels, marketingTextMaterialSchema, type MarketingTextCategory } from "../lib/marketing-text-materials";
import { optimizeCloudinaryUrl } from "../lib/cloudinary";
import { consumeUsageLimit, MAX_MARKETING_UPLOAD_BODY_BYTES } from "../lib/usage-protection.server";
import "../styles/admin-marketing-content.css";

const MAX_UPLOAD_COUNT = 8;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BATCH_BYTES = 40 * 1024 * 1024;
const MAX_VIDEO_FILE_BYTES = 40 * 1024 * 1024;
const MAX_FORM_BYTES = MAX_MARKETING_UPLOAD_BODY_BYTES;
const MARKETING_FOLDER_PREFIX = "edicut/marketing/";
const LIBRARY_TABS = [
  { id: "images", label: "Images", icon: FileImage },
  { id: "videos", label: "Videos", icon: Video },
  { id: "notes", label: "Notes", icon: FileText },
] as const;
type LibraryTab = (typeof LIBRARY_TABS)[number]["id"];
type SavedNote = typeof marketingTextMaterials.$inferSelect;
const EMPTY_NOTE = { title: "", category: "client-outreach" as MarketingTextCategory, content: "" };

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
  const admin = await requireAdminUser(request, db, context, new URL(request.url).pathname);
  const limit = await consumeUsageLimit({
    request,
    context,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin-marketing-content:${admin.id}`,
    localLimit: 30,
    localPeriodSeconds: 60,
  });
  if (limit !== "allowed") {
    return {
      error: limit === "limited"
        ? "Too many marketing library requests. Wait a minute and try again."
        : "Usage protection is temporarily unavailable. Try again shortly.",
    };
  }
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
    return { success: `Uploaded ${uploaded.length} image${uploaded.length === 1 ? "" : "s"}.`, intent };
  }

  if (intent === "upload-marketing-video") {
    const category = String(form.get("category") || "") as MarketingAssetCategory;
    const file = form.get("file");
    if (!MARKETING_ASSET_CATEGORIES.includes(category)) return { error: "Choose an asset type before uploading." };
    if (!(file instanceof File) || !file.size) return { error: "Choose a video to upload." };
    if (file.size > MAX_VIDEO_FILE_BYTES) return { error: "Marketing videos must be 40 MB or smaller." };

    try {
      const asset = await uploadMarketingVideoToCloudinary(file, category, context);
      return { success: "Marketing video uploaded.", uploadedVideoId: asset.public_id, intent };
    } catch (error) {
      console.error("Marketing video upload failed:", error);
      return { error: "Marketing video upload failed. Check the file format and size and try again." };
    }
  }

  if (intent === "update-marketing-video") {
    const publicId = String(form.get("publicId") || "");
    const title = String(form.get("title") || "").trim();
    const category = String(form.get("category") || "") as MarketingAssetCategory;
    if (!publicId.startsWith(MARKETING_FOLDER_PREFIX)) return { error: "Select a video from the marketing library.", intent };
    if (!title || title.length > 120 || /[\u0000-\u001F\u007F]/.test(title)) {
      return { error: "Enter a title between 1 and 120 characters.", intent, errorPublicId: publicId };
    }
    if (!MARKETING_ASSET_CATEGORIES.includes(category)) return { error: "Choose an asset type from the list.", intent, errorPublicId: publicId };

    try {
      const available = await listCloudinaryMarketingVideos(context);
      if (!available.some((asset) => asset.public_id === publicId && asset.public_id.startsWith(MARKETING_FOLDER_PREFIX))) {
        return { error: "This video is no longer in the marketing library. Refresh and try again.", intent, errorPublicId: publicId };
      }
      await updateCloudinaryMarketingVideo(publicId, title, category, context);
      return { success: "Marketing video details saved.", updatedVideoPublicId: publicId, intent };
    } catch (error) {
      console.error("Marketing video update failed:", error);
      return { error: "The marketing video details could not be saved. Refresh and try again.", intent, errorPublicId: publicId };
    }
  }

  if (intent === "create-text-material" || intent === "update-text-material") {
    const title = form.get("title");
    const submittedContent = form.get("content");
    const content = typeof submittedContent === "string" ? submittedContent.replace(/\r\n?/g, "\n") : submittedContent;
    const needsTitle = title === null || (typeof title === "string" && !title.trim());
    const parsed = marketingTextMaterialSchema.safeParse({
      title: needsTitle && typeof content === "string" ? titleFromNote(content) : title,
      category: form.get("category"),
      content,
    });
    if (!parsed.success) return { error: "Enter note text up to 20,000 characters, choose a category, and keep the optional title to 120 characters.", intent };

    try {
      if (intent === "create-text-material") {
        const [saved] = await db.insert(marketingTextMaterials).values(parsed.data).returning({ id: marketingTextMaterials.id });
        if (!saved) return { error: "The text material could not be saved. Try again.", intent };
        return { success: "Note saved.", savedTextMaterialId: saved.id, intent };
      }

      const id = String(form.get("id") || "");
      if (!isUuid(id)) return { error: "Choose a valid text material to update.", intent };
      const [saved] = await db.update(marketingTextMaterials)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(marketingTextMaterials.id, id))
        .returning({ id: marketingTextMaterials.id });
      if (!saved) return { error: "This text material was not found. Refresh and try again.", intent };
      return { success: "Note updated.", savedTextMaterialId: saved.id, intent };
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
  const [activeTab, setActiveTab] = useState<LibraryTab>("images");
  const imagesView = useLibraryView();
  const videosView = useLibraryView();
  const notesView = useLibraryView();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState("");
  const [copiedTextMaterialId, setCopiedTextMaterialId] = useState("");
  const [copyError, setCopyError] = useState(false);
  const [lightboxAsset, setLightboxAsset] = useState<CloudinaryImageResource | null>(null);
  const [editAsset, setEditAsset] = useState<CloudinaryImageResource | null>(null);
  const [editVideoAsset, setEditVideoAsset] = useState<CloudinaryVideoResource | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState(EMPTY_NOTE);
  const lightboxDialogRef = useRef<HTMLDialogElement>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const videoEditDialogRef = useRef<HTMLDialogElement>(null);
  const editTitleRef = useRef<HTMLInputElement>(null);
  const videoEditTitleRef = useRef<HTMLInputElement>(null);
  const noteTextRef = useRef<HTMLTextAreaElement>(null);
  const handledNoteAction = useRef<typeof actionData>(undefined);
  const busy = navigation.state !== "idle";
  const submittedIntent = navigation.formData?.get("intent");
  const currentNote = textMaterials.find((note) => note.id === noteId);
  const originalNote = currentNote ?? EMPTY_NOTE;
  const noteDirty = noteDraft.title !== originalNote.title || noteDraft.category !== originalNote.category || noteDraft.content !== originalNote.content;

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
    const dialog = videoEditDialogRef.current;
    if (editVideoAsset && dialog && !dialog.open) {
      dialog.showModal();
      videoEditTitleRef.current?.focus();
    }
  }, [editVideoAsset]);

  useEffect(() => {
    if (actionData && "updatedPublicId" in actionData) {
      if (editDialogRef.current?.open) editDialogRef.current.close();
      setEditAsset(null);
    }
  }, [actionData]);

  useEffect(() => {
    if (actionData && "updatedVideoPublicId" in actionData) {
      if (videoEditDialogRef.current?.open) videoEditDialogRef.current.close();
      setEditVideoAsset(null);
    }
  }, [actionData]);

  useEffect(() => {
    if (busy || !actionData || handledNoteAction.current === actionData) return;
    handledNoteAction.current = actionData;
    if ("savedTextMaterialId" in actionData) {
      const saved = textMaterials.find((note) => note.id === actionData.savedTextMaterialId);
      if (saved) {
        setNoteId(saved.id);
        setNoteDraft(noteFields(saved));
        notesView.setPage(1);
      }
    } else if ("deletedTextMaterialId" in actionData && actionData.deletedTextMaterialId === noteId) {
      setNoteId(null);
      setNoteDraft(EMPTY_NOTE);
    }
  }, [actionData, busy, noteId, notesView.setPage, textMaterials]);

  const filteredAssets = useMemo(() => {
    const query = imagesView.search.trim().toLowerCase();
    return assets.filter((asset) => {
      const category = assetCategory(asset);
      const title = titleForAsset(asset).toLowerCase();
      return (imagesView.category === "all" || category === imagesView.category)
        && (!query || title.includes(query) || asset.public_id.toLowerCase().includes(query));
    });
  }, [assets, imagesView.category, imagesView.search]);

  const filteredVideos = useMemo(() => {
    const query = videosView.search.trim().toLowerCase();
    return videos.filter((asset) => {
      const category = videoCategory(asset);
      const title = titleForVideo(asset).toLowerCase();
      return (videosView.category === "all" || category === videosView.category)
        && (!query || title.includes(query) || asset.public_id.toLowerCase().includes(query));
    });
  }, [videos, videosView.category, videosView.search]);

  const filteredTextMaterials = useMemo(() => {
    const query = notesView.search.trim().toLowerCase();
    return textMaterials.filter((material) => {
      const category = marketingTextCategoryLabels[material.category as MarketingTextCategory] || "Other";
      return (notesView.category === "all" || material.category === notesView.category)
        && (!query || material.title.toLowerCase().includes(query) || material.content.toLowerCase().includes(query) || category.toLowerCase().includes(query));
    });
  }, [notesView.category, notesView.search, textMaterials]);

  const imagePage = libraryPage(filteredAssets, imagesView.page, 8);
  const videoPage = libraryPage(filteredVideos, videosView.page, 6);
  const notePage = libraryPage(filteredTextMaterials, notesView.page, 6);
  const selectedImageIds = imagePage.items.filter((asset) => selectedIds.includes(asset.public_id)).map((asset) => asset.public_id);
  const wholeImagePageSelected = imagePage.items.length > 0 && selectedImageIds.length === imagePage.items.length;
  const itemCount = { images: assets.length, videos: videos.length, notes: textMaterials.length };

  function clearImageSelection() {
    setSelectedIds([]);
  }

  function toggleAsset(publicId: string) {
    setSelectedIds((previous) => previous.includes(publicId) ? previous.filter((id) => id !== publicId) : [...previous, publicId]);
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

  function openNote(note?: SavedNote) {
    if (note?.id !== noteId && noteDirty && !window.confirm("Discard the unsaved changes in this note?")) return;
    if (!note || note.id !== noteId) {
      setNoteId(note?.id ?? null);
      setNoteDraft(note ? noteFields(note) : EMPTY_NOTE);
    }
    noteTextRef.current?.focus();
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
            <h1>Marketing materials</h1>
            <p>Keep outreach images, videos, and reusable notes in one place.</p>
          </div>
        </header>

        <div className="marketing-tabs" role="tablist" aria-label="Marketing materials">
          {LIBRARY_TABS.map(({ id, label, icon: Icon }, index) => (
            <button
              key={id}
              id={`marketing-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              aria-controls={`marketing-panel-${id}`}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => setActiveTab(id)}
              onKeyDown={(event) => {
                let nextIndex = index;
                if (event.key === "ArrowRight") nextIndex = (index + 1) % LIBRARY_TABS.length;
                else if (event.key === "ArrowLeft") nextIndex = (index - 1 + LIBRARY_TABS.length) % LIBRARY_TABS.length;
                else if (event.key === "Home") nextIndex = 0;
                else if (event.key === "End") nextIndex = LIBRARY_TABS.length - 1;
                else return;
                event.preventDefault();
                const nextTab = LIBRARY_TABS[nextIndex].id;
                setActiveTab(nextTab);
                document.getElementById(`marketing-tab-${nextTab}`)?.focus();
              }}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
              <span aria-hidden="true">{itemCount[id]}</span>
            </button>
          ))}
        </div>

        {loaderErrors.map((error) => <p key={error} className="marketing-content-notice marketing-content-notice--error" role="alert">{error}</p>)}
        {actionData && "error" in actionData ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">{actionData.error}</p> : null}
        {actionData && "success" in actionData ? <p className="marketing-content-notice marketing-content-notice--success" role="status">{actionData.success}</p> : null}
        {copyError ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">Could not copy that material. Try again or select the text manually.</p> : null}

        <div className="marketing-tab-panel" id="marketing-panel-images" role="tabpanel" aria-labelledby="marketing-tab-images" hidden={activeTab !== "images"}>
          <MarketingUpload kind="images" busy={busy} submittedIntent={submittedIntent} actionData={actionData} />
          <section className="marketing-library" aria-labelledby="marketing-library-title">
            <header className="marketing-library-heading">
              <h2 id="marketing-library-title">Image library</h2>
              <LibraryFilters label="images" view={imagesView} categories={categoryLabels} onChange={clearImageSelection} />
            </header>
            {imagePage.items.length > 0 && (
              <Form method="post" className="marketing-library-selection" onSubmit={(event) => {
                if (!window.confirm(`Permanently delete ${selectedImageIds.length} selected image${selectedImageIds.length === 1 ? "" : "s"}?`)) event.preventDefault();
                else clearImageSelection();
              }}>
                <input type="hidden" name="intent" value="delete-marketing-assets" />
                {selectedImageIds.map((id) => <input key={id} type="hidden" name="publicIds" value={id} />)}
                <button type="button" className="marketing-text-button" onClick={() => setSelectedIds(wholeImagePageSelected ? [] : imagePage.items.map((asset) => asset.public_id))}>
                  {wholeImagePageSelected ? "Clear selection" : "Select this page"}
                </button>
                {selectedImageIds.length > 0 && (
                  <button type="submit" className="marketing-delete-button" disabled={busy}>
                    <Trash2 size={15} aria-hidden="true" />Delete {selectedImageIds.length} selected
                  </button>
                )}
              </Form>
            )}
            {assets.length ? (
              filteredAssets.length ? (
                  <div className="marketing-asset-grid">
                    {imagePage.items.map((asset) => {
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
            <LibraryPagination label="Images" page={imagePage} onPageChange={(page) => {
              clearImageSelection();
              imagesView.setPage(page);
            }} />
          </section>
        </div>

        <div className="marketing-tab-panel" id="marketing-panel-videos" role="tabpanel" aria-labelledby="marketing-tab-videos" hidden={activeTab !== "videos"}>
          <MarketingUpload kind="videos" busy={busy} submittedIntent={submittedIntent} actionData={actionData} />
          <section className="marketing-library" aria-labelledby="marketing-video-library-title">
            <header className="marketing-library-heading">
              <h2 id="marketing-video-library-title">Video library</h2>
              <LibraryFilters label="videos" view={videosView} categories={categoryLabels} />
            </header>
            {videos.length ? (
              filteredVideos.length ? <div className="marketing-video-grid">
                {videoPage.items.map((asset) => {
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
                        <button type="button" onClick={() => setEditVideoAsset(asset)} className="marketing-edit-button" aria-label={`Edit details for ${title}`} title={`Edit details for ${title}`}>
                          <Pencil size={14} aria-hidden="true" /><span className="marketing-action-label">Edit</span>
                        </button>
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
              </div> : <div className="marketing-library__empty"><Search size={24} aria-hidden="true" /><h3>No videos match your search</h3><p>Change the search or media type filter.</p></div>
            ) : <div className="marketing-library__empty"><Video size={25} aria-hidden="true" /><h3>No marketing videos yet</h3><p>Upload an MP4, WebM, or MOV clip to keep it here.</p></div>}
            <LibraryPagination label="Videos" page={videoPage} onPageChange={videosView.setPage} />
          </section>
        </div>

        <div className="marketing-tab-panel" id="marketing-panel-notes" role="tabpanel" aria-labelledby="marketing-tab-notes" hidden={activeTab !== "notes"}>
          <section className="marketing-notepad" aria-labelledby="marketing-notepad-title">
            <Form method="post" className="marketing-notepad__form">
              <input type="hidden" name="intent" value={noteId ? "update-text-material" : "create-text-material"} />
              {noteId && <input type="hidden" name="id" value={noteId} />}
              <header className="marketing-notepad__heading">
                <div>
                  <h2 id="marketing-notepad-title">{noteId ? "Edit note" : "Notepad"}</h2>
                  <p>{noteId ? currentNote?.title : "Write or paste text below, then save it as a note."}</p>
                </div>
                {(noteId || noteDirty) && (
                  <button type="button" className="marketing-text-button" onClick={() => openNote()} disabled={busy}>
                    <Plus size={16} aria-hidden="true" />New note
                  </button>
                )}
              </header>
              <div className="marketing-notepad__fields">
                <label className="marketing-upload-field" htmlFor="marketing-note-title">
                  <span>Title <small>(optional)</small></span>
                  <input id="marketing-note-title" name="title" type="text" value={noteDraft.title} maxLength={120} placeholder="Use the first line if left blank" onChange={(event) => setNoteDraft({ ...noteDraft, title: event.currentTarget.value })} />
                </label>
                <label className="marketing-upload-field" htmlFor="marketing-note-category">
                  <span>Category</span>
                  <Select id="marketing-note-category" name="category" value={noteDraft.category} required onChange={(event) => setNoteDraft({ ...noteDraft, category: event.currentTarget.value as MarketingTextCategory })}>
                    {MARKETING_TEXT_CATEGORIES.map((category) => <option key={category} value={category}>{marketingTextCategoryLabels[category]}</option>)}
                  </Select>
                </label>
              </div>
              <label className="marketing-notepad__writing" htmlFor="marketing-note-content">
                <span className="sr-only">Note text</span>
                <textarea ref={noteTextRef} id="marketing-note-content" name="content" value={noteDraft.content} maxLength={20_000} rows={8} required readOnly={busy && submittedIntent === (noteId ? "update-text-material" : "create-text-material")} placeholder="Start writing or paste your text here…" onChange={(event) => setNoteDraft({ ...noteDraft, content: event.currentTarget.value })} />
              </label>
              <footer className="marketing-notepad__footer">
                <span>{noteDraft.content.length.toLocaleString("en-US")} / 20,000 characters{noteDirty ? " · Unsaved changes" : ""}</span>
                <button type="submit" className="marketing-primary-button" disabled={busy || !noteDraft.content.trim() || !noteDirty}>
                  <Check size={16} aria-hidden="true" />
                  {busy && submittedIntent === (noteId ? "update-text-material" : "create-text-material") ? "Saving…" : noteId ? "Save changes" : "Save note"}
                </button>
              </footer>
            </Form>
          </section>
          <section className="marketing-library" aria-labelledby="marketing-text-library-title">
            <header className="marketing-library-heading">
              <h2 id="marketing-text-library-title">Saved notes</h2>
              <LibraryFilters label="notes" view={notesView} categories={marketingTextCategoryLabels} />
            </header>
            {textMaterials.length ? (
              filteredTextMaterials.length ? <div className="marketing-text-grid">
                {notePage.items.map((material) => <article className="marketing-text-card" key={material.id}>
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
                    <button type="button" className="marketing-edit-button" onClick={() => openNote(material)} disabled={busy} aria-label={`Edit ${material.title}`}>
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
              </div> : <div className="marketing-library__empty"><Search size={24} aria-hidden="true" /><h3>No notes match your filters</h3><p>Change the search or text category.</p></div>
            ) : <div className="marketing-library__empty"><FileText size={25} aria-hidden="true" /><h3>No saved notes yet</h3><p>Save text in the notepad above to build your library.</p></div>}
            <LibraryPagination label="Notes" page={notePage} onPageChange={notesView.setPage} />
          </section>
        </div>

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
                  <p className="marketing-content-eyebrow">Marketing materials</p>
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
        {editVideoAsset ? (
          <dialog
            ref={videoEditDialogRef}
            className="marketing-edit-dialog"
            aria-labelledby="marketing-video-edit-title"
            onClose={() => setEditVideoAsset(null)}
            onClick={(event) => {
              if (event.target === event.currentTarget) event.currentTarget.close();
            }}
          >
            <div className="marketing-edit-dialog__surface">
              <header className="marketing-edit-dialog__header">
                <div>
                  <p className="marketing-content-eyebrow">Marketing materials</p>
                  <h2 id="marketing-video-edit-title">Edit video details</h2>
                  <p>Update the title and category. The video link will stay the same.</p>
                </div>
                <button type="button" className="marketing-lightbox__close" onClick={() => videoEditDialogRef.current?.close()} aria-label="Close video editor">
                  <X size={21} aria-hidden="true" />
                </button>
              </header>
              <Form method="post" key={editVideoAsset.public_id} className="marketing-edit-form">
                <input type="hidden" name="intent" value="update-marketing-video" />
                <input type="hidden" name="publicId" value={editVideoAsset.public_id} />
                {actionData && "error" in actionData && "errorPublicId" in actionData && actionData.errorPublicId === editVideoAsset.public_id
                  ? <p className="marketing-content-notice marketing-content-notice--error" role="alert">{actionData.error}</p>
                  : null}
                <label className="marketing-upload-field" htmlFor="marketing-video-edit-title-input">
                  <span>Title</span>
                  <input ref={videoEditTitleRef} id="marketing-video-edit-title-input" name="title" type="text" defaultValue={titleForVideo(editVideoAsset)} maxLength={120} autoComplete="off" required />
                </label>
                <label className="marketing-upload-field" htmlFor="marketing-video-edit-category">
                  <span>Video type</span>
                  <Select id="marketing-video-edit-category" name="category" defaultValue={videoCategory(editVideoAsset)} required>
                    {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
                  </Select>
                </label>
                <footer className="marketing-edit-form__actions">
                  <button type="button" className="marketing-text-button" onClick={() => videoEditDialogRef.current?.close()} disabled={busy}>Cancel</button>
                  <button type="submit" className="marketing-primary-button" disabled={busy}>
                    <Check size={16} aria-hidden="true" />{busy && navigation.formData?.get("intent") === "update-marketing-video" ? "Saving…" : "Save changes"}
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

function useLibraryView() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  return { search, setSearch, category, setCategory, page, setPage };
}

function libraryPage<T>(items: T[], requestedPage: number, size: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(requestedPage, pageCount);
  const start = (current - 1) * size;
  const pageItems = items.slice(start, start + size);
  return { items: pageItems, current, pageCount, first: start + 1, last: start + pageItems.length, total: items.length };
}

function LibraryFilters({ label, view, categories, onChange }: {
  label: LibraryTab;
  view: ReturnType<typeof useLibraryView>;
  categories: Record<string, string>;
  onChange?: () => void;
}) {
  function resetPage() {
    view.setPage(1);
    onChange?.();
  }

  return (
    <div className="marketing-library-filters">
      <label className="marketing-library-search">
        <Search size={16} aria-hidden="true" />
        <span className="sr-only">Search {label}</span>
        <input type="search" value={view.search} placeholder={`Search ${label}`} onChange={(event) => {
          view.setSearch(event.currentTarget.value);
          resetPage();
        }} />
      </label>
      <Select aria-label={`Filter ${label} by category`} value={view.category} onChange={(event) => {
        view.setCategory(event.currentTarget.value);
        resetPage();
      }}>
        <option value="all">All categories</option>
        {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Select>
    </div>
  );
}

function LibraryPagination({ label, page, onPageChange }: {
  label: string;
  page: ReturnType<typeof libraryPage>;
  onPageChange: (page: number) => void;
}) {
  if (!page.total) return null;
  return (
    <nav className="marketing-pagination" aria-label={`${label} pagination`}>
      <span aria-live="polite">{page.first}–{page.last} of {page.total}</span>
      <div>
        <button type="button" className="marketing-text-button" onClick={() => onPageChange(page.current - 1)} disabled={page.current <= 1}>
          <ChevronLeft size={16} aria-hidden="true" />Previous
        </button>
        <span>Page {page.current} of {page.pageCount}</span>
        <button type="button" className="marketing-text-button" onClick={() => onPageChange(page.current + 1)} disabled={page.current >= page.pageCount}>
          Next<ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

function MarketingUpload({ kind, busy, submittedIntent, actionData }: {
  kind: "images" | "videos";
  busy: boolean;
  submittedIntent: FormDataEntryValue | null | undefined;
  actionData: ReturnType<typeof useActionData<typeof action>>;
}) {
  const isVideo = kind === "videos";
  const intent = isVideo ? "upload-marketing-video" : "upload-marketing-assets";
  const label = isVideo ? "video" : "images";
  const acceptedTypes = isVideo
    ? ["video/mp4", "video/webm", "video/quicktime"]
    : ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
  const formats = isVideo ? "MP4, WebM, or MOV. Up to 40 MB." : "JPG, PNG, WebP, AVIF, or GIF. Up to 8 images, 10 MB each and 40 MB total.";
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const size = files.reduce((total, file) => total + file.size, 0);
  let fileError = "";
  if (files.length > (isVideo ? 1 : MAX_UPLOAD_COUNT)) fileError = isVideo ? "Choose one video at a time." : "Choose up to 8 images at a time.";
  else if (files.some((file) => !file.size || !acceptedTypes.includes(file.type))) fileError = "Choose non-empty files in one of the supported formats.";
  else if (!isVideo && files.some((file) => file.size > MAX_FILE_BYTES)) fileError = "Each image must be 10 MB or smaller.";
  else if (size > (isVideo ? MAX_VIDEO_FILE_BYTES : MAX_BATCH_BYTES)) fileError = "Choose files totaling 40 MB or less.";

  useEffect(() => {
    if (actionData && "success" in actionData && "intent" in actionData && actionData.intent === intent) {
      if (input.current) input.current.value = "";
      setFiles([]);
    }
  }, [actionData, intent]);

  const Icon = isVideo ? Video : FileImage;
  return (
    <section className="marketing-upload-panel" aria-labelledby={`marketing-upload-title-${kind}`}>
      <header className="marketing-upload-panel__heading">
        <span className="marketing-upload-panel__icon"><Icon size={22} aria-hidden="true" /></span>
        <div>
          <h2 id={`marketing-upload-title-${kind}`}>Upload {isVideo ? "a video" : "images"}</h2>
          <p>{isVideo ? "Add a promo, reel, or sample clip." : "Add logos, banners, or social graphics."}</p>
        </div>
      </header>
      <Form method="post" encType="multipart/form-data" className="marketing-upload-panel__form">
        <input type="hidden" name="intent" value={intent} />
        <label className="marketing-dropzone" data-dragging={dragging || undefined} onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          if (!busy) setDragging(true);
        }} onDragLeave={() => setDragging(false)} onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (busy || !input.current || !event.dataTransfer.files.length) return;
          input.current.files = event.dataTransfer.files;
          setFiles(Array.from(input.current.files));
        }}>
          <Upload size={20} aria-hidden="true" />
          <span className="marketing-dropzone__summary">
            <strong>{files.length === 1 ? files[0].name : files.length ? `${files.length} files selected` : `Choose ${isVideo ? "a video" : "images"} or drop ${isVideo ? "it" : "them"} here`}</strong>
            <small id={`marketing-upload-help-${kind}`}>{files.length ? `${formatBytes(size)} selected. Choose files again to replace them.` : formats}</small>
          </span>
          <input ref={input} type="file" name={isVideo ? "file" : "files"} accept={acceptedTypes.join(",")} multiple={!isVideo} required disabled={busy}
            aria-label={`Choose ${label}`} aria-describedby={`marketing-upload-help-${kind}${fileError ? ` marketing-upload-error-${kind}` : ""}`}
            onChange={(event) => setFiles(Array.from(event.currentTarget.files ?? []))} />
        </label>
        <label className="marketing-upload-field">
          <span>Category</span>
          <Select name="category" defaultValue={isVideo ? "story-reel" : "post"} required disabled={busy} aria-label={`${isVideo ? "Video" : "Image"} category`}>
            {MARKETING_ASSET_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
          </Select>
        </label>
        <button type="submit" className="marketing-primary-button" disabled={busy || !files.length || Boolean(fileError)}>
          <Upload size={16} aria-hidden="true" />{busy && submittedIntent === intent ? "Uploading…" : `Upload ${label}`}
        </button>
        {fileError && <p id={`marketing-upload-error-${kind}`} className="marketing-content-notice marketing-content-notice--error" role="alert">{fileError}</p>}
      </Form>
    </section>
  );
}

function noteFields(note: SavedNote) {
  return { title: note.title, category: note.category as MarketingTextCategory, content: note.content };
}

function titleFromNote(content: string) {
  const firstLine = content.trim().split("\n", 1)[0] ?? "";
  return firstLine.slice(0, 120).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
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

function titleForVideo(asset: CloudinaryVideoResource) {
  const savedTitleValue: unknown = asset.context?.custom?.marketing_title;
  const savedTitle = typeof savedTitleValue === "string" ? savedTitleValue.trim() : "";
  if (savedTitle) return savedTitle;
  const assetId = asset.public_id.split("/").at(-1) || asset.public_id;
  const readableName = (asset.original_filename || assetId).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  return readableName || "Marketing video";
}

function videoCategory(asset: CloudinaryVideoResource): MarketingAssetCategory {
  const savedCategory: unknown = asset.context?.custom?.marketing_category;
  if (MARKETING_ASSET_CATEGORIES.includes(savedCategory as MarketingAssetCategory)) return savedCategory as MarketingAssetCategory;
  return categoryFromPublicId(asset.public_id);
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

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}` : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}
