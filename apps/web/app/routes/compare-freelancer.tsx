import type { MetaFunction } from "react-router";
import { Link } from "react-router";
import { ArrowRight, Check, Columns2, ShieldCheck, X } from "lucide-react";
import { FaqSection } from "../components/site/FaqSection";
import { PageShell } from "../components/site/Marketing.js";
import {
  createBreadcrumbStructuredData,
  createFaqStructuredData,
  createRouteMeta,
  isCanonicalIndexableMeta,
} from "../lib/seo";
import "../styles/services.css";

const comparisonFaqs = [
  {
    question: "Is a video editing studio better than hiring a freelance editor?",
    answer: "A studio gives you a dedicated primary editor plus backup coverage, creative director quality review, a project manager, and predictable packages—eliminating the single-point-of-failure risk of a solo freelancer.",
  },
  {
    question: "Will I still work with the same editor at EdiCut?",
    answer: "Yes. You are matched with a dedicated editor who learns your channel style, pacing, and brand assets, while a shared style guide allows studio backup if your primary editor is ever unavailable.",
  },
  {
    question: "How does EdiCut pricing compare to freelance hourly rates?",
    answer: "Freelance hourly rates can fluctuate with revisions and scope creep. EdiCut offers fixed single-video packages (with a 48-hour first-cut target and included custom thumbnail) and predictable monthly editing-hour plans.",
  },
  {
    question: "Can I test EdiCut on one video before committing?",
    answer: "Yes. You can start with a single-video package, backed by a 14-day full refund guarantee if you are not satisfied.",
  },
];

export const meta: MetaFunction = (args) => {
  const routeMeta = createRouteMeta(
    args,
    "EdiCut vs. Freelance Video Editor: Full Comparison | EdiCut",
    "Compare hiring a freelance video editor vs. EdiCut's managed studio team: cost, 48-hour turnaround, backup coverage, QA review, and revisions.",
  );
  if (!isCanonicalIndexableMeta(routeMeta, "/compare/edicut-vs-freelancer")) return routeMeta;
  return [
    ...routeMeta,
    { "script:ld+json": createFaqStructuredData(comparisonFaqs) },
    {
      "script:ld+json": createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Why Hire Us", path: "/why-hire-us" },
        { name: "EdiCut vs. Freelancer", path: "/compare/edicut-vs-freelancer" },
      ]),
    },
  ];
};

const rows = [
  {
    factor: "Dedicated editor + backup",
    edicut: "Dedicated primary editor backed by a studio style guide and instant backup coverage.",
    freelancer: "One person; illness, travel, or overload delays your upload schedule.",
  },
  {
    factor: "Quality assurance",
    edicut: "Every cut is reviewed by a creative director before it reaches you.",
    freelancer: "You act as the QA reviewer, catching audio, pacing, and typo issues yourself.",
  },
  {
    factor: "Turnaround predictability",
    edicut: "48-hour first-cut target on single-video packages with clear timelines.",
    freelancer: "Varies widely depending on their other client deadlines.",
  },
  {
    factor: "Thumbnails included",
    edicut: "One custom YouTube thumbnail included with every video edit at no extra cost.",
    freelancer: "Usually billed separately or requires hiring a second designer.",
  },
  {
    factor: "Workspace & feedback",
    edicut: "Dedicated client dashboard with timestamped review notes, files, and project tracking.",
    freelancer: "Scattered across email, WhatsApp, Discord, and Google Drive links.",
  },
  {
    factor: "Risk & refund protection",
    edicut: "14-day full refund guarantee if you are not satisfied with your package.",
    freelancer: "Deposits and hourly invoices are rarely refundable.",
  },
];

export default function CompareFreelancerPage() {
  return (
    <PageShell className="services-page service-detail-page">
      <div className="services-container">
        <nav className="services-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><Link to="/">Home</Link></li>
            <li><Link to="/why-hire-us">Why Hire Us</Link></li>
            <li aria-current="page">EdiCut vs. Freelancer</li>
          </ol>
        </nav>

        <section className="services-hero service-detail-hero" aria-labelledby="compare-title">
          <div>
            <p className="neo-section-label mb-4"><Columns2 size={15} aria-hidden="true" /> Studio vs. Freelancer</p>
            <h1 id="compare-title">EdiCut Studio vs. Hiring a Freelance Video Editor</h1>
            <p className="services-lead">
              A great solo editor can work for occasional uploads—until deadlines slip, quality varies, or you need thumbnails and Shorts at the same time. See how a managed editing studio compares.
            </p>
            <div className="services-actions">
              <Link to="/pricing" className="neo-button neo-button--primary">Compare editing plans <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link to="/youtube-video-editing-cost" className="services-text-link">See video editing cost guide</Link>
            </div>
          </div>
          <aside className="services-hero-note" aria-label="Quick verdict">
            <dl className="services-overview">
              <div><dt>Best for consistency</dt><dd>EdiCut Studio (dedicated editor + backup)</dd></div>
              <div><dt>Risk-free trial</dt><dd>Single-video plan + 14-day refund guarantee</dd></div>
            </dl>
          </aside>
        </section>

        <section className="services-section" aria-labelledby="compare-table-title">
          <div className="services-section-heading">
            <h2 id="compare-table-title" className="site-section-title">Side-by-side comparison</h2>
            <p>How EdiCut’s managed workflow compares to working with an independent freelance video editor.</p>
          </div>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-white/80 bg-[#f5f8fb] p-4 shadow-sm">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 text-xs font-bold uppercase tracking-wider text-[#526170]">
                  <th className="px-4 py-3">Factor</th>
                  <th className="px-4 py-3 text-[#17202a]">
                    <span className="inline-flex items-center gap-1.5"><ShieldCheck size={16} className="text-[#c91d37]" aria-hidden="true" /> EdiCut Studio</span>
                  </th>
                  <th className="px-4 py-3">Solo Freelancer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {rows.map((row) => (
                  <tr key={row.factor}>
                    <th scope="row" className="px-4 py-4 font-bold text-[#17202a]">{row.factor}</th>
                    <td className="px-4 py-4 text-[#233342]">
                      <span className="inline-flex items-start gap-2">
                        <Check size={16} className="mt-0.5 shrink-0 text-[#28715b]" aria-hidden="true" />
                        <span>{row.edicut}</span>
                      </span>
                    </td>
                    <td className="px-4 py-4 text-[#5b6875]">
                      <span className="inline-flex items-start gap-2">
                        <X size={16} className="mt-0.5 shrink-0 text-[#9aa7b4]" aria-hidden="true" />
                        <span>{row.freelancer}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <FaqSection
          id="compare-faq"
          title="Studio vs. freelancer FAQs"
          description="Common questions creators ask when deciding between an independent editor and EdiCut."
          items={comparisonFaqs}
        />

        <section className="services-closing" aria-labelledby="compare-next-title">
          <div>
            <h2 id="compare-next-title" className="site-section-title">Ready to test the studio workflow on one video?</h2>
            <p>Start with a single-video edit or reserve monthly hours—every plan includes a custom thumbnail and a 14-day refund guarantee.</p>
          </div>
          <div className="services-actions">
            <Link to="/pricing" className="neo-button neo-button--primary">View editing plans</Link>
            <Link to="/portfolio" className="services-text-link">Watch edited samples</Link>
            <Link to="/contact" className="services-text-link">Talk with the team</Link>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
