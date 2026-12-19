// Run with Node. The fixtures need no media or network access.
import assert from "node:assert/strict";
import { createWorld, loadApp, seeded } from "./runtime.mjs";
import { mount } from "./fakeReact.mjs";
import { loadLibrary } from "./content.mjs";

const { app, close } = await loadApp();
const { parseLibrary, dressed } = app.library;
const parse = (clips) => parseLibrary({ clips }, "media/");

// Exercise the room's actual feedback hook without needing a video library.
function checkReelFeedback() {
  const feed = {
    history: [],
    sessionMs: 0,
    previousItem: {},
    telemetry: { exp1: { decision: null } },
  };
  const player = mount(
    () => app.useReelFeedback.useReelFeedback(feed)?.feedback,
  );
  const refresh = () => {
    const history = feed.history.map(({ impression }) => impression);
    const all = [...history, feed.current];
    feed.confirmedLayer = app.rabbitHole.rabbitHoleOf(history).confirmed;
    feed.telemetry.rabbitHole = app.rabbitHole.rabbitHoleOf(all);
    feed.telemetry.storylines = app.storyline.storylinesOf(all);
    player.touch();
    return player.flush();
  };
  const play = (tier, source = "interest", variant, revisit = false) => {
    if (feed.current) {
      feed.history.push({
        impression: { ...feed.current, endedAt: feed.sessionMs },
      });
    }
    const video =
      typeof tier === "number"
        ? { category: "gaming", tier, durationSec: 8 }
        : tier;
    feed.current = app.impression.startImpression(
      video,
      feed.history.length + 1,
      feed.sessionMs,
      feed.sessionMs,
      revisit,
      0,
      source,
      variant,
    );
    return refresh();
  };
  const watch = (ms) => {
    feed.current.watchMs += ms;
    feed.sessionMs += ms;
    return refresh();
  };
  try {
    assert.equal(play(0, "explore"), undefined);
    watch(6000);
    const introduction = play(0, "explore");
    assert.equal(introduction.title, "TOPIC TEST");
    assert.match(introduction.reason, /GAMING/);
    assert.match(introduction.result, /6\.0s/);
    watch(400);
    assert.equal(play(0), introduction);
    assert.equal(watch(8000), undefined);
    assert.equal(play(1), undefined);
    assert.equal(watch(400), undefined);
    assert.equal(play(1), undefined);
    const test = watch(2400);
    assert.equal(test.state, "testing");
    assert.equal(test.previous, 1);
    assert.equal(test.progress, 0.5);
    assert.equal(watch(4600).progress, 1);
    const layer = play(1);
    assert.equal(layer.state, "reached");
    assert.equal(layer.total, 4);
    assert.equal(layer.layer, 2);
    watch(500);
    assert.equal(play(1), layer);
    assert.equal(watch(10000), undefined);
    play(2);
    watch(300);
    assert.equal(play(2), undefined);
    watch(300);
    const stopped = play(1);
    assert.equal(stopped.state, "stopped");
    assert.match(stopped.watched, /0\.3s/);
    assert.equal(stopped.previous, 2);
    assert.equal(stopped.layer, 3);
    watch(10500);
    play(1, "interest", "A");
    assert.equal(watch(3000), undefined);
    assert.equal(play(1, "interest", "B"), undefined);
    watch(6000);
    feed.telemetry.exp1 = { decision: "kept_B", deltaMs: 1500 };
    const result = play(1);
    assert.equal(result.title, "TEST RESULT");
    assert.match(result.reason, /1\.5s longer/);
    // A receipt waits until the reading on screen has had its time.
    const bid = { advertiser: { brand: "Test" } };
    feed.previousItem = { auction: { bids: [bid], winner: 0 } };
    watch(1000);
    assert.equal(play(1), result);
    feed.previousItem = {};
    assert.equal(watch(6000), result);
    assert.equal(watch(400).kind, "ad");
    watch(10000);
    const [left, right] = app.politics.SIDES_TEST;
    assert.equal(play(left, "pushed"), undefined);
    assert.equal(watch(left.durationSec * 1000), undefined);
    assert.equal(play(right, "pushed"), undefined);
    watch(400);
    const next = app.politics.LADDERS.left.rungs[1].videos[0];
    assert.equal(play(next, "pushed", undefined, true), undefined);
    assert.equal(watch(3000), undefined);
    assert.equal(play(next, "pushed"), undefined);
    assert.equal(watch(next.durationSec * 1000).total, 5);
    assert.equal(play(0).state, "reached");
  } finally {
    player.unmount();
  }
}

