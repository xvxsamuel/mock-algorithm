import { forwardRef } from "react";
import type { Anchor, Pin } from "../hooks/useStory";
import { LADDERS, type Rung } from "../data/politics";
import { CLOCK, STOVE } from "../scene/layout";
import "./WallPlaques.css";

/** Where the lowest plaque hangs on the front wall, above the TV. */
const FIRST = [560, 480, -848] as const;
const STEP = [-30, 46, 0] as const;

/** Where the first evidence pin goes on the wall left of the clock, and
    how far along each next one is. */
const PIN_FIRST = [-250, 625, -846] as const;
const PIN_STEP = 120;

type Mark = { at: readonly number[]; size: readonly [number, number] };

/** Things in the hut the scan tags point at: where their middle is and
    how big they are, in hut units. */
function marksOf(plaques: number, pins: number): Record<Anchor, Mark | null> {
  const plaqueMid = Math.max(plaques - 1, 0) / 2;
  const pinMid = Math.max(pins - 1, 0) / 2;
  return {
    phone: null,
    clock: { at: [CLOCK[0], CLOCK[1], CLOCK[2] + 22], size: [130, 130] },
    tv: { at: [355, 250, -600], size: [230, 170] },
    window: { at: [-512, 562, -905], size: [170, 70] },
    fire: { at: [STOVE[0] + 30, 140, STOVE[2] + 10], size: [210, 220] },
    plaques:
      plaques === 0
        ? null
        : {
            at: FIRST.map((v, k) => v + STEP[k] * plaqueMid),
            size: [290 + 30 * plaques, 46 * plaques + 8],
          },
    scale: { at: [815, 268, -765], size: [130, 180] },
    door: { at: [830, 6, -300], size: [260, 50] },
    evidence:
      pins === 0
        ? null
        : {
            at: [PIN_FIRST[0] + PIN_STEP * pinMid, PIN_FIRST[1], PIN_FIRST[2]],
            size: [PIN_STEP * pins, 90],
          },
  };
}

/** The push step a plaque label belongs to, on either side. */
function rungNamed(label: string): Rung | undefined {
  return [...LADDERS.left.rungs, ...LADDERS.right.rungs].find(
    (rung) => rung.label === label,
  );
}

type WallPlaquesProps = { plaques: readonly string[]; pins?: readonly Pin[] };

/**
 * Things pinned in the hut, laid out in hut units: the push ladder as
 * a stack of VHS tapes above the TV, one per step, each spine saying in
 * plain words what its videos say, the real fakes as paper evidence tags left
 * of the clock, and invisible marks on what the scan tags point at. The
 * hut puts each one where it belongs (data-at), so they stay put as you
 * look around.
 */
const WallPlaques = forwardRef<HTMLDivElement, WallPlaquesProps>(
  function WallPlaques({ plaques, pins = [] }, ref) {
    const marks = marksOf(plaques.length, pins.length);
    return (
      <div className="wall-plaques" ref={ref} aria-label="Push ladder">
        {plaques.map((label, i) => {
          const rung = rungNamed(label);
          return (
            <span
              key={label}
              className={`tape is-step-${i}${i === plaques.length - 1 ? " is-now" : ""}`}
              data-at={FIRST.map((v, k) => v + STEP[k] * i).join(",")}
            >
              <i className="tape-stripe" aria-hidden="true" />
              <span className="tape-label">
                <span className="tape-top">
                  <small>TAPE {i + 1} OF 5</small>
                  <small className="tape-mood">{rung?.mood ?? ""}</small>
                </span>
                <strong>{rung?.title ?? label}</strong>
              </span>
              <span className="tape-end" aria-hidden="true">
                <b>SP</b>
                <small>T-120</small>
              </span>
            </span>
          );
        })}
        {pins.map((pin, i) => (
          <span
            key={pin.id}
            className={i % 2 ? "evidence-pin is-tilted" : "evidence-pin"}
            data-at={[
              PIN_FIRST[0] + PIN_STEP * i,
              PIN_FIRST[1] - (i % 2) * 18,
              PIN_FIRST[2],
            ].join(",")}
          >
            <i aria-hidden="true" />
            <small>EVIDENCE {pin.number}</small>
            <strong>{pin.claim}</strong>
            <small>{pin.source}</small>
          </span>
        ))}
        {(Object.keys(marks) as Anchor[]).map((anchor) => {
          const mark = marks[anchor];
          return mark === null ? null : (
            <span
              key={anchor}
              className="room-mark"
              data-mark={anchor}
              data-at={mark.at.join(",")}
              style={{ width: mark.size[0], height: mark.size[1] }}
            />
          );
        })}
      </div>
    );
  },
);

export default WallPlaques;
