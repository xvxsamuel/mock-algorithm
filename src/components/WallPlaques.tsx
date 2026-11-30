import { forwardRef } from "react";
import type { Anchor } from "../hooks/useStory";
import { CLOCK, STOVE } from "../scene/layout";
import "./WallPlaques.css";

type Mark = { at: readonly number[]; size: readonly [number, number] };

/** Things in the hut the scan tags point at: where their middle is and
    how big they are, in hut units. The hut moves the TV's mark with the TV. */
const MARKS: Record<Anchor, Mark | null> = {
  phone: null,
  clock: { at: [CLOCK[0], CLOCK[1], CLOCK[2] + 22], size: [130, 130] },
  tv: { at: [355, 250, -600], size: [230, 170] },
  window: { at: [-512, 562, -905], size: [170, 70] },
  fire: { at: [STOVE[0] + 30, 140, STOVE[2] + 10], size: [210, 220] },
  scale: { at: [815, 268, -765], size: [130, 180] },
  door: { at: [830, 6, -300], size: [260, 50] },
};

/**
 * Invisible marks on what the scan tags point at, laid out in hut units.
 * The hut puts each one where it belongs (data-at), so they stay put as
 * you look around.
 */
const WallPlaques = forwardRef<HTMLDivElement>(function WallPlaques(_, ref) {
  return (
    <div className="wall-plaques" ref={ref} aria-hidden="true">
      {(Object.keys(MARKS) as Anchor[]).map((anchor) => {
        const mark = MARKS[anchor];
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
});

export default WallPlaques;
