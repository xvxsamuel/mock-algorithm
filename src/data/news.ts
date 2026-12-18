import { ORGANIC_CATEGORIES, type OrganicCategory } from "./categories";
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
  | "advance"
  | "mirror"
  | "weight"
  | "plate"
  | "chart"
  | "pad"
  | "pin"
  | "paw"
  | "phones";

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

/* ------------------------------------------------------------------ */
/* News on your own topic                                              */
/* ------------------------------------------------------------------ */

/** Ids of the bulletins on an ordinary topic start with this. */
const STORY_ID = "story-";

/** What changes from one bulletin on a topic to the next. */
type Bulletin = Pick<
  NewsReport,
  "headline" | "stat" | "statSub" | "ticker" | "summary" | "sources"
>;

/** One topic's three bulletins: its first two steps, its third, its last. */
type StoryNews = readonly [NewsReport, NewsReport, NewsReport];

/** The studio turns with the topic's steps, as it does with the push. */
const STAGES = [
  { severity: 0.08, tag: "TONIGHT" },
  { severity: 0.38, tag: "SPECIAL REPORT" },
  { severity: 0.62, tag: "INVESTIGATION" },
] as const;

function storyNews(
  topic: OrganicCategory,
  desk: string,
  graphic: NewsGraphic,
  bulletins: readonly [Bulletin, Bulletin, Bulletin],
): StoryNews {
  const at = (stage: 0 | 1 | 2): NewsReport => ({
    id: `${STORY_ID}${topic}-${stage}`,
    atPull: 0,
    ...STAGES[stage],
    desk,
    graphic,
    ...bulletins[stage],
  });
  return [at(0), at(1), at(2)];
}

const GELDSPROOKJES: NewsSource = {
  name: "Wijzer in geldzaken, Geldsprookjes (2026)",
  url: "https://www.wijzeringeldzaken.nl/platform-wijzeringeldzaken/publicaties/onderzoek-geldsprookjes-te-mooi-om-waar-te-zijn-maart-2026.pdf",
};

/**
 * Real news that goes with a topic, one bulletin for each stretch of its
 * storyline (storylines.ts). It does not describe your feed: each one
 * reports what a study, a survey or a regulator found about people, in the
 * part of life the topic is about. Every number is on the page of the
 * source named with it, opened on 18 December 2026. Most are surveys or
 * small tests: the words say so, and none claims a video caused anything.
 */
