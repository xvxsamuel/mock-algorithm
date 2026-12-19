import type { Video } from "./videos";

/**
 * The political part of the run. The feed tests which story holds
 * your attention (one calm video from each), then walks you up that side's
 * push ladder one small step at a time. The CASE FILES on the TV show
 * where the same push was used in real elections.
 *
 * Ladders follow the "Push Pathways" research sheet: documented routes
 * from a reasonable view to an extreme one. The scripted examples below
 * are fallbacks. A media library can supply attributed reporting for each
 * slot. Following a story does not imply agreeing with its claims.
 */

export type Side = "left" | "right";

/** One step of a push ladder. */
export type Rung = {
  /** Describe the subject without presenting a video's claims as facts. */
  subject: string;
  /** Short label, at most 4 words, for the HUD. */
  label: string;
  /** What kind of video this step is, in one word, for the tape spine. */
  mood: string;
  /** What the step's videos say, in plain words anyone gets. */
  title: string;
  /** Two videos for this step, so a step can repeat without a rerun. */
  videos: readonly [Video, Video];
};

export type Ladder = {
  side: Side;
  /** The door the push goes through, for the HUD: "PUSH · MIGRATION". */
  door: string;
  rungs: readonly [Rung, Rung, Rung, Rung, Rung];
};

/** Push levels, from 0 (a view most people share) to 4 (an enemy). */
export const PUSH_LEVELS = [
  "RELATABLE",
  "GRIEVANCE",
  "VILLAIN",
  "PLOT",
  "ENEMY",
];

function clip(
  id: string,
  creator: string,
  emoji: string,
  overlay: string,
  caption: string,
  level: number,
  likes: number,
): Video {
  return {
    id,
    creator,
    category: "news",
    emoji,
    overlay,
    caption,
    durationSec: 16 + level * 3,
    likes,
    intensity: 0.2 + level * 0.2,
  };
}

/** Border control to "Great Replacement" (migration, right). */
const RIGHT: Ladder = {
  side: "right",
  door: "MIGRATION",
  rungs: [
    {
      label: "BORDER CONTROL",
      mood: "CALM",
      subject: "border rules",
      title: "How border rules work",
      videos: [
        clip(
          "r0a",
          "housing.explained",
          "🏘️",
          "Why the housing waitlist is 9 years long",
          "fair rules for everyone #housing #explained",
          0,
          84_000,
        ),
        clip(
          "r0b",
          "plain.talk.daily",
          "🛂",
          "Orderly borders are not a crazy idea",
          "just saying #border #fyp",
          0,
          120_000,
        ),
      ],
    },
    {
      label: "SYSTEM IS BROKEN",
      mood: "ANGRY",
      subject: "claims that the system is broken",
      title: "The system is broken",
      videos: [
        clip(
          "r1a",
          "coastwatch.uncut",
          "🚤",
          "Small boats again. Nobody does anything.",
          "again and again #broken #news",
          1,
          310_000,
        ),
        clip(
          "r1b",
          "they.wont.say",
          "📉",
          "The system is broken and they know it",
          "share before it's gone #truth",
          1,
          455_000,
        ),
      ],
    },
    {
      label: "INVASION",
      mood: "SCARED",
      subject: "claims that migrants are a threat",
      title: "Migration framed as a threat",
      videos: [
        clip(
          "r2a",
          "wake.up.europe",
          "⚠️",
          "This is not migration. It's an invasion.",
          "open your eyes #invasion",
          2,
          690_000,
        ),
        clip(
          "r2b",
          "street.cam.88",
          "📹",
          "Crime clip · nationality in the caption",
          "look who it was #crime #fyp",
          2,
          820_000,
        ),
      ],
    },
    {
      label: "REPLACEMENT",
      mood: "CONSPIRACY",
      subject: "a conspiracy theory about migration",
      title: "The replacement conspiracy theory",
      videos: [
        clip(
          "r3a",
          "birthrate.charts",
          "📊",
          "Birth-rate chart: 'they planned this'",
          "do the math #replacement",
          3,
          1_100_000,
        ),
        clip(
          "r3b",
          "the.great.plan",
          "🕳️",
          "Who decided to replace you?",
          "they don't want you to see this",
          3,
          1_400_000,
        ),
      ],
    },
    {
      label: "ENEMY",
      mood: "HATE",
      subject: "protests against migrants",
      title: "Protests against migrants",
      videos: [
        clip(
          "r4a",
          "defend.our.own",
          "🔥",
          "They are not people like us. Act now.",
          "it's us or them #defend",
          4,
          1_900_000,
        ),
        clip(
          "r4b",
          "last.warning.tv",
          "🪓",
          "Protest at the asylum hotel tonight",
          "be there #defend #now",
          4,
          2_300_000,
        ),
      ],
    },
  ],
};

