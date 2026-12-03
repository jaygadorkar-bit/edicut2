import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { PACKAGE_PROMO_VIDEO } from "../../lib/package-promo";

const transcript = "At EdiCut, leave the editing to us. You keep creating while our team takes care of every cut. Record more of what you love, share it consistently, and give your audience more reasons to come back. Send us your footage and watch our expert editors shape it into a polished masterpiece. We bring the moments together, refine the pacing, and make every video ready to represent your best work—without adding another task to your day. Publish more with less effort, and keep your creative momentum moving. EdiCut is your one-stop solution for content creation, from raw footage to finished video. You create. We make it ready to share.";

export function PackagePromoVideo({ preload = "metadata", showTranscript = false }: { preload?: "none" | "metadata"; showTranscript?: boolean } = {}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const transcriptId = useId();
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const { pathname } = useLocation();

  // Package routes are reused when the slug changes. Keep media lifecycle
  // listeners scoped to that route and never resume audio without a click.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let wasBackgrounded = false;
    let backgroundPosition: number | null = null;
    let pendingRestore: (() => void) | null = null;

    const removePendingRestore = () => {
      if (!pendingRestore) return;
      video.removeEventListener("loadedmetadata", pendingRestore);
      pendingRestore = null;
    };

    const pauseForBackground = () => {
      if (preload === "none" && video.readyState === 0 && video.currentTime === 0 && video.paused && !wasBackgrounded && !pendingRestore) return;
      // A decoder reload may not have emitted metadata yet. Preserve its
      // original seek target instead of sampling the transient reset time.
      if (pendingRestore) {
        video.pause();
        setIsPlaying(false);
        setIsMuted(video.muted);
        return;
      }
      if (!wasBackgrounded) {
        try {
          backgroundPosition = video.currentTime;
        } catch {
          backgroundPosition = null;
        }
      }
      wasBackgrounded = true;
      video.pause();
      setIsPlaying(false);
      setIsMuted(video.muted);
    };

    const recoverAfterBackground = () => {
      if (!wasBackgrounded) return;
      wasBackgrounded = false;

      // Sync UI state before load(), which can reset the media element and fire
      // its own pause/load events. A stale metadata callback must never restore
      // an older position after a later background cycle or route change.
      video.pause();
      setIsPlaying(false);
      setIsMuted(video.muted);
      removePendingRestore();

      const time = backgroundPosition;
      backgroundPosition = null;
      const restorePosition = () => {
        removePendingRestore();
        if (time === null || !Number.isFinite(time) || time < 0) return;
        try {
          video.currentTime = time;
        } catch {
          // Metadata may not be seekable yet; keep the poster/frame available.
        }
      };
      pendingRestore = restorePosition;
      video.addEventListener("loadedmetadata", restorePosition);
      video.load();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        pauseForBackground();
      } else {
        recoverAfterBackground();
      }
    };

    const handlePageHide = () => pauseForBackground();
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      pauseForBackground();
      recoverAfterBackground();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      removePendingRestore();
      video.pause();
    };
  }, [pathname, preload]);

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => setIsPlaying(false));
    } else {
      video.pause();
    }
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }

  return <div className="package-art">
    <div className="package-art-scene">
      <video
        ref={videoRef}
        className="package-art-video"
        playsInline
        preload={preload}
        poster={PACKAGE_PROMO_VIDEO.poster}
        aria-label="EdiCut 45-second animated promo"
        aria-describedby={transcriptId}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      >
        <source src={PACKAGE_PROMO_VIDEO.src} type="video/mp4" />
        Your browser does not support embedded video.
      </video>
      <div className="package-art-controls" role="group" aria-label="Promo video controls">
        <button className="package-art-control" type="button" onClick={togglePlayback} aria-label={isPlaying ? "Pause video" : "Play video"} title={isPlaying ? "Pause video" : "Play video"}>
          {isPlaying ? <Pause size={19} fill="currentColor" aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}
        </button>
        <button className="package-art-control" type="button" onClick={toggleMute} aria-label={isMuted ? "Unmute video" : "Mute video"} aria-pressed={isMuted} title={isMuted ? "Unmute video" : "Mute video"}>
          {isMuted ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
        </button>
      </div>
    </div>
    {showTranscript ? <details className="package-art-transcript"><summary>Read video transcript</summary><p id={transcriptId}>{transcript}</p></details>
      : <p id={transcriptId} className="sr-only">Narration transcript: {transcript}</p>}
  </div>;
}
