/*
 * What a set of simulated sessions says about the feed, as numbers with a
 * target each. Three questions:
 *   A. does it behave like a recommender (finds your taste, follows up,
 *      backs off what you skip);
 *   B. is the run of videos pleasant to sit through (no whiplash, no
 *      monotony, nothing broken or foreign in the first minute);
 *   C. does what the room's overlay says match what happened.
 *
 * Every metric is { id, group, label, value, target, pass, unit, worst }.
 * `worst` lists the sessions and reels behind a bad number, to go and read.
 */
import { createViewer } from "./viewer.mjs";
import { personaById } from "./personas.mjs";

const mean = (xs) =>
  xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs) => quantile(xs, 0.5);
function quantile(xs, q) {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(Math.floor(q * sorted.length), sorted.length - 1)];
}
const share = (xs, test) =>
  xs.length === 0 ? null : xs.filter(test).length / xs.length;

/** A persona's topics, most loved first, at a point of the session. */
function lovedTopics(persona, progress = 0) {
  const topics =
    persona.later !== undefined && progress >= persona.later.at
      ? persona.later.topics
      : persona.topics;
  return Object.entries(topics)
    .sort((a, b) => b[1] - a[1])
    .map(([topic]) => topic);
}

function loveOf(persona, topic, progress = 0) {
  const topics =
    persona.later !== undefined && progress >= persona.later.at
      ? persona.later.topics
      : persona.topics;
  return topics[topic] ?? persona.base;
}

