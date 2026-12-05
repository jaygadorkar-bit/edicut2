import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { PricingWorkflowArtwork } from "./PricingWorkflowArtwork";
import { PRICING_WORKFLOW_FILM } from "./pricing-workflow-film-content";
import { getWorkflowPosition, workflowCut, workflowDissolve } from "./pricing-workflow-film-timeline";
import "../../styles/pricing-workflow-film.css";

const { audioSrc, scenes, captions } = PRICING_WORKFLOW_FILM;
const transcript = captions.map((cue) => cue.text).join(" ");

export function PricingWorkflowFilm() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const filmRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(() => getWorkflowPosition(0));
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ended, setEnded] = useState(false);
  const { sceneIndex, captionIndex, dissolving } = position;
  const activeScene = scenes[sceneIndex];
  const previousScene = scenes[sceneIndex - 1];
  const caption = captions[captionIndex];
  const currentCut = workflowCut(sceneIndex);

  const sync = useCallback(() => {
    const next = getWorkflowPosition(audioRef.current?.currentTime ?? 0);
    stageRef.current?.style.setProperty("--workflow-time", `${next.time.toFixed(3)}s`);
    setPosition((current) => current.sceneIndex === next.sceneIndex && current.captionIndex === next.captionIndex && current.dissolving === next.dissolving ? current : next);
  }, []);

  useEffect(() => {
    if (!playing || waiting) return;
    let request = 0;
    const draw = () => {
      sync();
      request = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [playing, waiting, sync]);

  useEffect(() => {
    const audio = audioRef.current;
    const film = filmRef.current;
    if (!audio || !film) return;
    const pauseIfHidden = () => { if (document.hidden) audio.pause(); };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) audio.pause();
    });
    observer?.observe(film);
    document.addEventListener("visibilitychange", pauseIfHidden);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", pauseIfHidden);
      audio.pause();
    };
  }, []);

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused && !audio.ended) { audio.pause(); return; }
    if (failed) audio.load();
    if (audio.ended || ended) {
      audio.currentTime = 0;
      sync();
    }
    setFailed(false);
    try {
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setFailed(true);
    }
  }

  const playbackLabel = failed ? "Retry" : playing ? "Pause" : ended ? "Replay" : started ? "Resume" : "Play";
  const PlaybackIcon = playing ? waiting ? LoaderCircle : Pause : ended || failed ? RotateCcw : Play;

  return <div ref={filmRef} className="pricing-workflow-film">
    <figure aria-label="EdiCut workflow film">
      <div ref={stageRef} className="pricing-workflow-film__stage" style={{ "--workflow-dissolve": `${workflowDissolve}s` } as CSSProperties}>
        {(!started || dissolving) && <div
          key={started && previousScene ? previousScene.frame : "poster"}
          className="pricing-workflow-film__layer"
          data-phase={started ? "out" : undefined}
          data-frame={started && previousScene ? previousScene.frame : "poster"}
          style={{ "--workflow-start": `${started && previousScene ? previousScene.start : 0}s`, "--workflow-cut": `${currentCut}s` } as CSSProperties}
        >
          <PricingWorkflowArtwork frame={started && previousScene ? previousScene.frame : "poster"} />
        </div>}
        {started && <div
          key={activeScene.frame}
          className="pricing-workflow-film__layer"
          data-phase={dissolving ? "in" : undefined}
          data-frame={activeScene.frame}
          style={{ "--workflow-start": `${activeScene.start}s`, "--workflow-cut": `${currentCut}s` } as CSSProperties}
        >
          <PricingWorkflowArtwork frame={activeScene.frame} />
        </div>}
        {!started && (
          <button
            type="button"
            className="pricing-workflow-film__stage-play"
            aria-label="Play workflow film"
            onClick={() => { void togglePlayback(); }}
          >
            <span className="pricing-workflow-film__stage-play-circle" aria-hidden="true">
              <Play size={28} fill="currentColor" />
            </span>
          </button>
        )}
      </div>
      <figcaption className="pricing-workflow-film__caption">
        <span aria-hidden="true">{started ? caption?.text : null}</span>
        <span className="sr-only">{transcript}</span>
      </figcaption>
    </figure>
    <div className="pricing-workflow-film__controls" role="group" aria-label="Workflow film controls">
      <button type="button" className="neo-button neo-button--primary pricing-workflow-film__play" aria-label={`${playbackLabel} workflow film`} data-buffering={playing && waiting} onClick={() => { void togglePlayback(); }}>
        <PlaybackIcon size={17} fill={PlaybackIcon === Play ? "currentColor" : "none"} aria-hidden="true" />
        <span aria-hidden="true">{playing && waiting ? "Loading…" : playbackLabel}</span>
      </button>
      <button type="button" className="neo-button pricing-workflow-film__mute" aria-label={muted ? "Unmute film" : "Mute film"} aria-pressed={muted} title={muted ? "Unmute film" : "Mute film"} onClick={() => setMuted((value) => !value)}>
        {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      </button>
    </div>
    {failed ? <p className="pricing-workflow-film__error" role="status">The film couldn’t load. Try playing it again.</p> : null}
    <audio ref={audioRef} src={audioSrc} preload="none" muted={muted}
      onPlay={() => { sync(); setStarted(true); setPlaying(true); setEnded(false); }}
      onPlaying={() => setWaiting(false)}
      onWaiting={() => setWaiting(true)}
      onTimeUpdate={sync}
      onSeeked={sync}
      onPause={() => { sync(); setPlaying(false); setWaiting(false); }}
      onEnded={() => { sync(); setPlaying(false); setEnded(true); }}
      onError={() => { setPlaying(false); setWaiting(false); setFailed(true); }}
    />
  </div>;
}
