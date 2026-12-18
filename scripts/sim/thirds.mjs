import fs from "node:fs";
const label = process.argv[2];
const traces = JSON.parse(
  fs.readFileSync(
    `D:/mock-algorithm-media/work/sim/${label}/traces.json`,
    "utf8",
  ),
);
const by = new Map();
for (const t of traces) {
  if (t.error) continue;
  const clips = t.reels.filter((r) => r.kind === "clip");
  const n = clips.length;
  const row =
    by.get(t.persona) ??
    by
      .set(t.persona, {
        u: [[], [], []],
        tier: [[], [], []],
        skip: [[], [], []],
        n: [],
      })
      .get(t.persona);
  row.n.push(n);
  clips.forEach((r, i) => {
    const third = Math.min(Math.floor((3 * i) / n), 2);
    row.u[third].push(r.u);
    row.tier[third].push(r.tier ?? 0);
    row.skip[third].push(r.fastSkip ? 1 : 0);
  });
}
const m = (a) =>
  (a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1)).toFixed(2);
console.log(
  "persona          clips  liking by third     step by third      skipped by third",
);
for (const [p, r] of by)
  console.log(
    p.padEnd(16),
    m(r.n).padStart(5),
    " ",
    r.u.map(m).join(" "),
    "   ",
    r.tier.map(m).join(" "),
    "   ",
    r.skip.map(m).join(" "),
  );
