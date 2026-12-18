import type { CaseFile } from "./politics";

// Each example asks one question about a different public record. The
// viewer's actions only choose the example. They say nothing about belief.
export const INFLUENCE_CASES = {
  sanctions: {
    place: "FIDIAS PANAYIOTOU",
    year: "2025",
    big: "FALSE",
    label: "RUSSIA WAS UNAFFECTED",
    bars: null,
    note: ["SANCTIONS", "MADE IMPORTS", "COSTLIER"],
    chips: ["CHECK THE CLAIM"],
    ticker: [
      "FIDIAS SAID SANCTIONS HAD NO EFFECT ON RUSSIA",
      "CIREN FOUND HIGHER IMPORT COSTS",
    ],
    stamp: null,
    source: "CIReN",
    url: "https://ciren.cy/fact-check/mep-fidias-panayiotou-falsely-claims-that-western-imposed-sanctions-have-not-affected-russia-at-all/",
    detail:
      "On his podcast, Fidias Panayiotou said sanctions had not hurt Russia at all. CIReN found that some imports had become harder and more expensive to obtain.",
  },
  tenet: {
    place: "TENET MEDIA, USA",
    year: "2024",
    big: "$9.7M",
    label: "ALLEGED RT FUNDING",
    bars: null,
    note: ["TIM POOL SAID", "HE WAS MISLED"],
    chips: ["WHO FUNDED THE VIDEOS?"],
    ticker: [
      "US PROSECUTORS ACCUSED TWO RT EMPLOYEES OF HIDING THE FUNDING",
      "THE COMMENTATORS WERE NOT CHARGED",
    ],
    stamp: null,
    source: "WIRED",
    url: "https://www.wired.com/story/influencers-tenet-benny-johnson-tim-pool-russia-propaganda-videos/",
    detail:
      "US prosecutors alleged two employees of Russian state media outlet RT secretly funded a US media firm. WIRED identified Tenet. Tim Pool denied knowing the source and was not charged.",
    furtherReading: {
      name: "The Guardian on the commentators’ responses",
      url: "https://www.theguardian.com/us-news/article/2024/sep/05/tim-pool-benny-johnson-influencers-russia-disinformation",
    },
  },
  doha: {
    place: "DOHA FORUM, QATAR",
    year: "2026",
    big: "2 TALKS",
    label: "ONE FORUM",
    bars: null,
    note: ["HASAN PIKER", "AND TUCKER", "CARLSON"],
    chips: ["WHAT DOES THE PROGRAM SHOW?"],
    ticker: [
      "THE PROGRAM LISTED THEM IN SEPARATE SESSIONS",
      "A SPEAKER LIST CANNOT ESTABLISH PAID COVERAGE",
    ],
    stamp: null,
    source: "DOHA FORUM PROGRAM",
    url: "https://dohaforum.org/program",
    detail:
      "The Doha Forum listed Hasan Piker and Tucker Carlson in separate sessions. The program tells us who had a platform. It gives no evidence that Qatar paid either for an opinion.",
    furtherReading: {
      name: "Jewish Insider on the two sessions and the forum’s sponsor",
      url: "https://jewishinsider.com/2026/12/doha-forum-2026-tucker-carlson-hasan-piker/",
    },
  },
  esports: {
    place: "ESPORTS WORLD CUP",
    year: "2025",
    big: "$20M",
    label: "CLUB PARTNER PROGRAM",
    bars: null,
    note: ["40 CLUBS", "FAN VIDEOS", "AND EVENTS"],
    chips: ["SPORTSWASHING?"],
    ticker: [
      "SAUDI ARABIA’S FOUNDATION WANTED TO REACH NEW FANS WORLDWIDE",
      "CRITICS SAY THE EVENT DISTRACTS FROM HUMAN RIGHTS ABUSES",
    ],
    stamp: null,
    source: "ESPORTS WORLD CUP FOUNDATION",
    url: "https://esportsworldcup.com/en/news/ewcf-club-partner-program-2025",
    detail:
      "The Saudi foundation offered clubs money for fan videos and events. Critics call this sportswashing because they say it draws attention away from human rights abuses.",
    furtherReading: {
      name: "Esports Insider on Saudi Arabia and sportswashing",
      url: "https://esportsinsider.com/2026/05/esports-world-cup-paris-move",
    },
  },
} as const satisfies Record<string, CaseFile>;
