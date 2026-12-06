export const PROJECT_SOURCE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
export const PROJECT_SOURCE_MAX_BYTES = 10 * 1024 * 1024 * 1024;
export const PROJECT_SOURCE_CLIENT_QUOTA_BYTES = 50 * 1024 * 1024 * 1024;
export const PROJECT_SOURCE_MAX_FILES_PER_PROJECT = 25;

export const PROJECT_SOURCE_EXTENSION_MIME: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  zip: "application/zip",
};

export const PROJECT_SOURCE_MIME_EXTENSION: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
};

export const PROJECT_SOURCE_ACCEPT =
  ".mp4,.webm,.mov,.mkv,.mp3,.wav,.m4a,.aac,.ogg,.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.zip,video/mp4,video/webm,video/quicktime,video/x-matroska,audio/*,image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,application/zip";

export type ProjectSourceUploadRecord = {
  id: string;
  ownerId: string;
  projectId: string | null;
  projectFileId: string | null;
  subscriptionId: string | null;
  actorKey: string;
  fileName: string;
  mime: string;
  bytes: number;
  receivedBytes: number;
  driveFileId: string | null;
  driveVerified: boolean;
  status: string;
  paymentConfirmed: boolean;
  paymentVerificationSource: string | null;
  uploadedAt: string | null;
  createdAt: string;
};

export type ProjectFileUploadAuditRecord = {
  id: string;
  uploadId: string | null;
  ownerId: string;
  projectId: string | null;
  actorId: string | null;
  actorKey: string;
  actorRole: string;
  eventType: string;
  status: string;
  fileName: string;
  mime: string;
  bytes: number;
  storageProvider: string;
  driveFileId: string | null;
  paymentConfirmed: boolean;
  paymentSource: string | null;
  reason: string | null;
  createdAt: string;
};

const MIME_ALIASES: Record<string, string> = {
  "audio/mp3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-m4a": "audio/mp4",
  "application/x-zip-compressed": "application/zip",
};

export function resolveProjectSourceMime(fileName: string, declaredMime: string) {
  const raw = declaredMime.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  const normalizedMime = MIME_ALIASES[raw] ?? raw;
  if (normalizedMime && normalizedMime in PROJECT_SOURCE_MIME_EXTENSION) {
    return normalizedMime;
  }
  const dot = fileName.lastIndexOf(".");
  if (dot > 0) {
    const ext = fileName.slice(dot + 1).trim().toLowerCase();
    if (ext in PROJECT_SOURCE_EXTENSION_MIME) {
      return PROJECT_SOURCE_EXTENSION_MIME[ext];
    }
  }
  return normalizedMime;
}

const stripUnsafeChars = (name: string) =>
  Array.from(
    name.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ""),
    (character) => (character.length === 1 && /[\uD800-\uDFFF]/.test(character) ? "\uFFFD" : character),
  ).join("");

export function sanitizeProjectSourceFileName(name: string, mime: string) {
  const extension = PROJECT_SOURCE_MIME_EXTENSION[mime] ?? "bin";
  const clean = stripUnsafeChars(name).replace(/[\\/:*?"<>|]/g, " ");
  const dot = clean.lastIndexOf(".");
  const stem = (dot > 0 ? clean.slice(0, dot) : clean).trim().replace(/[. ]+$/g, "");
  const safeStem = Array.from(stem && stem !== "." && stem !== ".." ? stem : "project-file")
    .slice(0, 150 - extension.length - 1)
    .join("");
  return `${safeStem || "project-file"}.${extension}`;
}

export function validateProjectSourceMetadata(rawName: string, rawMime: string, bytes: number) {
  const mime = resolveProjectSourceMime(rawName, rawMime);
  if (!(mime in PROJECT_SOURCE_MIME_EXTENSION)) {
    return {
      error: "Choose a supported file (MP4, MOV, WebM, MKV, MP3, WAV, M4A, AAC, OGG, JPG, PNG, WebP, GIF, PDF, TXT, or ZIP).",
    } as const;
  }
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > PROJECT_SOURCE_MAX_BYTES) {
    return {
      error: "Choose a file between 1 byte and 10 GB.",
    } as const;
  }
  const fileName = sanitizeProjectSourceFileName(rawName, mime);
  return { fileName, mime, bytes } as const;
}

export function validateProjectSourceHeader(bytes: Uint8Array, mime: string) {
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.slice(start, start + length));
  if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.length >= 8 && [...bytes.slice(0, 8)].join(",") === "137,80,78,71,13,10,26,10";
  if (mime === "image/webp") return bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP";
  if (mime === "image/gif") return bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(0, 6));
  if (mime === "application/pdf") return bytes.length >= 5 && ascii(0, 5) === "%PDF-";
  if (mime === "video/mp4" || mime === "audio/mp4" || mime === "audio/x-m4a") {
    return bytes.length >= 8 && ascii(4, 4) === "ftyp";
  }
  if (mime === "video/quicktime") {
    return bytes.length >= 8 && ["ftyp", "moov", "mdat", "free", "wide", "skip", "pnot"].includes(ascii(4, 4));
  }
  if (mime === "video/webm" || mime === "video/x-matroska") {
    return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (mime === "application/zip" || mime === "application/x-zip-compressed") {
    return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2]);
  }
  if (mime === "audio/wav" || mime === "audio/x-wav" || mime === "audio/wave") {
    return bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE";
  }
  if (mime === "audio/ogg") {
    return bytes.length >= 4 && ascii(0, 4) === "OggS";
  }
  if (mime === "audio/mpeg" || mime === "audio/mp3") {
    return (
      bytes.length >= 3 &&
      (ascii(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))
    );
  }
  if (mime === "audio/aac") {
    return bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0;
  }
  if (mime === "text/plain") {
    return !bytes.includes(0x00);
  }
  return false;
}

export function formatProjectUploadBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function projectSourceDownloadPath(uploadId: string, admin = false, download = false) {
  return `/api/project-source-uploads?operation=download&fileId=${encodeURIComponent(uploadId)}${admin ? "&scope=admin" : ""}${download ? "&download=1" : ""}`;
}

export function extractProjectSourceUploadId(url: string) {
  try {
    const parsed = new URL(url, "https://edicut.local");
    if (parsed.pathname !== "/api/project-source-uploads") return null;
    if (parsed.searchParams.get("operation") !== "download") return null;
    const id = parsed.searchParams.get("fileId") ?? "";
    return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}
