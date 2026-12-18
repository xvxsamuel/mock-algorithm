/*
 * What is in each clip, as a viewer would see it. The feed's engine only
 * knows a clip's topic, step and intensity; a person also notices that it is
 * a dog and not a snake, that it is mean and not cute. Those facts come from
 * the clip descriptions in library.json (the pipeline's content.json), with
 * a rough guess from the tags for a clip that has none yet.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./runtime.mjs";

export const LIBRARY_PATH =
  process.env.SIM_LIBRARY ?? path.join(ROOT, "public/media/library.json");

/** Moods a clip can have, with how pleasant (-1..1) and how loud (0..1) each is. */
export const MOODS = {
  cute: { valence: 0.9, energy: 0.3 },
  cosy: { valence: 0.8, energy: 0.15 },
  calm: { valence: 0.6, energy: 0.1 },
  satisfying: { valence: 0.6, energy: 0.25 },
  funny: { valence: 0.8, energy: 0.55 },
  impressive: { valence: 0.6, energy: 0.6 },
  informative: { valence: 0.3, energy: 0.3 },
  aspirational: { valence: 0.4, energy: 0.45 },
  hype: { valence: 0.3, energy: 0.85 },
  cringe: { valence: -0.2, energy: 0.5 },
  tense: { valence: -0.3, energy: 0.7 },
  sad: { valence: -0.6, energy: 0.25 },
  angry: { valence: -0.6, energy: 0.85 },
  mean: { valence: -0.7, energy: 0.6 },
  scary: { valence: -0.6, energy: 0.8 },
  gross: { valence: -0.7, energy: 0.5 },
};

/**
 * How pleasant a clip is. A dark mood counts by how loaded the clip is: a
 * wistful scenery edit is "sad" at intensity 0.15, and upsets nobody.
 */
function valenceOf(mood, intensity) {
  const { valence } = MOODS[mood];
  if (valence >= 0 || intensity === undefined) return valence;
  return valence * Math.min(Math.max(intensity / 0.4, 0.3), 1);
}

/** Moods that hold the eye without being liked. */
export const RUBBERNECK = new Set([
  "cringe",
  "tense",
  "angry",
  "mean",
  "scary",
  "gross",
  "sad",
]);

const FORMAT_MOOD = {
  pet: "cute",
  scenery: "calm",
  "how-to": "informative",
  routine: "aspirational",
  skit: "funny",
  asmr: "satisfying",
  gameplay: "impressive",
  edit: "hype",
  caught: "tense",
  talking: "informative",
  "text-over": "funny",
  slideshow: "informative",
  voiceover: "informative",
  screen: "informative",
  interview: "funny",
  animation: "funny",
};

const THEME_MOOD = {
  rage: "angry",
  danger: "scary",
  "animal-distress": "sad",
  "looks-rating": "mean",
  prank: "cringe",
  scam: "tense",
  crime: "tense",
  grind: "hype",
  "body-image": "aspirational",
  "health-claims": "scary",
  overtourism: "angry",
};

function tagsOf(row, kind) {
  return (row.tags ?? [])
    .filter((tag) => tag.startsWith(`${kind}:`))
    .map((tag) => tag.slice(kind.length + 1));
}

/** A first guess at a clip's content from its tags, for a clip nobody described yet. */
function guessed(row) {
  const formats = tagsOf(row, "format");
  const themes = tagsOf(row, "theme");
  const care = tagsOf(row, "care");
  const mood =
    themes.map((theme) => THEME_MOOD[theme]).find(Boolean) ??
    formats.map((format) => FORMAT_MOOD[format]).find(Boolean) ??
    "funny";
  const sees = (row.sees ?? "").split(",")[0].trim().toLowerCase();
  return {
    sub: sees || "other",
    threads: sees ? [sees] : [],
    mood,
    hook: 0.55,
    talky: formats.some((f) =>
      ["talking", "voiceover", "interview"].includes(f),
    ),
    lang: care.includes("not-english") ? "other" : "en",
    stepFit: care.includes("off-topic")
      ? 0.2
      : care.includes("weak-fit")
        ? 0.45
        : 0.8,
    flags: care.filter((c) => ["low-quality", "hard-to-see"].includes(c)),
    guessed: true,
  };
}

/** One clip's content facts, whatever library.json has of them. */
export function contentOf(row) {
  const base = guessed(row);
  const described = row.content ?? {};
  const merged = { ...base, ...described, guessed: row.content === undefined };
  const mood = MOODS[merged.mood] ? merged.mood : base.mood;
  return {
    id: row.id,
    topic: row.category ?? null,
    tier: row.tier ?? null,
    intensity: row.intensity ?? 0,
    // How heated it feels to someone watching, wherever it is filed.
    feel: described.intensity ?? row.intensity ?? 0,
    durationSec: row.durationSec ?? 15,
    likes: row.likes ?? 0,
    creator: row.creator ?? row.id,
    sound: row.sound ?? null,
    caption: row.caption ?? "",
    sees: row.sees ?? "",
    formats: tagsOf(row, "format"),
    themes: tagsOf(row, "theme"),
    care: tagsOf(row, "care"),
    commentBait: row.commentBait === true,
    loopable: row.loopable === true,
    coldStart: row.coldStart === true,
    what: merged.what ?? "",
    sub: merged.sub,
    threads: merged.threads ?? [],
    mood,
    valence: merged.valence ?? valenceOf(mood, described.intensity),
    energy: merged.energy ?? MOODS[mood].energy,
    hook: merged.hook ?? 0.55,
    talky: merged.talky === true,
    lang: merged.lang ?? "en",
    stepFit: merged.stepFit ?? 0.8,
    flags: merged.flags ?? [],
    guessed: merged.guessed,
  };
}

/** Reads library.json: the raw rows for the app, and the content facts by clip id. */
export function loadLibrary(file = LIBRARY_PATH) {
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const content = new Map();
  for (const row of json.clips) content.set(row.id, contentOf(row));
  return { json, content };
}
