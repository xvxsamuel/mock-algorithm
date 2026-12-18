import { useEffect, useState } from "react";
import type { Persona } from "../algorithm/reflection";
import { MINUTES_PER_DAY } from "../data/experiments";
import type { NewsReport } from "../data/news";
import type { CaseFile } from "../data/politics";
import { WORLD_FACTS } from "../data/world";
import type { ProbeData, ScanTag } from "../hooks/useStory";
import ScanLayer from "./ScanLayer";
import "./MirrorEnd.css";

/** Let the dark phone and your reflection land before anything speaks. */
const FIRST_MS = 1800;
/** Then one window at a time, long enough to read each. */
const EACH_MS = 2200;

/** Where the numbers on the room's objects come from. */
const ROOM_SOURCES: readonly { name: string; url: string; fact: string }[] = [
  {
    ...WORLD_FACTS.network.sources[0],
    fact: "About 1 g of CO2 for each minute of scrolling on Wi-Fi",
  },
  {
    ...WORLD_FACTS.factory.sources[0],
    fact: "Most of a phone's CO2 comes from making it",
  },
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
  tags: readonly ScanTag[];
  probe: ProbeData | null;
  persona: Persona;
  /** The case files the TV went round in this run. */
  cases: readonly CaseFile[];
  /** The news the TV showed on your own topic. */
  bulletins: readonly NewsReport[];
  minutes: number;
  co2: number;
  onRestart: () => void;
};

/**
 * The ending, told in order: your reflection in the dark glass, then what
 * you became, then the rabbit hole, how pushable it found you and what you
 * were sold for, one window at a time. The footprint and the buttons come
 * last. Hover any room object for its numbers.
 */
function MirrorEnd({
  tags,
  probe,
  persona,
  cases,
  bulletins,
  minutes,
  co2,
  onRestart,
}: MirrorEndProps) {
  const [sources, setSources] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [shown, setShown] = useState(0);
  const total = tags.length + 1;

  useEffect(() => {
    if (shown > total) return;
    const timer = window.setTimeout(
      () => setShown((n) => n + 1),
      shown === 0 ? FIRST_MS : EACH_MS,
    );
    return () => window.clearTimeout(timer);
  }, [shown, total]);

  const became: ScanTag = {
    key: "became",
    anchor: "phone",
    tone: persona.id === "skeptic" ? "cyan" : "red",
    icon: "user",
    name: "YOU BECAME",
    value: persona.name,
    line: persona.line,
    rows: persona.why.map(([label, value]) => ({ label, value })),
    place: "near",
    offset: [-580, -185],
  };

  return (
    <section
      className={exploring ? "mirror is-exploring" : "mirror"}
      aria-label="What the feed built of you"
    >
      <ScanLayer
        tags={exploring ? [] : [became, ...tags].slice(0, shown)}
        probe={probe}
        depth={1}
      />

      {!exploring && shown > total && (
        <div className="mirror-material">
          <dl className="mirror-summary">
            <div>
              <dt>MINUTES SCROLLED</dt>
              <dd>{minutes}</dd>
            </div>
            <div>
              <dt>CO2</dt>
              <dd>
                {co2.toFixed(1)}
                <small>g</small>
              </dd>
            </div>
            <div>
              <dt>WHAT HELPS</dt>
              <dd className="mirror-lever">
                Keep your phone longer. Most of its CO2 comes from making it.
              </dd>
            </div>
          </dl>
        </div>
      )}

      {shown > total && (
        <div className="mirror-actions">
          <button type="button" onClick={() => setExploring((open) => !open)}>
            {exploring ? "BACK TO YOUR RESULTS" : "LOOK AROUND THE ROOM"}
          </button>
          <button
            type="button"
            aria-expanded={sources}
            onClick={() => setSources((open) => !open)}
          >
            {sources ? "CLOSE SOURCES" : "SOURCES"}
          </button>
          <button type="button" onClick={onRestart}>
            START AGAIN
          </button>
        </div>
      )}

      {sources && (
        <ul className="mirror-sources">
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
              </a>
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
      )}
    </section>
  );
}

export default MirrorEnd;
