import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  FileVideo,
  FolderDown,
  HardDrive,
  History,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { FormSelect } from "./FormSelect";
import { ReviewPlayer, type ReviewPlayerHandle } from "./ReviewPlayer";
import { ReviewFeedback, type ReviewSubmit } from "./ReviewFeedback";
import { ReviewVoiceRecorder, type ReviewVoiceDraft } from "./ReviewVoiceRecorder";
import { ReviewVoiceAudio } from "./ReviewVoiceAudio";
import { ReviewUpload } from "./ReviewUpload";
import { ProjectAssignment } from "./ProjectAssignment";
import { AdminProjectPackageAssignment } from "./AdminProjectPackageAssignment";
import { ProjectUploadAuditPanel } from "./ProjectUploadAuditPanel";
import {
  projectBriefSections,
  validateReviewComment,
  type FrameAnnotation,
  type ProjectMessage,
  type ReviewComment,
  type ReviewData,
  type ReviewResult,
} from "../lib/project-review";
import { parseWorkspaceShareUrl } from "../lib/workspace";
import {
  extractProjectSourceUploadId,
  formatProjectUploadBytes,
  PROJECT_SOURCE_ACCEPT,
  projectSourceDownloadPath,
} from "../lib/project-source-uploads";
import {
  deleteProjectSourceFileFromDrive,
  uploadProjectSourceFileToDrive,
} from "../lib/project-source-upload-client";

function formatReviewTimestamp(value?: string | null) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return "";
  return parsed.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Dhaka",
  });
}

function actorRoleLabel(role: string) {
  if (role === "admin") return "EdiCut team";
  if (role === "customer" || role === "user") return "Client";
  return role.replaceAll("_", " ");
}

