/*
 * Prints one simulated session as something to read: every reel with what
 * is in it, how the visitor took it, and what the overlay said when.
 *
 *   node scripts/sim/transcript.mjs --label baseline --persona gamer --seed 1
 */
import fs from "node:fs";
import path from "node:path";
import { loadLibrary } from "./content.mjs";
import { argsOf, OUT_ROOT } from "./run.mjs";

const args = argsOf(process.argv.slice(2));
const out = args.out ?? OUT_ROOT;
const traces = JSON.parse(
  fs.readFileSync(path.join(out, args.label ?? "run", "traces.json"), "utf8"),
);
const trace = traces.find(
  (t) => t.persona === args.persona && t.seed === Number(args.seed ?? 1),
);
if (!trace) throw new Error("no such session");
if (trace.error) throw new Error(trace.error);
const { content } = loadLibrary();
const clock = (ms) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

console.log(
  `${trace.persona} #${trace.seed} (${trace.run}): ${trace.end.reels} reels, ${clock(trace.end.clock)}`,
);
const beatAt = new Map();
for (const [beat, b] of Object.entries(trace.beats)) {
  (beatAt.get(b.reel) ?? beatAt.set(b.reel, []).get(b.reel)).push({
    beat,
    ...b,
  });
}
let tv = null;
for (const reel of trace.reels) {
  const clip = content.get(reel.id);
  const what = clip
    ? `${clip.sub}/${clip.mood} "${clip.what}"`
    : reel.kind === "political"
      ? `POLITICAL ${reel.rung.side} step ${reel.rung.level + 1}`
      : reel.kind === "ad"
        ? "AD"
        : reel.id;
  const step = reel.tier === null ? "  " : `s${reel.tier + 1}`;
  const felt = `${reel.fastSkip ? "SKIP" : reel.ratio >= 0.9 ? "FULL" : "part"} ${(reel.watchMs / 1000).toFixed(1)}s/${Math.round(reel.dur)}s${reel.exit === "auto" ? " (auto)" : ""}${reel.taps.length ? " +" + reel.taps.join("+") : ""}`;
  const fit = clip && clip.stepFit < 0.6 ? ` [misfiled ${clip.stepFit}]` : "";
  console.log(
    `${String(reel.k).padStart(2)} ${clock(reel.clock)} ${reel.source.padEnd(8)} ${reel.topic.padEnd(8)}${step} u=${reel.u.toFixed(2)} ${felt.padEnd(26)} ${what}${fit}`,
  );
  if (reel.tv !== tv) {
    tv = reel.tv;
    console.log(`        TV: ${tv}`);
  }
  for (const b of beatAt.get(reel.k) ?? []) {
    console.log(
      `        BOARD ${clock(b.clock)} [${b.beat}] ${b.name}: ${b.value}${b.line ? " | " + b.line : ""}`,
    );
  }
}
const e = trace.end;
console.log(`END  file: ${JSON.stringify(e.hud)}`);
console.log(
  `     storyline: ${JSON.stringify(e.lead)}  side ${e.side} pushHeld ${e.pushHeld}  mirror ${e.mirror}  rescues ${e.rescues}`,
);
console.log(
  `     descent: ${e.descent.name}: ${e.descent.value}${e.descent.line ? " | " + e.descent.line : ""}`,
);
console.log(
  `     engine topics: ${e.topics.map(([t, s]) => `${t} ${s}`).join(", ")}`,
);
