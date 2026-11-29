import { useState } from "react";
import type { CardId } from "../algorithm/story";
import { EXHIBITS } from "../data/politics";
import type { CardFace } from "../hooks/useStory";
import StoryCard from "./StoryCard";
import "./MirrorEnd.css";

/** Where each card lands around the dead phone: offset from the middle of
    the page in px, and its tilt. */
const SPOTS: Record<CardId, readonly [number, number, number]> = {
  why: [-470, -330, -6],
  test: [-330, -90, 4],
  leave: [-450, 140, -3],
  sold: [190, -330, 5],
  sides: [330, -100, -4],
  push: [190, 140, 3],
  you: [470, -330, 6],
};

type MirrorEndProps = {
  cards: readonly CardFace[];
  summary: string;
  onRestart: () => void;
};

/**
 * The end: the phone is dead and shows only you. The cards it dealt lie
 * face up around it with your final numbers written on them. The room
 * itself is the summary.
 */
function MirrorEnd({ cards, summary, onRestart }: MirrorEndProps) {
  const [sources, setSources] = useState(false);
  return (
    <section className="mirror" aria-label="What it built of you">
      {cards.map((face, i) => {
        const [x, y, tilt] = SPOTS[face.id];
        return (
          <div
            key={face.id}
            className="mirror-card"
            style={{
              left: `calc(50% + ${x}px)`,
              top: `calc(50% + ${y}px)`,
              animationDelay: `${600 + i * 260}ms`,
            }}
          >
            <StoryCard
              face={face}
              width={face.id === "you" ? 150 : 124}
              tilt={tilt}
            />
          </div>
        );
      })}
      <p className="mirror-summary">{summary}</p>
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
                {exhibit.source.name} · {exhibit.verdict} ·{" "}
                {exhibit.source.date}
              </a>
            </li>
          ))}
          <li>
            Push ladders: Push Pathways research sheet (UCL/Kent 2024, Global
            Witness 2025, Ribeiro et al. 2020, ISD 2019)
          </li>
          <li>CO₂: Greenspector 2021, about 2.6 g a minute of TikTok</li>
        </ul>
      )}
    </section>
  );
}

export default MirrorEnd;
