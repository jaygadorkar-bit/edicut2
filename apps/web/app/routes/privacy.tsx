import type { MetaFunction } from "react-router";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { PageShell, TrustStrip } from "../components/site/Marketing.js";
import type { materialSymbolNames } from "../lib/material-symbols";
import { createRouteMeta } from "../lib/seo";

export const meta: MetaFunction = (args) => createRouteMeta(args,
  "Privacy Policy | EdiCut",
  "Read how EdiCut handles account details, creator project data, source-footage links, billing information, and confidential materials.",
);

const sections = [
  {
    icon: "database",
    title: "1. Information We Collect",
    copy: "We store account details, channel and project briefs, source-file sharing links, review-version metadata, timestamped feedback, review decisions, billing details, and invoice links submitted through the workspace. Review exports are stored with the configured video provider; source footage stays with the provider you choose.",
  },
  {
    icon: "handshake",
    title: "2. How We Use Information",
    copy: "Project information is used exclusively to scope work, assign dedicated lead editors and project managers, process revision cycles, provide customer support, and manage billing.",
  },
  {
    icon: "lock",
    title: "3. Raw Footage & Project Handling",
    copy: "Source files remain with the storage provider you choose. Anyone with access to a link may be able to view or download its file, depending on that provider's settings. Set link permissions for your editor and avoid public links for unreleased footage.",
  },
  {
    icon: "delete_sweep",
    title: "4. Data Retention & Deletion",
    copy: "Removing a source link from the workspace deletes its saved link record; it does not delete the original file in your storage provider. To request deletion of account or project information stored by EdiCut, contact privacy@edicut.com.",
  },
  {
    icon: "support_agent",
    title: "5. YouTube Review Videos",
    copy: <>When an administrator connects a YouTube channel, EdiCut requests permission to upload videos and read channel/video details. We store the channel identifier/name, video identifiers, and an encrypted refresh token to operate this connection. We never request or store your Google password. Review exports are uploaded as unlisted videos; anyone with the link may watch them. YouTube embeds may collect playback/device information under the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="underline">Google Privacy Policy</a>. Administrators can disconnect storage in Video storage and revoke access in <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer" className="underline">Google account permissions</a>. Disconnecting removes EdiCut’s stored credential; channel owners manage or delete the actual videos in YouTube Studio. Contact privacy@edicut.com to request deletion of stored project or connection information.</>,
  },
  {
    icon: "monitoring",
    title: "6. Optional Analytics",
    copy: <>Cloudflare provides sampled, aggregate traffic, country, page-view, and bot estimates for the admin dashboard. If you accept optional analytics, EdiCut counts interactions with named page areas and uses Google Analytics to measure public page visits, campaign attribution, and completed contact inquiries. The inquiry event contains the form type and omits the information you enter. Choosing essential cookies keeps both optional trackers off. See the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="underline">Google Privacy Policy</a> for details about Google Analytics.</>,
  },
  {
    icon: "support_agent",
    title: "7. Contact & Privacy Inquiries",
    copy: "For questions about privacy, data rights, or custom security requirements, contact privacy@edicut.com.",
  },
] satisfies { icon: (typeof materialSymbolNames)[number]; title: string; copy: ReactNode }[];

export default function PrivacyPage() {
  return (
    <PageShell>
      {/* Header */}
      <section className="relative overflow-hidden border-b neo-line px-5 pb-14 pt-16 sm:px-6 lg:pb-20 lg:pt-20">
        <div className="pointer-events-none absolute -right-24 top-16 h-72 w-72 rounded-full bg-[#e2c9ce]/35 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-[#cbdbe8]/60 blur-3xl" />

        <div className="relative mx-auto max-w-4xl text-center">
          <div className="neo-pill inline-flex items-center gap-2 rounded-full px-4 py-2 yt-tag tracking-[0.16em] neo-section-label">
            <ShieldCheck size={16} aria-hidden="true" />
            Legal & Compliance
          </div>

          <h1 className="yt-display mt-7 neo-ink">Privacy Policy</h1>
          <p className="yt-subtitle mx-auto mt-6 max-w-2xl leading-8 neo-muted">
            How EdiCut protects creator footage, project assets, and confidential account information.
          </p>
          <p className="mt-4 yt-small font-black neo-muted">Effective Date: October 16, 2026</p>
        </div>
      </section>

      {/* Main Legal Content Document */}
      <section className="border-b neo-line px-5 py-20 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <div className="neo-surface rounded-[2rem] p-6 sm:p-10 lg:p-12 space-y-8">
            {sections.map((section) => (
              <article key={section.title} className="neo-card rounded-2xl p-6">
                <div className="flex items-center gap-3">
                  <span className="neo-icon-badge flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
                    <span className="material-symbols-outlined text-[20px]">{section.icon}</span>
                  </span>
                  <h2 className="site-section-title neo-ink">{section.title}</h2>
                </div>
                <p className="mt-3.5 text-sm font-medium leading-relaxed neo-muted pl-12">
                  {section.copy}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <TrustStrip />
    </PageShell>
  );
}
