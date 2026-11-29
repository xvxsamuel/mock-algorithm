# Deferred work

What the storyboard build leaves for later, roughly in priority order.

## Needs Samuel

- **Evidence screenshots.** Credited fact-check screenshots for the five real
  fakes. Drop them in `src/assets/evidence/` as `romania.jpg`, `slovakia.jpg`,
  `musk.jpg`, `trump.jpg`, `germany.jpg`. They are picked up automatically.
  Never re-host the disinfo video or audio itself.
- **Exact fact-check article links.** `EXHIBITS` and `CASE_FILES` in
  `src/data/politics.ts` point at outlet front pages for now.
- **Real sound clips (optional).** Sounds are synthesized in the browser.
  A file `src/assets/sounds/<name>.mp3` (or .ogg/.wav) replaces one:
  creak, paper, stamp, hammer, whoosh, flicker, deal, lock, thud.
  Add a credits line for any CC0/CC-BY clip.

## Features

- **Changing reflection face.** The end screen shows a placeholder face.
  `getReflectionState()` in `src/algorithm/reflection.ts` already returns
  rage, sleepiness, persuadability, bubble and fakes believed to drive it.
- **Closing case card** "YOUR FEED USED n/4" after the CASE FILES on the TV.
- **Pins and string on the wall** linking the plaques.
- **Light pan into the fire** at the end of the push.
- **Behaviour-driven beat timing in the full run.** Beats fire at fixed
  video indexes (`FULL` in `src/algorithm/story.ts`); later they could wait
  for signals such as a rewatch or a fast skip.

## Cleanup

- The old split view (`#split`) still uses `AlgorithmPanel`, levers and
  `TvReportCard`. Remove or port it.
- `data-video` on `<main>` in `RoomScene.tsx` is a debug attribute for
  screenshot scripts.

## Out of scope

- Mobile and touch layout (PC only for now).
- If time runs short, cut in this order: window figures, padlocks, scale.
