/*
 * Plays simulated sessions and saves their traces.
 *
 *   node scripts/sim/run.mjs --label baseline
 *   node scripts/sim/run.mjs --label try --personas dog-lover,gamer --seeds 3 --run demo
 *
 * --label     folder name under the output folder (default "run")
 * --personas  comma-separated ids, or "habits" for one ordinary visitor
 *             scrolling in seven ways (default: the scored roster)
 * --seeds     sessions per persona (default 8)
 * --run       full (the 8 minute exhibition run, default) or demo
 * --jobs      worker processes (default 4)
 * --out       output folder (default D:/mock-algorithm-media/work/sim, or SIM_OUT)
 *
 * Then: node scripts/sim/report.mjs --label baseline
 */
import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HABITS, PERSONAS, personaById } from "./personas.mjs";

export const OUT_ROOT =
  process.env.SIM_OUT ?? "D:/mock-algorithm-media/work/sim";

export function argsOf(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const next = argv[i + 1];
    args[argv[i].slice(2)] =
      next === undefined || next.startsWith("--") ? true : argv[++i];
  }
  return args;
}

async function work(jobs) {
  const { loadApp } = await import("./runtime.mjs");
  const { loadLibrary } = await import("./content.mjs");
  const { playSession } = await import("./session.mjs");
  const { app, close } = await loadApp();
  const { json, content } = loadLibrary();
  // SIM_BLIND=1: the engine gets the library without the descriptions, as
  // on a site whose library.json has none yet. The visitors still see them.
  const served =
    process.env.SIM_BLIND === "1"
      ? { ...json, clips: json.clips.map(({ content: _c, ...clip }) => clip) }
      : json;
  const library = app.library.parseLibrary(served, "media/");
  const traces = [];
  for (const job of jobs) {
    const run = job.run === "demo" ? app.story.DEMO : app.story.EXHIBITION;
    try {
      traces.push(
        playSession({
          app,
          library,
          content,
          run,
          persona: personaById(job.persona),
          seed: job.seed,
        }),
      );
    } catch (error) {
      traces.push({
        persona: job.persona,
        seed: job.seed,
        run: job.run,
        error: String(error?.stack ?? error),
      });
    }
  }
  await close();
  return traces;
}

const isWorker = process.argv[2] === "--worker";
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isWorker) {
  process.on("message", async (jobs) => {
    const traces = await work(jobs);
    process.send(traces, () => process.exit(0));
  });
} else if (isMain) {
  const args = argsOf(process.argv.slice(2));
  const label = args.label ?? "run";
  const seeds = Number(args.seeds ?? 8);
  const runName = args.run === "demo" ? "demo" : "full";
  const ids =
    args.personas === "habits"
      ? HABITS.map((persona) => persona.id)
      : args.personas
        ? String(args.personas).split(",")
        : PERSONAS.map((persona) => persona.id);
  const jobs = [];
  for (const persona of ids) {
    personaById(persona);
    for (let seed = 1; seed <= seeds; seed++) {
      jobs.push({ persona, seed, run: runName });
    }
  }
  const workers = Math.max(1, Math.min(Number(args.jobs ?? 4), jobs.length));
  const started = Date.now();
  const shares = Array.from({ length: workers }, (_, w) =>
    jobs.filter((_, i) => i % workers === w),
  );
  const results = await Promise.all(
    shares.map(
      (share) =>
        new Promise((resolve, reject) => {
          const child = fork(fileURLToPath(import.meta.url), ["--worker"]);
          child.once("message", resolve);
          child.once("error", reject);
          child.send(share);
        }),
    ),
  );
  const traces = results
    .flat()
    .sort((a, b) => a.persona.localeCompare(b.persona) || a.seed - b.seed);
  const folder = path.join(args.out ?? OUT_ROOT, label);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "traces.json"), JSON.stringify(traces));
  const failed = traces.filter((trace) => trace.error !== undefined);
  console.log(
    `${traces.length} sessions (${failed.length} failed) in ${Math.round((Date.now() - started) / 1000)}s -> ${folder}`,
  );
  for (const trace of failed.slice(0, 3)) {
    console.log(`${trace.persona} #${trace.seed}: ${trace.error}`);
  }
}
