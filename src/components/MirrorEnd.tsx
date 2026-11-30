import { useState } from "react";
import type { Persona } from "../algorithm/reflection";
import { EXHIBITS } from "../data/politics";
import type { ScanTag } from "../hooks/useStory";
import ScanLayer from "./ScanLayer";
import "./MirrorEnd.css";

type MirrorEndProps = {
  /** What it did to you, each tag on the thing in the hut that shows it. */
  tags: readonly ScanTag[];
  persona: Persona;
  minutes: number;
  co2: number;
  fakes: readonly [number, number];
  onRestart: () => void;
};

/**
 * The end: the phone is dead and shows only who you became. The scan
 * tags come back one by one on everything in the hut it changed.
 */
function MirrorEnd({
  tags,
  persona,
  minutes,
  co2,
  fakes,
  onRestart,
}: MirrorEndProps) {
  const [sources, setSources] = useState(false);
  const became: ScanTag = {
    key: "became",
    anchor: "phone",
    tone: "red",
    verb: "YOU BECAME",
    label: persona.name,
    value: persona.line,
    rows: persona.why.map(([label, value]) => ({ label, value })),
    big: true,
    place: "near",
    offset: [190, -150],
  };
  return (
    <section className="mirror" aria-label="What it built of you">
      <ScanLayer tags={[...tags, became]} stagger={320} />
      <dl className="mirror-summary">
        <div>
          <dt>MINUTES</dt>
          <dd>{minutes}</dd>
        </div>
        <div>
          <dt>CO₂</dt>
          <dd>
            {co2}
            <small>g</small>
          </dd>
        </div>
        <div>
          <dt>REAL FAKES</dt>
          <dd>
            {fakes[0]}
            <small>of {fakes[1]}</small>
          </dd>
        </div>
      </dl>
      <div className="mirror-actions">
        <button type="button" onClick={onRestart}>
          SCROLL AGAIN
        </button>
        <button
          type="button"
          aria-expanded={sources}
          onClick={() => setSources((open) => !open)}
        >
          SOURCES
        </button>
      </div>
      {sources && (
        <ul className="mirror-sources">
          {EXHIBITS.map((exhibit) => (
            <li key={exhibit.id}>
              <a href={exhibit.source.url} target="_blank" rel="noreferrer">
                <strong>{exhibit.source.name}</strong>
                <span>
                  {exhibit.verdict}
                  <small>{exhibit.source.date}</small>
                </span>
              </a>
            </li>
          ))}
          <li>
            <strong>Push ladders</strong>
            <span>
              UCL and Kent 2024, Global Witness 2025, Ribeiro et al. 2020, ISD
              2019
            </span>
          </li>
          <li>
            <strong>CO₂</strong>
            <span>Greenspector 2021, about 2.6 g a minute of TikTok</span>
          </li>
        </ul>
      )}
    </section>
  );
}

export default MirrorEnd;
