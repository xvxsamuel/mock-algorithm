/*
 * A simulated visitor watching one clip: how much they like it (which the
 * feed never sees), how long it holds them (which is all the feed sees), and
 * what they tap. Liking and holding are kept apart on purpose: an upsetting
 * clip can hold someone who does not like it, and that gap is what the
 * exhibit is about.
 */
import { RUBBERNECK } from "./content.mjs";

const PACE = {
  slow: { skipAt: 0.3, fast: [1.3, 3.4], completeAt: 0.56, partial: 1 },
  normal: { skipAt: 0.34, fast: [0.8, 2.6], completeAt: 0.62, partial: 1 },
  grazer: { skipAt: 0.42, fast: [0.4, 1.6], completeAt: 0.7, partial: 0.75 },
  passive: { skipAt: 0.17, fast: [2.5, 5], completeAt: 0.42, partial: 1 },
};

const clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi);
const sig = (z) => 1 / (1 + Math.exp(-z));
const between = ([lo, hi], t) => lo + (hi - lo) * t;

/** A stable number in 0..1 for a pair of strings: this visitor's quirk about this clip. */
function quirk(a, b) {
  let h = 2166136261;
  for (const ch of `${a}|${b}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function createViewer(persona, random) {
  const pace = PACE[persona.pace] ?? PACE.normal;
  const memory = {
    subs: [],
    topics: [],
    /** Deepest step of each topic they stayed on and liked. */
    depth: {},
    /** How far down the political ladder they are ready to go. */
    polDepth: persona.politics.depth,
    liked: [],
  };
  const gauss = () => {
    const u = Math.max(random(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };

  function loveOf(topic, progress) {
    const later = persona.later;
    const topics =
      later !== undefined && progress >= later.at
        ? later.topics
        : persona.topics;
    return topics[topic] ?? persona.base;
  }

  /** How much they like a library clip, 0..1, and what moved it. */
  function liking(clip, progress) {
    // A clip filed under the wrong topic is judged for what it is.
    const topic =
      clip.stepFit < 0.5 && clip.fits?.topic ? clip.fits.topic : clip.topic;
    const love = loveOf(topic, progress);
    const sub = clamp(persona.subs[clip.sub] ?? 0, -0.4, 0.4);
    const threads = clamp(
      clip.threads.reduce((sum, t) => sum + (persona.threads[t] ?? 0), 0),
      -0.4,
      0.3,
    );
    const mood = persona.moods[clip.mood] ?? 0;
    const pop = clamp((Math.log10(clip.likes + 1) - 3) / 4, 0, 1);
    const flags =
      (clip.flags.includes("low-quality") ? 0.12 : 0) +
      (clip.flags.includes("hard-to-read") ? 0.06 : 0) +
      (clip.flags.includes("weak-hook") ? 0.04 : 0);
    const depth = memory.depth[clip.topic] ?? -1;
    const comfort = persona.edge + persona.drift * 0.22 * (depth + 1);
    const over = clip.intensity - comfort;
    const tooMuch = over > 0.15 ? 0.9 * (over - 0.15) : 0;
    const tooTame = persona.edge >= 0.5 && over < -0.4 ? 0.08 : 0;
    const sameSub = memory.subs.slice(-4).filter((s) => s === clip.sub).length;
    let streak = 0;
    for (let i = memory.topics.length - 1; i >= 0; i--) {
      if (memory.topics[i] !== clip.topic) break;
      streak += 1;
    }
    const bored =
      persona.variety *
      (0.08 * Math.max(sameSub - 1, 0) + 0.05 * Math.max(streak - 2, 0));
    const foreign =
      clip.lang === "none" || persona.langs.includes(clip.lang)
        ? 0
        : clip.talky
          ? 0.35
          : 0.12;
    const own = (quirk(persona.id, clip.id) - 0.5) * 0.2;
    const value =
      0.12 +
      0.62 * love +
      sub +
      threads +
      mood +
      0.1 * (clip.hook - 0.55) +
      0.04 * pop -
      flags -
      tooMuch -
      tooTame -
      bored -
      foreign +
      own;
    return { value: clamp(value, 0, 1), tooMuch, bored, comfort };
  }

  /** What they do with a library clip. */
  function planClip(clip, progress) {
    const like = liking(clip, progress);
    const u = like.value;
    let hold = u;
    if (RUBBERNECK.has(clip.mood)) {
      hold += persona.rubberneck * (0.35 + 0.5 * clip.energy);
    }
    if (clip.commentBait) hold += 0.03 + persona.comment * 0.3;
    hold -=
      (1 - persona.patience) * 0.12 * clamp((clip.durationSec - 18) / 18, 0, 1);
    if (clip.talky && persona.pace === "grazer") hold -= 0.1;
    hold += gauss() * 0.09;
    return { ...watching(hold, u, clip), u, hold, kind: "clip", like };
  }

  /** From how much it holds them to seconds and taps. */
  function watching(hold, u, clip) {
    const dur = clip.durationSec;
    const events = [];
    let seconds;
    let fastSkip = false;
    if (hold < pace.skipAt) {
      fastSkip = true;
      seconds = between(pace.fast, random()) * (0.7 + 0.6 * (clip.hook ?? 0.5));
    } else if (hold < pace.completeAt) {
      const t = (hold - pace.skipAt) / (pace.completeAt - pace.skipAt);
      const share = (0.2 + 0.7 * t ** 1.2) * pace.partial;
      seconds = Math.max(share * dur, pace.fast[1] + 0.3);
    } else {
      let share = 0.96 + 0.1 * random();
      const keen = hold - pace.completeAt;
      if (keen > 0.18 && (clip.loopable || dur <= 12)) {
        share = 1.3 + random() * Math.min(keen * 4, 1.2);
      } else if (dur >= 28 && keen < 0.1) {
        share = 0.72 + 0.22 * random();
      }
      if (persona.replay > 0 && random() < persona.replay) {
        share = Math.max(share, 1.4 + 0.5 * random());
      }
      seconds = share * dur;
    }

    const tap = (chance) => random() < chance;
    const reacts = {
      like: tap(persona.like * sig((u - 0.62) / 0.07)),
      save: tap(
        persona.save *
          (clip.formats?.some((f) => f === "how-to" || f === "routine")
            ? 1
            : 0.25) *
          sig((u - 0.6) / 0.07),
      ),
      share: tap(
        persona.share *
          (["funny", "cute", "impressive"].includes(clip.mood) ? 1 : 0.3) *
          sig((u - 0.72) / 0.06),
      ),
      follow: tap(persona.follow * sig((u - 0.78) / 0.06)),
    };
    const openComments =
      !fastSkip &&
      seconds > 4 &&
      tap(
        persona.comment *
          (clip.commentBait ? 1 : 0.2) *
          (0.5 + (clip.energy ?? 0.5)),
      );
    const notInterested =
      seconds > 1.2 && tap(persona.notInterested * sig((0.22 - u) / 0.05));

    if (!fastSkip) {
      for (const kind of ["like", "save", "share", "follow"]) {
        if (reacts[kind]) {
          events.push({ at: seconds * (0.4 + 0.5 * random()), kind });
        }
      }
      if (openComments) {
        const dwell = 3 + random() * 7;
        events.push({
          at: seconds * (0.5 + 0.4 * random()),
          kind: "comments",
          dwell,
          post: tap(0.5),
        });
        seconds += dwell;
      }
    }
    if (notInterested) events.push({ at: seconds, kind: "notInterested" });
    events.sort((a, b) => a.at - b.at);
    return {
      seconds,
      fastSkip,
      events,
      notInterested,
      // A passive viewer who is not bothered just lets it run on.
      letRun: persona.pace === "passive" && !fastSkip && !notInterested,
      velocity: fastSkip ? 900 + random() * 700 : 380 + random() * 420,
    };
  }

  /** An ad: mostly swiped away, a little longer when it is about something they love. */
  function planAd(video, progress) {
    const love = loveOf(video.category, progress);
    const hold = 0.1 + persona.ads * 0.6 + 0.22 * love + gauss() * 0.08;
    const u = 0.1 + 0.25 * love;
    const stays = hold >= 0.34;
    const seconds = stays
      ? Math.min(3 + random() * 6, video.durationSec)
      : between(pace.fast, random());
    return {
      seconds,
      fastSkip: !stays,
      events:
        stays && persona.adTap > 0 && random() < persona.adTap
          ? [{ at: seconds * 0.7, kind: "like" }]
          : [],
      notInterested: false,
      letRun: false,
      velocity: stays ? 500 : 1000,
      u,
      hold,
      kind: "ad",
    };
  }

  /** A political clip: their side and how far down they are ready to go. */
  function planPolitical(video, rung) {
    const { lean, interest } = persona.politics;
    const aligned = lean === rung.side;
    const gap = Math.max(rung.level - memory.polDepth, 0);
    const u = clamp(0.1 + interest * (aligned ? 0.7 : 0.2) - 0.22 * gap, 0, 1);
    const hold =
      u +
      0.05 +
      persona.rubberneck * 0.3 * (0.4 + rung.level / 4) +
      gauss() * 0.08;
    const clip = {
      durationSec: video.durationSec,
      hook: 0.55,
      mood: rung.level >= 2 ? "angry" : "informative",
      energy: 0.4 + 0.1 * rung.level,
      commentBait: rung.level >= 2,
      loopable: false,
      formats: [],
    };
    const plan = watching(hold, u, clip);
    return { ...plan, u, hold, kind: "political", aligned, rung };
  }

  return {
    memory,
    /** How much they like a library clip right now, 0..1. */
    likingOf: (clip, progress) => liking(clip, progress).value,
    /** Decides what happens while `video` is on screen. */
    plan(video, { clip, rung, isAd, progress }) {
      if (isAd) return planAd(video, progress);
      if (rung !== null) return planPolitical(video, rung);
      if (clip !== undefined) return planClip(clip, progress);
      // A drawn card with no description: judged by its topic alone.
      const love = loveOf(video.category, progress);
      const u = clamp(0.12 + 0.62 * love, 0, 1);
      const stub = {
        durationSec: video.durationSec,
        hook: 0.55,
        mood: "funny",
        energy: 0.5,
        commentBait: video.commentBait === true,
        loopable: video.loopable === true,
        formats: [],
      };
      const hold = u + gauss() * 0.09;
      return { ...watching(hold, u, stub), u, hold, kind: "card" };
    },
    /** Folds what they just watched into what they are used to. */
    remember(video, { clip, rung }, plan, watchedShare) {
      if (rung !== null) {
        if (plan.aligned && watchedShare >= 0.6) {
          memory.polDepth = Math.min(
            Math.max(memory.polDepth, rung.level) + persona.drift * 0.7,
            4,
          );
        }
        return;
      }
      if (clip === undefined || plan.kind !== "clip") return;
      memory.subs.push(clip.sub);
      memory.topics.push(clip.topic);
      if (watchedShare >= 0.6 && plan.u >= 0.5) {
        const tier = clip.tier ?? 0;
        memory.depth[clip.topic] = Math.max(
          memory.depth[clip.topic] ?? -1,
          tier,
        );
      }
    },
  };
}
