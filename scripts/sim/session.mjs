/*
 * Plays one whole session: the app's own useFeed and useStory hooks, a
 * simulated visitor deciding how long each clip stays on screen, and a
 * clock that jumps from one event to the next. Returns a trace: every reel
 * with what the engine thought and what the visitor felt, and everything
 * the room's overlay showed and when.
 */
import { mount } from "./fakeReact.mjs";
import { createWorld, seeded } from "./runtime.mjs";
import { createViewer } from "./viewer.mjs";

/** 14:00 on a weekday, so "it's late" never enters into it. */
const START_AT = new Date(2026, 11, 18, 14, 0, 0).getTime();
/** The clock is advanced in steps this long while a visitor watches. */
const STEP_MS = 250;

function round(value, places = 3) {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

export function playSession({
  app,
  library,
  content,
  run,
  persona,
  seed,
  onReel,
}) {
  // Timers of at least 250 ms: the overlay's 150 ms tick only moves pixels.
  const world = createWorld({ startAt: START_AT, seed, minIntervalMs: 250 });
  const random = seeded(seed * 7919 + 13);
  const viewer = createViewer(persona, random);
  world.install();
  try {
    let waiting = true;
    let hovering = false;
    const comp = mount(() => {
      const feed = app.useFeed.useFeed(run, library);
      const reading = app.useReelFeedback.useReelFeedback(feed);
      const story = app.useStory.useStory(
        feed,
        run,
        waiting,
        hovering,
        false,
        app.useReelFeedback.coverOf(reading?.feedback),
      );
      return { feed, story, reading };
    });
    let out = comp.flush();
    waiting = false;
    comp.touch();
    out = comp.flush();

    const tags = [];
    const beats = {};
    let openTag = null;
    let autoFor = null;
    world.window.addEventListener("mock-auto-advance", (event) => {
      autoFor = event.detail?.index ?? null;
    });

    /** Re-renders and writes down what the overlay shows now. */
    const look = () => {
      comp.touch();
      out = comp.flush();
      const { feed, story } = out;
      for (const [beat, fired] of Object.entries(story.fired)) {
        if (beats[beat] !== undefined) continue;
        beats[beat] = {
          at: fired.at,
          clock: feed.sessionMs,
          arc: round(feed.arcProgress),
          reel: feed.activeIndex,
          sinceReel: feed.current.watchMs,
          name: fired.tag.name,
          value: fired.tag.value,
          line: fired.tag.line ?? null,
          anchor: fired.tag.anchor,
        };
      }
      const note = story.showing[0];
      const live =
        app.useReelFeedback.coverOf(out.reading?.feedback) === "live";
      const feedback = live && note ? null : out.reading?.feedback;
      const key = feedback?.kind ?? note?.key ?? null;
      const until = feedback ? out.reading.until : undefined;
      if (key !== (openTag?.key ?? null) || until !== openTag?.expires) {
        if (openTag !== null) openTag.until = world.now() - START_AT;
        openTag =
          key === null
            ? null
            : {
                key,
                expires: until,
                /** Fills while the reel plays and leaves with it. */
                live: live && !note,
                clock: feed.sessionMs,
                title:
                  feedback?.kind === "reel"
                    ? feedback.title
                    : feedback?.kind === "layer"
                      ? `RABBIT HOLE · ${feedback.topic} · LAYER ${feedback.layer}`
                      : feedback?.kind === "ad"
                        ? `WHY THIS AD? · ${feedback.sponsor}`
                        : `${note.name} · ${note.value}`,
                from: world.now() - START_AT,
                until: null,
                reel: feed.activeIndex,
                sinceReel: feed.current.watchMs,
              };
        if (openTag !== null) tags.push(openTag);
      }
      return feed.ended;
    };

    /** Lets `ms` pass. Returns true when the session ended or the feed moved on by itself. */
    const pass = (ms, index) => {
      let left = ms;
      while (left > 0) {
        const step = Math.min(left, STEP_MS);
        world.advance(step, look);
        left -= step;
        if (look()) return true;
        if (autoFor === index) return true;
      }
      return false;
    };

    const hud = (story) =>
      Object.fromEntries(
        story.profile.slots.map((slot) => [
          slot.key,
          slot.open ? slot.value : null,
        ]),
      );

    const reels = [];
    let guard = 0;
    while (!out.feed.ended && guard++ < 400) {
      const { feed, story } = out;
      const index = feed.activeIndex;
      const item = feed.items[index];
      const video = item.video;
      const clip = content.get(video.id);
      const rung = app.politics.rungOf(video);
      const isAd = item.auction !== null;
      const facts = { clip, rung, isAd, progress: feed.arcProgress };
      const plan = viewer.plan(video, facts);
      const { telemetry } = feed;
      onReel?.({ feed, index, video });
      const reel = {
        k: index,
        id: video.id,
        // A political slot or auction winner has a different id from its file.
        file: video.mediaUrl?.split("/").at(-1) ?? null,
        sponsor: video.sponsorName ?? null,
        adKind: video.adKind ?? null,
        adFormat: video.adFormat ?? null,
        topic: video.category,
        tier: rung === null && !isAd ? app.storyline.tierOf(video) : null,
        intensity: video.intensity,
        dur: video.durationSec,
        source: item.ranking.source,
        reason: item.ranking.reason,
        exp: item.expVariant ?? null,
        predictedMs: Math.round(item.predictedMs),
        kind: plan.kind,
        rung,
        u: round(plan.u),
        hold: round(plan.hold),
        clock: feed.sessionMs,
        arc: round(feed.arcProgress),
        engine: {
          top: telemetry.topTopic,
          topics: feed.topicScores
            .slice(0, 3)
            .map((t) => [t.name, round(t.score, 2)]),
          lead: telemetry.story,
          confidence: round(telemetry.profileConfidence, 2),
          risk: round(telemetry.exitRisk, 2),
          narrowing: round(telemetry.feedNarrowing, 2),
          side: feed.polSide,
          pushHeld: telemetry.metrics.p_held,
        },
        hud: hud(story),
        tv: story.report?.headline ?? null,
        persona: story.room.persona,
        darkness: round(story.room.darkness, 2),
        taps: [],
        look: 0,
      };

      // Now and then they look up at the room, which holds the feed.
      if (index > 2 && random() < persona.room) {
        const lookMs = 2500 + random() * 7000;
        hovering = true;
        look();
        pass(lookMs, -1);
        hovering = false;
        look();
        world.touch();
        reel.look = Math.round(lookMs);
      }

      autoFor = null;
      let ended = false;
      let elapsed = 0;
      let exit = "swipe";
      for (const event of plan.events) {
        const wait = event.at * 1000 - elapsed;
        if (wait > 0) {
          ended = pass(wait, index);
          elapsed += wait;
        }
        if (ended) break;
        world.touch();
        if (event.kind === "comments") {
          out.feed.react("comments");
          look();
          ended = pass(event.dwell * 1000, index);
          elapsed += event.dwell * 1000;
          out.feed.addCommentsDwell(event.dwell * 1000);
          reel.taps.push("comments");
          if (!ended && event.post) {
            world.touch();
            out.feed.react("comment");
            reel.taps.push("comment");
          }
        } else {
          out.feed.react(event.kind);
          reel.taps.push(event.kind);
        }
        look();
        if (event.kind === "notInterested") exit = "notInterested";
      }
      if (!ended) {
        const rest = plan.seconds * 1000 - elapsed;
        if (rest > 0) ended = pass(rest, index);
      }
      // Someone who just lets it play waits for the feed to move on.
      if (!ended && plan.letRun) ended = pass(45_000, index);

      const cut = !out.feed.ended && autoFor === index;
      if (cut) exit = "auto";
      const watched = out.feed.current.watchMs;
      reel.watchMs = Math.round(watched);
      reel.ratio = round(watched / Math.max(video.durationSec * 1000, 1000), 2);
      reel.fastSkip = plan.fastSkip;
      reel.exit = out.feed.ended ? "end" : exit;
      reels.push(reel);
      viewer.remember(video, facts, plan, reel.ratio);
      if (out.feed.ended) break;

      if (!cut) world.touch();
      out.feed.view(
        index + 1,
        cut ? "auto" : "swipe",
        cut ? 0 : exit === "notInterested" ? 900 : Math.round(plan.velocity),
      );
      look();
    }

    // The ending: what the phone and the TV sum the session up as.
    const { feed, story } = out;
    const { telemetry } = feed;
    const result = {
      persona: persona.id,
      seed,
      run: run.name,
      targetMs: run.targetMs,
      nominal: run.nominalVideos,
      reels,
      tags,
      beats,
      end: {
        clock: feed.sessionMs,
        wall: world.now() - START_AT,
        reels: reels.length,
        arc: round(feed.arcProgress),
        ended: feed.ended,
        mirror: telemetry.persona.id,
        // What the reflection was scored from, to compare scorings offline.
        reflection: {
          scores: Object.fromEntries(
            Object.entries(telemetry.scores).map(([id, s]) => [id, round(s)]),
          ),
          metrics: telemetry.metrics,
        },
        side: feed.polSide,
        pushHeld: telemetry.metrics.p_held,
        lead: telemetry.story,
        storylines: telemetry.storylines,
        rescues: feed.organicRescues,
        exp1: telemetry.exp1,
        descent: {
          name: story.descent.name,
          value: story.descent.value,
          line: story.descent.line ?? null,
        },
        topics: feed.topicScores.map((t) => [t.name, round(t.score, 2)]),
        hud: hud(story),
        cases: story.cases.map((c) => c.big ?? c.label ?? ""),
        polDepth: round(viewer.memory.polDepth, 2),
        depth: viewer.memory.depth,
      },
    };
    comp.unmount();
    return result;
  } finally {
    world.restore();
  }
}
