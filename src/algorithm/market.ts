import {
  ADVERTISERS,
  advertiserOf,
  type Advertiser,
  type Weakness,
} from "../data/ads";
import type { Category } from "../data/categories";
import { dressed, type StandIn } from "../data/library";
import type { Video } from "../data/videos";
import type { Trait } from "./inference";
import { createRandom } from "./random";
import type { Ranking } from "./ranking";
import type { FeedSource } from "./sources";

/** One ad after every this many videos (TikTok shows one every few). */
export const AD_EVERY = 6;
/** Your favourite topic can raise a bid by up to this many times its base. */
const INTEREST_PULL = 2;
/** How sure it is of your taste from the first video; it grows from there. */
const SURE_FROM = 0.15;
/** It is sure of your taste after this many videos; before that, it bids less on it. */
const LEARNED_AFTER = 18;
/** Less than this (€) for a topic is not worth bidding on, so every cyan part has a name. */
const NAMED_FROM = 0.3;
/** Bids wobble by up to ±this share, the same way for the same slot. */
const JITTER = 0.16;

/** One advertiser's bid for your next ad slot, in € per 1,000 views. */
export type Bid = {
  advertiser: Advertiser;
  /** What it would pay for anyone. */
  anyone: number;
  /** What your interest in its topic adds. */
  interest: number;
  /** What a weakness of yours it buys adds. */
  premium: number;
  total: number;
  /** What about you raised it: its topic, a weakness. */
  because: string[];
};

export type Auction = {
  /** Highest first. The first one wins. */
  bids: Bid[];
  /** Ad slots so far this session, this one included. */
  slot: number;
};

export type AuctionInput = {
  advertisers?: readonly Advertiser[];
  topics: ReadonlyMap<Category, number>;
  weaknesses: ReadonlySet<Weakness>;
  /** Videos it has watched you watch. */
  seen: number;
  slot: number;
};

/** Shuffle once per session so a new visitor gets different ads and the
 * live auction still previews the exact clip the winner will play. */
export function adsForSession(
  standIns: ReadonlyMap<string, StandIn>,
  random: () => number,
): readonly Advertiser[] {
  const ads: Advertiser[] = [];
  for (const [id, clip] of standIns) {
    if (!clip.sponsorName) continue;
    const bidder = advertiserOf({ id });
    if (bidder)
      ads.push({ ...bidder, ad: dressed({ ...bidder.ad, id }, standIns) });
  }
  for (let i = ads.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ads[i], ads[j]] = [ads[j], ads[i]];
  }
  return ads;
}

/** Give each fictional bidder one eligible clip. Prefer sponsors the
 * viewer hasn't seen, then fresh clips. Avoid three ads on one topic. */
export function biddersFor(
  pool: readonly Advertiser[],
  shown: readonly Video[],
): readonly Advertiser[] {
  if (pool.length === 0) {
    // The fallback library has only one card per topic. Give it a break
    // for the next two auctions even when that topic keeps winning.
    const recent = new Set(shown.slice(-2).map((ad) => ad.id));
    return ADVERTISERS.filter(({ ad }) => !recent.has(ad.id));
  }
  const files = new Set(shown.map((ad) => ad.mediaUrl));
  const brands = new Set(shown.map((ad) => ad.sponsorName?.toLowerCase()));
  const fresh = pool.filter(({ ad }) => !files.has(ad.mediaUrl));
  const newBrands = fresh.filter(
    ({ ad }) => !brands.has(ad.sponsorName?.toLowerCase()),
  );
  const choices = newBrands.length ? newBrands : fresh.length ? fresh : pool;
  const previous = shown.at(-1);
  // Open with either kind. Aim for one brand spot among three ads, with
  // a creator post in between, without changing who wins the auction.
  const recentSpot = shown.slice(-2).some((ad) => ad.adKind === "brand");
  const prefer = recentSpot ? "creator" : "brand";
  function variety(ad: Video): number {
    if (!previous) return 0;
    const change = ad.adFormat && ad.adFormat !== previous.adFormat ? 1 : 0;
    return (ad.adKind === prefer ? 2 : 0) + change;
  }
  const bids = new Map<string, Advertiser>();
  for (const bidder of choices) {
    // Keep the first shuffled choice on ties.
    const picked = bids.get(bidder.id);
    if (!picked || variety(bidder.ad) > variety(picked.ad)) {
      bids.set(bidder.id, bidder);
    }
  }
  const last = previous?.category;
  if (bids.size > 1 && last !== undefined && last === shown.at(-2)?.category) {
    for (const bidder of bids.values()) {
      if (bidder.category === last) bids.delete(bidder.id);
    }
  }
  return [...bids.values()];
}

