# Feed simulator

Plays whole sessions of the app without a browser, to check that the feed
behaves like a recommender and that the overlay says true things at the right
time. It runs the app's own `useFeed` and `useStory` hooks (through Vite, with
a stand-in for React and a clock that jumps), so a change in `src/` is tested
as it is, and a full 8-minute session takes about two seconds.

Sixteen made-up visitors (`personas.mjs`) each have tastes the engine cannot
see. `viewer.mjs` turns those into watching, swiping and tapping, using the
clip descriptions in `library.json` (`content`, written by the video
pipeline's describe step). `metrics.mjs` scores the sessions against about
fifty targets in three groups: recommender, flow, overlay.

```
node scripts/sim/run.mjs --label try1 --seeds 8 --jobs 6      # 128 sessions, about 2 min
node scripts/sim/report.mjs --label try1 --against baseline   # scorecard, with the change
node scripts/sim/report.mjs --label try1 --worst stepSkips    # the cases behind a number
node scripts/sim/transcript.mjs --label try1 --persona gamer --seed 1   # one session to read
node scripts/sim/why.mjs --persona gamer --seed 1 --from 9 --to 14      # the score of each topic's best clip, pick by pick
node scripts/sim/thirds.mjs try1                               # liking, step and skips by third of the session
```

- It needs the real clip library with descriptions: `public/media/library.json`
  (or set `SIM_LIBRARY` to another file).
- Results go to `D:/mock-algorithm-media/work/sim/<label>/` (set `SIM_OUT` for
  another folder). Nothing is written into the repo.
- `--run demo` plays the 3-minute demo run instead of the exhibition run.
- `--personas liker,hater` plays the two visitors kept out of the scorecard:
  one who stays on everything and one who swipes everything away within a
  second. No target fits them, so read their boards in the transcript; they
  are where the overlay is most likely to claim something it does not know.
- `SIM_BLIND=1` hides the clip descriptions from the engine (the visitors
  still see them), to test a library that has none.
- The targets are judgement calls. When one fails, read the cases behind it
  (`--worst`) before changing the engine: sometimes the target or the visitor
  model is what is wrong.
