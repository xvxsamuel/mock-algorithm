import { perView, type Bid } from "../algorithm/market";
import { adExtra } from "../hooks/useStory";
import InterestText from "./InterestText";

/** The post can have a real sponsor. Only the fictional bidder pays here. */
function AdCost({
  bid,
  showBidder = false,
}: {
  bid: Bid;
  showBidder?: boolean;
}) {
  const extra = adExtra(bid);
  return (
    <>
      <p>
        It cost {showBidder && <strong>{bid.advertiser.brand} </strong>}
        <strong>€{perView(bid).toFixed(5)}</strong> to show you this ad.
      </p>
      {extra && (
        <p>
          <InterestText>{extra}</InterestText>
        </p>
      )}
    </>
  );
}

export default AdCost;
