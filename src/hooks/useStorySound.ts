import { useEffect, useRef } from "react";
import { play, setDarkness, unlockSound } from "./sound";
import type { StoryState } from "./useStory";

type Snapshot = {
  dealt: number;
  doorStep: number;
  flyers: number;
  tv: number;
  locks: number;
  eyes: boolean;
  scale: number | null;
  redTallies: number;
  caseActive: boolean;
  ended: boolean;
};

/**
 * Plays spatialized diegetic sounds when the hut changes:
 * - Window / camera left (-0.55)
 * - Fire / stove left-mid (-0.30)
 * - TV / scale / door right (+0.45 to +0.65)
 */
export function useStorySound(story: StoryState, ended: boolean): void {
  const before = useRef<Snapshot | null>(null);

  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const { room } = story;
  const now: Snapshot = {
    dealt: story.tagsFired,
    doorStep: Math.floor(room.doorStep),
    flyers: room.flyers.length,
    tv: Math.round(room.tv * 100),
    locks: room.locks,
    eyes: room.eyes,
    scale: room.scale,
    redTallies: room.tallyRed.filter(Boolean).length,
    caseActive: room.caseIndex !== null,
    ended,
  };
  const key = JSON.stringify(now);

  useEffect(() => {
    const next = JSON.parse(key) as Snapshot;
    const last = before.current;
    before.current = next;
    if (last === null) return;
    if (next.dealt > last.dealt) play("deal", 0);
    if (next.doorStep > last.doorStep) play("creak", 0.65);
    if (next.flyers > last.flyers) play("paper", 0.6);
    if (next.tv > last.tv) play("scrape", 0.45);
    if (next.locks > last.locks) play("lock", 0.55);
    if (next.scale !== null && next.scale !== last.scale) play("clink", 0.55);
    if (next.redTallies > last.redTallies) play("scratch", -0.2);
    if (next.caseActive && !last.caseActive) play("flicker", 0.45);
    if (next.eyes && !last.eyes) play("servo", -0.55);
    if (next.ended && !last.ended) play("thud", 0);
  }, [key]);

  useEffect(() => {
    setDarkness(room.darkness);
  }, [room.darkness]);
}
