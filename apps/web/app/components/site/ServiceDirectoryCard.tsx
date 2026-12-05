import { Link } from "react-router";
import { ArrowUpRight, Camera, Dumbbell, Film, Gamepad2, GraduationCap, Home, Image, Mic2, Smartphone, Star, Video, type LucideIcon } from "lucide-react";
import "../../styles/service-directory.css";

const SERVICE_ICONS: Record<string, LucideIcon> = {
  "youtube-video-editing": Film,
  "podcast-video-editing": Mic2,
  "short-form-video-editing": Smartphone,
  "gaming-video-editing": Gamepad2,
  "real-estate-video-editing": Home,
  "youtube-thumbnail-design": Image,
  "fitness-video-editing": Dumbbell,
  "educational-video-editing": GraduationCap,
  "product-review-video-editing": Star,
  "vlog-video-editing": Video,
  "tiktok-video-editing": Smartphone,
  "instagram-reels-editing": Camera,
};

export function getServiceIcon(slug: string): LucideIcon {
  return SERVICE_ICONS[slug] ?? Film;
}

export function ServiceDirectoryCard({
  to,
  title,
  description,
  label,
  Icon,
  actionLabel,
  staggerItem = false,
}: {
  to: string;
  title: string;
  description: string;
  label: string;
  Icon: LucideIcon;
  actionLabel: string;
  staggerItem?: boolean;
}) {
  return (
    <article
      className="neo-card services-directory-item group rounded-2xl p-5 text-center sm:p-6"
      data-stagger-item={staggerItem ? "" : undefined}
    >
      <span className="neo-icon-badge services-format-icon mx-auto flex h-12 w-12 items-center justify-center rounded-xl" aria-hidden="true">
        <Icon size={22} strokeWidth={1.7} />
      </span>
      <h3 className="mt-4 text-base font-bold leading-snug neo-ink sm:text-lg">
        <Link to={to}>{title}</Link>
      </h3>
      <p className="mt-2.5 text-sm leading-6 neo-muted">{description}</p>
      <div className="services-directory-foot mt-4 flex items-center justify-between gap-3">
        <span className="neo-pill services-format-label rounded-full px-3 py-1.5 text-xs font-semibold neo-muted">{label}</span>
        <Link className="services-directory-link" to={to} aria-label={actionLabel}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
