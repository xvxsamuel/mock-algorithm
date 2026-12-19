import { useLayoutEffect, useRef } from "react";
import { useMedia } from "../hooks/useMedia";
import { topicLabel, type ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import InterestRadar from "./InterestRadar";
import PixelIcon from "./PixelIcon";

const format = new Intl.NumberFormat("en-US");

/** Interpolate between feed samples without rerendering the whole room. */
function DataPoints({ count }: { count: number }) {
  const number = useRef<HTMLSpanElement>(null);
  const displayed = useRef(0);
  const still = useMedia("(prefers-reduced-motion: reduce)");
  useLayoutEffect(() => {
    const element = number.current;
    if (!element) return;
    const start = performance.now();
    const from = displayed.current;
    let frame = 0;
    function draw(now: number) {
      const t = still ? 1 : Math.min(1, Math.max(0, now - start) / 250);
      displayed.current = Math.round(from + (count - from) * t);
      if (element) element.textContent = format.format(displayed.current);
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [count, still]);
  return <span className="hud-count" ref={number} />;
}

function ScanProfile({ profile }: { profile: ProfileState }) {
  const { topTopic, topics, signals } = profile;
  const guess = (key: string) => {
    const slot = profile.slots.find((line) => line.key === key);
    return slot?.open ? slot.value : "—";
  };
  return (
    <HudWindow
      name="HOW IT SEES YOU"
      label="What the feed infers about you"
      className="hud-file"
    >
      <div className="hud-facts">
        <div className="hud-data">
          <PixelIcon name="user" size={40} />
          <div>
            <DataPoints count={signals} />
            <span>DATA POINTS</span>
          </div>
        </div>
        <dl>
          <div className="hud-interest">
            <dt>MAIN INTEREST</dt>
            <dd className={topTopic ? "hud-category" : undefined}>
              {topTopic ? topicLabel(topTopic) : "UNSURE"}
            </dd>
          </div>
          <div>
            <dt>EST. AGE</dt>
            <dd>{guess("age")}</dd>
          </div>
          <div>
            <dt>MOOD</dt>
            <dd>{guess("mood")}</dd>
          </div>
        </dl>
      </div>
      <InterestRadar topics={topics} current={topTopic} notes={[]} profile />
    </HudWindow>
  );
}

export default ScanProfile;
