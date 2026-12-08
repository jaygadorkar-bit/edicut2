import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import type { LoaderContext } from "../types";
import { requireClientWorkspace } from "../lib/client-workspace-access.server";
import { getDbFromContext } from "../lib/db.server";
import { forbiddenMutation, isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { requireAdminUser } from "../lib/session.server";
import { consumeUsageLimit } from "../lib/usage-protection.server";
import {
  canUploadSourcesBeforePayment,
  deleteProjectSourceUpload,
  downloadProjectSourceUpload,
  finalizeProjectSourceUpload,
  isMissingProjectSourceUploadSchema,
  receiveProjectSourceUploadChunk,
  reconcileProjectSourceUploadStatus,
  startProjectSourceUpload,
  type UploadActor,
} from "../lib/project-source-uploads.server";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

export function headers() {
  return { "Cache-Control": "no-store" };
}

async function safely(request: Request, run: () => Promise<unknown>) {
  try {
    const result = await run();
    return result instanceof Response ? result : json(result);
  } catch (error) {
    if (error instanceof Response) {
      if (error.status >= 300 && error.status < 400) {
        return json({ error: "Your session needs refreshing. Reload this page to sign in again." }, 401);
      }
      const message = await error.text().catch(() => "Request failed.");
      return json({ error: message || "Request failed." }, error.status);
    }
    if (isMissingProjectSourceUploadSchema(error)) {
      return json({ error: "File uploads are waiting for database setup. Please try again shortly." }, 503);
    }
    console.error("Project source upload failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "Google Drive upload is temporarily unavailable. Try again shortly." }, 503);
  }
}

async function resolveActor(request: Request, context: LoaderFunctionArgs["context"]): Promise<{
  db: ReturnType<typeof getDbFromContext>;
  actor: UploadActor;
}> {
  const url = new URL(request.url);
  if (url.searchParams.get("scope") === "admin") {
    const db = getDbFromContext(context as LoaderContext);
    const admin = await requireAdminUser(request, db, context as LoaderContext, url.pathname);
    return {
      db,
      actor: {
        id: admin.id,
        key: `admin:${admin.id}`,
        name: admin.name || "Administrator",
        role: "admin",
        admin: true,
      },
    };
  }
  const { db, userId, user } = await requireClientWorkspace({ request, context });
  return {
    db,
    actor: {
      id: userId,
      key: `user:${userId}`,
      name: user.name || user.email || "Client",
      role: user.role,
      admin: false,
    },
  };
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  return safely(request, async () => {
    const url = new URL(request.url);
    const operation = url.searchParams.get("operation") ?? "";
    if (operation !== "download") {
      throw new Response("Unknown upload request.", { status: 400 });
    }
    const { db, actor } = await resolveActor(request, context);
    const limit = await consumeUsageLimit({
      request,
      context,
      bindingName: "USER_ACTION_LIMITER",
      key: `source-download:${actor.key}`,
      localLimit: 120,
      localPeriodSeconds: 60,
    });
    if (limit !== "allowed") {
      throw new Response(
        limit === "limited" ? "Too many file download requests. Please wait a minute and try again." : "File downloads are temporarily unavailable.",
        { status: limit === "limited" ? 429 : 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const fileId = url.searchParams.get("fileId") ?? "";
    return downloadProjectSourceUpload({
      db,
      context: context as LoaderContext,
      actor,
      uploadId: fileId,
      download: url.searchParams.get("download") === "1",
      range: request.headers.get("Range"),
      signal: request.signal,
    });
  });
}

export async function action({ request, context }: ActionFunctionArgs) {
  return safely(request, async () => {
    if (!isSameSiteMutation(request) || request.headers.get("Origin") !== new URL(request.url).origin) {
      return forbiddenMutation();
    }
    const url = new URL(request.url);
    const operation = url.searchParams.get("operation") ?? "";
    const { db, actor } = await resolveActor(request, context);
    const canUpload = canUploadSourcesBeforePayment(actor) || ["user", "customer"].includes(actor.role);

    const limit = await consumeUsageLimit({
      request,
      context,
      bindingName: operation === "upload-chunk" ? "REVIEW_UPLOAD_LIMITER" : "USER_ACTION_LIMITER",
      key: `source-upload:${actor.key}`,
      localLimit: operation === "upload-chunk" ? 240 : 60,
      localPeriodSeconds: 60,
    });
    if (limit !== "allowed") {
      throw new Response("Please wait a minute before uploading another file.", {
        status: limit === "limited" ? 429 : 503,
      });
    }

    if (operation === "upload-chunk") {
      if (!canUpload) {
        throw new Response("Your account can’t upload project files.", { status: 403 });
      }
      const uploadId = String(url.searchParams.get("uploadId") ?? "");
      return receiveProjectSourceUploadChunk({
        request,
        db,
        context: context as LoaderContext,
        actor,
        uploadId,
      });
    }

    const form = await readMutationForm(request, 64 * 1024);
    if (!form) throw new Response("Submit a valid upload request.", { status: 400 });
    const intent = String(form.get("intent") ?? "");
    const uploadId = String(form.get("uploadId") ?? "");

    if (intent === "upload-delete" || operation === "delete") {
      return deleteProjectSourceUpload(db, context as LoaderContext, actor, uploadId);
    }

    if (!canUpload) {
      throw new Response("Your account can’t upload project files.", { status: 403 });
    }

    if (intent === "upload-start") {
      return startProjectSourceUpload({
        db,
        context: context as LoaderContext,
        actor,
        uploadId,
        projectId: String(form.get("projectId") ?? "").trim() || null,
        subscriptionId: String(form.get("subscriptionId") ?? "").trim() || null,
        rawName: String(form.get("name") ?? ""),
        rawMime: String(form.get("mime") ?? ""),
        bytes: Number(form.get("bytes")),
      });
    }

    if (intent === "upload-status") {
      return reconcileProjectSourceUploadStatus(db, context as LoaderContext, actor, uploadId);
    }

    if (intent === "upload-complete") {
      return finalizeProjectSourceUpload(db, context as LoaderContext, actor, uploadId);
    }

    throw new Response("Unknown upload action.", { status: 400 });
  });
}
