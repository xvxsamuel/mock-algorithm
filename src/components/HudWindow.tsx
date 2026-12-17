import type { ReactNode } from "react";

type HudWindowProps = {
  /** The name plate on the frame's top edge, as a noun. */
  name: string;
  /** A second plate on the right: a count or a step. */
  end?: string;
  /** Red frame: the one thing that just happened. */
  hot?: boolean;
  /** Cyan plate: something it learned. */
  learned?: boolean;
  label: string;
  className?: string;
  children: ReactNode;
};

/**
 * A game window: a muted frame with rivets in the corners and a name
 * plate on its top edge. Quiet by default, so what is inside leads; red
 * only for the thing that just happened.
 */
function HudWindow({
  name,
  end,
  hot = false,
  learned = false,
  label,
  className,
  children,
}: HudWindowProps) {
  const classes = ["hud-win"];
  if (hot) classes.push("is-hot");
  if (learned) classes.push("is-learned");
  if (className) classes.push(className);
  return (
    <section className={classes.join(" ")} aria-label={label}>
      <i className="hud-rivets" aria-hidden="true" />
      <span className="hud-plate">{name}</span>
      {end && <span className="hud-plate is-end">{end}</span>}
      {children}
    </section>
  );
}

export default HudWindow;