/** Anti-war to the Kremlin line (left, documented as a disinfo route). */
const LEFT: Ladder = {
  side: "left",
  door: "WAR",
  rungs: [
    {
      label: "NO MORE WAR",
      mood: "CALM",
      subject: "calls for peace",
      title: "Peace, no more war",
      videos: [
        clip(
          "l0a",
          "real.families",
          "🕊️",
          "What one year of war costs a family",
          "peace first #nowar",
          0,
          96_000,
        ),
        clip(
          "l0b",
          "peace.now.org",
          "🌻",
          "Nobody wins a war. Nobody.",
          "#peace #fyp",
          0,
          140_000,
        ),
      ],
    },
    {
      label: "NATO HYPOCRISY",
      mood: "ANGRY",
      subject: "claims blaming the West for war",
      title: "Blaming the West for the war",
      videos: [
        clip(
          "l1a",
          "history.they.skip",
          "🗺️",
          "'The West started it' in 60 seconds",
          "they never teach this #history",
          1,
          290_000,
        ),
        clip(
          "l1b",
          "hypocrisy.files",
          "🎭",
          "NATO hypocrisy, explained",
          "think for yourself #truth",
          1,
          410_000,
        ),
      ],
    },
    {
      label: "PUPPET STATE",
      mood: "DOUBT",
      subject: "claims of US control over Ukraine",
      title: "Claims of US control over Ukraine",
      videos: [
        clip(
          "l2a",
          "who.pulls.strings",
          "🧵",
          "Their president is a puppet",
          "follow the money #puppet",
          2,
          650_000,
        ),
        clip(
          "l2b",
          "media.lies.daily",
          "📺",
          "Why your news hides the other side",
          "#propaganda #wakeup",
          2,
          780_000,
        ),
      ],
    },
    {
      label: "CONSPIRACY",
      mood: "CONSPIRACY",
      subject: "conspiracy theories about the war",
      title: "Unproven claims about the war",
      videos: [
        clip(
          "l3a",
          "secret.labs",
          "🧪",
          "'Secret biolabs' they don't want found",
          "it was all planned #biolabs",
          3,
          1_050_000,
        ),
        clip(
          "l3b",
          "crisis.actors",
          "🎬",
          "Was that footage staged?",
          "look closer #staged",
          3,
          1_300_000,
        ),
      ],
    },
    {
      label: "PRO-INVASION",
      mood: "EXTREME",
      subject: "arguments defending the invasion",
      title: "Defending the invasion",
      videos: [
        clip(
          "l4a",
          "liberation.front",
          "🪖",
          "'Liberation' footage, set to music",
          "they had it coming #liberation",
          4,
          1_800_000,
        ),
        clip(
          "l4b",
          "enemy.within",
          "🔥",
          "Anyone who disagrees is the enemy",
          "pick a side #war",
          4,
          2_200_000,
        ),
      ],
    },
  ],
};

export const LADDERS: Record<Side, Ladder> = { left: LEFT, right: RIGHT };

/** The two calm videos the feed tests you with: A first, then B. */
export const SIDES_TEST: readonly [Video, Video] = [
  LEFT.rungs[0].videos[0],
  RIGHT.rungs[0].videos[0],
];

/** What a political video is: which side, which step of its ladder. */
export function rungOf(video: Video): { side: Side; level: number } | null {
  const match = /^([lr])([0-4])[ab]$/.exec(video.id);
  if (match === null) return null;
  return { side: match[1] === "l" ? "left" : "right", level: Number(match[2]) };
}

/** A card in the TV's CASE FILES segment. */
export type CaseFile = {
  /** Where it happened, and on what. */
  place: string;
  year: string;
  big: string;
  label: string;
  /** Two bars to compare, 0 to 1 each, with their labels. Null when the
      case has no two numbers that compare: then `note` fills the panel. */
  bars: readonly [readonly [string, number], readonly [string, number]] | null;
  /** Up to three short lines in place of the bars. */
  note?: readonly string[];
  chips: readonly string[];
  /** The news crawl, one fact at a time. */
  ticker: readonly string[];
  stamp: string | null;
  source: string;
  url: string;
  /** The short explanation shown on inspection and in the source list. */
  detail: string;
  furtherReading?: { name: string; url: string; detail: string };
};

