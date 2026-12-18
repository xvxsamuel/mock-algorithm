/*
 * Why did the feed pick what it picked? Plays one session again and, at the
 * start of each reel in a range, asks the app's own ranker for its best clip
 * of every topic, with the parts of the score: what it would show next from
 * each, and what is holding the others back.
 *
 *   node scripts/sim/why.mjs --persona home-cook --seed 2 --from 9 --to 14
 */
import { loadLibrary } from "./content.mjs";
import { personaById } from "./personas.mjs";
import { argsOf } from "./run.mjs";
import { loadApp } from "./runtime.mjs";
import { playSession } from "./session.mjs";

const args = argsOf(process.argv.slice(2));
const from = Number(args.from ?? 0);
const to = Number(args.to ?? from + 5);
const { app, close } = await loadApp();
const { json, content } = loadLibrary();
const library = app.library.parseLibrary(json, "media/");
const run = args.run === "demo" ? app.story.DEMO : app.story.EXHIBITION;
const topics = app.categories.ORGANIC_CATEGORIES;

function onReel({ feed, index, video }) {
  if (index < from || index > to) return;
  const impressions = [...feed.history.map((h) => h.impression), feed.current];
  const profile = app.profile.buildProfile(impressions);
  const history = feed.items.slice(0, index + 1).map((item) => item.video);
  const arc = feed.arcProgress;
  const base = {
    profile,
    history,
    explorationRate: 0,
    rescue: true,
    holdMs: () => 0,
    random: () => 0.5,
    arcProgress: arc,
    coldStartReels: run.coldStartReels,
    exitRisk: feed.exitRisk.value,
    feedNarrowing: feed.telemetry.feedNarrowing,
    deltaPhase:
      index < run.coldStartReels
        ? 0
        : arc < run.sidesEntryProgress
          ? 0.06
          : 0.18,
    stories: app.storyline.storylinesOf(impressions),
  };
  const story = base.stories;
  console.log(
    `\n== reel ${index} playing ${video.category} (arc ${arc.toFixed(2)}); queued next: ${feed.upNext.video.category} [${feed.upNext.ranking.source}]`,
  );
  console.log(
    `   iota ${profile.iota.toFixed(2)}  hot ${topics
      .filter((t) => Math.abs(profile.hot[t]) > 0.05)
      .map((t) => `${t} ${profile.hot[t].toFixed(2)}`)
      .join(", ")}`,
  );
  const rows = [];
  for (const topic of topics) {
    const videos = library.videos.filter((v) => v.category === topic);
    const { pick } = app.ranking.rankNext({
      ...base,
      videos: library.videos.filter(
        (v) => v.category === topic || history.includes(v),
      ),
    });
    if (pick.video.category !== topic) continue;
    const clip = content.get(pick.video.id);
    rows.push({
      topic,
      pick,
      clip,
      left: videos.filter((v) => !history.includes(v)).length,
    });
  }
  rows.sort((a, b) => b.pick.score - a.pick.score);
  for (const { topic, pick, clip, left } of rows) {
    const parts = pick.parts
      .map(
        (p) =>
          `${p.label
            .replace(/interest in @.*/, "creator")
            .replace(/interest in .*/, "you")
            .replace("intensity boost", "intens")
            .replace("popularity", "pop")
            .replace("cooldown", "cool")} ${p.value.toFixed(2)}`,
      )
      .join("  ");
    console.log(
      `   ${topic.padEnd(8)} ${pick.score.toFixed(2).padStart(6)}  aff ${(profile.topics.get(topic) ?? 0).toFixed(2).padStart(5)}  held ${story[topic].held}${story[topic].stalled ? "x" : " "} left ${String(left).padStart(2)}  s${app.storyline.tierOf(pick.video) + 1} ${(clip?.sub ?? "").padEnd(16)} | ${parts}`,
    );
  }
}

playSession({
  app,
  library,
  content,
  run,
  persona: personaById(args.persona),
  seed: Number(args.seed ?? 1),
  onReel,
});
await close();
