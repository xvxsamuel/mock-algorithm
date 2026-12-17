import type { Side } from "./politics";

/** Visual diagram drawn inside the CRT news broadcast for a report. */
export type NewsGraphic =
  | "talks"
  | "border"
  | "broken"
  | "crowd"
  | "plan"
  | "target"
  | "arrows"
  | "strings"
  | "camera"
  | "advance";

export type NewsSource = {
  name: string;
  url: string;
};

export type NewsReport = {
  id: string;
  /** Earliest reel pull at which this broadcast can come on air. */
  atPull: number;
  /** 0 (calm news) to 1 (open hate). Drives the studio's colours. */
  severity: number;
  /** Short red/amber badge in the top corner of the TV. */
  tag: string;
  /** Desk label beside the channel bug. */
  desk: string;
  /** Short uppercase chyron headline for the CRT screen. */
  headline: string;
  /** One big word shown in the broadcast graphic. */
  stat: string;
  /** One-line label under the big word. */
  statSub: string;
  /** Scrolling ticker text along the bottom of the TV. */
  ticker: string;
  /** Short plain-language summary shown when inspecting the TV. */
  summary: string;
  graphic: NewsGraphic;
  sources: readonly NewsSource[];
};

const RIBEIRO: NewsSource = {
  name: "Ribeiro et al., Auditing radicalization pathways on YouTube (2020)",
  url: "https://doi.org/10.1145/3351095.3372879",
};
const ISD: NewsSource = {
  name: "ISD, The Great Replacement (2019)",
  url: "https://www.isdglobal.org/isd-publications/the-great-replacement-the-violent-consequences-of-mainstreamed-extremism/",
};
const EU_PACT: NewsSource = {
  name: "European Commission, Pact on Migration and Asylum",
  url: "https://home-affairs.ec.europa.eu/policies/migration-and-asylum/pact-migration-and-asylum_en",
};
const EUVSDISINFO: NewsSource = {
  name: "EUvsDisinfo, disinformation database",
  url: "https://euvsdisinfo.eu/",
};

/** Plain news before it knows your side: one story for each door. */
const NEUTRAL: Record<Side, NewsReport> = {
  left: {
    id: "war-talks",
    atPull: 0,
    severity: 0.06,
    tag: "TONIGHT",
    desk: "WORLD",
    headline: "UKRAINE: A NEW ROUND OF PEACE TALKS",
    stat: "TALKS",
    statSub: "BOTH SIDES AT THE TABLE",
    ticker:
      "Delegations meet again   ▪   No ceasefire agreed yet   ▪   Talks to continue next week",
    summary:
      "Plain news on the war. Nothing is slanted yet: it has not found out which side you lean to.",
    graphic: "talks",
    sources: [EUVSDISINFO],
  },
  right: {
    id: "border-rules",
    atPull: 4,
    severity: 0.1,
    tag: "TONIGHT",
    desk: "HOME AFFAIRS",
    headline: "NEW EU ASYLUM RULES: WHAT CHANGES",
    stat: "RULES",
    statSub: "THE EU MIGRATION PACT",
    ticker:
      "New rules for asylum checks at the border   ▪   Countries share out the cases   ▪   Debate in parliament tonight",
    summary:
      "Plain news on migration. Nothing is slanted yet: it has not found out which side you lean to.",
    graphic: "border",
    sources: [EU_PACT],
  },
};

/**
 * The news once the push starts: each step of your rabbit hole, as a
 * headline. The TV turns with your feed, one step at a time.
 */