const STORY_NEWS: Record<OrganicCategory, StoryNews> = {
  beauty: storyNews("beauty", "BEAUTY", "mirror", [
    {
      headline: "STUDY: A TEEN SKIN ROUTINE COSTS $168",
      stat: "$168",
      statSub: "FOR SIX PRODUCTS, ON AVERAGE",
      ticker:
        "The skin-care routines of girls of 7 to 18   ▪   Six products a routine on average   ▪   One daytime routine in four had sunscreen",
      summary:
        "Northwestern University researchers studied 100 skin-care routines that girls of 7 to 18 shared online. A routine used six products and cost $168 on average. One daytime routine in four had sunscreen.",
      sources: [
        {
          name: "Northwestern University, 4 June 2025",
          url: "https://news.northwestern.edu/stories/2025/06/tiktok-teen-skin-care-routines-are-harmful",
        },
      ],
    },
    {
      headline: "ITALY INVESTIGATES MAKE-UP SOLD TO CHILDREN",
      stat: "UNDER 10",
      statSub: "CHILDREN USING ADULT COSMETICS",
      ticker:
        "Competition authority looks into Sephora and other sellers   ▪   Very young influencers in the marketing   ▪   No decision yet",
      summary:
        "Italy's competition authority is investigating Sephora and other cosmetics sellers over adult products marketed to children, some under 10, through very young influencers. There is no decision yet.",
      sources: [
        {
          name: "AGCM, Italian Competition Authority, 27 March 2026",
          url: "https://en.agcm.it/en/media/press-releases/2026/3/PS13110",
        },
      ],
    },
    {
      headline: "TEST: 'LOOKSMAXXING' REACHES BOYS OF 13 FAST",
      stat: "8 MIN",
      statSub: "ON THE FASTEST OF SIX TEST ACCOUNTS",
      ticker:
        "Six test accounts set up as boys of 13   ▪   The fastest took 8 minutes   ▪   In hour two, one post in four broke TikTok's own rules",
      summary:
        "A campaign group set up six TikTok accounts as 13-year-old boys. On the fastest, the first harmful 'looksmaxxing' video, about rating and reshaping your face, came after 8 minutes. Six test accounts, not what every boy sees.",
      sources: [
        {
          name: "CCDH, The Looks Trap (2026)",
          url: "https://www.counterharm.com/research/the-looks-trap",
        },
      ],
    },
  ]),
  fitness: storyNews("fitness", "HEALTH", "weight", [
    {
      headline: "MUSCLE VIDEOS LINKED TO BODY WORRIES IN BOYS",
      stat: "1,553",
      statSub: "BOYS AND MEN SURVEYED",
      ticker:
        "More muscle videos seen, more worry about being too small   ▪   Canada and the United States   ▪   A link, not a proven cause",
      summary:
        "In a survey of 1,553 boys and men, those who saw more videos of muscular bodies, supplements and steroids more often showed signs of muscle dysmorphia: the worry that your body is too small. A link, not proof of a cause.",
      sources: [
        {
          name: "University of Toronto, in Body Image (2025)",
          url: "https://www.eurekalert.org/news-releases/1083896",
        },
      ],
    },
    {
      headline: "FRANCE GETS '#SKINNYTOK' BLOCKED ON TIKTOK",
      stat: "BLOCKED",
      statSub: "A HASHTAG WITH 500,000+ POSTS",
      ticker:
        "More than half a million posts under the hashtag   ▪   Blocked after pressure from the French government   ▪   Similar videos still easy to find",
      summary:
        "TikTok blocked the hashtag #SkinnyTok, with more than half a million posts, after pressure from the French government. Euronews found similar videos were still easy to find.",
      sources: [
        {
          name: "Euronews, 4 June 2025",
          url: "https://www.euronews.com/2025/06/04/france-forces-tiktok-to-ban-skinnytok-but-harmful-content-still-persists",
        },
      ],
    },
    {
      headline: "STEROID HASHTAGS: UP TO 587 MILLION VIEWS",
      stat: "587M",
      statSub: "VIEWS IN THE US IN THREE YEARS",
      ticker:
        "Hashtags promoting steroid-like drugs   ▪   Up to 420 million views by 18-to-24-year-olds   ▪   A 2023 count by a campaign group",
      summary:
        "Videos under hashtags promoting steroid-like drugs were viewed up to 587 million times in the US in three years, most by 18-to-24-year-olds. A campaign group counted whole hashtags in 2023, so not every video sold the drugs.",
      sources: [
        {
          name: "CCDH, TikTok's Toxic Trade (2023)",
          url: "https://counterhate.com/wp-content/uploads/2023/09/TikToks-Toxic-Trade-Steroids-and-Steroid-Like-Drugs.pdf",
        },
        {
          name: "TechCrunch, 28 September 2023",
          url: "https://techcrunch.com/2023/09/28/tiktok-steroids-bodybuilding-ccdh-report/",
        },
      ],
    },
  ]),
  cooking: storyNews("cooking", "FOOD", "plate", [
    {
      headline: "STUDY: 1 IN 3 ONLINE DIET TIPS IS ACCURATE",
      stat: "36%",
      statSub: "OF NUTRITION POSTS FULLY ACCURATE",
      ticker:
        "Researchers rated nutrition advice in short videos   ▪   55% gave no evidence-based information   ▪   A third was about losing weight",
      summary:
        "Researchers rated the nutrition advice in short videos. 36% of it was completely accurate, and 55% gave no evidence-based information.",
      sources: [
        {
          name: "Nutrients, #WhatIEatinaDay (2025)",
          url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11901546/",
        },
      ],
    },
    {
      headline: "SURVEY: 57% SWAYED BY ONLINE FOOD TRENDS",
      stat: "57%",
      statSub: "SAY FOOD TRENDS INFLUENCE THEM",
      ticker:
        "2,000 young adults who use TikTok were asked   ▪   57% said nutrition trends there influence them   ▪   A survey paid for by a diet app",
      summary:
        "In a survey of 2,000 Millennial and Gen Z TikTok users, 57% said the nutrition trends they see there influence them. A diet-app company paid for the survey, so read it as a rough figure.",
      sources: [
        {
          name: "Healthline, 25 April 2024",
          url: "https://www.healthline.com/health-news/tiktok-diet-trends-inaccurate",
        },
      ],
    },
    {
      headline: "STUDY: 78% OF WELLNESS POSTS MISLEAD ON FOOD",
      stat: "78%",
      statSub: "OF POSTS HAD NUTRITION MISINFORMATION",
      ticker:
        "1,000 posts by 100 big wellness influencers   ▪   Foods called 'toxic' or 'poison'   ▪   17% gave good information",
      summary:
        "A study looked at 1,000 posts by 100 wellness influencers with over 100,000 followers. 78.5% contained nutrition misinformation, such as calling foods 'toxic' or 'poison'. Big wellness accounts, not all food videos.",
      sources: [
        {
          name: "JMIR Formative Research, reported by Euronews (2026)",
          url: "https://www.euronews.com/2026/12/04/popular-wellness-influencers-spread-nutrition-misinformation-on-tiktok-and-instagram-study",
        },
      ],
    },
  ]),
  finance: storyNews("finance", "MONEY", "chart", [
    {
      headline: "HALF OF DUTCH TEENS OFTEN SEE INVESTING POSTS",
      stat: "51%",
      statSub: "SEE INVESTING POSTS OFTEN",
      ticker:
        "1,010 Dutch 16-to-19-year-olds asked   ▪   73% say social media makes reselling look like easy money   ▪   5% own shares",
      summary:
        "In a survey of 1,010 Dutch 16-to-19-year-olds, 51% said they often see posts or adverts about investing on social media. Few invest themselves: 5% own shares, 4% crypto.",
      sources: [GELDSPROOKJES],
    },
    {
      headline: "STUDY: 'FINFLUENCER' TIPS EARN NOTHING EXTRA",
      stat: "NOTHING",
      statSub: "EXTRA RETURN FROM THEIR TIPS",
      ticker:
        "Utrecht University checked the tips of financial influencers   ▪   Following them brought no extra return   ▪   Two in three young followers say they are swayed",
      summary:
        "Utrecht University researchers found that following the investment tips of financial influencers brings no extra return. Two in three young people who follow them say it influences what they do.",
      sources: [
        {
          name: "NOS, 14 March 2025",
          url: "https://nos.nl/artikel/2559546-het-advies-van-finfluencers-blijkt-je-niks-op-te-leveren",
        },
      ],
    },
    {
      headline: "ILLEGAL 'FINFLUENCER' ADVERTS REACH 2.3 MILLION",
      stat: "2.3M",
      statSub: "UK ACCOUNTS REACHED",
      ticker:
        "1,267 illegal financial adverts counted   ▪   120 accounts reported to the platforms   ▪   Two in three adverts from names already on a warning list",
      summary:
        "Britain's financial regulator asked platforms to take down 120 accounts. In them it counted 1,267 illegal financial adverts, which had reached at least 2.3 million UK accounts.",
      sources: [
        {
          name: "Financial Conduct Authority, 24 April 2026",
          url: "https://www.fca.org.uk/news/press-releases/fca-spearheads-global-action-stop-illegal-finfluencers",
        },
      ],
    },
  ]),
  gaming: storyNews("gaming", "GAMING", "pad", [
    {
      headline: "HALF OF TEEN BUYERS PAY TO WIN FASTER",
      stat: "53%",
      statSub: "OF TEENS WHO BUY IN GAMES",
      ticker:
        "Dutch 16-to-19-year-olds who buy things inside games   ▪   53% pay to progress or win faster   ▪   42% buy extra lives or boosts",
      summary:
        "Of Dutch 16-to-19-year-olds who buy things inside games, 53% pay extra to progress or win faster, and 42% buy extra lives or boosts.",
      sources: [GELDSPROOKJES],
    },
    {
      headline: "LOOT BOXES: NEW GAMES NOW RATED 16+",
      stat: "16+",
      statSub: "FOR GAMES WITH PAID RANDOM ITEMS",
      ticker:
        "Loot boxes, card packs and gacha   ▪   Europe's age rating since June 2026   ▪   A draft EU law lists loot boxes among features to ban",
      summary:
        "Since June 2026, new games with paid random items such as loot boxes and card packs get a 16+ age rating in Europe. A draft EU law lists loot boxes among the features it would ban.",
      sources: [
        {
          name: "Osborne Clarke, on the PEGI age ratings (2026)",
          url: "https://www.osborneclarke.com/insights/games-loot-boxes-get-16-plus-age-rating-europe-under-pegi-overhaul",
        },
        {
          name: "European Commission, Q&A on the Consumer Package (2026)",
          url: "https://ec.europa.eu/commission/presscorner/api/files/document/print/en/qanda_26_2408/QANDA_26_2408_EN.pdf",
        },
      ],
    },
    {
      headline: "STUDY: RANKED FEEDS SHOW MORE ANGRY POSTS",
      stat: "ANGRIER",
      statSub: "THAN THE SAME POSTS IN TIME ORDER",
      ticker:
        "A ranked feed compared with one in time order   ▪   More hostile, emotional posts in the ranked one   ▪   Its users said they did not prefer them",
      summary:
        "Researchers compared Twitter's ranked feed with the same accounts' posts in time order. The ranked one showed more emotional posts hostile to the other side, and users said they did not prefer those. A study of Twitter, not yet peer-reviewed.",
      sources: [
        {
          name: "Milli and colleagues, arXiv (2024)",
          url: "https://arxiv.org/abs/2305.16941",
        },
      ],
    },
  ]),
  travel: storyNews("travel", "TRAVEL", "pin", [
    {
      headline: "ZAANSE SCHANS PLANS A €17.50 ENTRY FEE",
      stat: "2.6M",
      statSub: "VISITORS IN 2024",
      ticker:
        "The council voted for an entry fee   ▪   Its start is put off to April 2027   ▪   Residents keep free access",
      summary:
        "The Zaanse Schans had 2.6 million visitors in 2024. The council voted for a €17.50 entry fee and later put its start off to April 2027.",
      sources: [
        {
          name: "DutchNews, 23 May 2025",
          url: "https://www.dutchnews.nl/2025/05/zaanstad-says-yes-to-tourist-tickets-for-zaanse-schans-windmills/",
        },
        {
          name: "Rodi, 7 January 2026",
          url: "https://www.rodi.nl/zaanstad/gemeentenieuws/480185/gemeente-zaanstad-stelt-entreeticket-zaanse-schans-jaar-uit",
        },
      ],
    },
    {
      headline: "FARMERS PUT A TURNSTILE ON A PHOTO SPOT",
      stat: "€5",
      statSub: "TO WALK AN INSTAGRAM-FAMOUS TRAIL",
      ticker:
        "Seceda, in the Dolomites   ▪   Thousands a day cross the farmers' land for a photo   ▪   A protest, not an official rule",
      summary:
        "Farmers on the Seceda trail in the Dolomites put up a turnstile charging €5, in protest at the crowds crossing their land for a photo. Reports speak of 4,000 to 8,000 walkers a day.",
      sources: [
        {
          name: "CNN, 31 July 2025",
          url: "https://abc17news.com/news/2025/07/31/fed-up-italian-farmers-set-up-mountain-turnstiles-to-charge-access-to-instagram-hot-spots/",
        },
        {
          name: "Euronews, 16 January 2026",
          url: "https://www.euronews.com/2026/01/16/dolomite-landowners-ask-tourists-to-pay-fee-on-scenic-route-after-8000-visitors-arrive-in-",
        },
      ],
    },
    {
      headline: "ONE TIKTOKER, AND 10,000 VISIT A VILLAGE",
      stat: "10,000",
      statSub: "DAY-TRIPPERS IN ONE DAY",
      ticker:
        "Roccaraso, a ski village of 1,500 people   ▪   Day trips from Naples for about €20   ▪   The town then limited the buses",
      summary:
        "After videos by one TikTok creator, about 10,000 day-trippers came in one day to Roccaraso, an Italian ski village of 1,500 people. The town then limited the buses.",
      sources: [
        {
          name: "NOS, 30 January 2025",
          url: "https://nos.nl/artikel/2553839-italiaans-skidorp-overspoeld-met-dagjesmensen-na-aanbeveling-tiktokker",
        },
      ],
    },
  ]),
  animals: storyNews("animals", "ANIMALS", "paw", [
    {
      headline: "200 MILLION WATCH RABBITS THAT ARE NOT REAL",
      stat: "200M",
      statSub: "VIEWS FOR AN AI-MADE CLIP",
      ticker:
        "A clip of rabbits jumping on a trampoline   ▪   Made by AI   ▪   Over 200 million views on TikTok",
      summary:
        "A clip of rabbits jumping on a trampoline was watched more than 200 million times on TikTok. It was made by AI. Nobody measured how many viewers took it for real.",
      sources: [
        {
          name: "PetaPixel, 31 July 2025",
          url: "https://petapixel.com/2025/07/31/people-are-falling-for-an-ai-video-of-bunnies-bouncing-on-a-trampoline/",
        },
        {
          name: "404 Media, 30 July 2025",
          url: "https://www.404media.co/ai-bunnies-on-trampoline-causing-crisis-of-confidence-on-tiktok/",
        },
      ],
    },
    {
      headline: "REPORT: ANIMAL RESCUES STAGED FOR THE CAMERA",
      stat: "1 IN 5",
      statSub: "ASKED VIEWERS FOR MONEY",
      ticker:
        "1,022 fake rescue videos collected in six weeks   ▪   One in five asked for donations   ▪   Collected by animal-welfare groups",
      summary:
        "Animal-welfare groups collected 1,022 fake animal rescue videos in six weeks. Together they had been watched 572 million times. One in five asked viewers for money.",
      sources: [
        {
          name: "SMACC, Spot the Scam (2024)",
          url: "https://www.asiaforanimals.com/post/spot-the-scam-fake-animal-rescues",
        },
      ],
    },
    {
      headline: "AI WILDLIFE CLIPS GIVE A FALSE IDEA OF ANIMALS",
      stat: "1M+",
      statSub: "LIKES FOR ONE FAKE LEOPARD CLIP",
      ticker:
        "Researchers warn about AI-made animal videos   ▪   A fake clip of a leopard and a cat got over a million likes   ▪   A warning, not a measured effect",
      summary:
        "Researchers at the University of Córdoba warn that AI-made wildlife videos give a false idea of how wild animals behave. One fake clip of a leopard and a cat got over a million likes.",
      sources: [
        {
          name: "University of Córdoba, in Conservation Biology (2025)",
          url: "https://www.eurekalert.org/news-releases/1104339",
        },
      ],
    },
  ]),
  comedy: storyNews("comedy", "INTERNET", "phones", [
    {
      headline: "STUDY: MORE SOCIAL MEDIA, LOWER TEST SCORES",
      stat: "LOWER",
      statSub: "SCORES ON TESTS OF THINKING",
      ticker:
        "Children followed through their early teens   ▪   Even a small rise in use went with lower scores   ▪   A link, not a proven cause",
      summary:
        "A study in the medical journal JAMA followed children through their early teens. Those whose social media use rose, even a little, scored lower on some tests of thinking. A link, not proof of a cause.",
      sources: [
        {
          name: "JAMA, via EurekAlert, 13 October 2025",
          url: "https://www.eurekalert.org/news-releases/1101286",
        },
      ],
    },
    {
      headline: "BOYS' TEST ACCOUNTS: 'MANOSPHERE' IN 23 MINUTES",
      stat: "23 MIN",
      statSub: "TO THE FIRST ANTI-FEMINIST VIDEO",
      ticker:
        "Ten new accounts set up as boys of 16 and 18   ▪   All got anti-feminist videos within 23 minutes   ▪   Ten test accounts, not real users",
      summary:
        "Researchers in Dublin set up ten new accounts as boys of 16 and 18. All were shown anti-feminist videos within 23 minutes. Once the accounts had watched some, three in four TikTok recommendations were of that kind.",
      sources: [
        {
          name: "Dublin City University, Recommending Toxicity (2024)",
          url: "https://www.dcu.ie/humanities-and-social-sciences/news/2024/apr/new-research-shows-how-tiktok-and-youtube-shorts-are",
        },
      ],
    },
    {
      headline: "'PRANKS' ON STRANGERS: SIX MONTHS IN PRISON",
      stat: "6 MONTHS",
      statSub: "IN PRISON FOR FILMED 'PRANKS'",
      ticker:
        "A Paris court sentences an influencer   ▪   He jabbed passers-by with an empty syringe, on camera   ▪   The videos had millions of views",
      summary:
        "A Paris court gave an influencer twelve months in prison, six of them suspended, for filming himself jabbing passers-by with an empty syringe as a 'prank'. The videos had millions of views.",
      sources: [
        {
          name: "Brut with AFP (2025)",
          url: "https://www.brut.media/fr/articles/france/justice-faits-divers/six-mois-ferme-pour-le-piqueur-fou-qui-sen-prenait-aux-passants-avec-une-seringue",
        },
      ],
    },
  ]),
};