function formatPreferredDeliveryLabel(rawValue: string | undefined, fallbackDate: string) {
  if (!rawValue) return fallbackDate;
  const isoMatch = rawValue.match(/^(\d{4}-\d{2}-\d{2})(?:\s*\((.+)\))?$/);
  if (!isoMatch) return rawValue;
  const formattedDate = new Date(`${isoMatch[1]}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const speed = isoMatch[2]?.trim();
  if (!speed) return formattedDate;
  const shortSpeed = /standard\s*\(\s*24\s*hours\s*\)/i.test(speed)
    ? "24h standard"
    : /24\s*hours/i.test(speed)
      ? "24h ultra fast"
      : /48\s*hours/i.test(speed)
        ? "24h standard"
        : speed;
  return `${formattedDate} · ${shortSpeed}`;
}

function organizeBriefOverview(notes: string | null, fallbackDate: string) {
  const sections = projectBriefSections(notes);
  const byLabel = new Map<string, string>();
  sections.forEach((item) => {
    if (!byLabel.has(item.label)) byLabel.set(item.label, item.value);
  });

  const format = byLabel.get("Video format") || byLabel.get("Project type") || null;
  const length = byLabel.get("Finished length") || null;
  const delivery = formatPreferredDeliveryLabel(byLabel.get("Preferred delivery"), fallbackDate);
  const captions = byLabel.get("Captions") || null;
  const goal = byLabel.get("Your video") || null;
  const editingNotes = byLabel.get("Editing notes") || null;
  const orderStatus = byLabel.get("Order status") || null;

  const hiddenOrHandled = new Set([
    "Video format",
    "Project type",
    "Finished length",
    "Preferred delivery",
    "Captions",
    "Your video",
    "Editing notes",
    "Order status",
    "Request reference",
  ]);

  const extras = sections.filter((item) => {
    if (hiddenOrHandled.has(item.label)) return false;
    const val = item.value.trim();
    if (!val || /^none$/i.test(val) || /^not provided \(optional\)$/i.test(val)) return false;
    if (item.label === "Notes" && /uses one purchased video credit/i.test(val)) return false;
    return true;
  });

  return {
    specs: [
      format ? { label: "Format", value: format } : null,
      length ? { label: "Length", value: length } : null,
      delivery ? { label: "Delivery", value: delivery } : null,
      captions ? { label: "Captions", value: captions } : null,
    ].filter((item): item is { label: string; value: string } => Boolean(item)),
    goal,
    editingNotes,
    orderStatus,
    extras,
  };
}

export function ProjectReviewWorkspace({
  data,
  mediaUrl,
  onAction,
  onVersion,
  onSourceUploadChange,
  backTo = "/dashboard/projects",
  uploadOpen: controlledUploadOpen,
  onUploadOpenChange,
  hideHeaderUploadButton = false,
}: {
  data: ReviewData & { selectedVersionId: string | null };
  mediaUrl: (versionId: string) => string;
  onAction: ReviewSubmit;
  onVersion: (versionId: string) => void;
  onSourceUploadChange?: () => Promise<void> | void;
  backTo?: string;
  uploadOpen?: boolean;
  onUploadOpenChange?: (open: boolean) => void;
  hideHeaderUploadButton?: boolean;
}) {
  const { project, versions, comments, canUpload, canAssign, ready, actor } =
    data;
  const version =
    versions.find((item) => item.id === data.selectedVersionId) ?? versions[0];
  const [tab, setTab] = useState("review"),
    [reviewPane, setReviewPane] = useState<"messages" | "files">("messages"),
    [messageScope, setMessageScope] = useState<"version" | "project">("version"),
    [internalUploadOpen, setInternalUploadOpen] = useState(false),
    [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const uploadOpen = controlledUploadOpen ?? internalUploadOpen;
  const setUploadOpen = useCallback((open: boolean) => {
    onUploadOpenChange?.(open);
    if (controlledUploadOpen === undefined) setInternalUploadOpen(open);
  }, [controlledUploadOpen, onUploadOpenChange]);
  const [result, setResult] = useState<ReviewResult | null>(null),
    [anchor, setAnchor] = useState<number | null>(null),
    [rangeEnd, setRangeEnd] = useState<number | null>(null),
    [selectedComment, setSelectedComment] = useState<string | null>(null),
    [annotation, setAnnotation] = useState<FrameAnnotation | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [localComments, setLocalComments] = useState<ReviewComment[]>([]);
  const [projectMessageBody, setProjectMessageBody] = useState("");
  const [projectVoice, setProjectVoice] = useState<ReviewVoiceDraft | null>(null);
  const [projectRecording, setProjectRecording] = useState(false);
  const [localProjectMessages, setLocalProjectMessages] = useState<ProjectMessage[]>([]);
  const savedProjectMessages = useMemo(
    () => data.projectMessages ?? [],
    [data.projectMessages],
  );
  const visibleProjectMessages = useMemo(() => {
    const saved = new Set(savedProjectMessages.map((item) => item.id));
    return [
      ...savedProjectMessages,
      ...localProjectMessages.filter((item) => !saved.has(item.id)),
    ];
  }, [savedProjectMessages, localProjectMessages]);
  useEffect(() => {
    const saved = new Set(savedProjectMessages.map((item) => item.id));
    setLocalProjectMessages((current) => {
      const next = current.filter((item) => !saved.has(item.id));
      return next.length === current.length ? current : next;
    });
  }, [savedProjectMessages]);
  const playbackTime = useRef(0);
  const updateTime = useCallback((value: number) => {
    playbackTime.current = value;
  }, []);
  const getTime = useCallback(
    () => player.current?.currentTime() ?? playbackTime.current,
    [],
  );
  const visibleComments = useMemo(() => {
    const saved = new Set(comments.map((comment) => comment.id));
    return [
      ...comments,
      ...localComments.filter((local) => !saved.has(local.id)),
    ];
  }, [comments, localComments]);
  useEffect(() => {
    const saved = new Set(comments.map((comment) => comment.id));
    setLocalComments((current) => {
      const next = current.filter((local) => !saved.has(local.id));
      return next.length === current.length ? current : next;
    });
  }, [comments]);
  const [selectedCommentKey, setSelectedCommentKey] = useState(0);
  const [fileName, setFileName] = useState(""),
    [shareUrl, setShareUrl] = useState("");
  const [sourceUploading, setSourceUploading] = useState<{ name: string; percent: number } | null>(null);
  const [sourceUploadError, setSourceUploadError] = useState<string | null>(null);
  const sourceFileInput = useRef<HTMLInputElement>(null);
  const uploadPaymentDialog = useRef<HTMLDialogElement>(null);
  const sourceUploadInFlight = useRef(false);
  const sourceUploadsById = useMemo(
    () => new Map((data.sourceUploads ?? []).map((item) => [item.id, item])),
    [data.sourceUploads],
  );
  const paymentLocked = !data.projectPaymentConfirmed;
  const isClientOwner =
    !actor.admin && actor.id === project.ownerId && ["user", "customer"].includes(actor.role);
  const showSourcePaymentLock = isClientOwner && paymentLocked;
  const canUploadSourceFiles = Boolean(data.sourceUploadAllowed) && !showSourcePaymentLock;
  const sourceUploadButton = canUploadSourceFiles || showSourcePaymentLock ? (
    <button
      type="button"
      className="review-icon-button review-composer__add-file"
      aria-label="Upload project files"
      title="Upload project files"
      aria-haspopup={showSourcePaymentLock ? "dialog" : undefined}
      disabled={busy || Boolean(sourceUploading)}
      onClick={() => {
        if (showSourcePaymentLock) uploadPaymentDialog.current?.showModal();
        else chooseSourceFiles();
      }}
    >
      <Paperclip size={18} aria-hidden="true" />
    </button>
  ) : null;
  const orderedProjectFiles = useMemo(() => {
    return data.files
      .map((file) => {
        const uploadId = extractProjectSourceUploadId(file.shareUrl);
        const uploadMeta = uploadId ? sourceUploadsById.get(uploadId) : undefined;
        const safe = parseWorkspaceShareUrl(file.shareUrl);
        const internal =
          file.shareUrl.startsWith(`/dashboard/projects/${project.id}?version=`) &&
          /^\/dashboard\/projects\/[0-9a-f-]+\?version=[0-9a-f-]+$/i.test(file.shareUrl);
        const timestamp = uploadMeta?.uploadedAt ?? uploadMeta?.createdAt ?? file.createdAt ?? null;
        const parsedMs = timestamp ? Date.parse(timestamp) : 0;
        const href = uploadId
          ? projectSourceDownloadPath(uploadId, actor.admin, true)
          : safe || (internal ? file.shareUrl : null);
        return {
          file,
          uploadId,
          uploadMeta,
          safe,
          href,
          timestamp,
          sortMs: Number.isFinite(parsedMs) ? parsedMs : 0,
        };
      })
      .filter((entry) => Boolean(entry.href))
      .sort((a, b) => b.sortMs - a.sortMs);
  }, [actor.admin, data.files, project.id, sourceUploadsById]);
  const inFlight = useRef(false),
    player = useRef<ReviewPlayerHandle | null>(null),
    composer = useRef<HTMLTextAreaElement>(null);
  const showingMessages = tab === "review" && reviewPane === "messages";
  const showingVersionFeedback = showingMessages && Boolean(version) && messageScope === "version";
  const showingProjectMessages = showingMessages && !showingVersionFeedback;
  const messageCount = visibleComments.length + visibleProjectMessages.length;

  function openVersionFeedback() {
    setReviewPane("messages");
    setMessageScope("version");
  }

  function chooseSourceFiles() {
    if (!canUploadSourceFiles || busy || sourceUploadInFlight.current) return;
    sourceFileInput.current?.click();
  }

  async function submitProjectMessage(overrideVoice?: ReviewVoiceDraft | null) {
    const trimmed = projectMessageBody.trim();
    const activeVoice = overrideVoice !== undefined ? overrideVoice : projectVoice;
    if ((!trimmed && !activeVoice) || busy || (overrideVoice === undefined && projectRecording)) return;
    const messageId = crypto.randomUUID();
    const sentVoice = activeVoice;
    const bodyText = trimmed || "Voice message";
    if (!sentVoice) {
      const optimistic: ProjectMessage = {
        id: messageId,
        projectId: project.id,
        actorKey: actor.key,
        authorName: actor.name,
        authorRole: actor.role,
        body: bodyText,
        createdAt: new Date().toISOString(),
      };
      setLocalProjectMessages((current) => [...current, optimistic]);
    }
    setProjectMessageBody("");
    setProjectVoice(null);
    const form = new FormData();
    form.set("intent", "add-project-message");
    form.set("messageId", messageId);
    form.set("body", bodyText);
    if (sentVoice) {
      form.set("voice", sentVoice.file);
      form.set("voiceDurationMs", String(sentVoice.durationMs));
    }
    const response = await submit(form);
    if (response.error) {
      if (!sentVoice) {
        setLocalProjectMessages((current) => current.filter((item) => item.id !== messageId));
      }
      setProjectMessageBody(trimmed);
      setProjectVoice(sentVoice);
    }
  }
  async function handleDirectFileUpload(selectedFiles: File[]) {
    if (!selectedFiles.length || !canUploadSourceFiles || sourceUploadInFlight.current) return;
    sourceUploadInFlight.current = true;
    setReviewPane("files");
    setSourceUploadError(null);
    try {
      for (const selected of selectedFiles) {
        setSourceUploading({ name: selected.name, percent: 0 });
        try {
          await uploadProjectSourceFileToDrive({
            apiUrl: actor.admin ? "/api/project-source-uploads?scope=admin" : undefined,
            file: selected,
            projectId: project.id,
            onProgress: (percent) => setSourceUploading({ name: selected.name, percent }),
          });
          await onSourceUploadChange?.();
        } catch (error) {
          setSourceUploadError(
            error instanceof Error ? error.message : "Could not upload file to EdiCut storage.",
          );
        }
      }
    } finally {
      sourceUploadInFlight.current = false;
      setSourceUploading(null);
    }
  }
  function renderFilesSection(compact: boolean) {
    const uploadsLocked = paymentLocked && !canUploadSourceFiles;
    return (
      <div className={compact ? "space-y-3" : "space-y-4"}>
        <div className={`rounded-xl border p-3.5 ${uploadsLocked ? "border-amber-200/90 bg-amber-50/50" : "border-slate-200 bg-white/80"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              {uploadsLocked ? (
                <Lock size={14} className="text-amber-700" aria-hidden="true" />
              ) : (
                <HardDrive size={14} className="text-[#5141a9]" aria-hidden="true" />
              )}
              Upload files to EdiCut storage
            </span>
            {uploadsLocked ? (
              <span className="rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                Locked until payment
              </span>
            ) : null}
          </div>
          {uploadsLocked ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs leading-5 text-slate-600">
                Client uploads and file downloads unlock after payment is confirmed.
              </p>
              {isClientOwner ? (
                <Link to="/dashboard/subscriptions" className="inline-block text-xs font-bold text-[#5141a9] underline">
                  Complete payment
                </Link>
              ) : null}
            </div>
          ) : canUploadSourceFiles ? (
            <div className="mt-2.5 space-y-2">
              <p className="text-xs leading-5 text-slate-600">
                Upload raw footage, audio, or assets (up to 10 GB per file).
                {paymentLocked ? " Downloads unlock after payment is confirmed." : ""}
              </p>
              <button
                type="button"
                className="review-button review-button--primary"
                disabled={Boolean(sourceUploading) || busy}
                onClick={chooseSourceFiles}
              >
                <Plus size={16} aria-hidden="true" />
                Choose files to upload
              </button>
              {sourceUploading ? (
                <p className="text-xs font-semibold text-[#5141a9]" role="status">
                  Uploading {sourceUploading.name} ({sourceUploading.percent}%)…
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1.5 text-xs leading-5 text-slate-600">
              The project owner, assigned project manager, and admins can upload files.
            </p>
          )}
          {sourceUploadError ? (
            <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
              {sourceUploadError}
            </p>
          ) : null}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Timestamped files ({orderedProjectFiles.length})
            </h3>
            {orderedProjectFiles.length ? (
              <span className="text-[11px] font-medium text-slate-400">Newest first</span>
            ) : null}
          </div>
          {orderedProjectFiles.length ? (
            <ul className="project-files-list space-y-2" aria-label="Timestamped project files">
              {orderedProjectFiles.map(({ file, uploadId, uploadMeta, safe, href, timestamp }) => {
                const formattedTime = formatReviewTimestamp(timestamp);
                const isDirectUpload = Boolean(uploadId);
                const detailParts = [
                  formattedTime || null,
                  uploadMeta ? formatProjectUploadBytes(uploadMeta.bytes) : null,
                  isDirectUpload
                    ? `EdiCut storage${uploadMeta?.driveVerified ? " · Verified" : ""}`
                    : file.kind === "review"
                      ? "Review cut"
                      : "Source link",
                ].filter(Boolean);
                return (
                  <li key={file.id} className="rounded-xl border border-slate-200/90 bg-white px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="mt-0.5 shrink-0 text-slate-500">
                          {paymentLocked ? (
                            <Lock size={16} aria-hidden="true" />
                          ) : isDirectUpload ? (
                            <HardDrive size={16} aria-hidden="true" />
                          ) : (
                            <FileVideo size={16} aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900" title={file.fileName}>
                            {file.fileName}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                            {timestamp ? (
                              <time dateTime={timestamp} title={timestamp}>
                                {detailParts.join(" · ")}
                              </time>
                            ) : (
                              detailParts.join(" · ")
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {paymentLocked ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                            <Lock size={11} aria-hidden="true" />
                            Locked
                          </span>
                        ) : href ? (
                          <a
                            href={href}
                            download={isDirectUpload ? file.fileName : undefined}
                            target={safe && !isDirectUpload ? "_blank" : undefined}
                            rel={safe && !isDirectUpload ? "noopener noreferrer" : undefined}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#5141a9] transition hover:bg-[#7157ed]/10"
                          >
                            {isDirectUpload ? <Download size={12} aria-hidden="true" /> : <ExternalLink size={12} aria-hidden="true" />}
                            {isDirectUpload ? "Download" : "Open"}
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {isDirectUpload && uploadId && (actor.admin || isClientOwner) ? (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          disabled={busy || Boolean(sourceUploading)}
                          onClick={async () => {
                            setSourceUploadError(null);
                            try {
                              await deleteProjectSourceFileFromDrive({
                                apiUrl: `/api/project-source-uploads${actor.admin ? "?scope=admin" : ""}`,
                                uploadId,
                              });
                              await onSourceUploadChange?.();
                            } catch (error) {
                              setSourceUploadError(
                                error instanceof Error ? error.message : "Could not delete uploaded file.",
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline"
                        >
                          <Trash2 size={11} aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
              No files uploaded yet.
            </p>
          )}
        </div>
      </div>
    );
  }
  const projectVoiceUrl = useCallback(
    (messageId: string) =>
      `${mediaUrl(messageId).replace(/([?&])media=[^&]*/, "$1projectVoice=" + encodeURIComponent(messageId))}`,
    [mediaUrl],
  );
  const voiceAvailable = Boolean(
    data.storage?.connected && data.storage.provider === "google_drive",
  );
  function renderProjectMessagesThread() {
    return visibleProjectMessages.length ? (
      <div className="space-y-2.5">
        {visibleProjectMessages.map((msg) => {
          const canDelete = actor.admin || msg.actorKey === actor.key;
          const timeText = formatReviewTimestamp(msg.createdAt);
          return (
            <article key={msg.id} className="review-comment">
              <div className="review-comment__heading">
                <span className="review-avatar" aria-hidden="true">
                  {msg.authorName.slice(0, 1).toUpperCase()}
                </span>
                <div className="review-comment__author">
                  <strong>{msg.authorName}</strong>
                  <span>
                    {actorRoleLabel(msg.authorRole)}
                    {timeText ? ` · ${timeText}` : ""}
                  </span>
                </div>
                {canDelete ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Delete message from ${msg.authorName}`}
                    className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-red-50 hover:text-red-700"
                    onClick={() => {
                      const form = new FormData();
                      form.set("intent", "delete-project-message");
                      form.set("messageId", msg.id);
                      void submit(form);
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <p className="review-comment__body">{msg.body}</p>
              {msg.voice ? (
                <ReviewVoiceAudio
                  className="review-comment__voice"
                  src={projectVoiceUrl(msg.id)}
                  voice={msg.voice}
                  label={`Voice message from ${msg.authorName}`}
                  active={showingProjectMessages}
                  onPlay={() => player.current?.pause()}
                />
              ) : null}
            </article>
          );
        })}
      </div>
    ) : (
      <div className="review-feedback__empty">
        <h3>No messages yet</h3>
        <p>Leave a message, instruction, or update for your editing team.</p>
      </div>
    );
  }
  const navigate = useNavigate();
  const dirty = useRef(false),
    draftSources = useRef({ feedback: false, projectMessage: false, upload: false, metadata: false }),
    discardDialog = useRef<HTMLDialogElement>(null);
  const [pendingSwitch, setPendingSwitch] = useState<string | null>(null);
  const markDirty = useCallback((value: boolean) => {
    draftSources.current.feedback = value;
    dirty.current = Object.values(draftSources.current).some(Boolean);
  }, []);
  const markUploadDirty = useCallback((value: boolean) => {
    draftSources.current.upload = value;
    dirty.current = Object.values(draftSources.current).some(Boolean);
  }, []);
  useEffect(() => {
    draftSources.current.metadata = Boolean(fileName.trim() || shareUrl.trim());
    dirty.current = Object.values(draftSources.current).some(Boolean);
  }, [fileName, shareUrl]);
  useEffect(() => {
    draftSources.current.projectMessage = Boolean(projectMessageBody.trim() || projectVoice || projectRecording);
    dirty.current = Object.values(draftSources.current).some(Boolean);
  }, [projectMessageBody, projectVoice, projectRecording]);
  function switchVersion(id: string) {
    if (busy || sourceUploadInFlight.current || id === data.selectedVersionId) return;
    if (dirty.current) setPendingSwitch(id);
    else onVersion(id);
  }
  useEffect(() => {
    if (pendingSwitch) discardDialog.current?.showModal();
  }, [pendingSwitch]);
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current || sourceUploadInFlight.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, []);
  async function submit(
    form: FormData,
    onProgress?: (percent: number) => void,
  ) {
    if (inFlight.current) return { error: "A change is already being saved." };
    inFlight.current = true;
    setBusy(true);
    setResult(null);
    const id = String(form.get("commentId") ?? "");
    const parsed =
      version && form.get("intent") === "add-comment" && !form.has("voice")
        ? validateReviewComment(form, version.durationMs).value
        : undefined;
    if (parsed && id) {
      const parentId = String(form.get("parentId") ?? "") || null;
      const now = new Date().toISOString();
      setLocalComments((current) => [
        ...current.filter((comment) => comment.id !== id),
        {
          id,
          versionId: version.id,
          parentId,
          actorKey: actor.key,
          authorName: actor.name,
          authorRole: actor.role,
          body: parsed.body,
          timestampMs: parentId ? null : parsed.timestampMs,
          endMs: parentId ? null : parsed.endMs,
          annotation: parentId ? null : parsed.annotation,
          category: parsed.category as ReviewComment["category"],
          priority: parsed.priority as ReviewComment["priority"],
          resolved: false,
          createdAt: now,
          updatedAt: now,
          pending: true,
        },
      ]);
    }
    function settleComment(failed: boolean) {
      if (!parsed) return;
      setLocalComments((current) =>
        failed
          ? current.filter((comment) => comment.id !== id)
          : current.map((comment) =>
              comment.id === id ? { ...comment, pending: false } : comment,
            ),
      );
    }
    try {
      const response = await onAction(form, onProgress);
      settleComment(Boolean(response.error));
      setResult(response);
      return response;
    } catch {
      settleComment(true);
      const response = {
        error:
          "Your change could not be confirmed. Check your connection and try again; your draft is still here.",
      };
      setResult(response);
      return response;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!result?.success) return;
    const timeout = window.setTimeout(() => setResult(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [result]);
  const date = project.deadline
    ? new Date(`${project.deadline}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "To be confirmed";
  const versionSelector = version ? (
    <div className="review-version-toolbar">
      <div className="review-version-toolbar__select">
        <label id="review-version-label" htmlFor="review-version">
          Version
        </label>
        <FormSelect
          id="review-version"
          name="version"
          value={version.id}
          onChange={(value) => {
            if (busy) return;
            player.current?.pause();
            switchVersion(value);
          }}
          options={versions.map((item, index) => ({
            value: item.id,
            label: `v${versions.length - index} · ${item.title}${item.id === versions[0].id ? " (latest)" : ""}`,
          }))}
          className="review-field"
          disabled={busy || Boolean(sourceUploading)}
        />
      </div>
      {version.decision !== "pending" ? (
        <span
          className={`review-version-decision review-version-decision--${version.decision}`}
        >
          {version.decision === "approved"
            ? "Approved"
            : version.decision === "changes_requested"
              ? "Changes requested"
              : "Awaiting feedback"}
        </span>
      ) : null}
    </div>
  ) : null;
  return (
    <div className="project-review project-review--focused project-review--proofing">
      <header className="review-project-heading">
        <div className="review-project-title">
          <Link
            to={backTo}
            className="review-back"
            onClick={(event) => {
              if (busy || sourceUploadInFlight.current) {
                event.preventDefault();
                return;
              }
              if (
                dirty.current &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                event.button === 0
              ) {
                event.preventDefault();
                setPendingSwitch("back");
              }
            }}
          >
            Projects
          </Link>
          <ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
          <h1>{project.title}</h1>
        </div>
        <div className="review-project-heading__actions">
          <nav className="review-tabs" aria-label="Project sections">
            {[
              ["review", "Review", MessageSquare],
              ["brief", "Brief", ClipboardList],
              ["history", "Versions & team", History],
            ].map(([key, label, Icon]) => (
              <button
                type="button"
                key={String(key)}
                aria-current={tab === key ? "page" : undefined}
                className={tab === key ? "is-active" : ""}
                onClick={() => {
                  player.current?.pause();
                  setTab(String(key));
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {String(label)}
                {key === "history" && versions.length ? (
                  <span>{versions.length}</span>
                ) : null}
              </button>
            ))}
          </nav>
          {canUpload && !hideHeaderUploadButton ? (
            <button
              type="button"
              className="review-button review-button--primary review-button--compact"
              disabled={!ready || busy}
              onClick={() => {
                setUploadOpen(true);
                player.current?.pause();
              }}
            >
              <Upload size={14} aria-hidden="true" />
              Upload version
            </button>
          ) : null}
          {(() => {
            const latestVersion = versions[0] ?? null;
            const isCompleted = project.status === "delivered" || latestVersion?.decision === "approved";
            if (!ready || !latestVersion) return null;
            if (data.canDecide && !isCompleted) {
              return (
                <button
                  type="button"
                  className="review-button review-button--approve review-button--compact"
                  disabled={busy}
                  onClick={() => {
                    player.current?.pause();
                    setConfirmCompleteOpen(true);
                  }}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Confirm completed
                </button>
              );
            }
            if (isCompleted && !actor.admin) {
              const downloadUrl = latestVersion.provider !== "youtube"
                ? `${mediaUrl(latestVersion.id)}${mediaUrl(latestVersion.id).includes("?") ? "&" : "?"}download=1`
                : null;
              return (
                <>
                  {downloadUrl ? (
                    <a
                      href={downloadUrl}
                      className="review-button review-button--approve review-button--compact"
                    >
                      <Download size={14} aria-hidden="true" />
                      Download final
                    </a>
                  ) : null}
                  <Link
                    to="/dashboard/files"
                    className="review-button review-button--compact"
                  >
                    <FolderDown size={14} aria-hidden="true" />
                    Files
                  </Link>
                </>
              );
            }
            return null;
          })()}
        </div>
      </header>
      {(() => {
        const latestVersion = versions[0] ?? null;
        const isCompleted = project.status === "delivered" || latestVersion?.decision === "approved";
        if (!confirmCompleteOpen || !ready || !data.canDecide || !latestVersion || isCompleted) return null;
        return (
          <div
            role="alertdialog"
            aria-label="Confirm project completion"
            className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-950"
          >
            <div className="min-w-0">
              <strong className="font-bold">Confirm “{project.title}” is completed?</strong>
              <p className="mt-0.5 text-xs text-emerald-900/80">
                This approves the latest cut ({latestVersion.title}) and unlocks project file downloads in your Files folder.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="review-button review-button--compact"
                disabled={busy}
                onClick={() => setConfirmCompleteOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="review-button review-button--approve review-button--compact"
                disabled={busy}
                onClick={async () => {
                  const form = new FormData();
                  form.set("intent", "decide-version");
                  form.set("versionId", latestVersion.id);
                  form.set("decision", "approved");
                  form.set("note", "Confirmed completed by client to unlock file downloads.");
                  if (project.reviewRevision !== undefined) {
                    form.set("expectedRevision", String(project.reviewRevision));
                  }
                  form.set("expectedUpdatedAt", String(latestVersion.updatedAt));
                  const res = await submit(form);
                  if (!res?.error) setConfirmCompleteOpen(false);
                }}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                {busy ? "Confirming…" : "Confirm & unlock files"}
              </button>
            </div>
          </div>
        );
      })()}
      {result?.error ? (
        <div className="review-notice is-error" role="alert">
          <span>{result.error}</span>
          <button
            type="button"
            className="review-icon-button"
            onClick={() => setResult(null)}
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
      {result?.success ? (
        <div
          className="review-toast review-toast--success"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span>{result.success}</span>
          <button
            type="button"
            className="review-icon-button"
            onClick={() => setResult(null)}
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
      {!ready ? (
        <div className="review-notice" role="status">
          Video review is being prepared. You can still view the project brief
          and shared file links. Uploads and comments will become available when
          setup is complete.
        </div>
      ) : null}
      {canUploadSourceFiles ? (
        <input
          ref={sourceFileInput}
          type="file"
          hidden
          multiple
          disabled={busy || Boolean(sourceUploading)}
          aria-label="Choose project files"
          accept={PROJECT_SOURCE_ACCEPT}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            void handleDirectFileUpload(files);
          }}
        />
      ) : null}
      {uploadOpen && ready && canUpload ? (
        <ReviewUpload
          storage={data.storage}
          admin={actor.admin}
          onSubmit={submit}
          busy={busy}
          onDraftChange={markUploadDirty}
          onClose={() => {
            if (draftSources.current.upload) setPendingSwitch("close-upload");
            else setUploadOpen(false);
          }}
        />
      ) : null}
      <div hidden={tab !== "review"}>
        <div className="review-workbench">
          <div className="review-workbench__video">
            <ReviewPlayer
              key={version?.id ?? "awaiting"}
              playerRef={player}
              src={version ? mediaUrl(version.id) : null}
              youtubeId={version?.provider === "youtube" ? version.youtubeId : undefined}
              title={version?.title ?? project.title}
              durationMs={version?.durationMs ?? 0}
              mediaBytes={version?.bytes ?? 0}
              draftAnnotation={annotation}
              readOnly={version?.decision === "approved"}
              comments={visibleComments}
              draftBody={draftBody}
              draftTime={anchor}
              setDraftBody={setDraftBody}
              onPost={() => {
                openVersionFeedback();
                composer.current?.form?.requestSubmit();
              }}
              busy={busy}
              onTime={updateTime}
              onMark={(milliseconds) => {
                setAnchor(milliseconds);
                setRangeEnd(null);
                setAnnotation(null);
              }}
              onSelectComment={(id) => {
                openVersionFeedback();
                setSelectedComment(id);
                setSelectedCommentKey((key) => key + 1);
              }}
              onAnnotation={setAnnotation}
              onAddComment={() => {
                openVersionFeedback();
                requestAnimationFrame(() => {
                  composer.current?.focus({ preventScroll: true });
                  composer.current?.scrollIntoView({ block: "nearest" });
                });
              }}
              emptyState={!version ? (
                <div className="flex max-w-md flex-col items-center px-5 py-4 text-center sm:px-6 sm:py-8">
                  <span className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-500">
                    <FileVideo size={22} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    {canUpload
                      ? "Upload the first review cut"
                      : "Video will appear after your editor completes the task"}
                  </h2>
                  <p className="mt-1.5 text-sm leading-6 text-slate-500">
                    {canUpload
                      ? "Share a review export here so your client can play it and leave frame-accurate feedback."
                      : "Once your editor submits the cut, you can play it here and leave timestamped comments."}
                  </p>
                  {canUpload ? (
                    <button
                      type="button"
                      className="review-button review-button--primary mt-3 sm:mt-5"
                      disabled={!ready || busy}
                      onClick={() => setUploadOpen(true)}
                    >
                      <Upload size={17} aria-hidden="true" />
                      Upload first version
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="review-button mt-3 sm:mt-5"
                      onClick={() => setTab("brief")}
                    >
                      <ClipboardList size={17} aria-hidden="true" />
                      View your brief
                    </button>
                  )}
                </div>
              ) : null}
            />
          </div>
          <section className="review-feedback" aria-label="Project messages and files">
            <div className="review-feedback__version review-feedback__version--tabs">
              <div className="review-feedback__tabs" role="group" aria-label="Review sidebar">
                <button
                  type="button"
                  aria-pressed={reviewPane === "messages"}
                  onClick={() => setReviewPane("messages")}
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  Messages{messageCount ? ` (${messageCount})` : ""}
                </button>
                <button
                  type="button"
                  aria-pressed={reviewPane === "files"}
                  onClick={() => setReviewPane("files")}
                >
                  {paymentLocked ? <Lock size={13} aria-hidden="true" /> : <HardDrive size={14} aria-hidden="true" />}
                  Files{orderedProjectFiles.length ? ` (${orderedProjectFiles.length})` : ""}
                </button>
              </div>
            </div>
            {version && reviewPane === "messages" ? (
              <div className="review-feedback__scope" role="group" aria-label="Message scope">
                <button
                  type="button"
                  aria-pressed={messageScope === "version"}
                  onClick={() => setMessageScope("version")}
                >
                  Version feedback
                </button>
                <button
                  type="button"
                  aria-pressed={messageScope === "project"}
                  onClick={() => setMessageScope("project")}
                >
                  Project chat{visibleProjectMessages.length ? ` (${visibleProjectMessages.length})` : ""}
                </button>
              </div>
            ) : null}
            {version ? (
              <ReviewFeedback
                key={version.id}
                version={version}
                versionSelector={versionSelector}
                comments={visibleComments}
                actorKey={actor.key}
                busy={busy}
                onSubmit={submit}
                onSeek={(milliseconds, mark) => player.current?.seek(milliseconds, mark)}
                getTime={getTime}
                anchor={anchor}
                setAnchor={setAnchor}
                rangeEnd={rangeEnd}
                setRangeEnd={setRangeEnd}
                selectedComment={selectedComment}
                selectedCommentKey={selectedCommentKey}
                annotation={annotation}
                setAnnotation={setAnnotation}
                composerRef={composer}
                onDraftChange={markDirty}
                onPause={() => player.current?.pause()}
                draftBody={draftBody}
                setDraftBody={setDraftBody}
                voiceUrl={(commentId) =>
                  `${mediaUrl(version.id).replace(/([?&])media=[^&]*/, "$1voice=" + encodeURIComponent(commentId))}`
                }
                voiceAvailable={voiceAvailable}
                active={showingVersionFeedback}
                uploadAction={sourceUploadButton}
              />
            ) : null}
            <div className="review-feedback__panel" hidden={!showingProjectMessages}>
              <div className="review-feedback__threads">
                <div className="review-feedback__list" aria-label="Project messages">
                  {renderProjectMessagesThread()}
                </div>
              </div>
              <div className="review-feedback__compose">
                <form
                  className="review-composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitProjectMessage();
                  }}
                >
                  <label className="review-composer__label" htmlFor="project-message-body">
                    Leave a message
                  </label>
                  <textarea
                    id="project-message-body"
                    rows={1}
                    required={!projectVoice}
                    maxLength={4000}
                    readOnly={busy}
                    value={projectMessageBody}
                    onChange={(event) => setProjectMessageBody(event.target.value)}
                    onKeyDown={(event) => {
                      if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !busy) {
                        event.preventDefault();
                        void submitProjectMessage();
                      }
                    }}
                    placeholder="Leave a message for your editing team…"
                  />
                  <div className="review-composer__footer">
                    {!projectRecording && !projectVoice ? sourceUploadButton : null}
                    <div className={`review-composer__actions ${projectRecording || projectVoice ? "w-full flex-1" : ""}`}>
                      <ReviewVoiceRecorder
                        value={projectVoice}
                        onChange={setProjectVoice}
                        onRecordingChange={setProjectRecording}
                        disabled={busy}
                        available={voiceAvailable}
                        active={showingProjectMessages}
                        onPause={() => player.current?.pause()}
                        onSend={(draft) => submitProjectMessage(draft)}
                      />
                      {!projectRecording ? (
                        <button
                          type="submit"
                          className="review-button review-button--primary review-composer__submit"
                          disabled={busy || (!projectMessageBody.trim() && !projectVoice)}
                          aria-label={busy ? "Sending message" : "Send message"}
                          title={busy ? "Sending message" : "Send message"}
                        >
                          <ArrowUp size={18} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </form>
              </div>
            </div>
            {reviewPane === "files" ? (
              <div className="review-feedback__threads" aria-label="Project files">
                {renderFilesSection(true)}
              </div>
            ) : null}
          </section>
        </div>
      </div>
      {tab === "brief" ? (() => {
        const overview = organizeBriefOverview(project.notes, date);
        return (
        <section className="review-brief">
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2>Project brief</h2>
                <p>
                  {project.channelName} · Target delivery {date}
                </p>
              </div>
              {paymentLocked ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                  <Lock size={12} aria-hidden="true" />
                  Awaiting payment
                </span>
              ) : null}
            </div>

            {overview.orderStatus && paymentLocked ? (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs leading-5 text-amber-950">
                <p className="font-semibold">Package & payment pending</p>
                <p className="mt-0.5 text-amber-900/90">
                  Your brief is saved. An administrator will assign your package and unlock editing team file downloads once payment is confirmed.
                </p>
              </div>
            ) : null}

            {overview.specs.length ? (
              <div className="grid gap-2.5 sm:grid-cols-2" aria-label="Video specifications">
                {overview.specs.map((spec) => (
                  <div
                    key={spec.label}
                    className="rounded-xl border border-slate-200/85 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {spec.label}
                    </span>
                    <span className="mt-0.5 block text-sm font-semibold text-slate-900">
                      {spec.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {overview.goal ? (
              <div className="rounded-xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  What this video is about
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-800">
                  {overview.goal}
                </p>
              </div>
            ) : null}

            {overview.editingNotes ? (
              <div className="rounded-xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Editing instructions
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-800">
                  {overview.editingNotes}
                </p>
              </div>
            ) : null}

            {overview.extras.length ? (
              <div className="rounded-xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Additional details &amp; references
                </h3>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {overview.extras.map((item, index) => {
                    const url = parseWorkspaceShareUrl(item.value);
                    const lockedLink = paymentLocked && item.label === "Footage folder" && Boolean(url);
                    return (
                      <div key={index} className="min-w-0">
                        <dt className="text-xs font-semibold text-slate-500">{item.label}</dt>
                        <dd className="mt-0.5 break-words text-sm text-slate-800">
                          {lockedLink ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                              <Lock size={12} aria-hidden="true" />
                              Link saved (locked until payment)
                            </span>
                          ) : url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#5141a9] underline"
                            >
                              Open {item.label.toLowerCase()}
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : (
                            item.value
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ) : null}

            {!overview.goal && !overview.editingNotes && !overview.specs.length ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
                No brief was recorded for this project.
              </p>
            ) : null}

            {actor.admin ? (
              <AdminProjectPackageAssignment
                projectId={project.id}
                currentPackageSlug={project.packageSlug}
                assignedSubscriptionId={data.assignedSubscriptionId}
                activePurchases={data.activeClientPurchases ?? []}
                disabled={busy}
                onAssign={submit}
              />
            ) : null}
            {actor.admin ? (
              <ProjectUploadAuditPanel
                uploads={data.sourceUploads ?? []}
                audits={data.sourceUploadAudits ?? []}
                paymentConfirmed={data.projectPaymentConfirmed}
                adminScope={actor.admin}
              />
            ) : null}
          </div>
          <aside className="space-y-4">
            <div>
              <h2>Shared files</h2>
              <p>Timestamped source folders, references, and EdiCut storage uploads for the editing team.</p>
            </div>
            {renderFilesSection(false)}
            <details className="rounded-xl border border-slate-200/85 bg-white px-4 py-2">
              <summary className="cursor-pointer py-1.5 text-xs font-bold text-slate-700">
                + Attach a folder or reference link
              </summary>
              <form
                className="review-source-form mt-2 border-t border-slate-100 pt-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = new FormData();
                  form.set("intent", "add-source");
                  form.set("fileName", fileName);
                  form.set("shareUrl", shareUrl);
                  const response = await submit(form);
                  if (!response.error) {
                    setFileName("");
                    setShareUrl("");
                  }
                }}
              >
                <label htmlFor="review-source-name">
                  File label
                  <input
                    id="review-source-name"
                    className="review-field"
                    required
                    maxLength={160}
                    value={fileName}
                    onChange={(event) => setFileName(event.target.value)}
                    placeholder="e.g. Brand assets"
                    autoComplete="off"
                  />
                </label>
                <label htmlFor="review-source-url">
                  HTTPS sharing link
                  <input
                    id="review-source-url"
                    className="review-field"
                    type="url"
                    required
                    maxLength={2048}
                    value={shareUrl}
                    onChange={(event) => setShareUrl(event.target.value)}
                    placeholder="https://drive.google.com/…"
                    autoComplete="off"
                  />
                </label>
                <p>
                  Give your editor access in your storage provider. Never share passwords.
                </p>
                <button
                  type="submit"
                  className="review-button"
                  disabled={busy || !ready}
                >
                  Attach link
                </button>
              </form>
            </details>
          </aside>
        </section>
        );
      })() : null}
      {tab === "history" ? (
        <div className="review-history-layout">
          <section className="review-history">
            <h2>Version history</h2>
            <p>Earlier feedback stays attached to its original version.</p>
            {versions.length ? (
              <ol>
                {versions.map((item, index) => (
                  <li key={item.id}>
                    <span className="review-history__number">
                      v{versions.length - index}
                    </span>
                    <div>
                      <h3>{item.title}</h3>
                      <p>
                        {item.authorName} ·{" "}
                        {new Date(item.createdAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          timeZone: "Asia/Dhaka",
                        })}
                      </p>
                      <span
                        className={`review-version-decision review-version-decision--${item.decision}`}
                      >
                        {item.decision === "approved"
                          ? "Approved"
                          : item.decision === "changes_requested"
                            ? "Changes requested"
                            : "Awaiting feedback"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="review-icon-button"
                      aria-label={`Open ${item.title}`}
                      onClick={() => {
                        setTab("review");
                        switchVersion(item.id);
                      }}
                    >
                      <ChevronRight size={19} />
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="review-feedback__empty">
                <History size={28} />
                <h3>No versions yet</h3>
                <p>The first review export will start your version history.</p>
              </div>
            )}
          </section>
          <section className="review-team">
            <h2>Project team</h2>
            <ProjectAssignment
              title={project.title}
              members={data.members}
              editors={data.editorOptions}
              managers={data.managerOptions ?? []}
              revision={project.reviewRevision ?? 0}
              canAssign={canAssign}
              canAssignManager={Boolean(data.canAssignManager ?? actor.admin)}
              ready={ready && !busy}
              onSubmit={submit}
              compact
            />
            <ul>
              <li>
                <span className="review-avatar">
                  {project.channelName.slice(0, 1)}
                </span>
                <div>
                  <strong>{project.channelName}</strong>
                  <span>Client</span>
                </div>
              </li>
              {data.members.map((member) => (
                <li key={member.id}>
                  <span className="review-avatar">
                    {member.name.slice(0, 1)}
                  </span>
                  <div>
                    <strong>{member.name}</strong>
                    <span>
                      {member.role === "project_manager"
                        ? "Project manager"
                        : "Assigned editor"}
                    </span>
                  </div>
                  {actor.admin ? (
                    <button
                      type="button"
                      className="review-icon-button"
                      disabled={busy}
                      aria-label={`Remove ${member.name} from this project`}
                      onClick={() => {
                        const form = new FormData();
                        form.set("intent", "remove-editor");
                        form.set("userId", member.id);
                        void submit(form);
                      }}
                    >
                      <X size={15} />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
      {showSourcePaymentLock ? (
        <dialog
          ref={uploadPaymentDialog}
          className="review-dialog"
          aria-labelledby="review-upload-payment-title"
          aria-describedby="review-upload-payment-description"
        >
          <h2 id="review-upload-payment-title">File upload blocked</h2>
          <p id="review-upload-payment-description">
            You can upload files once payment for this project is confirmed.
          </p>
          <div>
            <button type="button" className="review-button" autoFocus onClick={() => uploadPaymentDialog.current?.close()}>
              Close
            </button>
            <Link to="/dashboard/subscriptions" className="review-button review-button--primary">
              Complete payment
            </Link>
          </div>
        </dialog>
      ) : null}
      <dialog
        ref={discardDialog}
        className="review-dialog"
        onCancel={() => setPendingSwitch(null)}
        aria-labelledby="discard-review-title"
      >
        <h2 id="discard-review-title">Keep your draft?</h2>
        <p>
          Unsent feedback or file details will be discarded if you continue.
        </p>
        <div>
          <button
            type="button"
            className="review-button"
            autoFocus
            onClick={() => {
              discardDialog.current?.close();
              setPendingSwitch(null);
            }}
          >
            Keep writing
          </button>
          <button
            type="button"
            className="review-button review-button--primary"
            onClick={() => {
              dirty.current = false;
              discardDialog.current?.close();
              const next = pendingSwitch;
              setPendingSwitch(null);
              if (next === "close-upload") {
                setUploadOpen(false);
                draftSources.current.upload = false;
                dirty.current = Object.values(draftSources.current).some(Boolean);
              } else if (next === "back") void navigate(backTo);
              else if (next) onVersion(next);
            }}
          >
            Discard draft & continue
          </button>
        </div>
      </dialog>
    </div>
  );
}
