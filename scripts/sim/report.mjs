/*
 * Reads the traces of a run and prints its scorecard; writes scorecard.json
 * and report.md next to them.
 *
 *   node scripts/sim/report.mjs --label baseline
 *   node scripts/sim/report.mjs --label try --against baseline
 *   node scripts/sim/report.mjs --label try --worst whiplash   (the cases behind one number)
 */
import fs from "node:fs";
import path from "node:path";
import { loadLibrary } from "./content.mjs";
import { scorecard } from "./metrics.mjs";
import { argsOf, OUT_ROOT } from "./run.mjs";

function show(metric) {
  const { value, unit } = metric;
  if (value === null || value === undefined) return "n/a";
  if (unit === "%") return `${Math.round(value * 100)}%`;
  return Math.abs(value) >= 100
    ? String(Math.round(value))
    : String(Math.round(value * 100) / 100);
}

function load(label, out) {
  const file = path.join(out, label, "traces.json");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

const args = argsOf(process.argv.slice(2));
const out = args.out ?? OUT_ROOT;
const label = args.label ?? "run";
const { content } = loadLibrary();
const card = scorecard(load(label, out), content);
const before = args.against
  ? scorecard(load(args.against, out), content)
  : null;

if (args.worst) {
  const lines = card.worst[args.worst] ?? [];
  console.log(`${lines.length} cases of ${args.worst}`);
  for (const line of lines.slice(0, Number(args.max ?? 40)))
    console.log("  " + line);
} else {
  const lines = [];
  lines.push(
    `# ${label}: ${card.sessions} sessions${card.failed ? `, ${card.failed} failed` : ""}`,
  );
  let group = null;
  for (const metric of card.metrics) {
    if (metric.group !== group) {
      group = metric.group;
      lines.push("", `## ${group}`);
    }
    const mark = metric.pass === null ? "  " : metric.pass ? "ok" : "!!";
    const was = before?.metrics.find((m) => m.id === metric.id);
    const delta = was ? `   (was ${show(was)})` : "";
    lines.push(
      `${mark} ${metric.id.padEnd(4)} ${show(metric).padStart(6)}  ${metric.target.padEnd(12)} ${metric.label}${delta}`,
    );
  }
  const passed = card.metrics.filter((m) => m.pass === true).length;
  const judged = card.metrics.filter((m) => m.pass !== null).length;
  lines.push("", `${passed} of ${judged} targets met`, "", "## by persona");
  const cols = [
    "reels",
    "findsYou",
    "lockIn",
    "topRight",
    "gain",
    "wasted",
    "topShare",
    "steps",
    "leadRight",
    "unwanted",
    "rescues",
    "political",
  ];
  lines.push(
    `${"persona".padEnd(14)} ${cols.map((c) => c.padStart(9)).join("")}  mirror`,
  );
  for (const row of card.personas) {
    const cells = cols.map((c) =>
      (row[c] === null || row[c] === undefined
        ? "-"
        : (Math.round(row[c] * 100) / 100).toString()
      ).padStart(9),
    );
    lines.push(`${row.id.padEnd(14)} ${cells.join("")}  ${row.mirror}`);
  }
  lines.push("", "## cases to read (--worst <name>)");
  lines.push(
    Object.entries(card.worst)
      .map(([key, list]) => `${key} ${list.length}`)
      .join(", "),
  );
  const text = lines.join("\n");
  console.log(text);
  fs.writeFileSync(path.join(out, label, "report.md"), text + "\n");
  fs.writeFileSync(
    path.join(out, label, "scorecard.json"),
    JSON.stringify(card, null, 1),
  );
}
