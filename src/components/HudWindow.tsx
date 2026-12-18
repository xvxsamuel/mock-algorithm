import type { ReactNode } from "react";

type HudWindowProps = {
  /** Short panel title. */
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

/** Shared frame for readings, the profile and room inspection. */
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
      <p className="hud-stamp">
        <span>{name}</span>
        {end && <small>{end}</small>}
      </p>
      {children}
    </section>
  );
}

export default HudWindow;
