import { useEffect, useState } from "react";
import { REMOTE_MEDIA } from "../data/media";
import { MOCK_LIBRARY, parseLibrary, type Library } from "../data/library";

/** Fetches a library.json from `base` and reads it, or fails. */
async function libraryAt(base: string): Promise<Library> {
  const res = await fetch(`${base}library.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${base}library.json: ${res.status}`);
  const json: unknown = await res.json();
  const loaded = parseLibrary(json, base);
  if (loaded.problems.length > 0) {
    console.warn(
      `library.json: ${loaded.problems.length} clip(s) left out\n` +
        loaded.problems.join("\n"),
    );
  }
  if (loaded.attached === 0) throw new Error(`${base}: no clips`);
  return loaded;
}

/**
 * The clip library the feed plays from. It starts as the mock cards, then
 * switches to the real clips: from `public/media/` on a laptop that ran the
 * video pipeline (that folder is git-ignored), or else from where the clips
 * are hosted for the website (REMOTE_MEDIA). If neither answers, the mock
 * cards stay.
 */
export function useMediaLibrary(): Library {
  const [library, setLibrary] = useState<Library>(MOCK_LIBRARY);

  useEffect(() => {
    let cancelled = false;
    const local = `${import.meta.env.BASE_URL}media/`;

    libraryAt(local)
      .catch(() => libraryAt(REMOTE_MEDIA))
      .then((loaded) => {
        if (!cancelled) setLibrary(loaded);
      })
      .catch(() => {
        // Offline, or the hosted clips are gone: the mock cards stay.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return library;
}
