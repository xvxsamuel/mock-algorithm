import { useEffect, useRef, useState } from "react";
import type { PersonaId } from "../algorithm/reflection";
import { PORTRAITS, type Portrait } from "../data/portraits";
import type { PortraitRenderer } from "../scene/portrait";

const samples = import.meta.env.DEV
  ? ([
      { persona: "firebrand", pressure: 1 },
      { persona: "customer", pressure: 0.62 },
      { persona: "regular", pressure: 0.54 },
      { persona: "moth", pressure: 0.73 },
      { persona: "skimmer", pressure: 0.46 },
      { persona: "skeptic", pressure: 0.34 },
      { persona: "hermit", pressure: 0.4 },
    ] satisfies { persona: PersonaId; pressure: number }[])
  : [];

export function usePortraitPreview() {
  const [preview, setPreview] = useState(() => {
    if (!import.meta.env.DEV) return null;
    const slug = new URLSearchParams(window.location.search).get("reflection");
    return (
      samples.find(({ persona }) => PORTRAITS[persona].id === slug) ?? null
    );
  });

  function select(id: string | null) {
    if (!import.meta.env.DEV) return;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("reflection", id);
    else url.searchParams.delete("reflection");
    window.history.replaceState(window.history.state, "", url);
    setPreview(
      samples.find(({ persona }) => PORTRAITS[persona].id === id) ?? null,
    );
  }

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!preview) return;
    const current = samples.indexOf(preview);
    function choose(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat)
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = samples[(current + step + samples.length) % samples.length];
      select(PORTRAITS[next.persona].id);
    }
    window.addEventListener("keydown", choose);
    return () => window.removeEventListener("keydown", choose);
  }, [preview]);

  return { preview, select };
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

    const controller = new AbortController();
    const { signal } = controller;
    let active: PortraitRenderer | undefined;

    async function start(target: HTMLCanvasElement, { id, name }: Portrait) {
      const { createPortraitRenderer, modelUrls } =
        await import("../scene/portrait");
      if (signal.aborted) return;
      const response = await fetch(modelUrls[id], { signal });
      if (!response.ok) throw new Error(`Cannot load ${name}`);
      const model = await response.arrayBuffer();
      if (signal.aborted) return;
      active = createPortraitRenderer(target, model, id);
      onRenderer(active);
    }

    start(element, portrait).catch((error: unknown) => {
      if (signal.aborted) return;
      console.error(error);
      setFailed(portrait);
    });
    return () => {
      controller.abort();
      onRenderer(null);
      active?.dispose();
    };
  }, [portrait, onRenderer, failed]);

  return portrait !== failed ? canvas : null;
}
