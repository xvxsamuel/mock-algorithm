import type { ReactNode } from "react";

type HudWindowProps = {
  /** Short panel title. */
  name: string;
  /** Supporting label below the title. */
  end?: string;
  /** Coral marks a change made by the feed. */
  hot?: boolean;
  /** Green marks something the feed learned. */
  learned?: boolean;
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
      <p className="hud-stamp">
        <span>{name}</span>
        {end && <small>{end}</small>}
      </p>
      {children}
    </section>
  );
}

export default HudWindow;