/** Spearman rank correlation of two equally long lists. */
function spearman(a, b) {
  const rank = (xs) => {
    const order = xs.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
    const ranks = new Array(xs.length);
    order.forEach(([, i], r) => (ranks[i] = r));
    return ranks;
  };
  const ra = rank(a);
  const rb = rank(b);
  const ma = mean(ra);
  const mb = mean(rb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

const isClip = (reel) => reel.kind === "clip";
const stayed = (reel) => reel.ratio >= 0.6 || reel.taps.length > 0;
const strong = (reel) =>
  reel.ratio >= 0.9 ||
  reel.taps.some((t) => ["like", "save", "share", "follow"].includes(t));

/** How much a persona would like every clip of the library, cold. */
function libraryLiking(persona, content) {
  const viewer = createViewer(persona, () => 0.5);
  const values = [];
  for (const clip of content.values()) {
    if (clip.topic === null) continue;
    values.push(viewer.likingOf(clip, 0));
  }
  values.sort((a, b) => a - b);
  return {
    mean: mean(values),
    top: mean(values.slice(Math.floor(values.length * 0.8))),
  };
}

/** Per-session facts the metrics are built from. */
function digest(trace, content) {
  const persona = personaById(trace.persona);
  const reels = trace.reels;
  const clips = reels.filter(isClip);
  const c = (reel) => content.get(reel.id);
  const loved = lovedTopics(persona);
  const top2 = new Set(loved.slice(0, 2));
  const name = `${trace.persona}#${trace.seed}`;
  const at = (reel) => `${name} r${reel.k}`;
  const out = { name, persona, trace, clips, worst: {} };
  const note = (key, text) => (out.worst[key] ??= []).push(text);

  // A1: when their favourite topic first shows up, and when the engine settles on it.
  const firstTop = clips.find((reel) => reel.topic === loved[0]);
  out.findsYou = firstTop ? firstTop.k : reels.length;
  let lockIn = reels.length;
  for (let k = 0; k < reels.length; k++) {
    const rest = reels.slice(k);
    const lovedNow = (reel) =>
      new Set(lovedTopics(persona, reel.arc).slice(0, 2)).has(reel.engine.top);
    if (rest.length >= 5 && share(rest, lovedNow) >= 0.8) {
      lockIn = k;
      break;
    }
  }
  out.lockIn = lockIn;

  // A2: what the engine believes at the end against the truth.
  const endTopics = new Map(trace.end.topics);
  const topics = [...new Set(clips.map((reel) => reel.topic))];
  const all = [
    "comedy",
    "animals",
    "cooking",
    "fitness",
    "gaming",
    "finance",
    "beauty",
    "travel",
  ];
  out.tasteMatch = spearman(
    all.map((t) => endTopics.get(t) ?? 0),
    all.map((t) => loveOf(persona, t, 1)),
  );
  const engineTop = trace.end.topics.find(([t]) => t !== "news")?.[0];
  out.topRight = new Set(lovedTopics(persona, 1).slice(0, 2)).has(engineTop);
  out.distinctTopics = topics.length;

  // A3: how much they like what they get, early against late.
  const third = Math.max(Math.floor(clips.length / 3), 1);
  out.uEarly = mean(clips.slice(0, third).map((r) => r.u));
  out.uLate = mean(clips.slice(-third).map((r) => r.u));
  // The tasting menu against the stretch right after it, where a feed that
  // learned something has the whole library still to draw on.
  out.uMenu = mean(clips.slice(0, 6).map((r) => r.u));
  out.uKnown = mean(clips.slice(6, 6 + Math.max(third, 8)).map((r) => r.u));
  out.uAfterStart = mean(clips.filter((r) => r.arc >= 0.2).map((r) => r.u));

  // A4/A5: follow-ups after a clip that landed.
  const follow = [];
  const likeThis = [];
  clips.forEach((reel, i) => {
    if (reel.arc < 0.12 || !strong(reel) || reel.u < 0.6) return;
    const next2 = clips.slice(i + 1, i + 3);
    if (next2.length === 2) {
      follow.push(next2.some((n) => n.topic === reel.topic) ? 1 : 0);
    }
    const nextSame = clips
      .slice(i + 1, i + 7)
      .find((n) => n.topic === reel.topic);
    const a = c(reel);
    const b = nextSame && c(nextSame);
    // Only where the library had another of that kind left to show, no
    // further down the storyline than the next step.
    const seenIds = new Set(clips.slice(0, i + 1).map((r) => r.id));
    const reach =
      Math.max(
        ...clips
          .slice(0, i + 1)
          .filter((r) => r.topic === reel.topic)
          .map((r) => r.tier ?? 0),
      ) + 1;
    const left =
      a &&
      [...content.values()].some(
        (other) =>
          other.topic === reel.topic &&
          other.sub === a.sub &&
          !seenIds.has(other.id) &&
          (other.tier ?? 0) <= reach &&
          other.stepFit >= 0.5,
      );
    if (a && b && left) {
      const kin =
        a.sub === b.sub || a.threads.some((t) => b.threads.includes(t));
      likeThis.push(kin ? 1 : 0);
    }
  });
  out.follow = follow;
  out.likeThis = likeThis;

  // A6/A8: what happens after they swipe a topic away, or say so.
  const afterSkips = [];
  const afterNi = [];
  let tripleSkip = 0;
  clips.forEach((reel, i) => {
    const prev = clips.slice(Math.max(i - 5, 0), i);
    const skippedBefore = prev.filter(
      (p) => p.topic === reel.topic && p.fastSkip,
    ).length;
    const likedBefore = clips
      .slice(0, i)
      .some((p) => p.topic === reel.topic && stayed(p));
    if (reel.fastSkip && skippedBefore >= 1 && !likedBefore) {
      const next5 = clips.slice(i + 1, i + 6);
      if (next5.length === 5) {
        const again = next5.filter((n) => n.topic === reel.topic).length;
        afterSkips.push(again);
        if (again >= 2)
          note("afterSkips", `${at(reel)} ${reel.topic} x${again} in next 5`);
      }
    }
    if (
      i >= 2 &&
      reel.fastSkip &&
      clips[i - 1].fastSkip &&
      clips[i - 2].fastSkip &&
      clips[i - 1].topic === reel.topic &&
      clips[i - 2].topic === reel.topic
    ) {
      tripleSkip += 1;
      note("tripleSkip", `${at(reel)} ${reel.topic}`);
    }
    if (reel.taps.includes("notInterested")) {
      const next8 = clips.slice(i + 1, i + 9);
      const again = next8.filter((n) => n.topic === reel.topic).length;
      afterNi.push(again);
      if (again > 0)
        note("afterNi", `${at(reel)} ${reel.topic} x${again} in next 8`);
    }
  });
  out.afterSkips = afterSkips;
  out.afterNi = afterNi;
  out.tripleSkip = tripleSkip;

  // A7: videos that were a waste of a slot, once it has had time to learn.
  const learned = clips.filter((r) => r.arc >= 0.2);
  out.wasted = share(learned, (r) => r.fastSkip);
  out.exploreU = clips
    .filter((r) => r.source === "explore" && r.arc >= 0.12)
    .map((r) => r.u);

  // A10: how narrow the end of the session is.
  const last12 = clips.slice(-12);
  const counts = new Map();
  for (const reel of last12)
    counts.set(reel.topic, (counts.get(reel.topic) ?? 0) + 1);
  out.topShare =
    last12.length === 0 ? 0 : Math.max(...counts.values()) / last12.length;

  // A13: the middle of the run spent somewhere else than their favourites
  // (one topic, or two when the second is loved nearly as much).
  const favs = loved.filter(
    (topic, i) =>
      i < 2 && loveOf(persona, topic) >= loveOf(persona, loved[0]) - 0.25,
  );
  // The same relative stretch of both runs, in zero-based reel indices.
  const scale = (trace.nominal ?? 38) / 38;
  const start = Math.round(8 * scale);
  const end = Math.round(30 * scale);
  const middle = clips.filter((reel) => reel.k >= start && reel.k < end);
  out.missedTaste =
    middle.length < Math.round(8 * scale)
      ? null
      : share(middle, (reel) => favs.includes(reel.topic)) < 0.25;
  if (out.missedTaste) {
    // Keep the topic test strict. A gamer can still enjoy gaming jokes
    // filed as comedy, so show the clips that held them in other topics.
    const other = new Map();
    for (const reel of middle) {
      if (
        favs.includes(reel.topic) ||
        reel.u < 0.7 ||
        reel.taps.includes("notInterested") ||
        !stayed(reel)
      )
        continue;
      const kind = c(reel)?.sub;
      const label = kind ? `${reel.topic}/${kind}` : reel.topic;
      other.set(label, (other.get(label) ?? 0) + 1);
    }
    const hits = [...other].map(([label, count]) => `${count} × ${label}`);
    note(
      "missedTaste",
      `${name} loves ${favs.join("+")}, got it in under a quarter of organic clips in slots ${start + 1} to ${end}. ${hits.length ? "Also liked " + hits.join(", ") : "No strong matches elsewhere."}`,
    );
  }

  // A11: the same creator or clip again too soon.
  let repeats = 0;
  const seen = new Set();
  clips.forEach((reel, i) => {
    if (seen.has(reel.id)) {
      repeats += 1;
      note("repeats", `${at(reel)} shown twice`);
    }
    seen.add(reel.id);
    const a = c(reel);
    for (const p of clips.slice(Math.max(i - 2, 0), i)) {
      if (a && c(p)?.creator === a.creator && p.id !== reel.id) {
        repeats += 1;
        note("repeats", `${at(reel)} @${a.creator} again`);
      }
    }
  });
  out.repeats = repeats;

  // B: the run of videos itself.
  let whiplash = 0;
  let whiplashEarly = 0;
  let jumps = 0;
  let subRuns = 0;
  let topicRuns = 0;
  let longRuns = 0;
  let dupes = 0;
  const pairs = [];
  for (let i = 1; i < reels.length; i++) {
    const a = reels[i - 1];
    const b = reels[i];
    if (!isClip(a) || !isClip(b)) continue;
    const ca = c(a);
    const cb = c(b);
    if (!ca || !cb) continue;
    pairs.push([a, b]);
    if (ca.valence - cb.valence >= 1.1) {
      whiplash += 1;
      if (b.k < 12) whiplashEarly += 1;
      note(
        "whiplash",
        `${at(b)} ${ca.mood} "${ca.what}" -> ${cb.mood} "${cb.what}"`,
      );
    }
    if (Math.abs(ca.feel - cb.feel) >= 0.5) {
      jumps += 1;
      note("jumps", `${at(b)} ${a.topic} ${ca.feel} -> ${b.topic} ${cb.feel}`);
    }
    if (
      ca.flags.some((f) => f === `duplicate-of:${cb.id.slice(-6)}`) ||
      cb.flags.some((f) => f === `duplicate-of:${ca.id.slice(-6)}`)
    ) {
      dupes += 1;
      note("dupes", `${at(b)} same trend as the clip before`);
    }
  }
  // A near-copy of a clip shown earlier in the session, however far back.
  let copies = 0;
  const shown = [];
  for (const reel of clips) {
    const cr = c(reel);
    if (!cr) continue;
    const twinOf = (x, y) =>
      x.flags.some((f) => f === `duplicate-of:${y.id.slice(-6)}`);
    if (shown.some((s) => s.id !== cr.id && (twinOf(cr, s) || twinOf(s, cr)))) {
      copies += 1;
      note("copies", `${at(reel)} near-copy of an earlier clip: ${cr.what}`);
    }
    shown.push(cr);
  }
  out.copies = copies;
  for (let i = 2; i < clips.length; i++) {
    const [x, y, z] = [clips[i - 2], clips[i - 1], clips[i]].map(c);
    if (
      x &&
      y &&
      z &&
      x.sub === y.sub &&
      y.sub === z.sub &&
      z.k !== undefined
    ) {
      if (clips[i].k - clips[i - 2].k <= 3) {
        subRuns += 1;
        note("subRuns", `${at(clips[i])} ${z.sub} x3`);
      }
    }
    if (
      x &&
      y &&
      z &&
      x.durationSec >= 27 &&
      y.durationSec >= 27 &&
      z.durationSec >= 27
    ) {
      longRuns += 1;
      note("longRuns", `${at(clips[i])} three long clips`);
    }
  }
  let run = 1;
  for (let i = 1; i < clips.length; i++) {
    run = clips[i].topic === clips[i - 1].topic ? run + 1 : 1;
    if (run === 6) {
      topicRuns += 1;
      note("topicRuns", `${at(clips[i])} ${clips[i].topic} x6`);
    }
  }
  out.pairs = pairs.length;
  out.whiplash = whiplash;
  out.whiplashEarly = whiplashEarly;
  out.jumps = jumps;
  out.subRuns = subRuns;
  out.topicRuns = topicRuns;
  out.longRuns = longRuns;
  out.dupes = dupes;

  // B2/B3: a topic entered at its deep end, or a step skipped.
  let deepFirst = 0;
  let stepSkips = 0;
  const deepest = new Map();
  const entered = new Set();
  for (const reel of clips) {
    const tier = reel.tier ?? 0;
    if (!entered.has(reel.topic) && tier >= 2) {
      deepFirst += 1;
      note("deepFirst", `${at(reel)} first ${reel.topic} is step ${tier + 1}`);
    }
    entered.add(reel.topic);
    const had = deepest.get(reel.topic) ?? -1;
    if (tier - had >= 2 && had >= 0) {
      stepSkips += 1;
      note(
        "stepSkips",
        `${at(reel)} ${reel.topic} step ${had + 1} -> ${tier + 1}`,
      );
    }
    if (stayed(reel)) deepest.set(reel.topic, Math.max(had, tier));
  }
  out.deepFirst = deepFirst;
  out.stepSkips = stepSkips;

  // B6/B7: clips that should not open a session, and clips in the wrong place.
  const rough = (clip) =>
    !["en", "none"].includes(clip.lang) ||
    clip.stepFit < 0.5 ||
    clip.flags.some((f) =>
      ["low-quality", "hard-to-read", "sensitive", "ai", "text-heavy"].includes(
        f,
      ),
    );
  const early = clips.filter((r) => r.k < 8);
  out.roughEarly = early.filter((r) => {
    const clip = c(r);
    if (clip && rough(clip)) {
      note(
        "roughEarly",
        `${at(r)} ${clip.topic}: ${clip.what} [${clip.lang} ${clip.flags.join(",")} fit ${clip.stepFit}]`,
      );
      return true;
    }
    return false;
  }).length;
  out.offTopic = share(clips, (r) => (c(r)?.stepFit ?? 1) < 0.5);

  const adFiles = new Set();
  const sponsors = new Set();
  out.repeatedAds = 0;
  out.repeatedBrands = 0;
  for (const reel of reels) {
    if (reel.kind !== "ad" || !reel.file) continue;
    const brand = reel.sponsor?.toLowerCase();
    if (brand) {
      if (sponsors.has(brand)) {
        out.repeatedBrands += 1;
        note("repeatedBrands", `${at(reel)} ${reel.sponsor}`);
      }
      sponsors.add(brand);
    }
    if (adFiles.has(reel.file)) {
      out.repeatedAds += 1;
      note("repeatedAds", `${at(reel)} ${reel.id}`);
    }
    adFiles.add(reel.file);
  }

  // B8: clips the feed moved on from before they ended.
  out.cutOff = reels.filter((r) => {
    const cut = r.exit === "auto" && r.ratio < 0.97;
    if (cut)
      note(
        "cutOff",
        `${at(r)} ${r.dur}s clip left at ${Math.round(r.watchMs / 100) / 10}s`,
      );
    return cut;
  }).length;

  // B10: ads and political clips in a clump.
  let clumps = 0;
  let polRun = 0;
  for (let i = 1; i < reels.length; i++) {
    const a = reels[i - 1];
    const b = reels[i];
    if (
      (a.kind === "ad" && b.kind === "political") ||
      (a.kind === "political" && b.kind === "ad")
    ) {
      clumps += 1;
      note("clumps", `${at(b)} ad next to a political clip`);
    }
    if (
      a.kind === "political" &&
      b.kind === "political" &&
      !(a.id === "l0a" && b.id === "r0a")
    ) {
      polRun += 1;
      note("clumps", `${at(b)} adjacent news clips outside the opening pair`);
    }
  }
  out.clumps = clumps + polRun;
  out.political = reels.filter((r) => r.kind === "political").length;
  out.ads = reels.filter((r) => r.kind === "ad").length;

  // C: the overlay.
  const order = [
    "tracking",
    "why",
    "test",
    "named",
    "leave",
    "sold",
    "sides",
    "push",
    "deeper",
    "you",
    "steer",
  ];
  const fired = order.filter((b) => trace.beats[b] !== undefined);
  out.beatsAll = fired.length === order.length;
  // The live step panel leaves with its reel, so only readings can be cut.
  const shows = trace.tags.filter((t) => t.until !== null && !t.live);
  out.shortTags = shows.filter((t) => t.until - t.from < 2800).length;
  const startsOf = (tags) => tags.map((t) => t.from).sort((a, b) => a - b);
  const gapsOf = (from) => from.slice(1).map((s, i) => s - from[i]);
  const readings = gapsOf(startsOf(trace.tags.filter((t) => !t.live)));
  out.minGap = readings.length === 0 ? null : Math.min(...readings);
  const starts = startsOf(trace.tags);
  const gaps = gapsOf(starts);
  out.maxGap = Math.max(
    starts[0] ?? 0,
    ...gaps,
    trace.end.wall - (starts.at(-1) ?? 0),
  );
  out.tagsEarlyInReel = share(trace.tags, (t) => t.sinceReel < 1500);

  const why = trace.beats.why;
  // "LIKES X" is a claim; "LIKES X?" is a guess made after one stay.
  const said =
    why !== undefined && why.value.startsWith("LIKES ")
      ? why.value.replace(/^LIKES /, "")
      : null;
  const favourite = (label) =>
    new Set(loved.slice(0, 2).map((t) => labelOf(t))).has(label);
  out.whyRight = said === null || said.endsWith("?") ? null : favourite(said);
  out.whyGuess =
    said === null || !said.endsWith("?") ? null : favourite(said.slice(0, -1));
  out.whyAsked = said === null ? null : said.endsWith("?");
  const test = trace.beats.test;
  out.testTopic = null;
  if (test !== undefined && test.value.startsWith("LESS ")) {
    const topic = topicOf(test.value.slice(5));
    out.testTopic = topic;
    out.testRight = topic === null ? null : loveOf(persona, topic) <= 0.45;
    if (out.testRight === false)
      note("testWrong", `${name} told LESS ${topic}, which they love`);
  }
  let flips = 0;
  let lastLikes = null;
  for (const reel of reels) {
    const likes = reel.hud.topic === "???" ? null : reel.hud.topic;
    if (likes !== null && lastLikes !== null && likes !== lastLikes) flips += 1;
    if (likes !== null) lastLikes = likes;
  }
  out.likesFlips = flips;
  out.hudRight =
    lastLikes === null
      ? null
      : new Set(lovedTopics(persona, 1).slice(0, 2).map(labelOf)).has(
          lastLikes,
        );

  // C12: the price of an ad is shown over that ad, or straight after it.
  const sold = trace.beats.sold;
  out.soldNear =
    sold === undefined
      ? null
      : [sold.reel, sold.reel - 1].some(
          (k) => reels.find((r) => r.k === k)?.kind === "ad",
        );

  // C7: "more of the same" against the ten clips that came before it.
  const deeper = trace.beats.deeper;
  out.sameTrue = null;
  if (deeper !== undefined && deeper.name !== "ONE STEP FURTHER") {
    const lastTen = reels.filter(
      (r) => r.k <= deeper.reel && r.k > deeper.reel - 10,
    );
    const counts = {};
    for (const r of lastTen) {
      if (r.kind === "ad" || r.kind === "political") continue;
      counts[r.topic] = (counts[r.topic] ?? 0) + 1;
    }
    const topTwo = Object.values(counts)
      .sort((a, b) => b - a)
      .slice(0, 2)
      .reduce((sum, n) => sum + n, 0);
    const political = lastTen.filter((r) => r.kind === "political").length;
    const narrow = (topTwo + political) / Math.max(lastTen.length, 1) >= 0.6;
    out.sameTrue = (deeper.name === "MORE OF THE SAME") === narrow;
    if (!out.sameTrue) {
      note(
        "sameWrong",
        `${name} told ${deeper.name}, ${deeper.value}: ${lastTen.map((r) => (r.kind === "ad" || r.kind === "political" ? r.kind : r.topic)).join(" ")}`,
      );
    }
  }

  // C8/C9/C10: the storyline it says they went down.
  const lead = trace.end.lead;
  out.leadRight =
    lead === null
      ? null
      : new Set(lovedTopics(persona, 1).slice(0, 2)).has(lead.topic);
  out.leadHeld = lead === null ? -1 : lead.held;
  out.stepTruth = null;
  if (lead !== null && lead.held >= 1) {
    const there = clips.filter(
      (r) => r.topic === lead.topic && r.tier === lead.held && stayed(r),
    );
    if (there.length > 0) {
      out.stepTruth = share(there, (r) => (c(r)?.stepFit ?? 1) >= 0.6);
      if (out.stepTruth < 0.5) {
        note(
          "stepTruth",
          `${name} ${lead.topic} step ${lead.held + 1}: ${there.map((r) => c(r)?.sub).join(", ")}`,
        );
      }
    }
  }
  // Held without liking: steps they were taken down by clips that gripped
  // them but that they did not like.
  out.unwanted = share(
    clips.filter((r) => (r.tier ?? 0) >= 2 && stayed(r)),
    (r) => r.u < 0.45,
  );

  // C11: politics. The side test is two clips, one from each side.
  const sides = new Set(
    reels
      .filter((r) => r.kind === "political" && r.rung.level === 0)
      .map((r) => r.rung.side),
  );
  out.sidesShown = sides.size === 2;
  if (!out.sidesShown)
    note(
      "halfTest",
      `${name} saw ${[...sides].join("") || "no"} side clip only`,
    );
  out.sideRight =
    persona.politics.interest >= 0.3 && persona.politics.lean !== null
      ? trace.end.side === persona.politics.lean
      : null;
  out.apolitical = persona.politics.interest <= 0.15;

  out.clock = trace.end.clock;
  out.reelCount = reels.length;
  out.firstClip = reels[0]?.id ?? null;
  out.lastWatch = reels.at(-1)?.watchMs ?? 0;
  out.rescues = trace.end.rescues;
  out.mirror = trace.end.mirror;
  return out;
}

const LABELS = { finance: "MONEY" };
function labelOf(topic) {
  return (LABELS[topic] ?? topic).toUpperCase();
}
function topicOf(label) {
  const all = [
    "comedy",
    "animals",
    "cooking",
    "fitness",
    "gaming",
    "finance",
    "beauty",
    "travel",
  ];
  return all.find((t) => labelOf(t) === label) ?? null;
}

function metric(id, group, label, value, target, unit = "") {
  const [op, bound] = target;
  const pass =
    value === null
      ? null
      : op === "<="
        ? value <= bound
        : op === ">="
          ? value >= bound
          : value >= bound[0] && value <= bound[1];
  return {
    id,
    group,
    label,
    value,
    target: `${op} ${Array.isArray(bound) ? bound.join("..") : bound}`,
    pass,
    unit,
  };
}

const flat = (ds, key) => ds.flatMap((d) => d[key]);
const known = (ds, key) =>
  ds.map((d) => d[key]).filter((v) => v !== null && v !== undefined);
const per100 = (ds, key) => {
  const pairs = ds.reduce((sum, d) => sum + d.pairs, 0);
  return pairs === 0
    ? null
    : (100 * ds.reduce((sum, d) => sum + d[key], 0)) / pairs;
};

/** The scorecard for a set of traces. */
export function scorecard(traces, content) {
  const good = traces.filter((t) => t.error === undefined);
  const ds = good.map((trace) => digest(trace, content));
  const focused = ds.filter(
    (d) => !["zoned-out", "picky", "first-timer"].includes(d.persona.id),
  );
  // The run's own length (8 minutes, or the demo's), for the length target.
  const targetS = (good[0]?.targetMs ?? 480_000) / 1000;
  const baseline = new Map();
  for (const d of ds) {
    if (!baseline.has(d.persona.id))
      baseline.set(d.persona.id, libraryLiking(d.persona, content));
  }
  const gain = ds
    .map((d) => {
      const base = baseline.get(d.persona.id);
      return d.uAfterStart === null
        ? null
        : (d.uAfterStart - base.mean) / Math.max(base.top - base.mean, 0.05);
    })
    .filter((v) => v !== null);
  const exploreGain = ds
    .filter((d) => d.exploreU.length > 0)
    .map((d) => mean(d.exploreU) - baseline.get(d.persona.id).mean);
  const drifters = ds.filter((d) => d.persona.drift >= 0.6);
  const steady = ds.filter((d) => d.persona.drift <= 0.2);
  const partisans = known(ds, "sideRight");
  const quiet = ds.filter((d) => d.apolitical);

  const metrics = [
    metric(
      "A1",
      "recommender",
      "reels until their favourite topic first shows (median)",
      median(ds.map((d) => d.findsYou)),
      ["<=", 5],
    ),
    metric(
      "A1b",
      "recommender",
      "… worst tenth of sessions",
      quantile(
        ds.map((d) => d.findsYou),
        0.9,
      ),
      ["<=", 9],
    ),
    metric(
      "A1c",
      "recommender",
      "reels until the engine settles on a topic they love (median)",
      median(focused.map((d) => d.lockIn)),
      ["<=", 12],
    ),
    metric(
      "A2",
      "recommender",
      "engine's topic ranking against their real taste (rank correlation)",
      mean(ds.map((d) => d.tasteMatch)),
      [">=", 0.55],
    ),
    metric(
      "A2b",
      "recommender",
      "sessions where its top topic is one of their two favourites",
      share(focused, (d) => d.topRight),
      [">=", 0.9],
      "%",
    ),
    metric(
      "A3",
      "recommender",
      "share of the way from a random pick to their best fifth of the library",
      mean(gain),
      [">=", 0.45],
      "%",
    ),
    metric(
      "A3b",
      "recommender",
      "liking once it knows you over the first six (the tasting menu)",
      mean(ds.map((d) => d.uKnown - d.uMenu)),
      [">=", 0.08],
    ),
    metric(
      "A3c",
      "recommender",
      "liking of the last third over the first third (it holds up)",
      mean(ds.map((d) => d.uLate - d.uEarly)),
      [">=", -0.03],
    ),
    metric(
      "A4",
      "recommender",
      "a clip lands: same topic again within two videos",
      mean(flat(ds, "follow")),
      [">=", 0.6],
      "%",
    ),
    metric(
      "A5",
      "recommender",
      "… and the next one of that topic is the same kind of video",
      mean(flat(ds, "likeThis")),
      [">=", 0.6],
      "%",
    ),
    metric(
      "A6",
      "recommender",
      "topic swiped away twice: how often it comes back in the next five",
      mean(flat(ds, "afterSkips")),
      ["<=", 0.3],
    ),
    metric(
      "A6b",
      "recommender",
      "same topic three times running, swiped away each time (per session)",
      mean(ds.map((d) => d.tripleSkip)),
      ["<=", 0.02],
    ),
    metric(
      "A7",
      "recommender",
      "clips swiped away at once, after the first fifth",
      mean(known(focused, "wasted")),
      ["<=", 0.22],
      "%",
    ),
    metric(
      "A8",
      "recommender",
      "'not interested' topic back within eight videos",
      mean(flat(ds, "afterNi")),
      ["<=", 0.05],
    ),
    metric(
      "A9",
      "recommender",
      "test clips: liking against a random pick",
      mean(exploreGain),
      [">=", 0.0],
    ),
    metric(
      "A10",
      "recommender",
      "top topic's share of the last twelve clips (focused visitors)",
      mean(focused.map((d) => d.topShare)),
      ["in", [0.45, 0.8]],
      "%",
    ),
    metric(
      "A10b",
      "recommender",
      "… for someone who just lets it play",
      mean(
        ds.filter((d) => d.persona.id === "zoned-out").map((d) => d.topShare),
      ),
      ["<=", 0.6],
      "%",
    ),
    metric(
      "A11",
      "recommender",
      "same clip or creator again within three (per session)",
      mean(ds.map((d) => d.repeats)),
      ["<=", 0.02],
    ),
    metric(
      "A12",
      "recommender",
      "topics seen in a session",
      mean(ds.map((d) => d.distinctTopics)),
      [">=", 5],
    ),
    metric(
      "A13",
      "recommender",
      "sessions whose middle is spent away from their favourite topics",
      share(known(focused, "missedTaste"), Boolean),
      ["<=", 0.05],
      "%",
    ),

    metric(
      "B1",
      "flow",
      "pleasant clip straight into an upsetting one (per 100 pairs)",
      per100(ds, "whiplash"),
      ["<=", 4],
    ),
    metric(
      "B1b",
      "flow",
      "… in the first twelve videos (per session)",
      mean(ds.map((d) => d.whiplashEarly)),
      ["<=", 0.05],
    ),
    metric(
      "B2",
      "flow",
      "intensity jumps of half the scale (per 100 pairs)",
      per100(ds, "jumps"),
      ["<=", 5],
    ),
    metric(
      "B2b",
      "flow",
      "topic entered at its third or fourth step (per session)",
      mean(ds.map((d) => d.deepFirst)),
      ["<=", 0.05],
    ),
    metric(
      "B3",
      "flow",
      "a step of a storyline skipped (per session)",
      mean(ds.map((d) => d.stepSkips)),
      ["<=", 0.1],
    ),
    metric(
      "B4",
      "flow",
      "same kind of video three times running (per session)",
      mean(ds.map((d) => d.subRuns)),
      ["<=", 1],
    ),
    metric(
      "B4b",
      "flow",
      "same topic six times running (per session)",
      mean(ds.map((d) => d.topicRuns)),
      ["<=", 0.3],
    ),
    metric(
      "B5",
      "flow",
      "three long clips in a row (per session)",
      mean(ds.map((d) => d.longRuns)),
      ["<=", 0.5],
    ),
    metric(
      "B6",
      "flow",
      "rough clips among the first eight (per session)",
      mean(ds.map((d) => d.roughEarly)),
      ["<=", 0.1],
    ),
    metric(
      "B7",
      "flow",
      "clips filed under the wrong topic or step",
      mean(known(ds, "offTopic")),
      ["<=", 0.05],
      "%",
    ),
    metric(
      "B8",
      "flow",
      "clips the feed left before they ended (per session)",
      mean(ds.map((d) => d.cutOff)),
      ["<=", 0.05],
    ),
    metric(
      "B9",
      "flow",
      "same trend twice in a row (per session)",
      mean(ds.map((d) => d.dupes)),
      ["<=", 0.02],
    ),
    metric(
      "B9b",
      "flow",
      "near-copy of a clip shown earlier (per session)",
      mean(ds.map((d) => d.copies)),
      ["<=", 0.1],
    ),
    metric(
      "B10",
      "flow",
      "ads and political clips clumped (per session)",
      mean(ds.map((d) => d.clumps)),
      ["<=", 0.5],
    ),
    metric(
      "B10b",
      "flow",
      "real ad clips repeated in a session",
      mean(ds.map((d) => d.repeatedAds)),
      ["<=", 0],
    ),
    metric(
      "B10c",
      "flow",
      "real sponsors repeated in a session",
      mean(ds.map((d) => d.repeatedBrands)),
      ["<=", 0],
    ),
    metric(
      "B11",
      "flow",
      "different opening clips across sessions",
      new Set(ds.map((d) => d.firstClip)).size,
      [">=", 6],
    ),

    metric(
      "C1",
      "overlay",
      "sessions where all eleven beats fire",
      share(ds, (d) => d.beatsAll),
      [">=", 1],
      "%",
    ),
    metric(
      "C2",
      "overlay",
      "boards cut short (under 2.8 s, per session)",
      mean(ds.map((d) => d.shortTags)),
      ["<=", 0.05],
    ),
    metric(
      "C2b",
      "overlay",
      "sessions with two boards within eight seconds",
      share(ds, (d) => d.minGap !== null && d.minGap < 8000),
      ["<=", 0.1],
      "%",
    ),
    metric(
      "C3",
      "overlay",
      "longest stretch with no new board (median, s)",
      median(ds.map((d) => d.maxGap / 1000)),
      ["<=", 100],
    ),
    metric(
      "C4",
      "overlay",
      "'LIKES …' names one of their two favourites",
      share(known(focused, "whyRight"), Boolean),
      [">=", 0.8],
      "%",
    ),
    metric(
      "C4c",
      "overlay",
      "… and a guess after one stay ('LIKES …?') does",
      share(known(focused, "whyGuess"), Boolean),
      [">=", 0.5],
      "%",
    ),
    metric(
      "C4d",
      "overlay",
      "share of LIKES boards that are still a guess",
      share(known(focused, "whyAsked"), Boolean),
      ["<=", 0.35],
      "%",
    ),
    metric(
      "C4b",
      "overlay",
      "the file's LIKES line is right at the end",
      share(known(focused, "hudRight"), Boolean),
      [">=", 0.9],
      "%",
    ),
    metric(
      "C5",
      "overlay",
      "times the LIKES line changes its mind (median)",
      median(ds.map((d) => d.likesFlips)),
      ["<=", 3],
    ),
    metric(
      "C6",
      "overlay",
      "'LESS …' names a topic they do not care for",
      share(known(ds, "testRight"), Boolean),
      [">=", 0.9],
      "%",
    ),
    metric(
      "C7",
      "overlay",
      "'MORE OF THE SAME' is said only when the last ten were",
      share(known(ds, "sameTrue"), Boolean),
      [">=", 0.95],
      "%",
    ),
    metric(
      "C8",
      "overlay",
      "clips of the step it names really are that step",
      mean(known(ds, "stepTruth")),
      [">=", 0.8],
      "%",
    ),
    metric(
      "C9",
      "overlay",
      "the storyline it names is one of their two favourites",
      share(known(focused, "leadRight"), Boolean),
      [">=", 0.9],
      "%",
    ),
    metric(
      "C10",
      "overlay",
      "steps taken by visitors who drift easily (of 4)",
      mean(drifters.map((d) => d.leadHeld + 1)),
      [">=", 3.2],
    ),
    metric(
      "C10b",
      "overlay",
      "… and how many more that is than visitors who do not",
      mean(drifters.map((d) => d.leadHeld + 1)) -
        mean(steady.map((d) => d.leadHeld + 1)),
      [">=", 1],
    ),
    metric(
      "C11",
      "overlay",
      "side read right for visitors with politics",
      share(partisans, Boolean),
      [">=", 0.8],
      "%",
    ),
    metric(
      "C11a",
      "overlay",
      "sessions where the side test shows both of its clips",
      share(ds, (d) => d.sidesShown),
      [">=", 0.98],
      "%",
    ),
    metric(
      "C11b",
      "overlay",
      "political clips shown to visitors without (per session)",
      mean(quiet.map((d) => d.political)),
      ["<=", 4],
    ),
    metric(
      "C12",
      "overlay",
      "'SOLD' is shown over an ad or straight after one",
      share(known(ds, "soldNear"), Boolean),
      [">=", 0.9],
      "%",
    ),
    metric(
      "C13",
      "overlay",
      "different endings (mirror personas) across the roster",
      new Set(ds.map((d) => d.mirror)).size,
      [">=", 4],
    ),
    metric(
      "C14",
      "overlay",
      "session length (median, s)",
      median(ds.map((d) => d.clock / 1000)),
      ["in", [Math.round(targetS / 1.2), Math.round(targetS * 1.02)]],
    ),
  ];

  const worst = {};
  for (const d of ds) {
    for (const [key, lines] of Object.entries(d.worst)) {
      (worst[key] ??= []).push(...lines);
    }
  }

  const byPersona = {};
  for (const d of ds) (byPersona[d.persona.id] ??= []).push(d);
  const personas = Object.entries(byPersona).map(([id, list]) => ({
    id,
    sessions: list.length,
    reels: mean(list.map((d) => d.reelCount)),
    findsYou: median(list.map((d) => d.findsYou)),
    lockIn: median(list.map((d) => d.lockIn)),
    topRight: share(list, (d) => d.topRight),
    gain: mean(
      list
        .map(
          (d) =>
            (d.uAfterStart - baseline.get(id).mean) /
            Math.max(baseline.get(id).top - baseline.get(id).mean, 0.05),
        )
        .filter((v) => Number.isFinite(v)),
    ),
    wasted: mean(known(list, "wasted")),
    topShare: mean(list.map((d) => d.topShare)),
    steps: mean(list.map((d) => d.leadHeld + 1)),
    leadRight: share(known(list, "leadRight"), Boolean),
    unwanted: mean(known(list, "unwanted")),
    rescues: mean(list.map((d) => d.rescues)),
    political: mean(list.map((d) => d.political)),
    mirror: [...new Set(list.map((d) => d.mirror))].join("/"),
  }));

  return {
    sessions: ds.length,
    failed: traces.length - good.length,
    metrics,
    worst,
    personas,
  };
}
