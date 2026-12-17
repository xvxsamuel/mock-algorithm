import { useEffect, useState } from "react";
import { MOCK_LIBRARY, parseLibrary, type Library } from "../data/library";

/**
 * The clip library the feed plays from. It starts as the mock cards and
 * switches to the real clips if `public/media/library.json` is there. That
 * folder is git-ignored, so only a laptop that ran the video pipeline has
 * it; the public site keeps the mock cards.
 */
export function useMediaLibrary(): Library {
  const [library, setLibrary] = useState<Library>(MOCK_LIBRARY);

  useEffect(() => {
    let cancelled = false;
    const base = `${import.meta.env.BASE_URL}media/`;

    fetch(`${base}library.json`, { cache: "no-store" })
      .then((res): Promise<unknown> => (res.ok ? res.json() : Promise.reject()))
      .then((json) => {
        if (cancelled) return;
        const loaded = parseLibrary(json, base);
        if (loaded.problems.length > 0) {
          console.warn(
            `library.json: ${loaded.problems.length} clip(s) left out\n` +
              loaded.problems.join("\n"),
          );
        }
        if (loaded.attached > 0) setLibrary(loaded);
      })
      .catch(() => {
        // No library here (the public site, or the pipeline has not run):
        // the mock cards stay.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return library;
}
