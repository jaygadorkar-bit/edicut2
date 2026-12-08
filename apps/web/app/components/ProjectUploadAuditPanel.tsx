import { Download, FileCheck2, HardDrive, ShieldCheck } from "lucide-react";
import {
  formatProjectUploadBytes,
  projectSourceDownloadPath,
  type ProjectFileUploadAuditRecord,
  type ProjectSourceUploadRecord,
} from "../lib/project-source-uploads";

function auditEventLabel(eventType: string) {
  switch (eventType) {
    case "upload_started":
      return "Upload started";
    case "upload_completed":
      return "Verified on Google Drive";
    case "upload_attached":
      return "Attached to project";
    case "upload_rejected":
      return "Upload blocked";
    case "upload_failed":
      return "Upload failed";
    case "upload_deleted":
      return "File deleted";
    default:
      return eventType;
  }
}

export function ProjectUploadAuditPanel({
  uploads,
  audits,
  paymentConfirmed,
  compact = false,
  adminScope = true,
}: {
  uploads: ProjectSourceUploadRecord[];
  audits: ProjectFileUploadAuditRecord[];
  paymentConfirmed?: boolean;
  compact?: boolean;
  adminScope?: boolean;
}) {
  if (!uploads.length && !audits.length && compact) return null;

  const activeUploads = uploads.filter((item) => item.status !== "deleted");

  if (compact) {
    return (
      <section className="admin-uploads-summary" aria-label="Uploaded footage files">
        <div className="admin-uploads-summary__head">
          <span className="admin-uploads-summary__title">
            <HardDrive size={15} className="text-[#5141a9]" aria-hidden="true" />
            <strong>Google Drive files ({activeUploads.length})</strong>
          </span>
          {paymentConfirmed !== undefined ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                paymentConfirmed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
              }`}
            >
              <ShieldCheck size={12} aria-hidden="true" />
              {paymentConfirmed ? "Payment confirmed" : "Payment pending"}
            </span>
          ) : null}
        </div>

        {activeUploads.length ? (
          <ul className="admin-uploads-summary__chips">
            {activeUploads.map((upload) => (
              <li key={upload.id}>
                {upload.driveFileId && ["uploaded", "saved"].includes(upload.status) ? (
                  <a
                    href={projectSourceDownloadPath(upload.id, adminScope, true)}
                    download={upload.fileName}
                    className="admin-uploads-summary__chip"
                    title={`Download ${upload.fileName} (${formatProjectUploadBytes(upload.bytes)}, ${upload.mime})`}
                  >
                    <FileCheck2 size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
                    <span className="truncate">{upload.fileName}</span>
                    <small>{formatProjectUploadBytes(upload.bytes)}</small>
                    <Download size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="admin-uploads-summary__chip admin-uploads-summary__chip--muted">
                    <span className="truncate">{upload.fileName}</span>
                    <small>{upload.status}</small>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {audits.length || uploads.length ? (
          <details className="admin-uploads-summary__audit">
            <summary>
              Audit &amp; Drive metadata ({audits.length})
            </summary>
            <div className="mt-2 space-y-2">
              {uploads.map((upload) => (
                <div key={upload.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-bold text-slate-800">{upload.fileName}</strong>
                    <span className="font-semibold">{upload.status}{upload.driveVerified ? " · Drive verified" : ""}</span>
                  </div>
                  <p className="mt-0.5">
                    {formatProjectUploadBytes(upload.bytes)} · {upload.mime} · Payment: {upload.paymentConfirmed ? `Confirmed (${upload.paymentVerificationSource || "verified"})` : "Not confirmed"}
                  </p>
                  <p className="mt-0.5 break-all text-[11px] text-slate-500">
                    Drive ID: {upload.driveFileId || (upload.status === "deleted" ? "Cleared on delete" : "Not assigned")} · Upload ID: {upload.id}
                  </p>
                </div>
              ))}
              {audits.map((audit) => (
                <div key={audit.id} className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-slate-800">{auditEventLabel(audit.eventType)} ({audit.status})</strong>
                    <span className="text-[11px] text-slate-500">{new Date(audit.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}</span>
                  </div>
                  <p className="mt-0.5">{audit.fileName} · {formatProjectUploadBytes(audit.bytes)} ({audit.mime})</p>
                  <p className="mt-0.5 break-all text-[11px] text-slate-500">
                    Payment verified: {audit.paymentConfirmed ? `Yes (${audit.paymentSource || "confirmed"})` : "No"} · Actor: {audit.actorKey} ({audit.actorRole})
                    {audit.driveFileId ? ` · Drive ID: ${audit.driveFileId}` : ""}
                    {audit.reason ? ` · Note: ${audit.reason}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </section>
    );
  }

  return (
    <section
      className="mt-5 rounded-2xl border border-[#e3e7ee] bg-[#fafbfd] p-4"
      aria-label="Google Drive uploads and audit log"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive size={16} className="text-[#5141a9]" aria-hidden="true" />
          <h4 className="text-xs font-black tracking-wide text-[#17202a] uppercase">
            Google Drive uploads &amp; audit data
          </h4>
        </div>
        {paymentConfirmed !== undefined ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              paymentConfirmed
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            <ShieldCheck size={12} aria-hidden="true" />
            {paymentConfirmed ? "Payment confirmed" : "Payment not confirmed"}
          </span>
        ) : null}
      </div>

      {uploads.length ? (
        <ul className="mt-3 space-y-2">
          {uploads.map((upload) => (
            <li
              key={upload.id}
              className="rounded-xl border border-[#e8ecf2] bg-white p-3 text-xs leading-5 text-[#495866]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="font-black text-[#17202a]">{upload.fileName}</strong>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    upload.status === "deleted"
                      ? "bg-slate-100 text-slate-600"
                      : upload.driveVerified
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {upload.status}
                  {upload.driveVerified ? " · Drive verified" : ""}
                </span>
              </div>
              <p className="mt-1">
                Size: {formatProjectUploadBytes(upload.bytes)} · Type: {upload.mime} · Storage: Google Drive
              </p>
              <p className="mt-0.5 break-all text-[#687583]">
                Payment at upload: {upload.paymentConfirmed ? `Confirmed (${upload.paymentVerificationSource || "verified"})` : "Not confirmed"} ·
                Uploaded by: {upload.actorKey}
                {upload.uploadedAt
                  ? ` · Uploaded: ${new Date(upload.uploadedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}`
                  : ""}
              </p>
              <p className="mt-0.5 break-all text-[#687583]">
                Drive File ID: {upload.driveFileId || (upload.status === "deleted" ? "Cleared on delete" : "Not assigned")} · Upload ID: {upload.id}
              </p>
              {upload.driveFileId && ["uploaded", "saved"].includes(upload.status) ? (
                <a
                  href={projectSourceDownloadPath(upload.id, adminScope, true)}
                  download={upload.fileName}
                  className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#6550c7] underline"
                >
                  Download file
                  <Download size={12} aria-hidden="true" />
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-[#687583]">No direct Google Drive uploads for this project yet.</p>
      )}

      {audits.length ? (
        <details className="mt-3" open>
          <summary className="cursor-pointer text-xs font-bold text-[#536779]">
            Upload audit trail ({audits.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {audits.map((audit) => (
              <li
                key={audit.id}
                className="rounded-lg border border-[#edf0f2] bg-white px-3 py-2 text-xs text-[#536779]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#17202a]">
                    {auditEventLabel(audit.eventType)} ({audit.status})
                  </span>
                  <span className="text-[#687583]">
                    {new Date(audit.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}
                  </span>
                </div>
                <p className="mt-0.5">
                  {audit.fileName} · {formatProjectUploadBytes(audit.bytes)} ({audit.mime}) · Actor: {audit.actorKey} ({audit.actorRole})
                </p>
                <p className="mt-0.5 break-all text-[#687583]">
                  Payment verified: {audit.paymentConfirmed ? `Yes (${audit.paymentSource || "confirmed"})` : "No"}
                  {audit.driveFileId ? ` · Drive ID: ${audit.driveFileId}` : ""}
                  {audit.reason ? ` · Reason: ${audit.reason}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
