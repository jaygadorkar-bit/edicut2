import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Square, Trash2, X } from "lucide-react";
import { ReviewVoiceAudio } from "./ReviewVoiceAudio";
import {
  formatReviewTime,
  REVIEW_VOICE_MAX_BYTES,
  REVIEW_VOICE_MAX_DURATION_MS,
} from "../lib/project-review";
export type ReviewVoiceDraft = { file: File; durationMs: number };

export function ReviewVoiceRecorder({
  value,
  onChange,
  onRecordingChange,
  disabled,
  available,
  active,
  onPause,
  onSend,
}: {
  value: ReviewVoiceDraft | null;
  onChange: (value: ReviewVoiceDraft | null) => void;
  onRecordingChange: (value: boolean) => void;
  disabled: boolean;
  available: boolean;
  active: boolean;
  onPause: () => void;
  onSend?: (draft: ReviewVoiceDraft) => void | Promise<void>;
}) {
  const [state, setState] = useState<"idle" | "requesting" | "recording" | "preparing">(
    "idle",
  );
  const [error, setError] = useState(""),
    [elapsed, setElapsed] = useState(0),
    [url, setUrl] = useState("");
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    mounted = useRef(true);
  const discardOnStop = useRef(false);
  const sendOnStop = useRef(false);
  const stoppedAt = useRef<number | null>(null);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const stopTracks = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      stopTracks();
    };
  }, []);
  useEffect(() => {
    if (!value) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(value.file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [value]);
  function stop() {
    if (recorder.current?.state !== "recording") return;
    stoppedAt.current = performance.now();
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    recorder.current.stop();
  }
  function cancelRecording() {
    discardOnStop.current = true;
    sendOnStop.current = false;
    stop();
  }
  function sendRecording() {
    discardOnStop.current = false;
    sendOnStop.current = true;
    stop();
  }
  useEffect(() => {
    if (!active) stop();
  }, [active]);
  async function start() {
    if (disabled || !available || !active || state !== "idle") return;
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Voice recording is unavailable in this browser. Use a written instruction.",
      );
      return;
    }
    setError("");
    discardOnStop.current = false;
    sendOnStop.current = false;
    stoppedAt.current = null;
    setState("requesting");
    onRecordingChange(true);
    onPause();
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!mounted.current) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!activeRef.current) {
        input.getTracks().forEach((track) => track.stop());
        setState("idle");
        onRecordingChange(false);
        return;
      }
      stream.current = input;
      const mime = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mime) throw new Error("format");
      const capture = new MediaRecorder(input, {
        mimeType: mime,
        audioBitsPerSecond: 64000,
      });
      recorder.current = capture;
      const chunks: Blob[] = [];
      const started = performance.now();
      let bytes = 0,
        failed = false;
      capture.ondataavailable = (event) => {
        if (event.data.size) {
          chunks.push(event.data);
          bytes += event.data.size;
        }
        if (bytes > REVIEW_VOICE_MAX_BYTES) {
          failed = true;
          stop();
        }
      };
      capture.onerror = () => {
        failed = true;
        stop();
      };
      capture.onstop = async () => {
        const capturedMs = Math.round((stoppedAt.current ?? performance.now()) - started);
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        stopTracks();
        recorder.current = null;
        if (!mounted.current) return;
        const shouldDiscard = discardOnStop.current;
        const shouldSend = sendOnStop.current;
        discardOnStop.current = false;
        sendOnStop.current = false;
        if (shouldDiscard) {
          setState("idle");
          onRecordingChange(false);
          setElapsed(0);
          return;
        }
        if (failed || bytes < 16) {
          setState("idle");
          onRecordingChange(false);
          setError(
            "The recording could not be saved. Try a shorter voice note.",
          );
          return;
        }
        const type = (capture.mimeType || mime).split(";")[0],
          extension =
            type === "audio/mp4"
              ? "m4a"
              : type === "audio/ogg"
                ? "ogg"
                : "webm";
        setState("preparing");
        let blob = new Blob(chunks, { type });
        let durationMs = capturedMs;
        try {
          const { prepareReviewVoice } = await import("../lib/review-voice-media.client");
          const prepared = await prepareReviewVoice(blob);
          if (prepared.blob.size <= REVIEW_VOICE_MAX_BYTES) blob = prepared.blob;
          durationMs = prepared.durationMs;
        } catch {
          // Keep the original recording if the browser's container cannot be rewritten.
        }
        if (!mounted.current) return;
        setState("idle");
        onRecordingChange(false);
        const draft: ReviewVoiceDraft = {
          file: new File([blob], `instruction-${crypto.randomUUID()}.${extension}`, { type }),
          durationMs: Math.max(1, Math.min(REVIEW_VOICE_MAX_DURATION_MS, durationMs)),
        };
        if (shouldSend && activeRef.current && onSendRef.current) {
          void onSendRef.current(draft);
        } else {
          onChange(draft);
        }
      };
      input
        .getAudioTracks()
        .forEach((track) =>
          track.addEventListener("ended", stop, { once: true }),
        );
      capture.start(1000);
      setElapsed(0);
      setState("recording");
      timer.current = setInterval(() => {
        const ms = performance.now() - started;
        if (mounted.current) setElapsed(Math.min(ms, REVIEW_VOICE_MAX_DURATION_MS));
        if (ms >= REVIEW_VOICE_MAX_DURATION_MS) stop();
      }, 250);
    } catch (reason) {
      stopTracks();
      if (!mounted.current) return;
      setState("idle");
      onRecordingChange(false);
      setError(
        reason instanceof DOMException && reason.name === "NotAllowedError"
          ? "Microphone access was declined. Allow it in your browser or use a written instruction."
          : "Microphone recording could not start. Check your microphone and try again.",
      );
    }
  }
  return (
    <div className="review-voice">
      {value ? (
        <div className="review-voice__preview">
          <Mic size={15} />
          {url ? (
            <ReviewVoiceAudio
              src={url}
              voice={{ mime: value.file.type, bytes: value.file.size, durationMs: value.durationMs }}
              label="Preview voice instruction"
              active={active}
              onPlay={onPause}
            />
          ) : null}
          <button
            type="button"
            aria-label="Remove voice instruction"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            <Trash2 size={15} />
          </button>
          <span>{formatReviewTime(value.durationMs)}</span>
        </div>
      ) : state === "recording" ? (
        <div className="review-voice__recording">
          <span className="inline-flex items-center gap-1.5" role="status">
            <span className="review-voice__dot" />
            <span aria-live="off">
              {formatReviewTime(elapsed)} / {formatReviewTime(REVIEW_VOICE_MAX_DURATION_MS)}
            </span>
          </span>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              className="review-button"
              onClick={cancelRecording}
              aria-label="Cancel recording"
            >
              <X size={13} aria-hidden="true" />
              Cancel
            </button>
            {onSend ? (
              <button
                type="button"
                className="review-button review-button--primary"
                onClick={sendRecording}
                aria-label="Send voice message"
              >
                <ArrowUp size={13} aria-hidden="true" />
                Send
              </button>
            ) : (
              <button type="button" className="review-button" onClick={stop}>
                <Square size={12} fill="currentColor" aria-hidden="true" />
                Stop
              </button>
            )}
          </div>
        </div>
      ) : state === "preparing" ? (
        <span className="text-xs text-slate-500" role="status">Preparing recording…</span>
      ) : (
        <button
          type="button"
          className="review-voice__trigger"
          disabled={disabled || !available || state === "requesting"}
          aria-label={
            state === "requesting" ? "Waiting for microphone" : "Record instructions"
          }
          onClick={() => void start()}
          title={
            available
              ? "Record a private voice instruction, up to 2 minutes"
              : "Voice instructions need connected Google Drive storage"
          }
        >
          <Mic size={17} aria-hidden="true" />
        </button>
      )}
      {error ? (
        <p className="review-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