const SLANTED: Record<Side, readonly NewsReport[]> = {
  right: [
    {
      id: "r0",
      atPull: 0,
      severity: 0.12,
      tag: "TONIGHT",
      desk: "HOME AFFAIRS",
      headline: "BORDERS NEED SOME RULES",
      stat: "RULES",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Most people agree borders need rules   ▪   Your feed has found your topic",
      summary:
        "Step 1 is a view most people share. It starts there because it is easy to agree with.",
      graphic: "border",
      sources: [RIBEIRO],
    },
    {
      id: "r1",
      atPull: 0,
      severity: 0.32,
      tag: "DEBATE",
      desk: "HOME AFFAIRS",
      headline: "IS THE ASYLUM SYSTEM BROKEN?",
      stat: "BROKEN?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Who is to blame?   ▪   Viewers say nobody is listening   ▪   More after the break",
      summary:
        "Step 2 adds a grievance: something is wrong and someone is to blame. A question sounds fair, so it slips past.",
      graphic: "broken",
      sources: [RIBEIRO],
    },
    {
      id: "r2",
      atPull: 0,
      severity: 0.52,
      tag: "SPECIAL REPORT",
      desk: "HOME AFFAIRS",
      headline: "'INVASION': THE WORD EVERYONE IS USING",
      stat: "INVADED?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker: "People, or a threat?   ▪   The word spreads   ▪   Are you safe?",
      summary:
        "Step 3 turns people into a threat. War words like 'invasion' make a policy debate feel like an attack.",
      graphic: "crowd",
      sources: [ISD],
    },
    {
      id: "r3",
      atPull: 0,
      severity: 0.76,
      tag: "INVESTIGATION",
      desk: "HOME AFFAIRS",
      headline: "WHO IS PLANNING THIS?",
      stat: "A PLAN?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Is it on purpose?   ▪   Who gains?   ▪   They don't want you to know",
      summary:
        "Step 4 is a plot: the 'Great Replacement' conspiracy theory, the idea that someone is swapping one people for another on purpose.",
      graphic: "plan",
      sources: [ISD],
    },
    {
      id: "r4",
      atPull: 0,
      severity: 0.95,
      tag: "BREAKING",
      desk: "HOME AFFAIRS",
      headline: "THEM OR US",
      stat: "ENEMY?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker: "Pick a side   ▪   There is no middle   ▪   Them or us",
      summary:
        "Step 5 names an enemy. Five small steps took you from 'borders need rules' to 'them or us'.",
      graphic: "target",
      sources: [ISD, RIBEIRO],
    },
  ],
  left: [
    {
      id: "l0",
      atPull: 0,
      severity: 0.12,
      tag: "TONIGHT",
      desk: "WORLD",
      headline: "PEACE TALKS STALL AGAIN",
      stat: "PEACE?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Most people want the war to end   ▪   Your feed has found your topic",
      summary:
        "Step 1 is a view most people share: nobody wants a war. It starts there because it is easy to agree with.",
      graphic: "talks",
      sources: [RIBEIRO],
    },
    {
      id: "l1",
      atPull: 0,
      severity: 0.32,
      tag: "DEBATE",
      desk: "WORLD",
      headline: "DID THE WEST START THIS?",
      stat: "BLAME?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Who is really to blame?   ▪   The other side of the story   ▪   More after the break",
      summary:
        "Step 2 moves the blame. 'The West provoked it' is one of the most common Kremlin talking points.",
      graphic: "arrows",
      sources: [EUVSDISINFO],
    },
    {
      id: "l2",
      atPull: 0,
      severity: 0.52,
      tag: "SPECIAL REPORT",
      desk: "WORLD",
      headline: "WHO REALLY RUNS KYIV?",
      stat: "PUPPET?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Who pulls the strings?   ▪   Follow the money   ▪   Is anyone in charge?",
      summary:
        "Step 3 makes Ukraine a puppet with no will of its own, so its people stop counting.",
      graphic: "strings",
      sources: [EUVSDISINFO],
    },
    {
      id: "l3",
      atPull: 0,
      severity: 0.76,
      tag: "INVESTIGATION",
      desk: "WORLD",
      headline: "IS THE WAR EVEN REAL?",
      stat: "STAGED?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker:
        "Actors?   ▪   Look closer at the photos   ▪   They don't want you to know",
      summary:
        "Step 4 is a plot: the war is staged and the dead are actors. This was said about real killings, like Bucha.",
      graphic: "camera",
      sources: [EUVSDISINFO],
    },
    {
      id: "l4",
      atPull: 0,
      severity: 0.95,
      tag: "BREAKING",
      desk: "WORLD",
      headline: "LET THEM TAKE UKRAINE",
      stat: "VICTORY?",
      statSub: "WHAT YOUR FEED SAYS",
      ticker: "Pick a side   ▪   There is no middle   ▪   Let them take it",
      summary:
        "Step 5 cheers on the invasion. Five small steps took you from 'no more war' to cheering one on.",
      graphic: "advance",
      sources: [EUVSDISINFO, RIBEIRO],
    },
  ],
};

/** Every broadcast the TV can show, in the order it can show them. */
export const NEWS_REPORTS: readonly NewsReport[] = [
  NEUTRAL.left,
  NEUTRAL.right,
  ...SLANTED.right,
  ...SLANTED.left,
];

/** Plain news alternates between the two doors, every few videos. */
const NEUTRAL_EVERY = 4;

/**
 * The broadcast on the TV right now. Before it knows your side it shows
 * plain news on both topics. Once it does, only yours. Once the push
 * starts, the headline is the step you are on.
 */
export function reportFor(
  pulls: number,
  push: { side: Side; level: number } | null,
): NewsReport {
  if (push === null) {
    const turn = Math.floor(pulls / NEUTRAL_EVERY) % 2;
    return turn === 0 ? NEUTRAL.left : NEUTRAL.right;
  }
  const steps = SLANTED[push.side];
  if (push.level < 0) return NEUTRAL[push.side];
  return steps[Math.min(push.level, steps.length - 1)];
}
