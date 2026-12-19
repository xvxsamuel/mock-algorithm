import { useEffect, useRef, useState, type MouseEvent } from "react";
import { CATEGORY_COLORS } from "../data/categories";
import { scanOf } from "../data/scans";
import type { Video } from "../data/videos";
import type { ReactionKind } from "../hooks/useFeed";
import ActionRail from "./ActionRail";
import Censored from "./Censored";
import Icon from "./Icon";
import "./VideoCard.css";

/** Wait this long after a tap to see if it becomes a double tap. */
const DOUBLE_TAP_MS = 250;

type VideoCardProps = {
  video: Video;
  active: boolean;
  playing: boolean;
  /** How loud the clip plays, from 0 to 1. */
  volume?: number;
  /** Ducks real video volume by -6 dB while inspecting a room object. */
  duckAudio?: boolean;
  /** Changes every time the video is viewed again, restarting the progress bar. */
  impressionIndex: number;
  liked: boolean;
  saved: boolean;
  following: boolean;
  /** Shared during the current view. */
  shared: boolean;
  myCommentCount: number;
  onTogglePause: () => void;
  onReact: (kind: ReactionKind) => void;
  onOpenComments: () => void;
  onOpenShare: () => void;
  sponsored: boolean;
  /** The legacy split view can inspect an auction mid-reel. */
  onOpenAd?: () => void;
};

/** One full-screen "video" in the feed (supports real MP4/WebM clips or stylized fallback). */
function VideoCard({
  video,
  active,
  playing,
  volume = 1,
  duckAudio = false,
  impressionIndex,
  liked,
  saved,
  following,
  shared,
  myCommentCount,
  onTogglePause,
  onReact,
  onOpenComments,
  onOpenShare,
  sponsored,
  onOpenAd,
}: VideoCardProps) {
  const [heart, setHeart] = useState<{ x: number; y: number; id: number }>();
  const tapTimer = useRef<number | undefined>(undefined);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [from, to] = CATEGORY_COLORS[video.category];
  const sound = video.sound ?? `original sound - ${video.creator}`;
  const { face } = scanOf(video);
  const isPlaying = active && playing;
  const hasMedia = video.mediaUrl !== undefined;

  // A swipe can leave this card before the double-tap window closes.
  // Never apply that pending tap to the next reel.
  useEffect(() => {
    return () => window.clearTimeout(tapTimer.current);
  }, [active, video.id]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = volume === 0;
    el.volume = volume * (duckAudio ? 0.5 : 1);
  }, [volume, duckAudio, hasMedia]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isPlaying) {
      void el.play().catch(() => {
        // Autoplay may be blocked until user gesture; handled by PICK UP PHONE gate.
      });
    } else {
      el.pause();
      if (!active) el.currentTime = 0;
    }
  }, [isPlaying, active, hasMedia]);

  // Single tap pauses, double tap likes (like on TikTok).
  function handleTap(event: MouseEvent<HTMLButtonElement>) {
    window.clearTimeout(tapTimer.current);
    if (event.detail === 2) {
      const box = event.currentTarget.getBoundingClientRect();
      setHeart({
        x: event.clientX - box.left,
        y: event.clientY - box.top,
        id: event.timeStamp,
      });
      if (!liked) onReact("like");
    } else if (event.detail < 2) {
      tapTimer.current = window.setTimeout(onTogglePause, DOUBLE_TAP_MS);
    }
  }

  return (
    <article
      className={[
        "card",
        isPlaying ? "is-playing" : "",
        hasMedia ? "has-media" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className="card-bg"
        style={{ backgroundImage: `linear-gradient(160deg, ${from}, ${to})` }}
      />
      {hasMedia ? (
        <video
          ref={videoRef}
          className="card-video"
          src={video.mediaUrl}
          poster={video.posterUrl}
          loop
          playsInline
          muted={volume === 0}
          preload={active ? "auto" : "metadata"}
        />
      ) : (
        <>
          <div className="card-art" aria-hidden="true">
            {video.emoji}
          </div>
          <p className="card-overlay">
            <span>
              <Censored text={video.overlay} />
            </span>
          </p>
          {/* The creator, on camera: the face the engine reads. */}
          {face !== null && (
            <div className="card-face" aria-hidden="true">
              {face.emoji}
            </div>
          )}
        </>
      )}

      <button
        type="button"
        className="card-tap"
        aria-label={isPlaying ? "Pause video" : "Play video"}
        onClick={handleTap}
      />

      {active && !playing && (
        <div className="card-paused" aria-hidden="true">
          <Icon name="play" size={80} />
        </div>
      )}

      {heart && (
        <span
          key={heart.id}
          className="card-heart"
          style={{ left: heart.x, top: heart.y }}
          onAnimationEnd={() => setHeart(undefined)}
          aria-hidden="true"
        >
          <Icon name="heart" size={110} />
        </span>
      )}

      <div className="card-info">
        <p className="card-creator">
          @<Censored text={video.creator} />
        </p>
        <p className="card-caption">
          <Censored text={video.caption} />
        </p>
        {(sponsored || video.aiGenerated) && (
          <div className="card-tags">
            {sponsored && (
              <span className="card-tag card-sponsored">
                {video.adKind === "brand" ? "Ad" : "Sponsored"}
                {video.sponsorName && ` · ${video.sponsorName}`}
              </span>
            )}
            {video.aiGenerated && (
              <span className="card-tag card-ai-label">
                Contains AI-generated media
              </span>
            )}
          </div>
        )}
        <p className="card-sound">
          <span aria-hidden="true">♫</span>
          <span className="card-sound-window">
            <span className="card-sound-track">
              <Censored text={sound} />
              &emsp;&emsp;
              <Censored text={sound} />
              &emsp;&emsp;
            </span>
          </span>
        </p>
        {onOpenAd && (
          <button
            type="button"
            className="card-cta"
            disabled={!active}
            aria-haspopup="dialog"
            onClick={onOpenAd}
          >
            Why this ad?
            <span aria-hidden="true">›</span>
          </button>
        )}
      </div>

      <ActionRail
        video={video}
        playing={isPlaying}
        liked={liked}
        saved={saved}
        following={following}
        shared={shared}
        myCommentCount={myCommentCount}
        onReact={onReact}
        onOpenComments={onOpenComments}
        onOpenShare={onOpenShare}
      />

      {active && (
        <div className="card-progress">
          <div
            key={impressionIndex}
            className="card-progress-fill"
            style={{
              animationDuration: `${video.durationSec}s`,
              animationPlayState: playing ? "running" : "paused",
            }}
          />
        </div>
      )}
    </article>
  );
}

export default VideoCard;