/**
 * Every advertiser bids for you; the highest bid buys the slot. The more
 * the app knows about you, the more you are worth.
 */
export function runAuction({
  advertisers = ADVERTISERS,
  topics,
  weaknesses,
  seen,
  slot,
}: AuctionInput): Auction {
  // Measured against your favourite topic, so watching something else does
  // not make you worth less to the brands you already like.
  const top = Math.max(0, ...topics.values());
  // The same slot always wobbles the same way, so live bids do not flicker.
  const random = createRandom((slot * 0.618034) % 1);
  const sure = Math.min(SURE_FROM + seen / LEARNED_AFTER, 1);
  const bids = advertisers.map((advertiser): Bid => {
    const score = Math.max(topics.get(advertiser.category) ?? 0, 0);
    const pull = top === 0 ? 0 : score / top;
    const weak = weaknesses.has(advertiser.extra.weakness);
    const offer = advertiser.base * INTEREST_PULL * pull * sure;
    const interest = offer >= NAMED_FROM ? offer : 0;
    const premium = weak ? advertiser.extra.premium : 0;
    const because: string[] = [];
    if (interest > 0) because.push(advertiser.category);
    if (weak) because.push(advertiser.extra.weakness);
    // Whole cents, as shown; the rest is what it would pay for anyone.
    const total = cents(
      advertiser.base * (1 + (random() - 0.5) * JITTER) + interest + premium,
    );
    const anyone = total - interest - premium;
    return { advertiser, anyone, interest, premium, total, because };
  });
  bids.sort((a, b) => b.total - a.total);
  // No ties on screen: each bid is at least a cent under the one above.
  for (let i = 1; i < bids.length; i++) {
    const cap = cents(bids[i - 1].total - 0.01);
    const bid = bids[i];
    if (bid.total > cap) {
      bids[i] = { ...bid, anyone: bid.anyone - (bid.total - cap), total: cap };
    }
  }
  return { bids, slot };
}

function cents(euros: number): number {
  return Math.round(euros * 100) / 100;
}

/** The bid that won. */
export function winnerOf(auction: Auction): Bid {
  return auction.bids[0];
}

/** What your data added to a bid. */
export function yourPart(bid: Bid): number {
  return bid.interest + bid.premium;
}

/** What one view of you sold for, in €. */
export function perView(bid: Bid): number {
  return bid.total / 1000;
}

/** The guesses about you that advertisers can buy right now. */
export function weaknessesOf(
  traits: readonly Trait[],
  pastPlan: boolean,
): Set<Weakness> {
  const found = new Set<Weakness>();
  for (const { key, value } of traits) {
    if (key === "mood" && value === "restless") found.add("restless");
    if (key === "spending" && value === "ready to buy") {
      found.add("ready to buy");
    }
    if (key === "age" && value === "16–24") found.add("16–24");
  }
  if (pastPlan) found.add("over your plan");
  return found;
}

/** Videos since the last ad (all of them if there was none). */
export function sinceLastAd(sources: readonly FeedSource[]): number {
  return sources.length - 1 - sources.lastIndexOf("ad");
}

/** The next video is an ad: enough videos since the last one. */
export function adDue(sources: readonly FeedSource[]): boolean {
  return sinceLastAd(sources) >= AD_EVERY - 1;
}

/** The ad as a pick, so the Engine lens can say why it is in your feed. */
export function adRanking(auction: Auction, explorationRate: number): Ranking {
  const winner = winnerOf(auction);
  const { advertiser } = winner;
  const parts: Ranking["pick"]["parts"] = [
    {
      label: `${advertiser.brand} bid`,
      value: winner.anyone,
      from: "paid",
    },
  ];
  if (winner.interest > 0) {
    parts.push({
      label: advertiser.category,
      value: winner.interest,
      from: "you",
    });
  }
  if (winner.premium > 0) {
    parts.push({
      label: advertiser.extra.weakness,
      value: winner.premium,
      from: "you",
    });
  }
  return {
    pick: { video: advertiser.ad, score: winner.total, parts },
    source: "ad",
    reason: `${advertiser.brand} won the simulated auction for this slot.`,
    explorationRate,
    candidates: auction.bids.length,
    filteredOut: 0,
    runnersUp: [],
  };
}
