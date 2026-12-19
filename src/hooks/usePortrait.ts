import { useEffect, useRef, useState } from "react";
import type { PersonaId } from "../algorithm/reflection";
import { PORTRAITS, type Portrait } from "../data/portraits";
import type { PortraitRenderer } from "../scene/portrait";

const samples = [
  { persona: "firebrand", pressure: 1 },
  { persona: "customer", pressure: 0.62 },
  { persona: "regular", pressure: 0.54 },
  { persona: "moth", pressure: 0.73 },
  { persona: "skimmer", pressure: 0.46 },
  { persona: "skeptic", pressure: 0.34 },
  { persona: "hermit", pressure: 0.4 },
] satisfies { persona: PersonaId; pressure: number }[];

let code: Promise<typeof import("../scene/portrait")> | undefined;
const models = new Map<Portrait["id"], Promise<ArrayBuffer>>();

function loadCode() {
  code ??= import("../scene/portrait").catch((error: unknown) => {
    code = undefined;
    throw error;
  });
  return code;
}

function loadModel(id: Portrait["id"]): Promise<ArrayBuffer> {
  const known = models.get(id);
  if (known) return known;
  const model = loadCode()
    .then(({ modelUrls }) => fetch(modelUrls[id]))
    .then((response) => {
      if (!response.ok) throw new Error(`Cannot load the ${id} portrait`);
      return response.arrayBuffer();
    })
    .catch((error: unknown) => {
      // Let the ending try again.
      models.delete(id);
      throw error;
    });
  models.set(id, model);
  return model;
}

/** Fetch every reflection before the session starts. A deploy renames these
    files, so a page left open could not find them any more at the end. */
export function preloadPortraits(): void {
  for (const { id } of Object.values(PORTRAITS)) {
    loadModel(id).catch(() => {
      /* The ending tries again, and reports it if it still fails. */
    });
  }
}

export function usePortraitPreview() {
  const [preview, setPreview] = useState(() => {
    if (!import.meta.env.DEV) return null;
    const slug = new URLSearchParams(window.location.search).get("reflection");
    return (
      samples.find(({ persona }) => PORTRAITS[persona].id === slug) ?? null
    );
  });

  useEffect(() => {
    if (!preview) return;
    const current = samples.indexOf(preview);
    function choose(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat)
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = samples[(current + step + samples.length) % samples.length];
      const url = new URL(window.location.href);
      url.searchParams.set("reflection", PORTRAITS[next.persona].id);
      window.history.replaceState(window.history.state, "", url);
      setPreview(next);
    }
    window.addEventListener("keydown", choose);
    return () => window.removeEventListener("keydown", choose);
  }, [preview]);

  if (!preview) return null;
  const override = new URLSearchParams(window.location.search).get("darkness");
  return override && Number(override) >= 0 && Number(override) <= 1
    ? { ...preview, darkness: Number(override) }
    : preview;
}

export function usePortrait(
  portrait: Portrait,
  onRenderer: (renderer: PortraitRenderer | null) => void,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState<Portrait | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element || portrait === failed) return;

    let stopped = false;
    let active: PortraitRenderer | undefined;

    async function start(target: HTMLCanvasElement, { id }: Portrait) {
      const [{ createPortraitRenderer }, model] = await Promise.all([
        loadCode(),
        loadModel(id),
      ]);
      if (stopped) return;
      active = createPortraitRenderer(target, model, id);
      onRenderer(active);
    }

    start(element, portrait).catch((error: unknown) => {
      if (stopped) return;
      console.error(error);
      setFailed(portrait);
    });
    return () => {
      stopped = true;
      onRenderer(null);
      active?.dispose();
    };
  }, [portrait, onRenderer, failed]);

  return portrait !== failed ? canvas : null;
}
