import { useEffect, useState } from "react";
import { VIDEOS, type Video } from "../data/videos";

type MediaOverride = {
  id: string;
  mediaUrl?: string;
  posterUrl?: string;
  durationSec?: number;
  creator?: string;
  overlay?: string;
  caption?: string;
  sound?: string;
  aiGenerated?: boolean;
  coldStart?: boolean;
  loopable?: boolean;
  commentBait?: boolean;
};

type MediaManifest = {
  videos?: MediaOverride[];
};

/**
 * Optionally loads a private exhibition video manifest from `public/media/library.json`
 * (gitignored so the public GitHub Pages repo stays light and clean). Falls back
 * seamlessly to the built-in 96-clip stylized mock catalog when absent.
 */
export function useMediaLibrary(): {
  videos: readonly Video[];
  hasRealMedia: boolean;
} {
  const [state, setState] = useState<{
    videos: readonly Video[];
    hasRealMedia: boolean;
  }>({ videos: VIDEOS, hasRealMedia: false });

  useEffect(() => {
    let cancelled = false;
    const url = `${import.meta.env.BASE_URL}media/library.json`;

    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<MediaManifest>) : null))
      .then((manifest) => {
        if (cancelled || !manifest?.videos || manifest.videos.length === 0) {
          return;
        }
        const byId = new Map(manifest.videos.map((entry) => [entry.id, entry]));
        let attached = 0;
        const merged = VIDEOS.map((video) => {
          const entry = byId.get(video.id);
          if (!entry?.mediaUrl) return video;
          attached += 1;
          return {
            ...video,
            mediaUrl: entry.mediaUrl,
            posterUrl: entry.posterUrl ?? video.posterUrl,
            durationSec: entry.durationSec ?? video.durationSec,
            creator: entry.creator ?? video.creator,
            overlay: entry.overlay ?? video.overlay,
            caption: entry.caption ?? video.caption,
            sound: entry.sound ?? video.sound,
            aiGenerated: entry.aiGenerated ?? video.aiGenerated,
            coldStart: entry.coldStart ?? video.coldStart,
            loopable: entry.loopable ?? video.loopable,
            commentBait: entry.commentBait ?? video.commentBait,
          };
        });
        if (attached > 0) {
          setState({ videos: merged, hasRealMedia: true });
        }
      })
      .catch(() => {
        // Expected on public GitHub Pages or before running video-pipeline/
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
