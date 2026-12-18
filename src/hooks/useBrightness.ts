import { useState } from "react";

const KEY = "mock-algorithm.brightness";

function readBrightness() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw?.trim()) {
      const value = Number(raw);
      if (Number.isInteger(value) && value >= 0 && value <= 100) return value;
    }
  } catch {
    // Storage may be blocked.
  }
  return null;
}

export function useBrightness() {
  const [brightness, setBrightness] = useState(readBrightness);

  function changeBrightness(value: number) {
    setBrightness(value);
    try {
      localStorage.setItem(KEY, String(value));
    } catch {
      // Keep using the chosen level for this visit.
    }
  }

  return { brightness, changeBrightness };
}
