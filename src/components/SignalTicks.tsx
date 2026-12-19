import { useLayoutEffect, useRef, useState } from "react";
import {
  watchRatio,
  type Impression,
  type Interactions,
} from "../algorithm/impression";
import type { FeedController } from "../hooks/useFeed";
import {
  COMPLETION_RATIO,
  QUICK_SKIP_MS,
  REWATCH_RATIO,
} from "../algorithm/signals";
import "./SignalTicks.css";

// Leave a story clock update after the CSS fade before removing the node.
const TICK_MS = 2900;
const REEL = { x: 0.4, y: 0.42 };

type Source = {
  x: number;
  y: number;
  repeat?: string;
};

type Tick = {
  id: number;
  label: string;
  source: Source;
  at: number;
};

function watchTick(impression: Impression): string {
  if (impression.watchMs < QUICK_SKIP_MS) return "SKIPPED FAST";
  const ratio = watchRatio(impression);
  if (ratio >= REWATCH_RATIO) return "REWATCHED REEL";
  if (ratio >= COMPLETION_RATIO) return "FINISHED REEL";
  if (ratio >= 0.5) return "WATCHED HALF";
  return "WATCHED A BIT";
}

function actionTick(before: Interactions, after: Interactions, source: Source) {
  if (after.pauses > before.pauses) return "PAUSED REEL";
  if (after.liked !== before.liked)
    return after.liked ? "LIKED REEL" : "UNLIKED REEL";
  if (after.saved !== before.saved)
    return after.saved ? "SAVED REEL" : "REMOVED SAVE";
  if (after.followed && !before.followed) return "FOLLOWED CREATOR";
  if (after.notInterested && !before.notInterested) return "NOT INTERESTED";
  if (after.commentsOpened && !before.commentsOpened) return "OPENED COMMENTS";
  if (after.commented && !before.commented) return "COMMENTED";
  if (after.shared && !before.shared) return "SHARED REEL";
  // A second share, post or open writes the same boolean again. Closing
  // comments also updates interactions, but only to record reading time.
  if (after.commentsDwellMs === before.commentsDwellMs) return source.repeat;
}

// Capture the point on the glass before a sheet closes or a button disappears.
// Keyboard activation has no pointer, so use the centre of the control.
function sourceOf(phone: Element, event: MouseEvent | SubmitEvent): Source {
  const box = phone.getBoundingClientRect();
  if (!(event.target instanceof Element) || !box.width || !box.height)
    return REEL;
  const target = event.target.closest("button") ?? event.target;
  const control =
    event instanceof SubmitEvent ? (event.submitter ?? target) : target;
  const button = control.getBoundingClientRect();
  const tap = event instanceof MouseEvent && event.detail > 0;
  const x = tap ? event.clientX : button.left + button.width / 2;
  const y = tap ? event.clientY : button.top + button.height / 2;
  const source: Source = {
    x: (x - box.left) / box.width,
    y: (y - box.top) / box.height,
  };
  if (target.matches('[data-kind="comments"]'))
    source.repeat = "OPENED COMMENTS";
  if (target.matches(".comments-input")) source.repeat = "COMMENTED";
  if (target.matches(".share-item")) source.repeat = "SHARED REEL";
  // On a revisit the stored like or save can be removed before the new
  // impression has seen a like or save of its own.
  if (target.matches('[data-kind="like"][aria-pressed="true"]'))
    source.repeat = "UNLIKED REEL";
  if (target.matches('[data-kind="save"][aria-pressed="true"]'))
    source.repeat = "REMOVED SAVE";
  return source;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max));
}

