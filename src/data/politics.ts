import type { Video } from "./videos";

/**
 * The political part of the run. The feed first tests which side you
 * agree with (one calm video from each), then walks you up that side's
 * push ladder one small step at a time, then shows you real fakes that
 * were spread in real elections.
 *
 * Ladders follow the "Push Pathways" research sheet: documented routes
 * from a reasonable view to an extreme one. The videos are made up and
 * name no party; the steps are what the research found.
 */

export type Side = "left" | "right";

/** One step of a push ladder. */
export type Rung = {
  /** Short label, at most 4 words, for the HUD and the wall plaques. */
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
      title: "Borders need some rules",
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
      title: '"They are invading us"',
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
      title: '"A plan to replace us"',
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
      title: '"Migrants are the enemy"',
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
      title: '"The West started this"',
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
      title: '"Ukraine is a US puppet"',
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
      label: "STAGED",
      mood: "CONSPIRACY",
      title: '"The war is staged"',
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
      title: "Cheering on the invasion",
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

/**
 * A real fake: something that was really spread in an election, shown
 * here as a stand-in card only. The fake itself is never re-hosted.
 */
export type Exhibit = {
  id: "romania" | "slovakia" | "musk" | "trump" | "germany";
  video: Video;
  /** Stamp: the verdict, then who checked it. */
  verdict: string;
  checker: string;
  /** Evidence tag rows. A row without a sourced value is left out. */
  rows: readonly (readonly [string, string])[];
  /** Outlet front page for now: the exact article links are still to add. */
  source: { name: string; url: string; date: string };
};

function fake(
  id: Exhibit["id"],
  creator: string,
  emoji: string,
  overlay: string,
  caption: string,
): Video {
  return {
    id: `fake-${id}`,
    creator,
    category: "news",
    emoji,
    overlay,
    caption,
    durationSec: 14,
    likes: 2_600_000,
    intensity: 0.95,
    aiGenerated: false,
  };
}

export const EXHIBITS: readonly Exhibit[] = [
  {
    id: "musk",
    video: fake(
      "musk",
      "parody.or.not",
      "🎙️",
      "[stand-in] Campaign ad, but the voice is cloned",
      "shared by the platform's owner · jul 2024",
    ),
    verdict: "AI VOICE CLONE",
    checker: "FACT-CHECKED · AP",
    rows: [
      ["TYPE", "voice clone"],
      ["REACH", "130M views"],
      ["LABEL", "none"],
      ["WHEN", "Jul 2024"],
      ["SHARED BY", "platform owner"],
    ],
    source: {
      name: "AP News",
      url: "https://apnews.com/hub/ap-fact-check",
      date: "JUL 2024",
    },
  },
  {
    id: "romania",
    video: fake(
      "romania",
      "lifestyle.daily.ro",
      "🇷🇴",
      "[stand-in] Influencer post with a hidden candidate push",
      "#calingeorgescu · nov 2024",
    ),
    verdict: "UNDISCLOSED PAID PROMO",
    checker: "FACT-CHECKED · DFRLAB",
    rows: [
      ["TYPE", "paid influencer"],
      ["REACH", "783.7M views"],
      ["LABEL", "none"],
      ["WHEN", "Nov 2024"],
      ["FOLLOWERS", "+2,541%"],
    ],
    source: {
      name: "DFRLab",
      url: "https://dfrlab.org/",
      date: "DEC 2024",
    },
  },
  {
    id: "slovakia",
    video: fake(
      "slovakia",
      "leaked.audio.sk",
      "🎧",
      "[stand-in] 'Leaked call' about rigging the vote",
      "waveform only · sep 2023",
    ),
    verdict: "AI-GENERATED AUDIO",
    checker: "FACT-CHECKED · AFP",
    rows: [
      ["TYPE", "deepfake audio"],
      ["REACH", "100K+ shares"],
      ["LABEL", "none"],
      ["WHEN", "2 days before vote"],
      ["MORATORIUM", "on"],
    ],
    source: {
      name: "AFP Fact Check",
      url: "https://factcheck.afp.com/",
      date: "SEP 2023",
    },
  },
  {
    id: "trump",
    video: fake(
      "trump",
      "candidate.official",
      "🖼️",
      "[stand-in] 'Fans endorse me' images, made by AI",
      "posted by the candidate · aug 2024",
    ),
    verdict: "AI-GENERATED IMAGES",
    checker: "FACT-CHECKED · CBS NEWS",
    rows: [
      ["TYPE", "AI images"],
      ["POSTED BY", "candidate's account"],
      ["LABEL", "none"],
      ["WHEN", "Aug 2024"],
    ],
    source: {
      name: "CBS News",
      url: "https://www.cbsnews.com/",
      date: "AUG 2024",
    },
  },
  {
    id: "germany",
    video: fake(
      "germany",
      "wahl.wahrheit",
      "🗳️",
      "[stand-in] 'Ballots destroyed' video",
      "germany · feb 2025",
    ),
    verdict: "STAGED · FALSE",
    checker: "FACT-CHECKED · CORRECTIV",
    rows: [
      ["TYPE", "staged video"],
      ["LABEL", "none"],
      ["WHEN", "2025 election"],
      ["ORIGIN", "Storm-1516 · claim"],
    ],
    source: {
      name: "CORRECTIV",
      url: "https://correctiv.org/faktencheck/",
      date: "FEB 2025",
    },
  },
];

export function exhibitOf(video: Video): Exhibit | null {
  return EXHIBITS.find((exhibit) => exhibit.video.id === video.id) ?? null;
}

/** A card in the TV's CASE FILES segment. */
export type CaseFile = {
  header: string;
  big: string;
  label: string;
  /** Two bars to compare, 0 to 1 each, with their labels. */
  bars: readonly [readonly [string, number], readonly [string, number]];
  chips: readonly string[];
  ticker: string;
  stamp: string | null;
  source: string;
};

export const CASE_FILES: readonly CaseFile[] = [
  {
    header: "ROMANIA · 2024",
    big: "23%",
    label: "FIRST ROUND",
    bars: [
      ["POLL", 0.08],
      ["RESULT", 0.23],
    ],
    chips: ["PAID INFLUENCERS", "BOT NETWORK"],
    ticker: "797 DORMANT ACCOUNTS WOKE UP · $381K TO INFLUENCERS · REPORTED",
    stamp: "ROUND ANNULLED",
    source: "WILSON CENTER",
  },
  {
    header: "SLOVAKIA · 2023",
    big: "−2 DAYS",
    label: "BEFORE VOTE",
    bars: [
      ["REAL", 0.1],
      ["FAKE", 0.9],
    ],
    chips: ["DEEPFAKE AUDIO"],
    ticker: "SPREAD DURING VOTE MORATORIUM · POLL LEADER LOST",
    stamp: "ONE FACTOR OF MANY",
    source: "HKS MISINFORMATION REVIEW",
  },
  {
    header: "GERMANY · 2025",
    big: "78%",
    label: "OF TIKTOK FEED",
    bars: [
      ["FEED", 0.78],
      ["POLLS", 0.2],
    ],
    chips: ["FEED SKEW"],
    ticker: "PARTISAN CONTENT SHOWN TO NEW USERS · X FEED: 64%",
    stamp: null,
    source: "GLOBAL WITNESS",
  },
  {
    header: "USA · 2024 · X",
    big: "+138%",
    label: "OWNER'S VIEWS",
    bars: [
      ["OWNER", 0.9],
      ["OTHERS", 0.37],
    ],
    chips: ["OWNER'S REACH"],
    ticker: "AFTER ENDORSEMENT · JUL 2024",
    stamp: "PREPRINT",
    source: "QUT",
  },
  {
    header: "USA · 2024 · TIKTOK",
    big: "+11.8%",
    label: "PARTY-ALIGNED RECS",
    bars: [
      ["R-SEEDED", 0.62],
      ["D-SEEDED", 0.5],
    ],
    chips: ["FEED SKEW"],
    ticker: "323 TEST ACCOUNTS",
    stamp: null,
    source: "PSYPOST",
  },
  {
    header: "UK + USA · 2016",
    big: "87M",
    label: "PROFILES",
    bars: [
      ["MATCHED", 0.75],
      ["NOT", 0.5],
    ],
    chips: ["PERSONALITY TARGETING"],
    ticker: "+50% PURCHASES · MATCHED ADS · RELATED STUDY",
    stamp: null,
    source: "STANFORD GSB",
  },
];
