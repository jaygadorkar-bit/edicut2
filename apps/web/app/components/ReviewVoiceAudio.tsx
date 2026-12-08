import { useEffect, useRef, useState } from "react";
import type { ReviewVoiceNote } from "../lib/project-review";

type VoiceAudioProps = {
  src: string;
  voice: ReviewVoiceNote;
  label: string;
  active: boolean;
  className?: string;
  onPlay?: () => void;
};

export function ReviewVoiceAudio(props: VoiceAudioProps) {
  return <VoiceAudio key={props.src} {...props} />;
}

function VoiceAudio({ src, voice, label, active, className, onPlay }: VoiceAudioProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const repair = useRef<AbortController | null>(null);
  const repairedUrl = useRef<string | null>(null);
  const playback = useRef<{ time: number; resume: boolean } | null>(null);
  const [source, setSource] = useState(src);
  const [visible, setVisible] = useState(false);
  const [seekUnavailable, setSeekUnavailable] = useState(false);

  useEffect(() => {
    const element = audio.current;
    if (!element || visible || !active || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, visible]);

  useEffect(() => {
    if (!active && audio.current && !audio.current.paused) audio.current.pause();
  }, [active]);

  useEffect(() => () => {
    repair.current?.abort();
    if (repairedUrl.current) URL.revokeObjectURL(repairedUrl.current);
  }, []);

  async function readMetadata(element: HTMLAudioElement) {
    const seekable = Number.isFinite(element.duration) && element.duration > 0;
    if (playback.current) {
      const { time, resume } = playback.current;
      playback.current = null;
      if (seekable) element.currentTime = Math.min(time, element.duration);
      else setSeekUnavailable(true);
      if (resume && active) void element.play().catch(() => {});
      return;
    }
    if (seekable || repair.current) return;

    const controller = new AbortController();
    repair.current = controller;
    try {
      const { loadSeekableReviewVoice } = await import("../lib/review-voice-media.client");
      const blob = await loadSeekableReviewVoice(src, voice, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      repairedUrl.current = url;
      playback.current = { time: element.currentTime, resume: !element.paused && !element.ended };
      setSource(url);
    } catch {
      if (!controller.signal.aborted) setSeekUnavailable(true);
    }
  }

  return (
    <>
      <audio
        ref={audio}
        className={className}
        controls
        preload={active && (visible || source !== src) ? "metadata" : "none"}
        src={source}
        aria-label={label}
        onLoadedMetadata={(event) => void readMetadata(event.currentTarget)}
        onError={() => {
          if (!repairedUrl.current) return;
          URL.revokeObjectURL(repairedUrl.current);
          repairedUrl.current = null;
          playback.current = null;
          setSource(src);
          setSeekUnavailable(true);
        }}
        onPlay={onPlay}
      />
      {seekUnavailable ? <p className="review-error w-full" role="status">Seeking is unavailable for this recording.</p> : null}
    </>
  );
}