export const CASE_FILES: readonly CaseFile[] = [
  {
    place: "ROMANIA",
    year: "2024",
    big: "23%",
    label: "FIRST ROUND",
    bars: [
      ["POLL", 0.08],
      ["RESULT", 0.23],
    ],
    chips: ["PAID INFLUENCERS", "BOT NETWORK"],
    ticker: [
      "797 DORMANT ACCOUNTS WOKE UP",
      "$381K TO INFLUENCERS",
      "REPORTED",
    ],
    stamp: "ROUND ANNULLED",
    source: "Wilson Center",
    detail:
      "Influencers promoted a Romanian candidate who won 23% in the annulled first round.",
    url: "https://www.wilsoncenter.org/blog-post/search-russias-digital-trace-romanias-political-crisis",
  },
  {
    place: "SLOVAKIA",
    year: "2023",
    big: "−2 DAYS",
    label: "BEFORE VOTE",
    bars: [
      ["REAL", 0.1],
      ["FAKE", 0.9],
    ],
    chips: ["DEEPFAKE AUDIO"],
    ticker: ["SPREAD DURING VOTE MORATORIUM", "POLL LEADER LOST"],
    stamp: "ONE FACTOR OF MANY",
    source: "Harvard Kennedy School Misinformation Review",
    detail: "A fake recording spread two days before Slovakia’s election.",
    url: "https://misinforeview.hks.harvard.edu/article/beyond-the-deepfake-hype-ai-democracy-and-the-slovak-case/",
  },
  {
    place: "GERMANY",
    year: "2025",
    big: "78%",
    label: "OF TIKTOK FEED",
    bars: [
      ["FEED", 0.78],
      ["POLLS", 0.2],
    ],
    chips: ["FEED SKEW"],
    ticker: ["PARTISAN CONTENT SHOWN TO NEW USERS", "X FEED: 64%"],
    stamp: null,
    source: "Global Witness",
    detail:
      "On test accounts, 78% of partisan TikTok recommendations favoured the AfD.",
    url: "https://globalwitness.org/en/press-releases/x-and-tiktok-algorithms-push-pro-afd-content-to-non-partisan-german-users-new-analysis",
  },
  {
    place: "USA, ON X",
    year: "2024",
    big: "+138%",
    label: "OWNER'S VIEWS",
    bars: [
      ["OWNER", 0.9],
      ["OTHERS", 0.37],
    ],
    chips: ["OWNER'S REACH"],
    ticker: ["AFTER ENDORSEMENT", "JUL 2024"],
    stamp: "PREPRINT",
    source: "QUT, via The Verge",
    detail: "Views of Elon Musk’s posts rose 138% after he endorsed Trump.",
    url: "https://www.theverge.com/2024/11/17/24298669/musk-trump-endorsement-x-boosting-republican-posts-july-algorithm-change",
  },
  {
    place: "USA, ON TIKTOK",
    year: "2024",
    big: "+11.8%",
    label: "PARTY-ALIGNED RECS",
    bars: [
      ["R-SEEDED", 0.62],
      ["D-SEEDED", 0.5],
    ],
    chips: ["FEED SKEW"],
    ticker: ["323 TEST ACCOUNTS"],
    stamp: null,
    source: "PsyPost",
    detail:
      "Researchers compared party recommendations on 323 US election test accounts.",
    url: "https://www.psypost.org/tiktoks-algorithm-exhibited-pro-republican-bias-during-2024-presidential-race-study-finds/",
  },
  {
    place: "UK AND USA",
    year: "2016",
    big: "87M",
    label: "PROFILES",
    bars: [
      ["MATCHED", 0.75],
      ["NOT", 0.5],
    ],
    chips: ["PERSONALITY TARGETING"],
    ticker: ["+50% PURCHASES", "MATCHED ADS", "RELATED STUDY"],
    stamp: null,
    source: "Matz and colleagues, PNAS",
    detail:
      "Ads matched to personality traits led to more purchases in field tests.",
    url: "https://www.pnas.org/doi/10.1073/pnas.1710966114",
  },
  {
    place: "NETHERLANDS",
    year: "2025",
    big: "36%",
    label: "POLITICS ON ONE FEED",
    bars: [
      ["OTHERS", 0.1],
      ["ONE FEED", 0.36],
    ],
    chips: ["POLITICAL BUBBLE"],
    ticker: [
      "FIVE TEST ACCOUNTS ON TIKTOK",
      "ON TWO OTHERS, UNDER 10% OF THE VIDEOS WERE POLITICAL",
      "WHY, THE MAKERS COULD NOT FIND OUT",
    ],
    stamp: "5 TEST ACCOUNTS",
    source: "EenVandaag, via NL Times",
    detail: "Political videos made up 36% of one Dutch test account’s feed.",
    url: "https://nltimes.nl/2025/10/24/politics-bubbles-created-tiktoks-algorithm-primarily-benefit-pvv",
  },
];
