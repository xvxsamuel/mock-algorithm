import { MINUTES_PER_DAY } from "../data/experiments";
import type { NewsReport } from "../data/news";
import type { CaseFile } from "../data/politics";
import { WORLD_FACTS } from "../data/world";
import { ROOM_MARK_ANCHORS, type ProbeData } from "../hooks/useStory";
import ScanLayer, { type RoomLink } from "./ScanLayer";
import "./MirrorEnd.css";

/** Where the numbers on the room's objects come from. */
const ROOM_SOURCES: readonly { name: string; url: string; fact: string }[] = [
  {
    ...WORLD_FACTS.sites.sources[0],
    fact: "Other websites send TikTok what you do on them",
  },
  {
    ...WORLD_FACTS.advertisers.sources[0],
    fact: "About €4 to €9 per 1,000 ad views on TikTok",
  },
  {
    name: "Dekker, Baumgartner and Sumter, 2025",
    url: "https://pure.uva.nl/ws/files/250001399/For_you_vs._for_everyone.pdf",
    fact: `${MINUTES_PER_DAY} minutes of TikTok a day with the personalised feed`,
  },
];

type MirrorEndProps = {
  probe: ProbeData | null;
  /** The thing in the room that the card on the phone is about, if any. */
  link: RoomLink | null;
  /** The case files the TV went round in this run. */
  cases: readonly CaseFile[];
  /** The news the TV showed on your own topic. */
  bulletins: readonly NewsReport[];
  /** The list of sources is open. */
  sources: boolean;
  onCloseSources: () => void;
};

/**
 * The room at the ending. What the feed made of you is told on the phone
 * (PhoneRecap); the room only shows where each number came from: the goop
 * has hold of the phone, and reaches to it from the thing the card on its
 * screen is about. Every thing in the room can still be pointed at.
 */
function MirrorEnd({
  probe,
  link,
  cases,
  bulletins,
  sources,
  onCloseSources,
}: MirrorEndProps) {
  return (
    <section className="mirror" aria-label="The room, where it ended">
      <ScanLayer
        tags={[]}
        probe={probe}
        awake={ROOM_MARK_ANCHORS}
        link={link}
        holdsPhone
        depth={1}
      />

      {sources && (
        <div className="mirror-sources" role="dialog" aria-label="Sources">
          <button type="button" onClick={onCloseSources}>
            CLOSE
          </button>
          <ul>
            {cases.map((file) => (
              <li key={`case ${file.url}`}>
                <a href={file.url} target="_blank" rel="noreferrer">
                  <strong>{file.source}</strong>
                  <span>
                    {file.place} {file.year}
                    <small>
                      {file.big} {file.label}
                    </small>
                  </span>
                  {file.detail && <span>{file.detail}</span>}
                </a>
                {file.furtherReading && (
                  <a
                    href={file.furtherReading.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <strong>{file.furtherReading.name}</strong>
                  </a>
                )}
              </li>
            ))}
            {bulletins.flatMap((bulletin) =>
              bulletin.sources.map((source) => (
                <li key={`${bulletin.id} ${source.url}`}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    <strong>{source.name}</strong>
                    <span>TV news: {bulletin.headline}</span>
                  </a>
                </li>
              )),
            )}
            {ROOM_SOURCES.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  <strong>{source.name}</strong>
                  <span>{source.fact}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default MirrorEnd;
