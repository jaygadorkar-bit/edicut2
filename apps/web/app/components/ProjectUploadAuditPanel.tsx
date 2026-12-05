import { ExternalLink, HardDrive, ShieldCheck } from "lucide-react";
import {
  formatProjectUploadBytes,
  projectSourceDownloadPath,
  type ProjectFileUploadAuditRecord,
  type ProjectSourceUploadRecord,
} from "../lib/project-source-uploads";

export function ProjectUploadAuditPanel({
  uploads,
  audits,
  paymentConfirmed,
  compact = false,
}: {
  uploads: ProjectSourceUploadRecord[];
  audits: ProjectFileUploadAuditRecord[];
  paymentConfirmed?: boolean;
  compact?: boolean;
}) {
  if (!uploads.length && !audits.length && compact) return null;

  return (
    <section
      className="mt-3 rounded-2xl border border-[#e3e7ee] bg-[#fafbfd] p-3.5 sm:p-4"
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
        <ul className="mt-2.5 space-y-2">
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
                Payment gate: {upload.paymentConfirmed ? `Confirmed (${upload.paymentVerificationSource || "verified"})` : "Blocked"} ·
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
                  href={projectSourceDownloadPath(upload.id, true)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#6550c7] underline"
                >
                  Download / open file
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-[#687583]">No direct Google Drive uploads for this project yet.</p>
      )}

      {audits.length ? (
        <details className="mt-2.5" open={!compact}>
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
                    {audit.eventType} ({audit.status})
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
