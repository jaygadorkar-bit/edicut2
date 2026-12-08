import {
  PROJECT_SOURCE_UPLOAD_CHUNK_BYTES,
  resolveProjectSourceMime,
  validateProjectSourceHeader,
  validateProjectSourceMetadata,
} from "./project-source-uploads";

export type CompletedSourceUpload = {
  uploadId: string;
  projectId: string | null;
  projectFileId: string | null;
  fileName: string;
  mime: string;
  bytes: number;
  driveFileId: string;
  driveVerified: boolean;
  paymentConfirmed: boolean;
  paymentVerificationSource: string | null;
  downloadUrl: string;
  status: string;
};

type UploadApiResponse = {
  error?: string;
  uploadId?: string;
  offset?: number;
  status?: string;
} & Partial<CompletedSourceUpload>;

async function postForm(url: string, data: Record<string, string>): Promise<UploadApiResponse> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: new URLSearchParams(data),
  });
  const payload = (await response.json().catch(() => ({}))) as UploadApiResponse;
  if (!response.ok || payload.error) {
    throw new Error(payload.error || "Google Drive upload could not be completed.");
  }
  return payload;
}

async function sendChunk(
  apiUrl: string,
  uploadId: string,
  offset: number,
  chunk: Blob,
  onProgress?: (loaded: number) => void,
): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(apiUrl, window.location.origin);
    target.searchParams.set("operation", "upload-chunk");
    target.searchParams.set("uploadId", uploadId);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", target.pathname + target.search);
    xhr.timeout = 180_000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Project-Upload-Offset", String(offset));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded);
    };
    xhr.onerror = () => reject(new Error("Connection interrupted while uploading."));
    xhr.ontimeout = () => reject(new Error("Upload chunk timed out."));
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as UploadApiResponse;
        if (xhr.status >= 200 && xhr.status < 300 && !parsed.error) {
          resolve(parsed);
          return;
        }
        reject(new Error(parsed.error || "Upload part was rejected."));
      } catch {
        reject(new Error("Upload connection changed. Try again."));
      }
    };
    xhr.send(chunk);
  });
}

export async function uploadProjectSourceFileToDrive(args: {
  apiUrl?: string;
  file: File;
  projectId?: string | null;
  subscriptionId?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<CompletedSourceUpload> {
  const apiUrl = args.apiUrl ?? "/api/project-source-uploads";
  const resolvedMime = resolveProjectSourceMime(args.file.name, args.file.type);
  const metaCheck = validateProjectSourceMetadata(args.file.name, resolvedMime, args.file.size);
  if ("error" in metaCheck) {
    throw new Error(metaCheck.error);
  }
  const header = new Uint8Array(await args.file.slice(0, 16).arrayBuffer());
  if (!validateProjectSourceHeader(header, metaCheck.mime)) {
    throw new Error("This file does not match its extension or format.");
  }

  const uploadId = crypto.randomUUID();
  args.onProgress?.(1);

  const started = await postForm(apiUrl, {
    intent: "upload-start",
    uploadId,
    name: metaCheck.fileName,
    mime: metaCheck.mime,
    bytes: String(metaCheck.bytes),
    ...(args.projectId ? { projectId: args.projectId } : {}),
    ...(args.subscriptionId ? { subscriptionId: args.subscriptionId } : {}),
  });

  let offset = started.offset ?? 0;
  let retries = 0;

  while (offset < args.file.size) {
    const end = Math.min(args.file.size, offset + PROJECT_SOURCE_UPLOAD_CHUNK_BYTES);
    try {
      const part = await sendChunk(apiUrl, uploadId, offset, args.file.slice(offset, end), (loaded) => {
        args.onProgress?.(Math.min(95, Math.max(2, Math.round(((offset + loaded) / args.file.size) * 95))));
      });
      if (!Number.isSafeInteger(part.offset) || part.offset! <= offset || part.offset! > args.file.size) {
        throw new Error("Upload progress did not advance.");
      }
      offset = part.offset!;
      retries = 0;
    } catch (error) {
      if (retries >= 2) {
        throw error instanceof Error ? error : new Error("Upload failed. Please retry.");
      }
      await new Promise(resolve => setTimeout(resolve, 600 * 2 ** retries++));
      const status = await postForm(apiUrl, { intent: "upload-status", uploadId });
      offset = status.offset ?? offset;
      if (status.status === "uploaded" || status.status === "saved") break;
    }
  }

  args.onProgress?.(98);
  const completed = await postForm(apiUrl, { intent: "upload-complete", uploadId });
  args.onProgress?.(100);
  if (!completed.uploadId || !completed.driveFileId) {
    throw new Error("Google Drive could not verify the uploaded file.");
  }
  return completed as CompletedSourceUpload;
}

export async function deleteProjectSourceFileFromDrive(args: {
  apiUrl?: string;
  uploadId: string;
}) {
  return postForm(args.apiUrl ?? "/api/project-source-uploads", {
    intent: "upload-delete",
    uploadId: args.uploadId,
  });
}
