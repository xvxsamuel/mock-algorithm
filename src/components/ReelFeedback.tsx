import { perView, type Bid } from "../algorithm/market";
import type { Feedback } from "../hooks/useReelFeedback";
import { topicLabel } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import PixelIcon from "./PixelIcon";
import PushLadder from "./PushLadder";

function targeting(bid: Bid): string {
  const extra = {
    "16–24": "estimated age (16–24)",
    "ready to buy": "shopping signals",
    restless: "fast scrolling",
    "over your plan": "extra viewing time",
  };
  const reasons = [];
  if (bid.interest > 0)
    reasons.push(
      `interest in ${topicLabel(bid.advertiser.category).toLowerCase()}`,
    );
  if (bid.premium > 0) reasons.push(extra[bid.advertiser.extra.weakness]);
  return reasons.length
    ? `Bid raised by ${reasons.join(" and ")}.`
    : "The base bid won. No targeting bonus.";
}

/** A feed decision or an active rabbit-hole test. */
function ReelFeedback({ feedback }: { feedback: Feedback }) {
  if (feedback.kind === "layer") return <PushLadder descent={feedback} />;
  if (feedback.kind === "ad") {
    const { sponsor, bid } = feedback;
    return (
      <HudWindow
        name="WHY THIS AD?"
        end="SIMULATED"
        label="Why this ad?"
        className="hud-ad"
      >
        <h3>
          <PixelIcon name="coin" size={24} />
          {sponsor}
        </h3>
        <p>{targeting(bid)}</p>
        <dl>
          <div>
            <dt>Bid vs. base</dt>
            <dd>{(bid.total / bid.anyone).toFixed(2)}×</dd>
          </div>
          <div>
            <dt>Cost per view</dt>
            <dd>€{perView(bid).toFixed(5)}</dd>
          </div>
        </dl>
      </HudWindow>
    );
  }
  const experiment = feedback.title === "TEST RESULT";
  return (
    <HudWindow
      name={experiment ? "FEED TEST" : "FEED LOG"}
      end={experiment ? "INTENSITY" : topicLabel(feedback.topic)}
      label={experiment ? "Intensity test result" : "Why you saw that reel"}
      className={experiment ? "hud-reel" : "hud-reel has-category"}
      learned
    >
      <h3>
        <PixelIcon name={experiment ? "scales" : feedback.topic} size={22} />
        {feedback.title}
      </h3>
      <p>{feedback.reason}</p>
      <strong>{feedback.result}</strong>
    </HudWindow>
  );
}

export default ReelFeedback;
