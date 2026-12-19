import { CATEGORIES } from "../data/categories";
import { topicLabel } from "../hooks/useStory";

// Keep the hook's text readable in simulator transcripts as well as in the HUD.
const labels = new Set([...CATEGORIES.map(topicLabel), "POLITICS"]);

function InterestText({ children }: { children: string }) {
  return children.split(/\b([A-Z]+)\b/).map((word, i) =>
    labels.has(word) ? (
      <span className="hud-category" key={i}>
        {word}
      </span>
    ) : (
      word
    ),
  );
}

export default InterestText;
