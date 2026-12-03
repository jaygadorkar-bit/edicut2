import { useEffect, useRef } from "react";
import type { ActionFunctionArgs, LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData, useSearchParams } from "react-router";
import { UsersRound } from "lucide-react";
import {
  ButtonLink,
  ContactSection,
  FAQSection,
  PageShell,
  PortfolioSection,
} from "../components/site/Marketing.js";
import { HomePricingSection } from "../components/site/PricingPacks";
import { ServiceBenefitsTicker } from "../components/site/ServiceBenefitsTicker";
import { HomeServicesSection } from "../components/site/HomeServicesSection";
import { WhyHireUsFilm } from "../components/site/WhyHireUsFilm";
import { HeroPlatformWordmark } from "../components/site/HeroPlatformWordmarks";
import priceStyles from "../styles/package-prices.css?url";
import { getDbFromContext } from "../lib/db.server";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { configuredPublicEditingPackages, getPricingPackages } from "../lib/pricing.server";
import { shouldSuppressFirstOrderOffer } from "../lib/first-order-offer.server.ts";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { submitContactInquiry } from "../lib/contact-intake.server";
import { createBreadcrumbStructuredData, createFaqStructuredData, createHowToStructuredData, createRouteMeta, DEFAULT_SEO_DESCRIPTION, DEFAULT_SEO_TITLE, isCanonicalIndexableMeta } from "../lib/seo";
import { faqs, workflow } from "../components/site/data";
import { SHORT_FORM_PACKAGE_SLUG, formatPackagePrice } from "../lib/subscriptions";
import pricingStyles from "../styles/pricing.css?url";
import filmStyles from "../styles/why-hire-us-film.css?url";
import servicesStyles from "../styles/home-services.css?url";

