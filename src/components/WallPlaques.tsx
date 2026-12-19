import { forwardRef } from "react";
import {
  ROOM_MARK_ANCHORS,
  type Inspection,
  type RoomMarkAnchor,
} from "../hooks/useStory";
import { CLOCK, EYE, STOVE, TALLY } from "../scene/layout";
import "./WallPlaques.css";

type MarkSpec = {
  at: readonly number[];
  size: readonly [number, number];
  label: string;
};

/**
 * The 8 interactive room objects in hut units (1 px = 1 unit before 3D projection).
 * The hut updates `tv`'s `data-at` every frame as the television shoves forward.
 */
const MARKS: Record<RoomMarkAnchor, MarkSpec> = {
  clock: {
    at: [CLOCK[0], CLOCK[1], CLOCK[2] + 22],
    size: [130, 130],
    label: "The clock: how long you have scrolled",
  },
  tally: {
    at: [TALLY.x + TALLY.gap, TALLY.y - 26, CLOCK[2] + 20],
    size: [150, 110],
    label: "The tally marks: videos you’ve seen, including ads",
  },
  tv: {
    at: [355, 250, -600],
    size: [230, 170],
    label: "The TV: the story on air and its source",
  },
  window: {
    at: [-512, 562, -905],
    size: [190, 110],
    label: "The window: data points from views, actions and guesses",
  },
  fire: {
    at: [STOVE[0] + 30, 140, STOVE[2] + 10],
    size: [210, 220],
    label: "The stove: how long you watch each video",
  },
  scale: {
    at: [815, 268, -765],
    size: [130, 180],
    label: "The scales: which side the feed thinks you are on",
  },
  door: {
    at: [830, 60, -300],
    size: [260, 140],
    label: "The door: what advertisers paid to reach you",
  },
  body: {
    at: [EYE[0], 265, 240],
    size: [180, 130],
    label: "Your hands: how likely you are to put the phone down",
  },
};

const PING_MS = 1600;

type WallPlaquesProps = {
  interactive: boolean;
  inspection: Inspection | null;
  pings: Partial<Record<RoomMarkAnchor, number>>;
  now: number;
  showBodyMark: boolean;
  onInspect: (next: Inspection | null) => void;
};

/**
 * Interactive projected marks over the 8 inspectable 3D hut objects.
 * Uses native accessible `<button type="button">` elements so visitors can
 * hover or Tab-focus any changed object to read its live algorithmic metric.
 */
const WallPlaques = forwardRef<HTMLDivElement, WallPlaquesProps>(
  function WallPlaques(
    { interactive, inspection, pings, now, showBodyMark, onInspect },
    ref,
  ) {
    return (
      <div
        className={interactive ? "wall-plaques is-live" : "wall-plaques"}
        ref={ref}
        role="region"
        aria-label="Things in the room you can look at"
      >
        {ROOM_MARK_ANCHORS.map((anchor) => {
          const mark = MARKS[anchor];
          const hiddenBody = anchor === "body" && !showBodyMark;
          const pingAt = pings[anchor];
          const pinging = pingAt !== undefined && now - pingAt < PING_MS;
          const active = inspection?.anchor === anchor;
          const expanded = active && inspection.expanded;
          const classes = ["room-mark"];
          if (interactive && !hiddenBody) classes.push("is-interactive");
          if (active) classes.push("is-hovered");
          if (pinging) classes.push("is-ping");
          if (hiddenBody) classes.push("is-gated");
          return (
            <button
              key={anchor}
              type="button"
              className={classes.join(" ")}
              data-mark={anchor}
              data-at={mark.at.join(",")}
              aria-label={mark.label}
              aria-expanded={expanded}
              aria-describedby={active ? "room-reading" : undefined}
              tabIndex={interactive && !hiddenBody ? 0 : -1}
              style={{ width: mark.size[0], height: mark.size[1] }}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && interactive && !hiddenBody)
                  onInspect({ anchor, input: "mouse", expanded: false });
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse" && active) onInspect(null);
              }}
              onFocus={(event) => {
                if (
                  event.currentTarget.matches(":focus-visible") &&
                  interactive &&
                  !hiddenBody
                )
                  onInspect({ anchor, input: "keyboard", expanded: false });
              }}
              onBlur={() => {
                if (active) onInspect(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && active) {
                  event.preventDefault();
                  onInspect(null);
                }
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (!interactive || hiddenBody) return;
                // Touch has no hover. Tap for a reading, again for details,
                // and once more to close. Mouse and keyboard already have a preview.
                const input =
                  event.detail === 0
                    ? "keyboard"
                    : "pointerType" in event.nativeEvent &&
                        event.nativeEvent.pointerType !== "mouse"
                      ? "touch"
                      : (inspection?.input ?? "touch");
                if (input === "touch" && expanded) onInspect(null);
                else
                  onInspect({
                    anchor,
                    input,
                    expanded: !expanded && (active || input !== "touch"),
                  });
              }}
            >
              <span className="room-mark-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    );
  },
);

export default WallPlaques;
