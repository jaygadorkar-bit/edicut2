import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  ArrowUpRight,
  Check,
  Clapperboard,
  Eye,
  Film,
  Heart,
  Layers,
  MessageCircle,
  Play,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type { PortfolioSection as PortfolioSectionView, PortfolioVideo } from "../../lib/portfolio.server";
import { cloudinaryVideoThumbnailUrl } from "../../lib/cloudinary";

const instagramFormats = [
  {
    icon: Smartphone,
    badge: "9:16 · 1080×1920",
    title: "Instagram Reels",
    copy: "Hook-first vertical cuts with kinetic captions positioned cleanly inside Instagram’s UI safe zones.",
  },
  {
    icon: Layers,
    badge: "4:5 Profile Grid",
    title: "Feed & Grid-Safe Framing",
    copy: "Dual-framed subjects and titles so your Reel cover and 4:5 profile grid never crop heads or headlines.",
  },
  {
    icon: Clapperboard,
    badge: "15–60 sec",
    title: "Instagram Stories",
    copy: "Sequential story edits with breathing room for link, poll, and mention stickers.",
  },
  {
    icon: TrendingUp,
    badge: "9:16 & 1:1",
    title: "Instagram Video Ads",
    copy: "Direct-response product promos, UGC cuts, benefit callouts, and crisp CTA end frames.",
  },
] as const;

const instagramUseCases = [
  {
    tag: "Personal Brands",
    title: "Founders & Talking-Head",
    copy: "Turn raw camera or phone clips into authority Reels with tight pacing, B-roll cutaways, and branded captions.",
  },
  {
    tag: "E-Commerce",
    title: "Product & UGC Video Ads",
    copy: "Highlight product demos, customer proof, and offer callouts engineered to stop the scroll in Reels feeds.",
  },
  {
    tag: "Repurposing",
    title: "Podcast & YouTube Clips",
    copy: "Extract high-retention vertical moments from 16:9 podcasts or YouTube videos with speaker reframing.",
  },
  {
    tag: "Coaching",
    title: "Fitness & Educators",
    copy: "Add clean workout timers, step labels, screen zooms, and readable mobile subtitles for quick teaching.",
  },
  {
    tag: "Local & Real Estate",
    title: "Property & Service Tours",
    copy: "Smooth room-to-room walkthroughs, price/feature overlays, and music-matched local spotlight Reels.",
  },
  {
    tag: "Lifestyle",
    title: "Travel & Creator Montages",
    copy: "Beat-synced transitions, color-matched clips across cameras, and cohesive aesthetic finishing.",
  },
] as const;

const comparisonRows = [
  {
    feature: "Starting price",
    agency: "$200+ minimum or $750+/mo retainer",
    diy: "$15–$30/mo (you do all the work)",
    edicut: "From $20 / Reel · No minimum order",
  },
  {
    feature: "First-cut turnaround",
    agency: "5–7 business days (rush delivery may cost extra)",
    diy: "Hours of your own nights & weekends",
    edicut: "24-hour first cut included standard",
  },
  {
    feature: "Who edits your Reels",
    agency: "Varies by queue availability",
    diy: "Self-serve drag-and-drop templates",
    edicut: "Dedicated human editor + Creative Director QA",
  },
  {
    feature: "Safe zones & 4:5 grid crop",
    agency: "Often requires manual revision notes",
    diy: "Easy to clip text behind IG buttons",
    edicut: "Framed for 9:16 Reels UI & 4:5 profile grid",
  },
  {
    feature: "Custom cover & guarantee",
    agency: "Cover extra · No refund after start",
    diy: "No custom design · No QA",
    edicut: "Free custom cover + 14-day refund guarantee",
  },
] as const;

type SafeZoneMode = "reels" | "grid" | "clean";

const sampleLabels = [
  { title: "Hook-First Talking Head", tag: "Captions & B-roll" },
  { title: "Creator Story & Pacing", tag: "9:16 Safe Zone" },
  { title: "Dynamic Sound & Cuts", tag: "Retention Edit" },
  { title: "Brand Typography Reel", tag: "4:5 Grid Safe" },
  { title: "Podcast Clip Repurpose", tag: "Vertical Reframe" },
  { title: "Fast-Paced Social Ad", tag: "Kinetic Captions" },
] as const;