// The price comparison is against this bidder's untargeted price.
function checkAdCosts() {
  const bidder = app.ads.ADVERTISERS.find((ad) => ad.category === "cooking");
  assert.ok(bidder);
  for (const interest of [false, true]) {
    for (const premium of [false, true]) {
      const auction = app.market.runAuction({
        advertisers: [bidder],
        topics: interest ? new Map([["cooking", 1]]) : new Map(),
        weaknesses: premium ? new Set([bidder.extra.weakness]) : new Set(),
        seen: 10,
        slot: 1,
      });
      const bid = app.market.winnerOf(auction);
      const line = app.useStory.adExtra(bid);
      if (!interest && !premium) {
        assert.equal(line, undefined);
        continue;
      }
      const percent = Math.round((100 * app.market.yourPart(bid)) / bid.anyone);
      assert.ok(line.includes(`${percent}% more`));
      assert.equal(line.includes("COOKING"), interest);
      assert.equal(line.includes("buy"), premium);
      assert.doesNotMatch(line, /likely|simulated/i);
    }
  }
}

// The split view can still pause to inspect an auction. In the room,
// the receipt comes after the swipe and stays through a quick skip.
function checkAdFeedback(run, library) {
  const world = createWorld({
    startAt: Date.now(),
    seed: 2,
    minIntervalMs: 250,
  });
  let reading = false;
  const player = mount(() => {
    const feed = app.useFeed.useFeed(run, library);
    const feedback = app.useReelFeedback.useReelFeedback(feed)?.feedback;
    app.useStory.useStory(
      feed,
      run,
      false,
      reading,
      false,
      app.useReelFeedback.coverOf(feedback),
    );
    return { ...feed, feedback };
  });
  const current = () => {
    player.touch();
    return player.flush();
  };
  const wait = (ms) =>
    world.advance(ms, () => {
      player.flush();
    });
  world.install();
  try {
    let feed = current();
    assert.equal(feed.feedback, undefined);
    for (let i = 0; i < 15 && !feed.currentItem.auction; i++) {
      wait(6200);
      feed.view(feed.activeIndex + 1);
      feed = current();
    }
    const auction = feed.currentItem.auction;
    assert.ok(auction);
    assert.notEqual(feed.feedback?.kind, "ad");
    wait(1250);
    reading = true;
    const before = current();
    assert.ok(before.held && !before.playing);
    wait(9000);
    const after = current();
    assert.equal(after.sessionMs, before.sessionMs);
    assert.equal(after.current.watchMs, before.current.watchMs);
    assert.equal(after.activeIndex, before.activeIndex);
    reading = false;
    assert.ok(current().playing);
    wait(1000);
    const played = current().current.watchMs - after.current.watchMs;
    assert.ok(played > 0 && played <= 1000);
    feed.view(feed.activeIndex + 1);
    const receipt = current();
    assert.equal(receipt.feedback.kind, "ad");
    assert.equal(receipt.feedback.bid, app.market.winnerOf(auction));
    assert.ok(receipt.playing);
    wait(500);
    receipt.view(receipt.activeIndex + 1);
    assert.equal(current().feedback, receipt.feedback);
    wait(7500);
    assert.equal(current().feedback, receipt.feedback);
    wait(2500);
    assert.notEqual(current().feedback?.kind, "ad");
    // Return to the ad and leave it again. Its own auction must be reused.
    current().view(feed.activeIndex);
    wait(500);
    current().view(feed.activeIndex + 1);
    assert.equal(current().feedback.bid, receipt.feedback.bid);
  } finally {
    player.unmount();
    world.restore();
  }
}