export const links: LinksFunction = () => [
  { rel: "preload", href: "/fonts/dm-sans-latin-ext-normal.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
  { rel: "preload", as: "image", href: "/artwork/why-hire-us/creator-recording-scene-b93b36d3.webp", type: "image/webp" },
  { rel: "stylesheet", href: pricingStyles },
  { rel: "stylesheet", href: priceStyles },
  { rel: "stylesheet", href: filmStyles },
  { rel: "stylesheet", href: servicesStyles },
];

// Clean, Beautiful Modern Classic Lucide SVG Icons in Solid White
function ClapperboardIcon({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.2 6 3 11l-.9-2.4c-.4-1.1.2-2.4 1.3-2.8l12.4-4.5c1.1-.4 2.4.2 2.8 1.3l1.6 3.4Z" />
      <path d="m6.2 5.3 3.1 3.9" />
      <path d="m12.4 3 3.1 4" />
      <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </svg>
  );
}

function VideoCamIcon({ size = 76 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}

function ScissorsIcon({ size = 70 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="6" r="3" />
      <path d="M8.12 8.12 12 12" />
      <path d="M20 4 8.12 15.88" />
      <circle cx="6" cy="18" r="3" />
      <path d="M14.8 14.8 20 20" />
    </svg>
  );
}

function PlayCircleIcon({ size = 74 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polygon points="10 8 16 12 10 16 10 8" fill="white" stroke="white" strokeLinejoin="round" />
    </svg>
  );
}

function FilmReelIcon({ size = 74 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M7 3v18" />
      <path d="M3 7.5h4" />
      <path d="M3 12h18" />
      <path d="M3 16.5h4" />
      <path d="M17 3v18" />
      <path d="M17 7.5h4" />
      <path d="M17 16.5h4" />
    </svg>
  );
}

function CameraIcon({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function MicIcon({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function SparklesIcon({ size = 54 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
      <path d="M20 3v4" />
      <path d="M22 5h-4" />
      <path d="M4 17v2" />
      <path d="M5 18H3" />
    </svg>
  );
}

const topRowAudience = [
  ["sports_esports", "Gaming video editing", "YouTube gameplay, stream highlights, reaction videos, and gaming Shorts.", "/services/gaming-video-editing"],
  ["podcasts", "Podcast video editing", "Video podcast episodes, interview highlights, and short-form clips.", "/services/podcast-video-editing"],
  ["fitness_center", "Fitness video editing", "Workout videos, exercise tutorials, coaching, and wellness content.", "/services/fitness-video-editing"],
] as const;

const middleRowAudience = [
  ["home_work", "Real estate video editing", "Property tours, real estate listing videos, and agent social clips.", "/services/real-estate-video-editing"],
  ["videocam", "YouTube vlog editing", "Travel vlogs, daily vlogs, and creator videos with a clear story.", "/services/vlog-video-editing"],
  ["sentiment_very_satisfied", "Comedy video editing", "Comedy sketches, reaction videos, captions, and punchier timing.", "/services/short-form-video-editing"],
  ["self_improvement", "Lifestyle video editing", "Lifestyle videos about travel, beauty, routines, and everyday life.", "/services/vlog-video-editing"],
] as const;

const bottomRowAudience = [
  ["school", "Educational video editing", "Educational videos, online course lessons, tutorials, and explainers.", "/services/educational-video-editing"],
  ["rate_review", "Product review video editing", "Product reviews with demos, comparisons, and supporting B-roll.", "/services/product-review-video-editing"],
  ["auto_awesome", "More video editing services", "YouTube Shorts, Reels, TikToks, and custom creator video formats.", "/services/short-form-video-editing"],
] as const;

const heroParallax = {
  clapperboard: { x: -0.08, y: 0.24, rotation: -14, rotationPerPixel: 0.04 },
  videoCamera: { x: 0.12, y: -0.32, rotation: 8, rotationPerPixel: -0.05 },
  scissors: { x: -0.14, y: 0.36, rotation: -22, rotationPerPixel: 0.06 },
  playCircle: { x: -0.1, y: -0.28, rotation: 12, rotationPerPixel: 0.05 },
  filmReel: { x: 0.1, y: 0.32, rotation: -10, rotationPerPixel: -0.04 },
  camera: { x: 0.12, y: -0.36, rotation: 15, rotationPerPixel: -0.05 },
  microphone: { x: 0.08, y: 0.42, rotation: -8, rotationPerPixel: 0.03 },
  sparkles: { x: -0.08, y: -0.4, rotation: 10, rotationPerPixel: -0.03 },
} as const;

export const meta: MetaFunction<typeof loader> = (args) => {
  const packages = args.loaderData?.packages ?? [];
  const shortFormPrice = packages.find((item) => item.slug === SHORT_FORM_PACKAGE_SLUG)?.basePrice;
  const description = typeof shortFormPrice === "number" && Number.isFinite(shortFormPrice)
    ? `Hire a YouTube editor or Instagram Reels & short video editing service from ${formatPackagePrice(shortFormPrice)}/video. Fast editing with a free custom thumbnail.`
    : DEFAULT_SEO_DESCRIPTION;

  const routeMeta = createRouteMeta(
    args,
    DEFAULT_SEO_TITLE,
    description,
  );
  if (!isCanonicalIndexableMeta(routeMeta, "/")) return routeMeta;

  const prices = packages.map((item) => item.basePrice).filter((price) => Number.isFinite(price));
  const homeServiceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "YouTube & Short-Form Video Editing Service",
    serviceType: "Video editing service",
    description,
    url: "https://edicut.com/",
    areaServed: "Worldwide",
    provider: { "@id": "https://edicut.com/#organization" },
    ...(prices.length > 0
      ? {
          offers: {
            "@type": "AggregateOffer",
            url: "https://edicut.com/pricing",
            priceCurrency: "USD",
            lowPrice: Math.min(...prices),
            highPrice: Math.max(...prices),
            offerCount: prices.length,
          },
        }
      : {}),
  };
  const homeFaqSchema = createFaqStructuredData(
    faqs.map(([question, answer]) => ({ question, answer })),
  );

  const homeHowToSchema = createHowToStructuredData({
    name: "How to get your video edited with EdiCut",
    description: "Choose a video editing plan, share your raw footage link, and review your first cut within 48 hours.",
    totalTime: "PT48H",
    steps: workflow.map(([, name, text]) => ({ name, text })),
  });

  return [
    ...routeMeta,
    { "script:ld+json": homeServiceSchema },
    { "script:ld+json": homeFaqSchema },
    { "script:ld+json": homeHowToSchema },
    { "script:ld+json": createBreadcrumbStructuredData([{ name: "Home", path: "/" }]) },
  ];
};

export async function action({ request, context }: ActionFunctionArgs) {
  return submitContactInquiry({ request, context, returnTo: "/" });
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const [packages, portfolioSections, suppressFirstOrderOffer] = await Promise.all([
    getPricingPackages(db, context).then(configuredPublicEditingPackages),
    getPortfolioSections(db, context).then(publicPortfolioSections),
    shouldSuppressFirstOrderOffer(request, context),
  ]);

  return {
    packages,
    portfolioSections,
    suppressFirstOrderOffer,
  };
}

export default function HomePage() {
  const { packages, portfolioSections, suppressFirstOrderOffer } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const sent = searchParams.get("sent") === "1";
  const error = searchParams.get("error");
  const authMode = searchParams.get("auth");
  const heroRef = useRef<HTMLElement>(null);
  const heroCopyRef = useRef<HTMLDivElement>(null);
  const heroFilmRef = useRef<HTMLDivElement>(null);
  const contactStatus = sent ? "sent"
    : error === "security" ? "security-error"
      : error === "invalid" ? "invalid-error"
        : error === "delivery" ? "delivery-error"
          : error === "blocked" ? "blocked-error"
          : undefined;

  useEffect(() => {
    if (authMode !== "signin" && authMode !== "signup") return;
    const params = new URLSearchParams({ mode: authMode });
    const redirectTo = searchParams.get("redirectTo");
    if (redirectTo) params.set("redirectTo", redirectTo);
    window.location.replace(`/signin?${params.toString()}`);
  }, [authMode, searchParams]);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const icons = new Map(
      Array.from(hero.querySelectorAll<HTMLElement>("[data-home-parallax]"))
        .map((icon) => [icon.dataset.homeParallax || "", icon]),
    );
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let isVisible = false;
    let motionAllowed = !motionPreference.matches;
    let frame = 0;

    const resetParallax = () => {
      for (const icon of icons.values()) {
        icon.style.removeProperty("translate");
        icon.style.removeProperty("rotate");
      }
    };

    const updateParallax = () => {
      frame = 0;
      if (!isVisible || !motionAllowed) return;

      const scrollY = window.scrollY;
      for (const [name, settings] of Object.entries(heroParallax)) {
        const icon = icons.get(name);
        if (!icon) continue;

        icon.style.setProperty("translate", `${scrollY * settings.x}px ${scrollY * settings.y}px`);
        icon.style.setProperty("rotate", `${settings.rotation + scrollY * settings.rotationPerPixel}deg`);
      }
    };

    const scheduleParallax = () => {
      if (!isVisible || !motionAllowed || frame !== 0) return;
      frame = window.requestAnimationFrame(updateParallax);
    };

    const observer = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          isVisible = entry?.isIntersecting ?? false;
          if (isVisible) {
            scheduleParallax();
          } else if (frame !== 0) {
            window.cancelAnimationFrame(frame);
            frame = 0;
          }
        });

    const updateMotionPreference = () => {
      motionAllowed = !motionPreference.matches;
      if (motionAllowed) {
        scheduleParallax();
      } else {
        if (frame !== 0) window.cancelAnimationFrame(frame);
        frame = 0;
        resetParallax();
      }
    };

    if (observer) {
      observer.observe(hero);
    } else {
      isVisible = true;
      scheduleParallax();
    }
    window.addEventListener("scroll", scheduleParallax, { passive: true });
    motionPreference.addEventListener("change", updateMotionPreference);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleParallax);
      motionPreference.removeEventListener("change", updateMotionPreference);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const hero = heroRef.current;
    const heroCopy = heroCopyRef.current;
    const heroFilm = heroFilmRef.current;
    if (!hero || !heroCopy || !heroFilm) return;

    let disposed = false;
    let revertMedia: (() => void) | null = null;
    let removeLenisListener: (() => void) | null = null;
    let refreshTimer = 0;

    const setupHeroScrollMotion = async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (disposed) return;

      gsap.registerPlugin(ScrollTrigger);

      const attachLenisSync = () => {
        const lenis = window.__lenis;
        if (!lenis || removeLenisListener) return;
        const onLenisScroll = () => ScrollTrigger.update();
        lenis.on("scroll", onLenisScroll);
        removeLenisListener = () => lenis.off("scroll", onLenisScroll);
      };

      attachLenisSync();
      refreshTimer = window.setTimeout(() => {
        if (disposed) return;
        attachLenisSync();
      }, 300);

      const mm = gsap.matchMedia();
      mm.add("(min-width: 768px) and (prefers-reduced-motion: no-preference)", () => {
        hero.dataset.heroMotion = "active";

        const heroStaggerItems = Array.from(
          hero.querySelectorAll<HTMLElement>("[data-hero-stagger], .neo-hero-actions > *"),
        );
        if (heroStaggerItems.length > 0) {
          gsap.fromTo(
            heroStaggerItems,
            { y: 26, autoAlpha: 0 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.45,
              stagger: 0.14,
              delay: 0.14,
              ease: "power3.out",
              clearProps: "transform,opacity,visibility",
            },
          );
        }

        const heroIcons = Array.from(hero.querySelectorAll<HTMLElement>("[data-home-parallax]"))
          .filter((el) => el.offsetParent !== null);
        if (heroIcons.length > 0) {
          gsap.from(heroIcons, {
            scale: 0.78,
            opacity: 0,
            duration: 0.45,
            stagger: 0.08,
            delay: 0.25,
            ease: "power2.out",
            clearProps: "opacity,transform",
          });
        }

        gsap.set(heroCopy, {
          scale: 1,
          y: 0,
          autoAlpha: 1,
          transformOrigin: "center center",
        });

        gsap.set(heroFilm, {
          scale: 0.86,
          yPercent: 18,
          autoAlpha: 0,
          transformOrigin: "center center",
        });

        const REVEAL_PROGRESS = 0.66;
        const heroTl = gsap.timeline({
          scrollTrigger: {
            trigger: hero,
            start: "top top",
            end: "+=115%",
            pin: true,
            scrub: 0.75,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });

        // 1. Hero copy recedes smoothly as the video begins gliding in.
        heroTl
          .to(
            heroCopy,
            {
              scale: 0.9,
              y: -44,
              autoAlpha: 0,
              duration: 0.3,
              ease: "power2.inOut",
            },
            0,
          )
          // 2. Video rises and blooms to full scale with silky inertia.
          .to(
            heroFilm,
            {
              scale: 1,
              yPercent: 0,
              autoAlpha: 1,
              duration: 0.44,
              ease: "power3.out",
            },
            0.18,
          )
          // 3. Restful hold at full size with the bottom benefits strip framed cleanly.
          .to(heroFilm, { scale: 1, yPercent: 0, autoAlpha: 1, duration: 0.14, ease: "none" })
          // 4. Gently recede as the user scrolls past into the next section.
          .to(heroFilm, {
            scale: 0.94,
            yPercent: -6,
            autoAlpha: 0.55,
            duration: 0.22,
            ease: "power2.in",
          });

        // One-flick inertia glide: a single gentle scroll down from the hero glides
        // directly to the revealed video instead of requiring continuous scrolling.
        const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);
        let glideCooldownUntil = 0;

        const glideToScrollY = (targetY: number, duration: number) => {
          glideCooldownUntil = performance.now() + 850;
          const lenis = window.__lenis;
          if (lenis) {
            lenis.scrollTo(targetY, {
              duration,
              easing: easeOutQuint,
              lock: true,
            });
          } else {
            window.scrollTo({ top: targetY, behavior: "smooth" });
          }
        };

        const onHeroWheel = (event: WheelEvent) => {
          const st = heroTl.scrollTrigger;
          if (!st || !Number.isFinite(st.start) || !Number.isFinite(st.end)) return;
          if (document.querySelector("dialog[open]")) return;

          const now = performance.now();
          if (now < glideCooldownUntil) {
            // Absorb trailing trackpad/wheel inertia ticks from the same flick so it lands cleanly on the video.
            if (window.scrollY <= st.end) {
              event.preventDefault();
            }
            return;
          }

          const progress = st.progress;
          const revealY = st.start + (st.end - st.start) * REVEAL_PROGRESS;

          // At hero copy state -> single downward flick glides smoothly to reveal the video.
          if (event.deltaY > 4 && window.scrollY <= st.start + 40 && progress < 0.42) {
            event.preventDefault();
            glideToScrollY(revealY, 1.05);
            return;
          }

          // At revealed video state -> single upward flick glides smoothly back to top of page.
          if (event.deltaY < -4 && st.isActive && progress >= 0.42 && progress <= 0.78) {
            event.preventDefault();
            glideToScrollY(0, 0.95);
          }
        };

        window.addEventListener("wheel", onHeroWheel, { passive: false });

        return () => {
          window.removeEventListener("wheel", onHeroWheel);
          delete hero.dataset.heroMotion;
        };
      });

      mm.add("(max-width: 767px) and (prefers-reduced-motion: no-preference)", () => {
        hero.dataset.heroMotion = "mobile";

        const heroStaggerItems = Array.from(
          hero.querySelectorAll<HTMLElement>("[data-hero-stagger], .neo-hero-actions > *"),
        );
        if (heroStaggerItems.length > 0) {
          gsap.fromTo(
            heroStaggerItems,
            { y: 14, autoAlpha: 0 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.36,
              stagger: 0.07,
              delay: 0.04,
              ease: "power2.out",
              clearProps: "transform,opacity,visibility",
            },
          );
        }

        gsap.fromTo(
          heroFilm,
          { y: 16, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.42,
            delay: 0.18,
            ease: "power2.out",
            clearProps: "transform,opacity,visibility",
          },
        );

        return () => {
          delete hero.dataset.heroMotion;
        };
      });

      revertMedia = () => mm.revert();
      ScrollTrigger.refresh();
    };

    void setupHeroScrollMotion();

    return () => {
      disposed = true;
      if (refreshTimer) window.clearTimeout(refreshTimer);
      removeLenisListener?.();
      revertMedia?.();
      delete hero.dataset.heroMotion;
    };
  }, []);

  return (
    <PageShell className="neo-homepage-shell">
      <div className="neo-home neo-homepage">
        {/* Merged Hero with Editorial Copy, Narrated Studio Film, and Floating Video Icons */}
        <section ref={heroRef} data-analytics-region="hero" className="neo-homepage-hero relative overflow-hidden border-b neo-line px-4 sm:px-6">
          {/* Ambient Glows */}
          <div className="neo-hero-glow neo-hero-glow--left pointer-events-none absolute -left-20 top-10 h-80 w-80 rounded-full bg-[#cbdbe8]/50 blur-3xl" />
          <div className="neo-hero-glow neo-hero-glow--right pointer-events-none absolute -right-20 top-10 h-80 w-80 rounded-full bg-[#e2c9ce]/40 blur-3xl" />
          <div className="neo-hero-glow neo-hero-glow--top pointer-events-none absolute left-1/2 -top-24 h-72 w-96 -translate-x-1/2 rounded-full bg-white/60 blur-3xl" />

          {/* Standalone Solid White Neomorphic Floating Icons (Modern Clean Vector Icons) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
            {/* 1. Clapperboard (Top Left) */}
            <div
              data-home-parallax="clapperboard"
              className="neo-floating-icon-1 absolute hidden lg:block opacity-75"
              style={{
                top: "9%",
                left: "4%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <ClapperboardIcon size={70} />
            </div>

            {/* 2. Cinema Video Camera (Mid Left) */}
            <div
              data-home-parallax="videoCamera"
              className="neo-floating-icon-2 absolute hidden lg:block opacity-75"
              style={{
                top: "44%",
                left: "3%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <VideoCamIcon size={74} />
            </div>

            {/* 3. Editing Scissors (Bottom Left) */}
            <div
              data-home-parallax="scissors"
              className="neo-floating-icon-3 absolute hidden lg:block opacity-75"
              style={{
                top: "74%",
                left: "6%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <ScissorsIcon size={66} />
            </div>

            {/* 4. Circle Play Button (Top Right) */}
            <div
              data-home-parallax="playCircle"
              className="neo-floating-icon-2 absolute hidden lg:block opacity-75"
              style={{
                top: "11%",
                right: "4%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <PlayCircleIcon size={72} />
            </div>

            {/* 5. 35mm Film Reel (Mid Right) */}
            <div
              data-home-parallax="filmReel"
              className="neo-floating-icon-1 absolute hidden lg:block opacity-75"
              style={{
                top: "46%",
                right: "3%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <FilmReelIcon size={74} />
            </div>

            {/* 6. DSLR Camera (Bottom Right) */}
            <div
              data-home-parallax="camera"
              className="neo-floating-icon-3 absolute hidden lg:block opacity-75"
              style={{
                top: "74%",
                right: "6%",
                filter: "drop-shadow(6px 10px 18px rgba(132, 148, 163, 0.35)) drop-shadow(-4px -4px 12px rgba(255, 255, 255, 0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.06))",
              }}
            >
              <CameraIcon size={72} />
            </div>

            {/* 7. Studio Microphone (Upper Left Flank) */}
            <div
              data-home-parallax="microphone"
              className="neo-floating-icon-1 absolute hidden xl:block opacity-55"
              style={{
                top: "26%",
                left: "13%",
                filter: "drop-shadow(4px 8px 14px rgba(132, 148, 163, 0.3)) drop-shadow(-3px -3px 10px rgba(255, 255, 255, 0.9))",
              }}
            >
              <MicIcon size={54} />
            </div>

            {/* 8. Sparkles (Upper Right Flank) */}
            <div
              data-home-parallax="sparkles"
              className="neo-floating-icon-2 absolute hidden xl:block opacity-55"
              style={{
                top: "28%",
                right: "13%",
                filter: "drop-shadow(4px 8px 14px rgba(132, 148, 163, 0.3)) drop-shadow(-3px -3px 10px rgba(255, 255, 255, 0.9))",
              }}
            >
              <SparklesIcon size={52} />
            </div>
          </div>

          {/* Merged Editorial Core + Studio Film (Foreground with higher z-index) */}
          <div className="neo-hero-grid relative z-10 mx-auto grid max-w-5xl grid-cols-1 place-items-center">
            <div ref={heroCopyRef} className="neo-hero-copy mx-auto w-full max-w-4xl text-center">
              {/* Section Eyebrow Pill */}
              <div data-hero-stagger="" className="neo-pill inline-flex max-w-full items-center justify-center gap-2 rounded-full px-3 py-2 yt-tag neo-section-label sm:px-4">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-90">
                  <rect x="1.5" y="4.5" width="21" height="15" rx="4.5" fill="currentColor" />
                  <path d="M10 8.5v7l5.5-3.5L10 8.5Z" fill="white" />
                </svg>
                <span className="leading-tight">Video editing services</span>
              </div>

              {/* Main Hero Headline */}
              <h1 data-hero-stagger="" className="neo-hero-title mt-5 tracking-tight neo-ink sm:mt-6">
                <span className="sr-only">Need a video editor for YouTube, Instagram, TikTok, or Facebook?</span>
                <span className="block" aria-hidden="true">Need a video editor</span>
                <span className="neo-home-hero-platforms" aria-hidden="true">
                  <span className="neo-home-hero-platform-item">
                    <span>for</span>
                    <HeroPlatformWordmark platform="youtube" />
                    <span className="neo-hero-platform-q">?</span>
                  </span>
                  <span className="neo-home-hero-platform-item">
                    <span>for</span>
                    <HeroPlatformWordmark platform="instagram" />
                    <span className="neo-hero-platform-q">?</span>
                  </span>
                  <span className="neo-home-hero-platform-item">
                    <span>for</span>
                    <HeroPlatformWordmark platform="tiktok" />
                    <span className="neo-hero-platform-q">?</span>
                  </span>
                  <span className="neo-home-hero-platform-item">
                    <span>for</span>
                    <HeroPlatformWordmark platform="facebook" />
                    <span className="neo-hero-platform-q">?</span>
                  </span>
                </span>
              </h1>

              {/* Subtitle */}
              <p data-hero-stagger="" className="neo-hero-subtitle yt-subtitle mx-auto mt-4 max-w-2xl leading-7 neo-muted sm:mt-5 sm:leading-8">
                One-stop content creation solution: video editing, VFX, thumbnail design, content writing, trend research, and more.
              </p>

              {/* Primary video editing CTAs */}
              <div className="neo-hero-actions mt-6 flex flex-col items-center justify-center gap-3 sm:mt-7 sm:flex-row sm:gap-3.5">
                <ButtonLink to="/pricing">
                  Video editing plans
                </ButtonLink>
                <ButtonLink to="/portfolio">
                  See real samples
                </ButtonLink>
              </div>
            </div>

            <div ref={heroFilmRef} id="why-hire-us" className="neo-hero-film mx-auto w-full min-w-0">
              <WhyHireUsFilm showPlanButton={false} showCopy={false} />
            </div>
          </div>
          <ServiceBenefitsTicker />
        </section>

        {/* Center-Aligned "Who EdiCut Is For" Section with 3 - 4 - 3 Grid */}
        <section id="creators" data-stagger-delay="0.07" data-analytics-region="audience" className="border-b neo-line px-5 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-7xl text-center">
            {/* Center Header */}
            <div className="mx-auto max-w-2xl">
              <p data-stagger-item="" className="yt-tag neo-section-label">
                <UsersRound size={16} aria-hidden="true" />
                <span className="hidden sm:inline">Video editing service for YouTubers</span>
                <span className="sm:hidden">YouTube video editing</span>
              </p>
              <h2 data-stagger-item="" className="site-section-title mt-3 neo-ink">
                Video editing services for every creator format
              </h2>
            </div>

            {/* 3 - 4 - 3 Centered Rows */}
            <div className="neo-audience-grid mt-12 space-y-4 sm:space-y-5">
              {/* Top Row: 3 items */}
              <div className="neo-audience-row grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-5">
                {topRowAudience.map(([icon, title, description, href]) => (
                  <article key={title} data-stagger-item="" className="neo-card group flex w-full max-w-none flex-col items-center rounded-2xl p-4 text-center sm:max-w-[260px] sm:p-5">
                    <span className="neo-icon-badge flex h-11 w-11 items-center justify-center rounded-xl transition-colors">
                      <span className="material-symbols-outlined text-[22px]">{icon}</span>
                    </span>
                    <h3 className="mt-3.5 text-sm font-black leading-tight neo-ink sm:text-base">
                      <Link className="underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus-visible:decoration-current" to={href}>{title}</Link>
                    </h3>
                    <p className="mt-2 text-xs font-medium leading-5 neo-muted">{description}</p>
                  </article>
                ))}
              </div>

              {/* Middle Row: 4 items */}
              <div className="neo-audience-row grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-5">
                {middleRowAudience.map(([icon, title, description, href]) => (
                  <article key={title} data-stagger-item="" className="neo-card group flex w-full max-w-none flex-col items-center rounded-2xl p-4 text-center sm:max-w-[260px] sm:p-5">
                    <span className="neo-icon-badge flex h-11 w-11 items-center justify-center rounded-xl transition-colors">
                      <span className="material-symbols-outlined text-[22px]">{icon}</span>
                    </span>
                    <h3 className="mt-3.5 text-sm font-black leading-tight neo-ink sm:text-base">
                      <Link className="underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus-visible:decoration-current" to={href}>{title}</Link>
                    </h3>
                    <p className="mt-2 text-xs font-medium leading-5 neo-muted">{description}</p>
                  </article>
                ))}
              </div>

              {/* Bottom Row: 3 items */}
              <div className="neo-audience-row grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-5">
                {bottomRowAudience.map(([icon, title, description, href]) => (
                  <article key={title} data-stagger-item="" className="neo-card group flex w-full max-w-none flex-col items-center rounded-2xl p-4 text-center sm:max-w-[260px] sm:p-5">
                    <span className="neo-icon-badge flex h-11 w-11 items-center justify-center rounded-xl transition-colors">
                      <span className="material-symbols-outlined text-[22px]">{icon}</span>
                    </span>
                    <h3 className="mt-3.5 text-sm font-black leading-tight neo-ink sm:text-base">
                      <Link className="underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus-visible:decoration-current" to={href}>{title}</Link>
                    </h3>
                    <p className="mt-2 text-xs font-medium leading-5 neo-muted">{description}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <HomePricingSection packages={packages} suppressFirstOrderOffer={suppressFirstOrderOffer} />
        <PortfolioSection sections={portfolioSections} />
        <HomeServicesSection />
        <FAQSection />
        <ContactSection compact status={contactStatus} />
      </div>
    </PageShell>
  );
}
