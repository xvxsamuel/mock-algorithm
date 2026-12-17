# Reflection personas

At the end the phone dies and you see a reflection in the black glass. The
reflection is a person the run turned you into, picked from how you used the
feed. The hand holding the phone belongs to the same person: it starts as a
plain hand and turns into theirs as the hut decays.

Only **The Hermit** is built so far. The rest is the plan.

## How a persona is picked

`getReflectionState()` in `src/algorithm/reflection.ts` already returns these
numbers (0 to 1). Each persona has a score built from them. The highest score
wins. A tie, or no score above 0.35, gives The Hermit.

| Signal              | Where it comes from                                 |
| ------------------- | --------------------------------------------------- |
| `sleepiness`        | Session length against a 10 minute run              |
| `rage`              | Share of watch time on heated political videos      |
| `persuadability`    | How easy to move the engine guessed you are         |
| `realFakesBelieved` | Share of real fakes you watched past the stamp time |
| `bubble`            | The topic the feed narrowed you into                |
| `resisted` (new)    | Share of push videos you skipped within 2 s         |
| `bought` (new)      | Share of ad slots you watched to the end            |

## The personas

| Persona        | Wins when                                    | Face                                                   | Hand                                                             |
| -------------- | -------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------- |
| **The Hermit** | Lost time: high `sleepiness`, attention gone | Old man, deep brow, eye bags, short beard, mossy skin  | Bony knuckles, thick yellow nails, olive skin, frayed tweed cuff |
| The Firebrand  | `rage` and push level high                   | Flushed, clenched jaw, red cast from the TV            | Red knuckles, gripping hard                                      |
| The Believer   | `realFakesBelieved` high                     | Wide unblinking eyes, slack mouth                      | Thumb hovering over share, chewed nails                          |
| The Drifter    | One `bubble` topic and low `rage`            | Soft, sleepy, half-closed eyes, blue light on the face | Limp and pale, the phone slipping                                |
| The Customer   | `bought` high                                | Glossy skin, ring-light catchlights, branded cap       | Rings, manicured, card in the fingers                            |
| The Skeptic    | `resisted` high and `persuadability` low     | Tired but clear-eyed, looking straight at you          | The plain hand: barely changed                                   |

The Skeptic is the "good" ending: the reflection still looks like you.

## On screen

- A tag on the black phone: verb **BECAME**, value the persona's name, and
  WHY rows naming the two signals that decided it (for example
  ATTENTION LEFT 0% and SESSION 10:02).
- The face is a flat-shaded low-poly SVG, lit cool blue by the TV, in
  `src/components/ReflectionFace.tsx`. Each persona is its own polygon set,
  with the same outline so they swap cleanly.
- The hand is built in `src/scene/hand.ts`. Each persona sets a palette and a
  few shape numbers (knuckle size, nail length, finger thinness, cuff) that
  `turned` blends towards.
- Look down and you see the rest of them, sat on the couch: a low-poly body
  in `src/scene/body.ts` (cardigan, trousers, slippers, the other hand on
  the thigh). It shares the hand's skin, so both hands turn together. Each
  persona sets its own clothes colours there.

## Build order

1. Done: The Hermit face and hand, and `personaOf()` returning it.
2. Add `resisted` and `bought` to `ReflectionInput`.
3. Score function per persona, with tests against sample runs.
4. One persona at a time: polygon set, hand numbers, BECAME tag copy.
