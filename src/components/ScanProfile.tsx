import { topicLabel, type ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import InterestRadar from "./InterestRadar";
import PixelIcon from "./PixelIcon";

const format = new Intl.NumberFormat("en-US");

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
            <span className="hud-count">{format.format(signals)}</span>
            <span>{signals === 1 ? "DATA POINT" : "DATA POINTS"}</span>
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
