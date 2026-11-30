import { useEffect, useRef } from "react";
import { play, setDarkness, unlockSound } from "./sound";
import type { StoryState } from "./useStory";

type Snapshot = {
  dealt: number;
  doorStep: number;
  flyers: number;
  /** How far the TV has been shoved, in hundredths. */
  tv: number;
  locks: number;
  eyes: boolean;
  ended: boolean;
};

/** Plays the room's sounds when the storyboard changes something. */
export function useStorySound(story: StoryState, ended: boolean): void {
  const before = useRef<Snapshot | null>(null);

  // Audio may only start after a click or a key.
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
    ended,
  };
  const key = JSON.stringify(now);

  useEffect(() => {
    const next = JSON.parse(key) as Snapshot;
    const last = before.current;
    before.current = next;
    if (last === null) return;
    if (next.dealt > last.dealt) play("deal");
    if (next.doorStep > last.doorStep) play("creak");
    if (next.flyers > last.flyers) play("paper");
    if (next.tv > last.tv) play("scrape");
    if (next.locks > last.locks) play("lock");
    if (next.eyes && !last.eyes) play("thud");
    if (next.ended && !last.ended) play("thud");
  }, [key]);

  useEffect(() => {
    setDarkness(room.darkness);
  }, [room.darkness]);
}