export function InstagramReelsSamplesSection({
  reelsSections,
}: {
  reelsSections: PortfolioSectionView[];
}) {
  const videos = (reelsSections[0]?.videos ?? []).slice(0, 6);
  const [activeVideo, setActiveVideo] = useState<PortfolioVideo | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeVideo && !dialog.open) {
      dialog.showModal();
    } else if (!activeVideo && dialog.open) {
      dialog.close();
    }
  }, [activeVideo]);

  if (videos.length === 0) return null;

  return (
    <section
      id="instagram-reels-samples"
      className="services-section ig-samples-section"
      aria-labelledby="ig-samples-title"
    >
      <header className="service-detail-heading" data-stagger-item>
        <p className="neo-section-label">
          <Film size={15} aria-hidden="true" /> Real vertical edits
        </p>
        <h2 id="ig-samples-title" className="site-section-title">
          Watch Instagram Reels edited by EdiCut
        </h2>
        <p className="service-detail-subtitle">
          Preview real 9:16 pacing, safe-zone captions, sound design, and visual hooks produced by our studio team.
        </p>
      </header>

      <div className="ig-reels-grid">
        {videos.map((video, index) => {
          const label = sampleLabels[index] ?? { title: video.title, tag: "9:16 Reel" };
          const poster = video.videoUrl ? cloudinaryVideoThumbnailUrl(video.videoUrl) : "";
          return (
            <article key={video.id} className="neo-card ig-reel-card" data-stagger-item>
              <button
                type="button"
                className="ig-reel-card__media"
                onClick={() => setActiveVideo(video)}
                aria-label={`Play ${label.title} Instagram Reel sample`}
              >
                {poster ? (
                  <img
                    src={poster}
                    alt={`${label.title} — Instagram Reel editing sample`}
                    loading="lazy"
                    decoding="async"
                  />
                ) : null}
                <span className="ig-reel-card__badge">{label.tag}</span>
                <span className="ig-reel-card__play" aria-hidden="true">
                  <Play size={22} fill="currentColor" />
                </span>
              </button>
              <div className="ig-reel-card__meta">
                <h3>{label.title}</h3>
                <p>Edited by EdiCut Team · 9:16</p>
              </div>
            </article>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        className="ig-reel-modal"
        aria-label={activeVideo ? activeVideo.title : "Instagram Reel preview"}
        onClose={() => setActiveVideo(null)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setActiveVideo(null);
        }}
      >
        {activeVideo ? (
          <div className="ig-reel-modal__panel">
            <div className="ig-reel-modal__head">
              <strong>{activeVideo.title}</strong>
              <button
                type="button"
                className="ig-reel-modal__close"
                onClick={() => setActiveVideo(null)}
                aria-label="Close Reel preview"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <video
              key={activeVideo.id}
              src={activeVideo.videoUrl}
              controls
              autoPlay
              playsInline
              className="ig-reel-modal__video"
            />
          </div>
        ) : null}
      </dialog>
    </section>
  );
}

export function InstagramReelsShowcase() {
  const [safeZoneMode, setSafeZoneMode] = useState<SafeZoneMode>("reels");

  return (
    <>
      <section className="services-section ig-safezone-section" aria-labelledby="ig-safezone-title">
        <div className="neo-card ig-safezone-shell" data-stagger-item>
          <div className="ig-safezone-copy">
            <p className="neo-section-label">
              <Eye size={15} aria-hidden="true" /> Interactive safe-zone preview
            </p>
            <h2 id="ig-safezone-title" className="site-section-title">
              Built for Instagram’s 9:16 UI &amp; 4:5 grid
            </h2>
            <p className="service-detail-subtitle">
              Every EdiCut Reel is framed inside Instagram’s safe zones so your captions, hooks, and faces never get covered by Like buttons or cropped on your profile grid.
            </p>

            <div className="ig-safezone-toggles" role="group" aria-label="Preview Instagram crop overlay">
              <button
                type="button"
                className={`ig-safezone-toggle ${safeZoneMode === "reels" ? "is-active" : ""}`}
                onClick={() => setSafeZoneMode("reels")}
              >
                9:16 Reels UI Overlay
              </button>
              <button
                type="button"
                className={`ig-safezone-toggle ${safeZoneMode === "grid" ? "is-active" : ""}`}
                onClick={() => setSafeZoneMode("grid")}
              >
                4:5 Profile Grid Crop
              </button>
              <button
                type="button"
                className={`ig-safezone-toggle ${safeZoneMode === "clean" ? "is-active" : ""}`}
                onClick={() => setSafeZoneMode("clean")}
              >
                Clean 1080×1920 Export
              </button>
            </div>

            <ul className="ig-safezone-notes">
              <li><Check size={16} aria-hidden="true" /> Captions stay clear of the bottom handle, audio bar, and right-hand icons.</li>
              <li><Check size={16} aria-hidden="true" /> Titles and speaker headroom stay centered inside the 4:5 profile grid.</li>
              <li><Check size={16} aria-hidden="true" /> Includes a custom cover frame designed to match your Instagram aesthetic.</li>
            </ul>

            <div className="ig-safezone-actions">
              <a href="#service-packages" className="neo-button neo-button--primary">
                Order a safe-zone Reel ($20)
              </a>
            </div>
          </div>

          <div className="ig-safezone-stage">
            <div className={`ig-phone-frame ig-phone-frame--${safeZoneMode}`} aria-label="Instagram Reels safe zone demonstration">
              <div className="ig-phone-frame__screen">
                <div className="ig-phone-frame__safe-box">
                  <span className="ig-phone-frame__hook-pill">0:01 · Visual Hook</span>
                  <div className="ig-phone-frame__subject" aria-hidden="true">
                    <span className="ig-phone-frame__subject-head" />
                    <span className="ig-phone-frame__subject-body" />
                  </div>
                  <p className="ig-phone-frame__caption">
                    <span>“Here’s how we cut</span>
                    <strong>watch-time drop-offs”</strong>
                  </p>
                </div>

                {safeZoneMode === "reels" ? (
                  <>
                    <div className="ig-phone-frame__ui-right" aria-hidden="true">
                      <span><Heart size={16} /> 4.2k</span>
                      <span><MessageCircle size={16} /> 184</span>
                      <span><Send size={16} /></span>
                    </div>
                    <div className="ig-phone-frame__ui-bottom" aria-hidden="true">
                      <strong>@yourbrand</strong>
                      <span>Original audio · Safe zone clear</span>
                    </div>
                  </>
                ) : null}

                {safeZoneMode === "grid" ? (
                  <>
                    <div className="ig-phone-frame__grid-mask ig-phone-frame__grid-mask--top" aria-hidden="true">Cropped in 4:5 grid</div>
                    <div className="ig-phone-frame__grid-mask ig-phone-frame__grid-mask--bottom" aria-hidden="true">Cropped in 4:5 grid</div>
                  </>
                ) : null}
              </div>
              <p className="ig-phone-frame__status">
                {safeZoneMode === "reels"
                  ? "9:16 Reels UI Safe Zone Active"
                  : safeZoneMode === "grid"
                    ? "4:5 Profile Grid Safe Center Active"
                    : "Clean 1080×1920 Master Export"}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="services-section ig-formats-section" aria-labelledby="ig-formats-title">
        <header className="service-detail-heading" data-stagger-item>
          <p className="neo-section-label">
            <Smartphone size={15} aria-hidden="true" /> Platform-native specs
          </p>
          <h2 id="ig-formats-title" className="site-section-title">
            Every Instagram video format, framed right
          </h2>
          <p className="service-detail-subtitle">
            Unlike generic template tools, we export every edit for how Instagram actually crops and displays video.
          </p>
        </header>

        <div className="ig-formats-grid">
          {instagramFormats.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="neo-card ig-format-card" data-stagger-item>
                <div className="ig-format-card__top">
                  <span className="neo-icon-badge" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <span className="ig-format-card__badge">{item.badge}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="services-section ig-usecases-section" aria-labelledby="ig-usecases-title">
        <header className="service-detail-heading" data-stagger-item>
          <p className="neo-section-label">
            <Users size={15} aria-hidden="true" /> Built for creators &amp; brands
          </p>
          <h2 id="ig-usecases-title" className="site-section-title">
            Instagram styles we edit every day
          </h2>
          <p className="service-detail-subtitle">
            Share your channel references once—your dedicated editor matches your niche, tone, and audience.
          </p>
        </header>

        <div className="ig-usecases-grid">
          {instagramUseCases.map((item) => (
            <article key={item.title} className="neo-card ig-usecase-card" data-stagger-item>
              <span className="ig-usecase-card__tag">{item.tag}</span>
              <h3>{item.title}</h3>
              <p>{item.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="services-section ig-compare-section" aria-labelledby="ig-compare-title">
        <header className="service-detail-heading" data-stagger-item>
          <p className="neo-section-label">
            <Sparkles size={15} aria-hidden="true" /> EdiCut vs. agencies &amp; DIY apps
          </p>
          <h2 id="ig-compare-title" className="site-section-title">
            How EdiCut compares for Instagram Reels editing
          </h2>
          <p className="service-detail-subtitle">
            Skip 5–7 day agency queues and $200+ minimums—and skip spending your weekend inside DIY template apps.
          </p>
        </header>

        <div className="neo-card ig-compare-card" data-stagger-item>
          <div className="ig-compare-table-wrap">
            <table className="ig-compare-table">
              <thead>
                <tr>
                  <th scope="col">What matters</th>
                  <th scope="col">Typical Agencies</th>
                  <th scope="col">DIY Template Apps</th>
                  <th scope="col" className="ig-compare-table__edicut-col">EdiCut Studio</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.feature}>
                    <th scope="row">{row.feature}</th>
                    <td data-label="Typical Agencies">
                      <span className="ig-compare-cell ig-compare-cell--diy">
                        <X size={15} aria-hidden="true" />
                        <span>{row.agency}</span>
                      </span>
                    </td>
                    <td data-label="DIY Template Apps">
                      <span className="ig-compare-cell ig-compare-cell--diy">
                        <X size={15} aria-hidden="true" />
                        <span>{row.diy}</span>
                      </span>
                    </td>
                    <td data-label="EdiCut Studio" className="ig-compare-table__edicut-col">
                      <span className="ig-compare-cell ig-compare-cell--edicut">
                        <Check size={15} aria-hidden="true" />
                        <span>{row.edicut}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ig-compare-card__footer">
            <p className="ig-compare-card__guarantee">
              <ShieldCheck size={17} aria-hidden="true" />
              <span>14-day full refund guarantee · Free custom cover/thumbnail included</span>
            </p>
            <div className="ig-compare-card__actions">
              <a href="#service-packages" className="neo-button neo-button--primary">
                Order your first Reel from $20
              </a>
              <Link to="/pricing/monthly-packages" className="neo-button neo-button--secondary">
                Monthly Reels plans <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
