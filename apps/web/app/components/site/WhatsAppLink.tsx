import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from "react";
import {
  CONTACT_WHATSAPP_APP_URL,
  CONTACT_WHATSAPP_URL,
  isAndroidWhatsAppClient,
  isMobileWhatsAppClient,
} from "../../lib/contact-details";

type WhatsAppLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "target" | "rel"> & {
  onNavigate?: () => void;
};

export function WhatsAppIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.414 0 .018 5.396.015 12.03c0 2.12.554 4.189 1.605 6.006L0 24l6.117-1.604a11.845 11.845 0 005.932 1.577h.005c6.632 0 12.028-5.398 12.03-12.033a11.85 11.85 0 00-3.502-8.504z" />
    </svg>
  );
}

/**
 * Opens the native WhatsApp app directly on mobile without trapping Universal
 * Links in a `target="_blank"` tab (which can route phones to WhatsApp Web's
 * login/link-device screen), while opening `wa.me` in a new tab on desktop.
 */
export function WhatsAppLink({ onClick, onNavigate, children, ...props }: WhatsAppLinkProps) {
  const [clientKind, setClientKind] = useState<"desktop" | "mobile-web" | "android">("desktop");

  useEffect(() => {
    const syncClientKind = () => {
      const ua = navigator.userAgent;
      if (isAndroidWhatsAppClient(ua)) {
        setClientKind("android");
        return;
      }
      const isTouchOrMobileViewport =
        isMobileWhatsAppClient(ua) ||
        window.matchMedia("(pointer: coarse)").matches ||
        window.matchMedia("(max-width: 767px)").matches;
      setClientKind(isTouchOrMobileViewport ? "mobile-web" : "desktop");
    };

    syncClientKind();
    const pointerQuery = window.matchMedia("(pointer: coarse)");
    const viewportQuery = window.matchMedia("(max-width: 767px)");
    pointerQuery.addEventListener("change", syncClientKind);
    viewportQuery.addEventListener("change", syncClientKind);
    return () => {
      pointerQuery.removeEventListener("change", syncClientKind);
      viewportQuery.removeEventListener("change", syncClientKind);
    };
  }, []);

  const isDesktop = clientKind === "desktop";

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented) return;
    onNavigate?.();

    if (clientKind !== "android") return;

    event.preventDefault();
    let appOpened = false;
    const cancelFallback = () => {
      appOpened = true;
      cleanup();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") cancelFallback();
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", cancelFallback);
      window.removeEventListener("blur", cancelFallback);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      if (!appOpened && document.visibilityState === "visible") {
        window.location.assign(CONTACT_WHATSAPP_URL);
      }
    }, 1200);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", cancelFallback);
    window.addEventListener("blur", cancelFallback);
    window.location.href = CONTACT_WHATSAPP_APP_URL;
  }

  return (
    <a
      {...props}
      href={CONTACT_WHATSAPP_URL}
      target={isDesktop ? "_blank" : undefined}
      rel={isDesktop ? "noopener noreferrer" : undefined}
      onClick={handleClick}
    >
      {children}
    </a>
  );
}
