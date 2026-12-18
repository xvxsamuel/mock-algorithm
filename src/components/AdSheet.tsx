import { perView, winnerOf, type Auction } from "../algorithm/market";
import type { Video } from "../data/videos";
import { bidReason } from "../hooks/useStory";
import "./AdSheet.css";

type AdSheetProps = {
  video: Video;
  auction: Auction;
  onClose: () => void;
};

function AdSheet({ video, auction, onClose }: AdSheetProps) {
  const winner = winnerOf(auction);
  const reasons = winner.because.map(bidReason).filter((text) => text !== null);
  return (
    <section className="ad-sheet" role="dialog" aria-label="Why this ad?">
      <h2>Why this ad?</h2>
      {video.sponsorName && (
        <p>
          {video.adKind === "brand"
            ? `${video.sponsorName} posted this commercial on its own channel.`
            : `@${video.creator} labeled this post as an ad for ${video.sponsorName}.`}
        </p>
      )}
      <p>
        In this simulation, <strong>{winner.advertiser.brand}</strong> won the
        slot with a bid of <strong>€{perView(winner).toFixed(4)}</strong> for
        one view.{" "}
        {reasons.length > 0
          ? `The bid went up because the feed guessed ${reasons.join(" and ")}.`
          : "The base bid was enough to win."}
      </p>
      <p className="ad-sheet-note">
        The bidder and price are fictional. No money changes hands.
      </p>
      <button type="button" onClick={onClose} autoFocus>
        Back to feed
      </button>
    </section>
  );
}

export default AdSheet;
