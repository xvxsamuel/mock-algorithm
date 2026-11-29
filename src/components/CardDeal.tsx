import type { CardFace } from "../hooks/useStory";
import StoryCard, { CardBack } from "./StoryCard";
import "./CardDeal.css";

type CardDealProps = {
  /** Cards still face down in the stack. */
  left: number;
  /** The card face up right now, or null. */
  showing: CardFace | null;
  /** YOU waits for this. */
  onContinue: () => void;
};

/** The stack of face-down cards beside the phone, and the one just dealt. */
function CardDeal({ left, showing, onContinue }: CardDealProps) {
  return (
    <div className="card-deal">
      {left > 0 && (
        <div className="card-stack" aria-label={`${left} cards left`}>
          {Array.from({ length: Math.min(left, 4) }, (_, i) => (
            <div
              key={i}
              className="card-stack-back"
              style={{ translate: `${-i * 2}px ${-i * 4}px` }}
            >
              <CardBack width={72} tilt={4} />
            </div>
          ))}
          <span className="card-stack-count">{left}</span>
        </div>
      )}
      {showing && (
        <div className="card-dealt" key={showing.id} role="status">
          <StoryCard
            face={showing}
            width={170}
            tilt={showing.id === "you" ? 3 : 5}
          />
          {showing.id === "you" ? (
            <button
              type="button"
              className="card-continue"
              onClick={onContinue}
            >
              CONTINUE
            </button>
          ) : (
            <button
              type="button"
              className="card-skip"
              onClick={onContinue}
              aria-label="Put the card away"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default CardDeal;
