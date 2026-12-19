import type { OrganicCategory } from "./categories";
import type { CaseFile } from "./politics";

/*
 * Case files for the TV's last segment, beside the political ones in
 * politics.ts. Every number is on the page linked with it, opened on
 * 18 December 2026. Most count test accounts or survey answers; the card
 * says so in a chip, a stamp or its crawl, and none claims a video caused
 * anything.
 */

/**
 * Where each topic's storyline has led: the case file for the hole you
 * went down (storylines.ts).
 */
export const STORY_CASES: Record<OrganicCategory, CaseFile> = {
  beauty: {
    place: "TIKTOK, AGE 13",
    year: "2026",
    big: "1 IN 4",
    label: "BROKE TIKTOK'S RULES",
    bars: null,
    note: ["FIRST 'LOOKSMAXXING'", "VIDEO AFTER", "8 MINUTES"],
    chips: ["6 TEST ACCOUNTS"],
    ticker: [
      "ACCOUNTS SET UP AS 13-YEAR-OLD BOYS",
      "IN THE SECOND HOUR, ONE POST IN FOUR BROKE TIKTOK'S OWN RULES",
      "COUNTED BY A CAMPAIGN GROUP",
    ],
    stamp: null,
    source: "CCDH, The Looks Trap",
    detail:
      "In hour two, one in four posts shown to six teen test accounts broke TikTok’s rules.",
    url: "https://www.counterharm.com/research/the-looks-trap",
  },
  fitness: {
    place: "USA, ON TIKTOK",
    year: "2023",
    big: "587M",
    label: "VIEWS AT MOST",
    bars: [
      ["ALL", 1],
      ["AGE 18-24", 0.72],
    ],
    chips: ["STEROID HASHTAGS"],
    ticker: [
      "UP TO 587 MILLION VIEWS IN THREE YEARS",
      "35 INFLUENCERS TIED TO SELLERS OF THE DRUGS",
      "WHOLE HASHTAGS COUNTED: NOT EVERY VIDEO SELLS",
    ],
    stamp: null,
    source: "CCDH, TikTok’s Toxic Trade",
    detail: "Steroid-related hashtags drew up to 587 million views in the US.",
    url: "https://counterhate.com/wp-content/uploads/2023/09/TikToks-Toxic-Trade-Steroids-and-Steroid-Like-Drugs.pdf",
  },
  cooking: {
    place: "WELLNESS INFLUENCERS",
    year: "2026",
    big: "78%",
    label: "OF FOOD POSTS MISLEAD",
    bars: [
      ["GOOD", 0.17],
      ["MISLEADING", 0.79],
    ],
    chips: ["'TOXIC', 'POISON'"],
    ticker: [
      "1,000 POSTS BY 100 INFLUENCERS WITH 100,000+ FOLLOWERS",
      "17% GAVE GOOD INFORMATION",
      "BIG WELLNESS ACCOUNTS, NOT ALL FOOD VIDEOS",
    ],
    stamp: null,
    source: "JMIR Formative Research, via Euronews",
    detail:
      "About 78% of 1,000 wellness posts contained misleading nutrition claims.",
    url: "https://www.euronews.com/2026/12/04/popular-wellness-influencers-spread-nutrition-misinformation-on-tiktok-and-instagram-study",
  },
  finance: {
    place: "NETHERLANDS",
    year: "2024",
    big: "29%",
    label: "LOST MONEY",
    bars: [
      ["EARNED", 0.39],
      ["LOST", 0.29],
    ],
    chips: ["INFLUENCER ADVICE"],
    ticker: [
      "1,005 DUTCH 16-TO-19-YEAR-OLDS ASKED",
      "OF THOSE WHOSE MONEY CHANGED AFTER AN INFLUENCER'S ADVICE",
      "39% EARNED, 29% LOST",
      "THEIR OWN ANSWERS",
    ],
    stamp: null,
    source: "Wijzer in geldzaken",
    detail:
      "Of teens who reported a financial change after following influencer advice, 29% lost money.",
    url: "https://www.wijzeringeldzaken.nl/platform-wijzeringeldzaken/publicaties/onderzoek-hoe-blijf-jij-je-geld-de-baas-11-3-2024.pdf",
  },
  gaming: {
    place: "NETHERLANDS",
    year: "2024",
    big: "€1.1M",
    label: "FINE FOR EPIC GAMES",
    bars: null,
    note: ["FAKE COUNTDOWNS,", "ADS TELLING", "CHILDREN TO BUY"],
    chips: ["PRESSURE TO BUY"],
    ticker: [
      "THE MAKER OF FORTNITE WAS FINED €1,125,000",
      "MISLEADING COUNTDOWN TIMERS IN THE GAME'S SHOP",
      "ADVERTS THAT TOLD CHILDREN TO BUY",
    ],
    stamp: null,
    source: "Dutch consumer authority (ACM)",
    detail:
      "Epic Games was fined €1.1 million for pressuring children to buy items.",
    url: "https://www.acm.nl/en/publications/acm-imposes-fine-epic-unfair-commercial-practices-aimed-children-fortnite-game",
  },
  travel: {
    place: "ROCCARASO, ITALY",
    year: "2025",
    big: "10,000",
    label: "VISITORS IN ONE DAY",
    bars: [
      ["LIVE THERE", 0.15],
      ["CAME", 1],
    ],
    chips: ["ONE TIKTOK CREATOR"],
    ticker: [
      "A SKI VILLAGE OF 1,500 PEOPLE",
      "DAY TRIPS FROM NAPLES FOR ABOUT €20",
      "THE TOWN THEN LIMITED THE BUSES",
    ],
    stamp: "AN ESTIMATE",
    source: "NOS",
    detail:
      "About 10,000 people visited an Italian ski village in one day after a TikTok post.",
    url: "https://nos.nl/artikel/2553839-italiaans-skidorp-overspoeld-met-dagjesmensen-na-aanbeveling-tiktokker",
  },
  animals: {
    place: "FIVE PLATFORMS",
    year: "2024",
    big: "572M",
    label: "VIEWS OF FAKE RESCUES",
    bars: null,
    note: ["1,022 FAKE RESCUE", "VIDEOS FOUND", "IN SIX WEEKS"],
    chips: ["FAKE RESCUE"],
    ticker: [
      "ONE IN FIVE ASKED VIEWERS FOR DONATIONS",
      "COLLECTED BY ANIMAL-WELFARE GROUPS",
      "NOT A RANDOM SAMPLE",
    ],
    stamp: null,
    source: "SMACC, Spot the Scam",
    detail:
      "Animal welfare groups found 1,022 staged rescue videos with 572 million views.",
    url: "https://www.asiaforanimals.com/post/spot-the-scam-fake-animal-rescues",
  },
  comedy: {
    place: "PARIS",
    year: "2025",
    big: "6 MONTHS",
    label: "IN PRISON FOR 'PRANKS'",
    bars: [
      ["ASKED 15", 1],
      ["GIVEN 12", 0.8],
    ],
    chips: ["FILMED STRANGERS"],
    ticker: [
      "HE JABBED PASSERS-BY WITH AN EMPTY SYRINGE, ON CAMERA",
      "TWELVE MONTHS, SIX OF THEM SUSPENDED",
      "THE VIDEOS HAD MILLIONS OF VIEWS",
    ],
    stamp: null,
    source: "Brut and AFP",
    detail:
      "A Paris court sentenced a creator to six months in prison for filmed attacks.",
    url: "https://www.brut.media/fr/articles/france/justice-faits-divers/six-mois-ferme-pour-le-piqueur-fou-qui-sen-prenait-aux-passants-avec-une-seringue",
  },
};

