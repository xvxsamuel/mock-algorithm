import { useEffect, useRef } from "react";
import wordmark from "../assets/wordmark.png";
import {
  createLandscape,
  LANDSCAPE_HEIGHT,
  LANDSCAPE_WIDTH,
  paintSmoke,
} from "../scene/landscape";
import "./LoadingScreen.css";

const BLOCKS = 12;
const LOGO_TIMEOUT_MS = 1500;

type LoadingScreenProps = {
  /** Real loading progress, from 0 to 1. */
  progress: number;
  /** True once WebGL shaders and hut meshes finished compiling. */
  loaded: boolean;
  /** True once the visitor clicked the start button (dismisses screen & unlocks audio). */
  started: boolean;
  onLogoReady?: () => void;
  onStart: (sunset: number) => void;
};

/** Picking up the phone unlocks audio and hands the sunset to the room. */
function LoadingScreen({
  progress,
  loaded,
  started,
  onLogoReady,
  onStart,
}: LoadingScreenProps) {
  const skyRef = useRef<HTMLCanvasElement>(null);
  const sunset = useRef(0);
  useEffect(() => {
    if (started) return;
    sunset.current = 0;
    const ctx = skyRef.current?.getContext("2d");
    if (!ctx) return;
    const landscape = createLandscape();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let painting: HTMLCanvasElement | null = null;
    let seconds = 0;
    let previous = performance.now();
    let request = 0;
    const draw = (now: number) => {
      const elapsed = now - previous;
      if (!painting || elapsed >= 100 || still.matches) {
        if (!still.matches) seconds += Math.min(elapsed, 250) / 1000;
        previous = now;
        // Hold the last sliver over the ridge even if the title is left idle.
        sunset.current = 0.6 * (1 - Math.exp(-seconds / 32));
        painting = landscape(sunset.current) ?? painting;
        if (painting) {
          ctx.drawImage(painting, 0, 0);
          paintSmoke(ctx, seconds);
          if (still.matches) return;
        }
      }
      request = requestAnimationFrame(draw);
    };
    const resume = () => {
      cancelAnimationFrame(request);
      previous = performance.now();
      request = requestAnimationFrame(draw);
    };
    still.addEventListener("change", resume);
    resume();
    return () => {
      cancelAnimationFrame(request);
      still.removeEventListener("change", resume);
    };
  }, [started]);

  const eyeRef = useRef<HTMLImageElement>(null);
  const onLogoReadyRef = useRef(onLogoReady);
  useEffect(() => {
    onLogoReadyRef.current = onLogoReady;
  });

  useEffect(() => {
    const img = eyeRef.current;
    if (img === null) {
      onLogoReadyRef.current?.();
      return;
    }

    let cancelled = false;
    let settled = false;
    const finish = () => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timer);
      onLogoReadyRef.current?.();
    };
    const decodeAndFinish = () => {
      if (typeof img.decode === "function") {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };

    const timer = window.setTimeout(finish, LOGO_TIMEOUT_MS);

    if (img.complete) {
      if (img.naturalWidth > 0) {
        decodeAndFinish();
      } else {
        finish();
      }
    } else {
      img.addEventListener("load", decodeAndFinish, { once: true });
      img.addEventListener("error", finish, { once: true });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      img.removeEventListener("load", decodeAndFinish);
      img.removeEventListener("error", finish);
    };
  }, []);

  // Allow Enter or Space to pick up the phone once loaded
  useEffect(() => {
    if (!loaded || started) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onStart(sunset.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loaded, started, onStart]);

  const clamped = loaded ? 1 : Math.min(Math.max(progress, 0), 1);
  const percent = Math.round(clamped * 100);
  const filled = loaded
    ? BLOCKS
    : Math.min(BLOCKS - 1, Math.floor(clamped * BLOCKS + 1e-6));

  return (
    <div
      className={started ? "loading is-ready" : "loading"}
      role="status"
      aria-live="polite"
      aria-busy={!loaded}
    >
      <canvas
        className="loading-sky"
        ref={skyRef}
        width={LANDSCAPE_WIDTH}
        height={LANDSCAPE_HEIGHT}
        aria-hidden="true"
      />
      <div className="loading-mast">
        <img
          ref={eyeRef}
          className="loading-eye"
          src={`${import.meta.env.BASE_URL}eye.svg`}
          width={96}
          height={66}
          decoding="sync"
          fetchPriority="high"
          alt=""
        />
        <h1 className="loading-title">
          <img src={wordmark} width={282} height={46} alt="It's For You" />
        </h1>
      </div>
      <div className="loading-actions">
        {loaded ? (
          <button
            type="button"
            className="loading-start"
            onClick={() => onStart(sunset.current)}
            autoFocus
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              width="22"
              height="22"
              fill="currentColor"
            >
              <path
                d="M5 0h6v1h1v14h-1v1H5v-1H4V1h1zm1 3v9h4V3zm1 10v1h2v-1zM1 4h1v1h1v1H1v4h2v1H2v1H1v-1H0V5h1zm14 0h-1v1h-1v1h2v4h-2v1h1v1h1v-1h1V5h-1z"
                fillRule="evenodd"
              />
            </svg>
            PICK UP THE PHONE
          </button>
        ) : (
          <div className="loading-progress">
            <div
              className="loading-bar"
              role="progressbar"
              aria-label="Loading scene"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span className="loading-fill" aria-hidden="true">
                {Array.from({ length: BLOCKS }, (_, i) => (
                  <span
                    key={i}
                    className={
                      i < filled ? "loading-block is-filled" : "loading-block"
                    }
                  />
                ))}
              </span>
            </div>
            <p className="loading-text">{`Loading ${percent}%`}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default LoadingScreen;
