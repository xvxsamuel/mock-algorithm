import { MINUTES_PER_DAY } from "../data/experiments";
import type { NewsReport } from "../data/news";
import type { CaseFile } from "../data/politics";
import { WORLD_FACTS } from "../data/world";
import type { ProbeData } from "../hooks/useStory";
import { usePopupSurface } from "../hooks/usePopup";
import PixelIcon from "./PixelIcon";
import ScanLayer from "./ScanLayer";
import "./MirrorEnd.css";

type Source = { name: string; url: string; fact: string };

/** Where the numbers on the room's objects come from. */
const ROOM_SOURCES: readonly Source[] = [
  {
    ...WORLD_FACTS.sites.sources[0],
    fact: "How websites share your activity with TikTok through its tracking pixel.",
  },
  {
    ...WORLD_FACTS.advertisers.sources[0],
    name: "Scrumball",
    fact: "Estimated prices advertisers pay for 1,000 views on TikTok.",
  },
  {
    name: "University of Amsterdam, 2025",
    url: "https://pure.uva.nl/ws/files/250001399/For_you_vs._for_everyone.pdf",
    fact: `Daily TikTok use averaged ${MINUTES_PER_DAY} minutes with personalisation and 47 with less of it.`,
  },
  {
    name: "Qin and colleagues, 2023",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9911650/",
    fact: "Young adults who watched short videos more often reported greater trust in them.",
  },
  {
    name: "NYU Tandon and The Washington Post, 2024",
    url: "https://engineering.nyu.edu/news/whats-your-tiktok-feed-elections-near-it-may-depend-gender",
    fact: "Men and women saw different US election videos on TikTok.",
  },
];

type MirrorEndProps = {
  paused: boolean;
  probe: ProbeData | null;
  /** The case files the TV went round in this run. */
  cases: readonly CaseFile[];
  /** The news the TV showed on your own topic. */
  bulletins: readonly NewsReport[];
  /** The list of sources is open. */
  sources: boolean;
  onCloseSources: () => void;
};

/** Keep room objects inspectable without drawing links over the recap. */
function MirrorEnd({
  paused,
  probe,
  cases,
  bulletins,
  sources,
  onCloseSources,
}: MirrorEndProps) {
  const dialog = usePopupSurface({
    active: sources,
    onDismiss: onCloseSources,
  });
  const reports = cases.flatMap((file) => [
    { name: `${file.source}, ${file.year}`, url: file.url, fact: file.detail },
    ...(file.furtherReading
      ? [{ ...file.furtherReading, fact: file.furtherReading.detail }]
      : []),
  ]);
  const news = bulletins.flatMap((bulletin) =>
    bulletin.sources.map((source) => ({
      ...source,
      fact: source.fact ?? bulletin.summary,
    })),
  );
  // A report may also be a bulletin or the study behind a room reading.
  const seen = new Set<string>();
  const groups = [
    { title: "TV reports", icon: "tv", items: [...reports, ...news] },
    { title: "Behind your feed", icon: "eye", items: ROOM_SOURCES },
  ] as const;

  return (
    <section
      inert={paused}
      className="mirror"
      aria-label="The room, where it ended"
    >
      <ScanLayer paused={paused || sources} probe={probe} />
      {sources && (
        <div className="mirror-shade">
          <div
            {...dialog}
            className="mirror-sources hud-win"
            aria-labelledby="sources-title"
          >
            <h2 className="hud-stamp" id="sources-title">
              <span>SOURCES</span>
            </h2>
            <button
              type="button"
              className="sources-close"
              onClick={onCloseSources}
            >
              Close
            </button>
            <div className="sources-scroll">
              {groups.map(({ title, icon, items }) => (
                <section key={title}>
                  <h3>
                    <PixelIcon name={icon} size={22} />
                    {title}
                  </h3>
                  <ul>
                    {items.map(({ name, url, fact }) => {
                      if (seen.has(url)) return null;
                      seen.add(url);
                      return (
                        <li key={url}>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <strong>{name}</strong>
                            <span>{fact}</span>
                            <svg
                              viewBox="0 0 16 16"
                              width="16"
                              height="16"
                              aria-hidden="true"
                            >
                              <path
                                d="M7 2h7v7M14 2 6 10M5 4H2v10h10v-3"
                                stroke="currentColor"
                                strokeWidth="2"
                                fill="none"
                              />
                            </svg>
                            <span className="room-hint">
                              Opens in a new tab
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default MirrorEnd;