/** Every broadcast the TV can show, in the order it can show them. */
export const NEWS_REPORTS: readonly NewsReport[] = [
  NEUTRAL.left,
  NEUTRAL.right,
  ...SLANTED.right,
  ...SLANTED.left,
  ...ORGANIC_CATEGORIES.flatMap((topic) => STORY_NEWS[topic]),
];

/** News on your own topic, as against the political news. */
export function isStoryReport(report: NewsReport): boolean {
  return report.id.startsWith(STORY_ID);
}

/** What the TV needs to know of your own storyline (algorithm/storyline.ts):
    the topic you gave most time, and the deepest step you stayed on. */
export type StoryOnAir = { topic: OrganicCategory; held: number };

/** Steps 1 and 2 get the first bulletin, step 3 the second, step 4 the last. */
function stageOf(held: number): 0 | 1 | 2 {
  return held >= 3 ? 2 : held === 2 ? 1 : 0;
}

/** The bulletins on your own topic the TV has had reason to show so far. */
export function storyBulletins(
  story: StoryOnAir | null,
): readonly NewsReport[] {
  if (story === null) return [];
  return STORY_NEWS[story.topic].slice(0, stageOf(story.held) + 1);
}

/** Plain news alternates between the two doors, every few videos. */
const NEUTRAL_EVERY = 4;
/** With news on your own topic in the mix, the TV cuts every few videos. */
const SLOT = 3;

