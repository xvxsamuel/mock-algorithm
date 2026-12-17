import type { Category } from "./categories";
import type { Video } from "./videos";

/**
 * Guesses about you (from the You lens) that advertisers pay extra for.
 * Ad platforms sell audiences by interests, behaviour and device; these
 * stand in for the "moments" and states ads are aimed at.
 */
export type Weakness = "restless" | "ready to buy" | "16–24" | "over your plan";

/** A fictional brand that bids for your next ad slot. */
export type Advertiser = {
  id: string;
  brand: string;
  emoji: string;
  category: Category;
  /** € per 1,000 views it bids for anyone at all. */
  base: number;
  /** What about you it pays extra for, in € per 1,000 views. */
  extra: { weakness: Weakness; premium: number };
  /** The button on its ad. */
  cta: string;
  /** Its ad, shown in the feed like any video. */
  ad: Video;
};

/** Complete 8-topic fictional advertiser roster (one brand per organic topic). */
export const ADVERTISERS: readonly Advertiser[] = [
  advertiser({
    id: "fitfuel",
    brand: "FitFuel",
    emoji: "🥤",
    category: "fitness",
    base: 2.6,
    extra: { weakness: "ready to buy", premium: 3.0 },
    cta: "Shop now",
    overlay: "Shredded in 30 days. Guaranteed.",
  }),
  advertiser({
    id: "quickcash",
    brand: "QuickCash",
    emoji: "💸",
    category: "finance",
    base: 2.0,
    extra: { weakness: "over your plan", premium: 4.4 },
    cta: "Apply now",
    overlay: "€500 in 5 minutes. No questions.",
  }),
  advertiser({
    id: "glowlab",
    brand: "GlowLab",
    emoji: "✨",
    category: "beauty",
    base: 2.4,
    extra: { weakness: "16–24", premium: 2.8 },
    cta: "Shop now",
    overlay: "Your skin, but filtered. For real.",
  }),
  advertiser({
    id: "lootlegends",
    brand: "LootLegends",
    emoji: "🐉",
    category: "gaming",
    base: 2.2,
    extra: { weakness: "restless", premium: 3.6 },
    cta: "Install",
    overlay: "10 free legendary chests. Pull now.",
  }),
  advertiser({
    id: "pawbox",
    brand: "PawBox",
    emoji: "🦴",
    category: "animals",
    base: 2.3,
    extra: { weakness: "ready to buy", premium: 2.2 },
    cta: "Shop now",
    overlay: "Your dog deserves this. Subscribe & save",
  }),
  advertiser({
    id: "flycheap",
    brand: "FlyCheap",
    emoji: "✈️",
    category: "travel",
    base: 2.5,
    extra: { weakness: "ready to buy", premium: 1.8 },
    cta: "Book now",
    overlay: "Get out of here. Flights from €19",
  }),
  advertiser({
    id: "laughpass",
    brand: "LaughPass",
    emoji: "🎟️",
    category: "comedy",
    base: 2.1,
    extra: { weakness: "restless", premium: 2.6 },
    cta: "Watch free",
    overlay: "Every stand-up special uncut. First month €0.",
  }),
  advertiser({
    id: "prepbox",
    brand: "PrepBox",
    emoji: "🥘",
    category: "cooking",
    base: 2.3,
    extra: { weakness: "ready to buy", premium: 2.4 },
    cta: "Try first box",
    overlay: "15-minute dinners at your door. 50% off tonight.",
  }),
];

/** The advertiser behind an ad, or undefined for a normal video. */
export function advertiserOf(video: Video): Advertiser | undefined {
  return ADVERTISERS.find(
    (entry) =>
      entry.ad.id === video.id || video.id.startsWith(`${entry.ad.id}-`),
  );
}

/** Legacy type kept for #split compatibility; undisclosed paid posts are retired. */
export type PaidPost = { brand: string; emoji: string };

/** Retired: only transparent auctioned ads enter the feed. */
export function paidPostOf(_video: Video): PaidPost | undefined {
  void _video;
  return undefined;
}

/** An advertiser with its ad, a 10-second video in its topic. */
function advertiser(
  spec: Omit<Advertiser, "ad"> & { overlay: string; aiGenerated?: boolean },
): Advertiser {
  const { overlay, aiGenerated, ...rest } = spec;
  return {
    ...rest,
    ad: {
      id: `ad-${spec.id}`,
      creator: spec.id,
      category: spec.category,
      emoji: spec.emoji,
      overlay,
      caption: `${spec.brand}. Limited time only.`,
      sound: `Promoted music - ${spec.brand}`,
      durationSec: 10,
      likes: 12_400,
      intensity: 0.38,
      ...(aiGenerated ? { aiGenerated: true } : {}),
    },
  };
}
