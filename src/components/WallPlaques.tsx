import { forwardRef } from "react";
import "./WallPlaques.css";

/** Where the lowest plaque hangs on the front wall, above the TV. */
const FIRST = [560, 480, -848] as const;
const STEP = [-30, 38, 0] as const;

/**
 * The push ladder as wooden plaques nailed one above the other on the wall
 * above the TV, climbing toward the clock. The hut puts each one where it
 * hangs (data-at), so they stay on the wall as you look around.
 */
const WallPlaques = forwardRef<HTMLDivElement, { plaques: readonly string[] }>(
  function WallPlaques({ plaques }, ref) {
    return (
      <div className="wall-plaques" ref={ref} aria-label="Push ladder">
        {plaques.map((label, i) => (
          <span
            key={label}
            className={
              i === 0
                ? "plaque is-start"
                : i === plaques.length - 1
                  ? "plaque is-now"
                  : "plaque"
            }
            data-at={FIRST.map((v, k) => v + STEP[k] * i).join(",")}
          >
            <i aria-hidden="true" />
            {i} {label}
            <i aria-hidden="true" />
          </span>
        ))}
      </div>
    );
  },
);

export default WallPlaques;
