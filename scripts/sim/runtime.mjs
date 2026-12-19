/*
 * Loads the app's own modules into Node and gives them a clock that only
 * moves when the simulation says so. Nothing in src/ is changed or copied:
 * Vite compiles the TypeScript, and `react` is swapped for fakeReact.mjs.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");

/** The app modules the simulation uses, by a short name. */
const MODULES = {
  ads: "/src/data/ads.ts",
  market: "/src/algorithm/market.ts",
  impression: "/src/algorithm/impression.ts",
  rabbitHole: "/src/algorithm/rabbitHole.ts",
  useFeed: "/src/hooks/useFeed.ts",
  useReelFeedback: "/src/hooks/useReelFeedback.ts",
  useStory: "/src/hooks/useStory.ts",
  library: "/src/data/library.ts",
  examples: "/src/data/influenceCases.ts",
  outcomes: "/src/data/outcomes.ts",
  story: "/src/algorithm/story.ts",
  sceneTime: "/src/scene/time.ts",
  storyline: "/src/algorithm/storyline.ts",
  storylines: "/src/data/storylines.ts",
  profile: "/src/algorithm/profile.ts",
  politics: "/src/data/politics.ts",
  categories: "/src/data/categories.ts",
  news: "/src/data/news.ts",
  scans: "/src/data/scans.ts",
  signals: "/src/algorithm/signals.ts",
  ranking: "/src/algorithm/ranking.ts",
};

export async function loadApp() {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      alias: [
        { find: /^react$/, replacement: path.join(HERE, "fakeReact.mjs") },
      ],
    },
  });
  const app = {};
  for (const [name, file] of Object.entries(MODULES)) {
    app[name] = await server.ssrLoadModule(file);
  }
  return { app, close: () => server.close() };
}

/** mulberry32, the same generator the app uses for its own seeds. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const realDateNow = Date.now;
const realPerformance = globalThis.performance;
const realRandom = Math.random;

/**
 * A clock, timers and a `window` that belong to one simulated session.
 * `install()` points Date.now, Math.random and the globals at it;
 * `restore()` puts the real ones back.
 */
export function createWorld({ startAt, seed, minIntervalMs = 0 }) {
  let now = startAt;
  let nextId = 1;
  const timers = new Map();
  const listeners = new Map();
  const random = seeded(seed);

  const window = {
    location: { search: "", hash: "", href: "http://sim/" },
    setInterval(fn, ms) {
      const id = nextId++;
      const every = Math.max(ms, minIntervalMs, 1);
      timers.set(id, { fn, every, due: now + every, repeat: true });
      return id;
    },
    clearInterval(id) {
      timers.delete(id);
    },
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, every: 0, due: now + Math.max(ms, 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      for (const fn of [...(listeners.get(event.type) ?? [])]) fn(event);
      return true;
    },
  };

  class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  return {
    window,
    random,
    now: () => now,
    install() {
      Date.now = () => now;
      // The room advances its visible board timers on the monotonic clock.
      globalThis.performance = { now: () => now - startAt };
      Math.random = random;
      globalThis.window = window;
      globalThis.CustomEvent = CustomEvent;
    },
    restore() {
      Date.now = realDateNow;
      globalThis.performance = realPerformance;
      Math.random = realRandom;
      delete globalThis.window;
      delete globalThis.CustomEvent;
    },
    /** The visitor touched the mouse or a key. */
    touch() {
      window.dispatchEvent({ type: "pointermove" });
    },
    /**
     * Moves the clock on by `ms`, firing timers on the way. `afterTimer`
     * runs after each one (to re-render); it may return true to stop early.
     */
    advance(ms, afterTimer) {
      const target = now + ms;
      for (;;) {
        let first = null;
        for (const timer of timers.values()) {
          if (timer.due <= target && (first === null || timer.due < first.due))
            first = timer;
        }
        if (first === null) break;
        now = Math.max(now, first.due);
        if (first.repeat) first.due += first.every;
        else {
          for (const [id, timer] of timers) {
            if (timer === first) timers.delete(id);
          }
        }
        first.fn();
        if (afterTimer?.() === true) return true;
      }
      now = target;
      return false;
    },
  };
}