// Use the projected phone, not the unscaled layout of the feed. Keep the
// text upright as the camera moves, and give earlier ticks their own space.
function placeTicks(layer: HTMLElement, phone: DOMRect, ticks: Tick[]) {
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const upper = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? layer.clientWidth;
  const height = viewport?.height ?? layer.clientHeight;
  const bounds = (selector: string) =>
    Array.from(document.querySelectorAll(selector), (panel) =>
      panel.getBoundingClientRect(),
    ).filter((box) => box.width && box.height);
  const panels = bounds(".scan-profile, .scan-feedback");
  const occupied = bounds(".object-probe, .room-menu-toggle");
  const nodes = layer.querySelectorAll<HTMLElement>(".signal-tick");
  const sizes = Array.from(nodes, (node) => ({
    w: node.offsetWidth,
    h: node.offsetHeight,
  }));
  // Place the newest first so expiring ticks never move the ones left behind.
  for (let i = ticks.length - 1; i >= 0; i--) {
    const { source } = ticks[i];
    const node = nodes[i];
    const { w, h } = sizes[i];
    const half = w / 2;
    const edge = half + (width < 560 ? 4 : 14);
    const minX = left + edge;
    const maxX = left + width - edge;
    const fromX = clamp(
      phone.left + phone.width * source.x,
      left,
      left + width,
    );
    const fromY = clamp(
      phone.top + phone.height * source.y,
      upper,
      upper + height,
    );
    // Float up beside the action. Let the lettering graze the bezel,
    // switching sides if the right rail would be covered.
    const beside = phone.right + half - 6;
    const windowSide = clamp(phone.left - half + 6, minX, maxX);
    const columns =
      source.x < 0.5 ? [windowSide, beside] : [beside, windowSide];
    // On small screens the HUD can fill both sides. Stack over the
    // middle of the reel before letting two labels land on each other.
    const middle = clamp(phone.left + phone.width / 2, minX, maxX);
    columns.push(middle);
    const minY = upper + h / 2 + 20;
    const maxY = upper + height - h / 2 - 14;
    const start = clamp(fromY - 44, minY, maxY);
    let x = windowSide;
    let y = start;
    let rise = 0;
    for (const column of columns) {
      if (column < minX || column > maxX) continue;
      const obstacles = column === middle ? occupied : [...occupied, ...panels];
      const blocks = obstacles.filter(
        (b) => column + edge > b.left && column - edge < b.right,
      );
      const gap = h / 2 + 12;
      const options = [
        start,
        ...blocks.flatMap((b) => [b.top - gap, b.bottom + gap]),
      ];
      const free = options
        .sort((a, b) => Math.abs(a - start) - Math.abs(b - start))
        .find(
          (at) =>
            at >= minY &&
            at <= maxY &&
            blocks.every((b) => at <= b.top - gap || at >= b.bottom + gap),
        );
      if (free === undefined) continue;
      x = column;
      y = free;
      const above = blocks
        .filter((b) => b.bottom <= y)
        .map((b) => b.bottom + gap);
      rise = Math.min(0, Math.max(-76, Math.max(minY, ...above) - y));
      break;
    }
    occupied.push(new DOMRect(x - half, y - h / 2, w, h));
    node.style.translate = `${Math.round(x - half)}px ${Math.round(y - h / 2)}px`;
    node.style.setProperty("--from-x", `${Math.round(fromX - x)}px`);
    node.style.setProperty("--from-y", `${Math.round(fromY - y)}px`);
    node.style.setProperty("--rise", `${rise}px`);
  }
}

type SignalTicksProps = { feed: FeedController; now: number };

export default function SignalTicks({ feed, now }: SignalTicksProps) {
  const layer = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<Source>(REEL);
  const count = feed.history.length;
  const { interactions } = feed.current;
  const [seen, setSeen] = useState({
    count,
    interactions,
    ticks: [] as Tick[],
    next: 1,
  });
  const { ticks } = seen;

  useLayoutEffect(() => {
    const phone = document.querySelector<HTMLElement>(".room-phone-body");
    if (!phone) return;
    const capture = (event: MouseEvent | SubmitEvent) =>
      setSource(sourceOf(phone, event));
    phone.addEventListener("click", capture, true);
    phone.addEventListener("submit", capture, true);
    return () => {
      phone.removeEventListener("click", capture, true);
      phone.removeEventListener("submit", capture, true);
    };
  }, []);

  if (
    count !== seen.count ||
    interactions !== seen.interactions ||
    (ticks.length && now - ticks[0].at >= TICK_MS)
  ) {
    const live = ticks.filter((tick) => now - tick.at < TICK_MS);
    let next = seen.next;
    for (const { impression } of feed.history.slice(seen.count)) {
      live.push({
        id: next++,
        label: watchTick(impression),
        source: REEL,
        at: now,
      });
    }
    if (count === seen.count && interactions !== seen.interactions) {
      const label = actionTick(seen.interactions, interactions, source);
      if (label) live.push({ id: next++, label, source, at: now });
    }
    setSeen({ count, interactions, ticks: live.slice(-3), next });
  }

  useLayoutEffect(() => {
    const root = layer.current;
    const phone = document.querySelector(".room-phone-body");
    if (!root || !phone || !ticks.length) return;
    let frame: number;
    const draw = () => {
      if (!root.closest(".is-in-menu")) {
        placeTicks(root, phone.getBoundingClientRect(), ticks);
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [ticks]);

  return (
    <div ref={layer} className="signal-ticks" aria-live="polite">
      {ticks.map(({ id, label }) => (
        <div key={id} className="signal-tick">
          <b>+1</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
