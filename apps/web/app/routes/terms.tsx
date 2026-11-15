import type { MetaFunction } from "react-router";
import { Link } from "react-router";
import { FileText } from "lucide-react";
import { PageShell, TrustStrip } from "../components/site/Marketing.js";
import { createRouteMeta } from "../lib/seo";

export const meta: MetaFunction = (args) => createRouteMeta(args,
  "Terms of Service | EdiCut",
  "Review EdiCut service scope, video editing plans, estimates, project billing, revisions, refunds, and cancellation terms.",
);

const sections = [
  {
    icon: "assignment",
    title: "1. Service Scope & Editing Lanes",
    copy: "EdiCut provides video editing, pacing optimization, sound mixing, color grading, thumbnail packaging, and review workflows according to the monthly plan or custom project scope confirmed with you.",
  },
  {
    icon: "folder_shared",
    title: "2. Creator Responsibilities",
    copy: "Creators are responsible for providing usable raw footage, brand assets, references, clear briefs, and lawful intellectual property rights for all source media provided for editing.",
  },
  {
    icon: "rate_review",
    title: "3. Revisions, Approvals & Turnaround",
    copy: "The first cut is delivered within 48 hours, and each package includes the listed revision rounds. Send revision feedback with timestamps; approval of a final deliverable confirms project stage completion.",
  },
  {
    icon: "credit_card",
    title: "4. Estimates, Billing, Cancellation & Refunds",
    copy: <>Published monthly package prices cover the listed scope. Submitting a project request does not start a subscription or collect payment. EdiCut confirms scope, price, billing cadence, and service terms with you before work begins. If you are not satisfied with a single-video or monthly package purchase, <Link to="/contact" className="underline">contact our team</Link> within 14 calendar days of payment and we will issue a full refund for that purchase. Contact support to change or cancel an active plan under its confirmed agreement.</>,
  },
  {
    icon: "verified_user",
    title: "5. Acceptable Content & Rights",
    copy: "Customers retain 100% full copyright ownership of all final delivered edits. Customers may not submit unlawful, infringing, hateful, or misleading content for post-production.",
  },
  {
    icon: "support_agent",
    title: "6. YouTube Review Integration",
    copy: <>Using the YouTube upload or playback features also binds you to the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="underline">YouTube Terms of Service</a>. Upload only videos you have permission to share as unlisted. Unlisted links can be watched or reshared by anyone who receives them. YouTube controls upload allowances, processing, compression, availability, and playback. Keep original master files in your own archive.</>,
  },
  {
    icon: "support_agent",
    title: "7. Legal & Support Inquiries",
    copy: "Questions regarding these terms or enterprise master service agreements (MSAs) can be directed to legal@edicut.com.",
  },
];

export default function TermsPage() {
  return (
    <PageShell>
      {/* Header */}
      <section className="relative overflow-hidden border-b neo-line px-5 pb-14 pt-16 sm:px-6 lg:pb-20 lg:pt-20">
        <div className="pointer-events-none absolute -right-24 top-16 h-72 w-72 rounded-full bg-[#e2c9ce]/35 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-[#cbdbe8]/60 blur-3xl" />

        <div className="relative mx-auto max-w-4xl text-center">
          <div className="neo-pill inline-flex items-center gap-2 rounded-full px-4 py-2 yt-tag tracking-[0.16em] neo-section-label">
            <FileText size={16} aria-hidden="true" />
            Terms of Service
          </div>

          <h1 className="yt-display mt-7 neo-ink">Terms & Conditions</h1>
          <p className="yt-subtitle mx-auto mt-6 max-w-2xl leading-8 neo-muted">
            The service agreement, turnaround expectations, and revision terms for working with EdiCut.
          </p>
          <p className="mt-4 yt-small font-black neo-muted">Effective Date: November 12, 2026</p>
        </div>
      </section>

      {/* Main Legal Content Document */}
      <section className="border-b neo-line px-5 py-20 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <div className="neo-surface rounded-[2rem] p-6 sm:p-10 lg:p-12 space-y-8">
            {sections.map((section) => (
              <article key={section.title} className="neo-card rounded-2xl p-6">
                <div className="flex items-center gap-3">
                  <span className="neo-icon-badge flex h-9 w-9 items-center justify-center rounded-xl">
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