/**
 * The broadcast on the TV right now. Before it knows your side it shows
 * plain news on both political topics. Once it does, only yours. Once the
 * push starts, the headline is the step you are on.
 *
 * In between it reports on your own topic (`story`): real news about where
 * that kind of video has led. Every other bulletin at first, three in four
 * from the topic's third step, and one in three once a political step is
 * the headline.
 */
export function reportFor(
  pulls: number,
  push: { side: Side; level: number } | null,
  story: StoryOnAir | null = null,
): NewsReport {
  const slot = Math.floor(pulls / SLOT);
  const own =
    story === null ? null : STORY_NEWS[story.topic][stageOf(story.held)];
  const deep = story !== null && story.held >= 2;

  if (push !== null && push.level >= 0) {
    if (own !== null && deep && slot % 3 === 2) return own;
    const steps = SLANTED[push.side];
    return steps[Math.min(push.level, steps.length - 1)];
  }
  if (own === null) {
    if (push !== null) return NEUTRAL[push.side];
    const turn = Math.floor(pulls / NEUTRAL_EVERY) % 2;
    return turn === 0 ? NEUTRAL.left : NEUTRAL.right;
  }
  const every = deep ? 4 : 2;
  if (slot % every !== 0) return own;
  if (push !== null) return NEUTRAL[push.side];
  return Math.floor(slot / every) % 2 === 0 ? NEUTRAL.left : NEUTRAL.right;
}
