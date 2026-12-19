import { winnerOf, type Auction } from "../algorithm/market";
import type { Video } from "../data/videos";
import AdCost from "./AdCost";
import "./AdSheet.css";

type AdSheetProps = {
  video: Video;
  auction: Auction;
  onClose: () => void;
};

function AdSheet({ video, auction, onClose }: AdSheetProps) {
  const winner = winnerOf(auction);
  return (
    <section className="ad-sheet" role="dialog" aria-label="Why this ad?">
      <h2>Why this ad?</h2>
      <AdCost bid={winner} showBidder />
      {video.sponsorName && (
        <p>
          {video.adKind === "brand"
            ? `${video.sponsorName} posted this commercial on its own channel.`
            : `@${video.creator} labeled this post as an ad for ${video.sponsorName}.`}
        </p>
      )}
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
