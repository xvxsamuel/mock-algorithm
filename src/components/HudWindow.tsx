import type { ReactNode } from "react";

type HudWindowProps = {
  /** Burnt small into the board's top: what the board is, as a noun. */
  name: string;
  /** Beside the name: a count or a step. */
  end?: string;
  /** Red: the one thing that is being done to you now. */
  hot?: boolean;
  /** Cyan: something it learned. */
  learned?: boolean;
  /** It shows more when you point at it or tab to it. */
  expands?: boolean;
  label: string;
  className?: string;
  children: ReactNode;
};

/**
 * A board from the hut's own wood, nailed together and held up by the
 * goop that grows out of the room (ScanLayer draws that). Quiet by
 * default, so what is on it leads; red only for the thing that just
 * happened.
 */
function HudWindow({
  name,
  end,
  hot = false,
  learned = false,
  expands = false,
  label,
  className,
  children,
}: HudWindowProps) {
  const classes = ["hud-win"];
  if (hot) classes.push("is-hot");
  if (learned) classes.push("is-learned");
  if (expands) classes.push("can-open");
  if (className) classes.push(className);
  return (
    <section
      className={classes.join(" ")}
      aria-label={label}
      tabIndex={expands ? 0 : undefined}
    >
      <i className="hud-nails" aria-hidden="true" />
      <p className="hud-stamp">
        <span>{name}</span>
        {end && <small>{end}</small>}
      </p>
      {children}
    </section>
  );
}

export default HudWindow;
