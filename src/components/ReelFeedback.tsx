import type { Feedback } from "../hooks/useReelFeedback";
import AdCost from "./AdCost";
import HudWindow from "./HudWindow";
import InterestText from "./InterestText";
import PixelIcon from "./PixelIcon";
import PushLadder from "./PushLadder";

/** A feed decision or an active rabbit-hole test. */
function ReelFeedback({ feedback }: { feedback: Feedback }) {
  if (feedback.kind === "layer") return <PushLadder descent={feedback} />;
  if (feedback.kind === "ad") {
    return (
      <HudWindow name="WHY THIS AD?" label="Why this ad?" className="hud-ad">
        <h3>
          <PixelIcon name="coin" size={24} />
          {feedback.sponsor}
        </h3>
        <AdCost bid={feedback.bid} />
      </HudWindow>
    );
  }
  const experiment = feedback.title === "TEST RESULT";
  return (
    <HudWindow
      name={experiment ? "FEED TEST" : "FEED LOG"}
      label={experiment ? "Intensity test result" : "Why you saw that reel"}
      className="hud-reel"
      learned
    >
      <h3>
        <PixelIcon name={experiment ? "scales" : feedback.topic} size={22} />
        {experiment ? "INTENSITY" : feedback.title}
      </h3>
      <p>
        <InterestText>{feedback.reason}</InterestText>
      </p>
      <strong>{feedback.result}</strong>
    </HudWindow>
  );
}

export default ReelFeedback;