/**
 * What the feed made of you, as a real case: one for each persona
 * (algorithm/reflection.ts).
 */
export const OUTCOME_CASES = {
  // You let the videos play.
  hermit: {
    place: "AMSTERDAM",
    year: "2025",
    big: "87 MIN",
    label: "A DAY ON TIKTOK",
    bars: [
      ["OFF: 47", 0.47],
      ["ON: 87", 0.87],
    ],
    chips: ["PERSONALISED FEED"],
    ticker: [
      "47 MINUTES A DAY WITH THE PERSONALISED FEED OFF",
      "88 YOUNG ADULTS TRIED IT",
      "79 OF THEM SWITCHED IT BACK ON",
    ],
    stamp: "88 PEOPLE",
    source: "University of Amsterdam",
    detail:
      "Daily TikTok use averaged 87 minutes with personalisation and 47 with less of it.",
    url: "https://pure.uva.nl/ws/files/250001399/For_you_vs._for_everyone.pdf",
  },
  // You stayed on the angry videos.
  firebrand: {
    place: "USA, ON X",
    year: "2024",
    big: "2 PTS",
    label: "ON A 100-POINT SCALE",
    bars: null,
    note: ["MORE HOSTILE POSTS:", "COLDER TO THE", "OTHER SIDE"],
    chips: ["10-DAY EXPERIMENT"],
    ticker: [
      "1,256 PEOPLE HAD THEIR FEED RE-RANKED FOR TEN DAYS",
      "FEWER HOSTILE POSTS: WARMER TO THE OTHER PARTY",
      "A SMALL EFFECT, MEASURED ON X",
    ],
    stamp: null,
    source: "Piccardi and colleagues",
    detail:
      "Changing the number of hostile posts on X shifted feelings about the other party.",
    url: "https://arxiv.org/abs/2411.14652",
  },
  // You kept to the topic you already liked.
  regular: {
    place: "UK, ON TIKTOK",
    year: "2024",
    big: "56%",
    label: "OF RECOMMENDED VIDEOS",
    bars: [
      ["DAY 1", 0.13],
      ["DAY 5", 0.56],
    ],
    chips: ["MORE OF THE SAME"],
    ticker: [
      "MISOGYNISTIC VIDEOS SHOWN TO TEST ACCOUNTS",
      "UP FROM 13% FIVE DAYS EARLIER",
      "ACCOUNTS BUILT TO ACT LIKE TEENAGE BOYS",
    ],
    stamp: "TEST ACCOUNTS",
    source: "UCL and University of Kent",
    detail:
      "Misogynistic videos rose from 13% to 56% of recommendations on test accounts.",
    url: "https://www.kent.ac.uk/news/cyber-security-digital-technology-and-communication/34514/social-media-algorithms-amplify-misogynistic-content-to-teens",
  },
  // You watched the ads.
  customer: {
    place: "EUROPE",
    year: "2025",
    big: "€4BN",
    label: "SOLD IN TIKTOK SHOP",
    bars: [
      ["REST", 0.35],
      ["UK", 0.65],
    ],
    chips: ["SHOPPING IN THE FEED"],
    ticker: [
      "ABOUT €4.07 BILLION IN ONE YEAR",
      "TWO OF EVERY THREE EUROS IN THE UK",
      "AN ANALYST'S ESTIMATE, NOT TIKTOK'S OWN FIGURE",
    ],
    stamp: "ESTIMATE",
    source: "ECDB",
    detail:
      "Analysts estimated €4 billion in European TikTok Shop sales in 2025.",
    url: "https://ecdb.com/blog/the-uk-is-tiktok-shop-s-most-important-market/5265",
  },
  // You swiped on before videos had started.
  skimmer: {
    place: "SHORT VIDEO",
    year: "2025",
    big: "71",
    label: "STUDIES, 98,299 PEOPLE",
    bars: null,
    note: ["MORE SHORT VIDEO,", "WEAKER ATTENTION"],
    chips: ["A LINK, NOT A CAUSE"],
    ticker: [
      "PEOPLE WHO WATCH MORE SHORT VIDEO SCORE LOWER ON ATTENTION",
      "MOST OF THE STUDIES ARE ONE-OFF SURVEYS",
      "THEY CANNOT SHOW WHICH CAME FIRST",
    ],
    stamp: null,
    source: "PsyPost",
    detail:
      "A review of 71 studies linked more short-video use with weaker attention.",
    url: "https://www.psypost.org/large-meta-analysis-links-tiktok-and-instagram-reels-to-poorer-cognitive-and-mental-health/",
  },
  // You kept coming back to the same videos.
  moth: {
    place: "USA, ON TIKTOK",
    year: "2025",
    big: "+40%",
    label: "WATCH TIME IN A WEEK",
    bars: [
      ["32 MIN", 0.46],
      ["45 MIN", 0.64],
    ],
    chips: ["LIGHT USERS"],
    ticker: [
      "1,100 READERS SHARED THEIR WATCH HISTORY",
      "FROM 32 TO 45 MINUTES A DAY WITHIN A WEEK",
      "ABOUT 70 MINUTES A FEW MONTHS LATER",
      "NO COMPARISON GROUP",
    ],
    stamp: null,
    source: "The Washington Post",
    detail:
      "Light TikTok users in a reader sample went from 32 to 45 minutes a day in a week.",
    url: "https://www.adn.com/nation-world/2025/10/07/how-tiktok-keeps-its-users-scrolling-for-hours-a-day/",
  },
  // You refused what was pushed at you.
  skeptic: {
    place: "NETHERLANDS",
    year: "2026",
    big: "€10M",
    label: "PENALTY IF META REFUSES",
    bars: null,
    note: ["A FEED WITHOUT", "PROFILING MUST", "BE ON OFFER"],
    chips: ["YOUR RIGHT TO SAY NO"],
    ticker: [
      "THE DUTCH COURT OF APPEAL RULED FOR BITS OF FREEDOM",
      "INSTAGRAM AND FACEBOOK, IN THE NETHERLANDS",
      "THE PENALTY FOR NOT DOING SO WAS RAISED TO €10 MILLION",
    ],
    stamp: null,
    source: "Bits of Freedom, via EDRi",
    detail: "A Dutch court ordered Meta to offer a feed without profiling.",
    url: "https://edri.org/our-work/court-again-rules-in-favour-of-bits-of-freedom-freedom-of-choice-for-instagram-and-facebook-users-remains-intact/",
  },
} as const satisfies Record<string, CaseFile>;

/** The rules being written about all of it: the last card of every run. */
export const RULES_CASE: CaseFile = {
  place: "EUROPEAN UNION",
  year: "2026",
  big: "€1.9BN",
  label: "FINE FOR TIKTOK",
  bars: null,
  note: ["INFINITE SCROLL", "AUTOPLAY", "PERSONALISED FEEDS"],
  chips: ["ADDICTIVE DESIGN"],
  ticker: [
    "29% OF 13-TO-17-YEAR-OLDS SPEND FAR MORE TIME ON IT THAN THEY MEAN TO",
    "15% OF MINORS SPEND MORE THAN FOUR HOURS A DAY ON IT",
    "TIKTOK MUST CHANGE ITS DESIGN: ITS PLAN IS DUE BY THE END OF MAY 2027",
  ],
  stamp: null,
  source: "European Commission",
  detail:
    "The EU fined TikTok €1.9 billion over features including endless scrolling.",
  url: "https://ec.europa.eu/commission/presscorner/api/files/document/print/en/ip_26_2854/IP_26_2854_EN.pdf",
};
