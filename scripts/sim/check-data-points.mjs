// Exercise the real feed clock and the room's profile slots, with offline cards.
import assert from "node:assert/strict";
import { mount } from "./fakeReact.mjs";
import { createWorld, loadApp } from "./runtime.mjs";

const { app, close } = await loadApp();
const world = createWorld({ startAt: Date.now(), seed: 2 });
const feed = mount(() => app.useFeed.useFeed());
const room = mount(() => {
  const run = app.story.DEMO;
  const feed = app.useFeed.useFeed(run);
  return { feed, story: app.useStory.useStory(feed, run, false) };
});

world.install();
try {
  const current = () => feed.flush();
  const check = (total, last) => {
    const { points, counters } = current();
    assert.equal(counters.dataPoints, total);
    assert.equal(points.length, total);
    if (last) assert.equal(points.at(-1).label, last);
  };
  check(0);
  world.advance(750);
  check(0);
  current().view(1);
  check(1, "SKIPPED FAST");
  current().togglePause();
  check(2, "PAUSED REEL");
  world.advance(5000);
  current().togglePause();
  check(2);
  current().react("like");
  current().react("unlike");
  current().react("comments");
  current().addCommentsDwell(3000);
  current().react("comment");
  current().react("comment");
  check(7, "COMMENTED");
  assert.equal(current().counters.dataPointsBefore, 1);

  const loopMs =
    current().current.video.durationSec * 1000 * app.signals.REWATCH_RATIO;
  world.advance(loopMs - 250);
  check(7);
  world.advance(500);
  check(8, "REWATCHED REEL");
  world.advance(loopMs);
  check(8);
  current().view(0);
  check(10, "REVISITED REEL");
  assert.equal(current().points[8].label, "FINISHED REEL");
  assert.equal(current().counters.dataPointsBefore, 9);
  current().end();
  current().resume();
  check(10);
  current().reset();
  check(0);
  feed.unmount();

  // A field may change its estimate many times after the first guess.
  for (let i = 0; i < 16; i++) {
    const { feed } = room.flush();
    world.advance(8500);
    feed.view(i + 1);
  }
  const { feed: played, story } = room.flush();
  const guesses = played.points.filter((point) => point.kind === "guess");
  assert.deepEqual(guesses.map((p) => p.field).sort(), [
    "age",
    "attention",
    "mood",
    "topic",
  ]);
  const window = story.probes.window;
  const sum = window.chart.rows.reduce((n, row) => n + Number(row.text), 0);
  assert.equal(sum, played.counters.dataPoints);
  assert.equal(String(sum), window.value);
  assert.equal(sum, story.profile.signals);
  console.log(
    "Data point totals, watch signals, reactions and guesses passed.",
  );
} finally {
  room.unmount();
  world.restore();
  await close();
}