try {
  const organic = {
    id: "example",
    category: "finance",
    file: "clips/example.mp4",
    durationSec: 14,
    intensity: 0.1,
  };
  assert.equal(parse([organic]).attached, 1);
  for (const tag of ["care:ask-first", "care:off-topic"]) {
    assert.equal(parse([{ ...organic, tags: [tag] }]).attached, 0);
  }
  const poorFit = { sub: "skit", stepFit: 0.3 };
  assert.equal(parse([{ ...organic, content: poorFit }]).attached, 0);

  const { sanctions, esports, tenet, doha } = app.examples.INFLUENCE_CASES;
  for (const run of [app.story.FULL, app.story.DEMO]) {
    function cases(held, topic, persona, signals = {}) {
      const story = topic ? { topic, held: 2 } : null;
      const list = app.story.caseFilesFor(run, held, story, persona, {
        side: null,
        watchedPartnership: false,
        followedCreator: false,
        ...signals,
      });
      assert.equal(list.at(-1), app.outcomes.RULES_CASE);
      assert.ok(list.length <= 6);
      assert.ok(list.includes(app.outcomes.OUTCOME_CASES[persona]));
      if (topic) assert.ok(list.includes(app.outcomes.STORY_CASES[topic]));
      const examples = list.filter((card) =>
        Object.values(app.examples.INFLUENCE_CASES).includes(card),
      );
      assert.ok(examples.length <= 1);
      return examples[0];
    }
    const paid = { watchedPartnership: true };
    assert.equal(cases(-1, null, "regular"), undefined);
    assert.equal(cases(0, null, "regular", { side: "left" }), undefined);
    assert.equal(
      cases(1, "finance", "regular", { ...paid, side: "left" }),
      sanctions,
    );
    assert.equal(
      cases(2, null, "firebrand", { ...paid, side: "right" }),
      tenet,
    );
    assert.equal(cases(-1, "fitness", "customer", paid), tenet);
    assert.equal(cases(-1, "gaming", "regular"), esports);
    assert.equal(cases(-1, null, "regular", { followedCreator: true }), doha);
  }

  const bidder = app.ads.ADVERTISERS[0];
  const first = {
    id: "first",
    file: "clips/first.mp4",
    creator: "creator",
    sponsor: "Example",
    tags: ["format:skit"],
    replaces: bidder.ad.id,
    durationSec: 24,
  };
  const second = {
    ...first,
    id: "second",
    file: "clips/second.mp4",
    replaces: first.replaces + "-2",
    sponsor: "Second",
  };
  assert.equal(parse([{ ...first, sponsor: "" }]).attached, 0);
  assert.equal(parse([{ ...first, tags: ["care:ask-first"] }]).attached, 0);
  assert.equal(parse([first, { ...second, id: first.id }]).attached, 1);
  const { standIns } = parse([second, first]);
  const ad = dressed(bidder.ad, standIns);
  assert.equal(ad.sponsorName, first.sponsor);
  assert.equal(ad.adKind, "creator");
  assert.equal(ad.adFormat, "skit");
  assert.equal(ad.durationSec, first.durationSec);
  assert.equal(ad.caption, "");
  assert.equal(ad.overlay, "");
  assert.equal(ad.sound, undefined);
  assert.equal(ad.likes, 0);
  const pool = app.market.adsForSession(standIns, seeded(9));
  const repeat = app.market.biddersFor(pool, [ad])[0].ad;
  assert.equal(repeat.id, second.replaces);
  assert.equal(repeat.sponsorName, second.sponsor);
  assert.equal(app.ads.advertiserOf(repeat), bidder);
  assert.equal(app.market.biddersFor(pool, [ad, repeat]).length, 1);
  assert.deepEqual(app.market.biddersFor([], []), app.ads.ADVERTISERS);
  assert.ok(
    app.market.biddersFor([], [bidder.ad]).every((b) => b.id !== bidder.id),
  );
  assert.equal(dressed(bidder.ad, new Map()), bidder.ad);
  const other = app.ads.ADVERTISERS[1];
  const tutorial = {
    ...second,
    id: "tutorial",
    file: "clips/tutorial.mp4",
    sponsor: "Tutorial",
    tags: ["format:how-to"],
    replaces: first.replaces + "-3",
  };
  const formats = app.market.adsForSession(
    parse([first, second, tutorial]).standIns,
    () => 0.99,
  );
  assert.equal(app.market.biddersFor(formats, [ad])[0].ad.adFormat, "how-to");
  const spot = {
    ...second,
    id: "spot",
    replaces: first.replaces + "-4",
    adKind: "brand",
    sponsor: "Studio",
    file: "clips/spot.mp4",
  };
  const mixed = app.market.adsForSession(
    parse([first, second, tutorial, spot]).standIns,
    () => 0.99,
  );
  const commercial = app.market.biddersFor(mixed, [ad])[0].ad;
  assert.equal(commercial.adKind, "brand");
  assert.equal(
    app.market.biddersFor(mixed, [ad, commercial])[0].ad.adKind,
    "creator",
  );
  assert.equal(
    app.market.biddersFor(mixed, [commercial, ad])[0].ad.adKind,
    "creator",
  );
  assert.equal(
    app.market.biddersFor(mixed, [ad, repeat])[0].ad.adKind,
    "brand",
  );
  const newBidder = {
    ...other,
    ad: {
      ...other.ad,
      mediaUrl: "media/clips/other.mp4",
      sponsorName: "Other",
    },
  };
  const afterTwo = app.market.biddersFor([...formats, newBidder], [ad, repeat]);
  assert.deepEqual(
    afterTwo.map((b) => b.id),
    [other.id],
  );
  const repeatBrand = {
    ...other,
    ad: { ...newBidder.ad, sponsorName: "EXAMPLE" },
  };
  const newOnly = app.market.biddersFor([repeatBrand, ...formats], [ad]);
  assert.deepEqual(
    newOnly.map((b) => b.id),
    [bidder.id],
  );
  const allAds = parse([
    first,
    second,
    {
      ...first,
      replaces: other.ad.id,
      id: "third",
      file: "clips/third.mp4",
    },
  ]).standIns;
  const eligible = app.market.biddersFor(
    app.market.adsForSession(allAds, seeded(3)),
    [ad, repeat],
  );
  assert.deepEqual(
    eligible.map((b) => b.id),
    [other.id],
  );
  const skipped = [
    ...app.politics.SIDES_TEST,
    app.politics.LADDERS.left.rungs[0].videos[1],
  ].map((video, i) => ({
    ...app.impression.startImpression(video, i, 0, 0, false, 0, "bridge"),
    watchMs: 300,
    endedAt: 300,
  }));
  assert.equal(app.rabbitHole.rabbitHoleOf(skipped).side, null);
  // Sunset follows session progress, even in a run without any pressure.
  assert.equal(app.story.darknessOf(0), 0);
  assert.equal(app.story.darknessOf(0.5), 0.5);
  assert.equal(app.story.darknessOf(1), 1);
  // The TV used to light the room up again before the player swiped.
  // Check both an early exit and a run already at night, including the
  // reduced-motion path which jumps straight to the settled reflection.
  const { endingLight } = app.sceneTime;
  const glass = endingLight(1, 1, 4, 0);
  assert.equal(endingLight(0, 0, 0, 0).dayHour, 15);
  assert.equal(endingLight(0.6, 1, 0.35, 0).stove, 1);
  assert.equal(endingLight(0.6, 1, 0.85, 0).tvBrightness, 1);
  assert.equal(glass.dayHour, 25.5);
  assert.equal(glass.stove, 0);
  assert.ok(glass.tvBrightness > 0 && glass.tvBrightness < 0.5);
  for (const seconds of [1.65, 3.3, 9, 60]) {
    assert.deepEqual(endingLight(0, 1, seconds, 0), glass);
    assert.deepEqual(endingLight(1, 1, seconds, 0), glass);
  }
  const recap = endingLight(1, 1, 10, 1);
  assert.equal(recap.dayHour, glass.dayHour);
  assert.ok(recap.tvBrightness > glass.tvBrightness && recap.tvBrightness < 1);
  const quiet = {
    metrics: { p_held: -1, h_watch: 0, k_ni: 0 },
    story: null,
    exp1: {},
    persuadability: 0,
  };
  assert.equal(app.story.pressureOf(1, quiet), 0);
  assert.ok(
    app.story.pressureOf(1, {
      ...quiet,
      metrics: { ...quiet.metrics, p_held: 4, h_watch: 1 },
    }) > 0.9,
  );
  checkReelFeedback();
  checkAdCosts();
  console.log(
    "Library filters, skipped probes, reel feedback and ad rotation passed.",
  );

  if (process.argv.includes("--local")) {
    const { json } = loadLibrary();
    const library = parse(json.clips);
    assert.deepEqual(library.problems, []);
    assert.equal(library.attached, json.clips.length);
    assert.ok(library.videos.every((v) => v.mediaUrl && v.about));
    checkAdFeedback(app.story.FULL, library);
    checkAdFeedback(app.story.DEMO, library);
    for (const topic of app.categories.ORGANIC_CATEGORIES) {
      for (let tier = 0; tier < 4; tier++) {
        assert.ok(
          library.videos.some((v) => v.category === topic && v.tier === tier),
          `Missing ${topic} step ${tier}`,
        );
      }
    }
    for (const { rungs } of Object.values(app.politics.LADDERS)) {
      for (const { videos } of rungs) {
        for (const video of videos) {
          const clip = dressed(video, library.standIns);
          assert.ok(clip.mediaUrl && clip.caption, video.id);
          assert.deepEqual(
            app.politics.rungOf(clip),
            app.politics.rungOf(video),
          );
        }
      }
    }
    for (const side of ["left", "right"]) {
      const { rungs } = app.politics.LADDERS[side];
      const path = [
        ...app.politics.SIDES_TEST,
        ...rungs.slice(1).map((r) => r.videos[0]),
      ];
      const watched = path.map((video, i) => {
        const clip = dressed(video, library.standIns);
        const ms =
          app.politics.rungOf(clip).side === side
            ? clip.durationSec * 1000
            : 300;
        return {
          ...app.impression.startImpression(clip, i, 0, 0, false, 0, "bridge"),
          watchMs: ms,
          endedAt: ms,
        };
      });
      const result = app.rabbitHole.rabbitHoleOf(watched);
      assert.equal(result.side, side);
      assert.equal(result.confirmed, 4);
    }
    const ads = app.market.adsForSession(library.standIns, seeded(42));
    assert.equal(ads.length, json.clips.filter((row) => row.sponsor).length);
    for (const { id } of app.ads.ADVERTISERS) {
      const options = ads.filter((a) => a.id === id);
      const brands = new Set(
        options.map((a) => a.ad.sponsorName.toLowerCase()),
      );
      assert.ok(brands.size >= 2, id);
      assert.deepEqual(
        new Set(options.map((a) => a.ad.adKind)),
        new Set(["brand", "creator"]),
        id,
      );
    }
    const shown = [];
    for (let i = 0; i < ads.length; i++) {
      const bidder = app.market.biddersFor(ads, shown)[0];
      shown.push(bidder.ad);
    }
    assert.equal(new Set(shown.map((ad) => ad.mediaUrl)).size, ads.length);
    const distinct = new Set(ads.map(({ ad }) => ad.sponsorName.toLowerCase()))
      .size;
    assert.equal(
      new Set(
        shown.slice(0, distinct).map((ad) => ad.sponsorName.toLowerCase()),
      ).size,
      distinct,
    );
    console.log(`Matched all ${library.attached} clips to feed roles.`);
  }
} finally {
  await close();
}
