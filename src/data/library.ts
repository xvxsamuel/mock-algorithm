import {
  ORGANIC_CATEGORIES,
  type Category,
  type OrganicCategory,
} from "./categories";
import type { FaceReading, VideoScan } from "./scans";
import { COMMUNITIES, VIDEOS, type Video, type VideoAbout } from "./videos";

/*
 * The real clip library. On the exhibition laptop, `public/media/library.json`
 * lists the clips the video pipeline prepared. The hosted copy may be
 * older and lack descriptions. Both libraries use the same checks.
 *
 * A clip in the list is one of two things:
 * - a new video for the feed, which brings its own topic and intensity;
 * - a stand-in (`replaces`) for a scripted card: a step of a push ladder, an
 *   ad or a mock card. The card keeps its id and its role in the story, and
 *   plays the clip.
 *
 * Nothing here trusts the file: every field is checked, and a clip that
 * fails is left out and named in `problems`.
 */

/** What a real clip puts in place of a scripted card's own fields. */
export type StandIn = {
  mediaUrl: string;
  sponsorName?: string;
  adKind?: Video["adKind"];
  adFormat?: string;
  posterUrl?: string;
  durationSec?: number;
  creator?: string;
  caption?: string;
  /** The text the content model read in the clip. */
  overlay?: string;
  sound?: string;
  likes?: number;
  scan?: VideoScan;
};

export type Library = {
  /** The feed's own videos: real clips, and mock cards for topics that have too few. */
  videos: readonly Video[];
  /** Real clips standing in for scripted cards, by the card's id. */
  standIns: ReadonlyMap<string, StandIn>;
  /** How many real clips were attached. 0 means the mock library. */
  attached: number;
  /** Clips that were left out, and why. */
  problems: readonly string[];
};

/** The library without any real clips: the mock cards. */
export const MOCK_LIBRARY: Library = {
  videos: VIDEOS,
  standIns: new Map(),
  attached: 0,
  problems: [],
};

/** Once a topic has this many real clips, its mock cards are left out. */
export const REAL_TOPIC_MIN = 6;

/** Stands in for a real clip in the small lists that show a video as an emoji. */
const TOPIC_EMOJI: Record<OrganicCategory, string> = {
  comedy: "😂",
  animals: "🐾",
  cooking: "🍳",
  fitness: "🏋️",
  gaming: "🎮",
  finance: "💶",
  beauty: "💄",
  travel: "✈️",
};

const TIERS = [0, 1, 2, 3] as const;

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(row: Row, key: string): string | undefined {
  const value = row[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function numberOf(row: Row, key: string): number | undefined {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function flagOf(row: Row, key: string): boolean | undefined {
  const value = row[key];
  return typeof value === "boolean" ? value : undefined;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/**
 * The address of a file in the media folder, or undefined for a path that
 * leaves it (a leading slash, a scheme or "..").
 */
function mediaUrlOf(
  path: string | undefined,
  base: string,
): string | undefined {
  if (path === undefined) return undefined;
  const parts = path.split("/");
  if (path.startsWith("/") || path.includes(":") || parts.includes("..")) {
    return undefined;
  }
  return base + parts.map(encodeURIComponent).join("/");
}

function faceOf(value: unknown): FaceReading | null {
  if (!isRow(value)) return null;
  const age = textOf(value, "age");
  const looks = numberOf(value, "looks");
  if (age === undefined || looks === undefined) return null;
  return { age, looks, emoji: textOf(value, "emoji") ?? "🧑" };
}

/** What the content model read in the clip, if the pipeline wrote it down. */
function scanOfRow(row: Row): VideoScan | undefined {
  const sees = textOf(row, "sees");
  if (sees === undefined) return undefined;
  return {
    sees,
    sure: clamp01(numberOf(row, "sure") ?? 0.8),
    face: faceOf(row.face),
  };
}

/** How pleasant each mood the describers use is to watch, -1 to 1. */
const MOOD_TONE: Readonly<Record<string, number>> = {
  cute: 0.9,
  cosy: 0.8,
  funny: 0.8,
  calm: 0.6,
  satisfying: 0.6,
  impressive: 0.6,
  aspirational: 0.4,
  informative: 0.3,
  hype: 0.3,
  cringe: -0.2,
  tense: -0.3,
  sad: -0.6,
  angry: -0.6,
  scary: -0.6,
  mean: -0.7,
  gross: -0.7,
};

/** Below this intensity a dark mood is only a shade of one. */
const MILD = 0.4;

/** What makes a clip a poor one to open a session with. */
const ROUGH_FLAGS: ReadonlySet<string> = new Set([
  "low-quality",
  "hard-to-read",
  "text-heavy",
  "sensitive",
  "ai",
]);

/** Too common to say what a clip is about. */
const PLAIN_WORDS: ReadonlySet<string> = new Set([
  "the",
  "and",
  "for",
  "with",
  "day",
  "clips",
  "edit",
  "meme",
  "humor",
  "tips",
  "pov",
]);

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !PLAIN_WORDS.has(word));
}

/** What a person wrote down about the clip, if the pipeline has it. */
function aboutOf(row: Row): VideoAbout | undefined {
  const content = row.content;
  if (!isRow(content)) return undefined;
  const kind = textOf(content, "sub");
  if (kind === undefined) return undefined;
  const threads = Array.isArray(content.threads) ? content.threads : [];
  const flags = Array.isArray(content.flags) ? content.flags : [];
  const themes = new Set(wordsOf(kind));
  for (const thread of threads) {
    if (typeof thread !== "string") continue;
    for (const word of wordsOf(thread)) themes.add(word);
  }
  const lang = textOf(content, "lang") ?? "en";
  const foreign = lang !== "en" && lang !== "none";
  const feel = clamp01(numberOf(content, "intensity") ?? 0.3);
  const mood = MOOD_TONE[textOf(content, "mood") ?? ""] ?? 0.3;
  const twin = flags
    .map((flag) => /^duplicate-of:(\w+)$/.exec(String(flag))?.[1])
    .find((id) => id !== undefined);
  return {
    kind: kind.toLowerCase(),
    themes: [...themes],
    feel,
    // A dark mood weighs by how loaded the clip is: a wistful river view
    // is filed as sad, and is nothing like a starved dog.
    tone: mood < 0 ? mood * Math.min(Math.max(feel / MILD, 0.3), 1) : mood,
    hook: clamp01(numberOf(content, "hook") ?? 0.6),
    fit: clamp01(numberOf(content, "stepFit") ?? 0.75),
    rough: foreign || flags.some((flag) => ROUGH_FLAGS.has(String(flag))),
    ...(twin === undefined ? {} : { twin }),
  };
}

/** The facts a clip carries whether it is new or a stand-in. */
function standInOf(row: Row, mediaUrl: string, base: string): StandIn {
  const standIn: StandIn = { mediaUrl };
  const posterUrl = mediaUrlOf(textOf(row, "poster"), base);
  if (posterUrl !== undefined) standIn.posterUrl = posterUrl;
  const durationSec = numberOf(row, "durationSec");
  if (durationSec !== undefined && durationSec > 0) {
    standIn.durationSec = durationSec;
  }
  const creator = textOf(row, "creator");
  if (creator !== undefined) standIn.creator = creator.replace(/^@/, "");
  const caption = textOf(row, "caption");
  if (caption !== undefined) standIn.caption = caption;
  // A scripted card's own overlay text is not in the clip, so the clip's
  // caption is what the content model reads.
  const overlay = textOf(row, "overlay") ?? caption;
  if (overlay !== undefined) standIn.overlay = overlay;
  const sound = textOf(row, "sound");
  if (sound !== undefined) standIn.sound = sound;
  const likes = numberOf(row, "likes");
  if (likes !== undefined && likes >= 0) standIn.likes = Math.round(likes);
  const scan = scanOfRow(row);
  if (scan !== undefined) standIn.scan = scan;
  return standIn;
}

/** A new video for the feed, or the reason it cannot be one. */
function newVideoOf(row: Row, id: string, facts: StandIn): Video | string {
  const topic = textOf(row, "category");
  const category = ORGANIC_CATEGORIES.find((name) => name === topic);
  if (category === undefined) {
    return `"${topic ?? ""}" is not one of ${ORGANIC_CATEGORIES.join(", ")}`;
  }
  const intensity = numberOf(row, "intensity");
  if (intensity === undefined) return "no intensity (0 to 1)";
  if (facts.durationSec === undefined) return "no durationSec";
  const caption = facts.caption ?? "";
  const video: Video = {
    id,
    creator: facts.creator ?? id,
    category,
    emoji: textOf(row, "emoji") ?? TOPIC_EMOJI[category],
    overlay: facts.overlay ?? "",
    caption,
    durationSec: facts.durationSec,
    likes: facts.likes ?? 0,
    intensity: clamp01(intensity),
    mediaUrl: facts.mediaUrl,
  };
  if (facts.posterUrl !== undefined) video.posterUrl = facts.posterUrl;
  if (facts.sound !== undefined) video.sound = facts.sound;
  if (facts.scan !== undefined) video.scan = facts.scan;
  const tier = TIERS.find((step) => step === numberOf(row, "tier"));
  if (tier !== undefined) video.tier = tier;
  if (flagOf(row, "coldStart")) video.coldStart = true;
  if (flagOf(row, "loopable")) video.loopable = true;
  if (flagOf(row, "commentBait")) video.commentBait = true;
  if (flagOf(row, "aiGenerated")) video.aiGenerated = true;
  const community = COMMUNITIES.find(
    (name) => name === textOf(row, "community"),
  );
  if (community !== undefined) video.community = community;
  const about = aboutOf(row);
  if (about !== undefined && about.fit < 0.6) return "no matching story step";
  if (about !== undefined) video.about = about;
  return video;
}

/** The card as it plays: a real clip's file and facts over the scripted card. */
export function dressed(
  video: Video,
  standIns: ReadonlyMap<string, StandIn>,
): Video {
  if (video.mediaUrl !== undefined) return video;
  const clip = standIns.get(video.id);
  if (clip === undefined) return video;
  // Don't attribute a fictional slogan, soundtrack or likes to a real post.
  return {
    ...video,
    creator: clip.creator ?? video.id,
    caption: clip.caption ?? "",
    overlay: clip.overlay ?? "",
    sound: clip.sound,
    likes: clip.likes ?? 0,
    ...clip,
  };
}

/**
 * Reads `library.json`. `base` is the address of the media folder, ending
 * in a slash; the clips' `file` and `poster` paths are inside it.
 */
export function parseLibrary(json: unknown, base: string): Library {
  if (!isRow(json) || !Array.isArray(json.clips)) {
    return { ...MOCK_LIBRARY, problems: ['library.json has no "clips" list'] };
  }
  const rows: readonly unknown[] = json.clips;
  const problems: string[] = [];
  const standIns = new Map<string, StandIn>();
  const added: Video[] = [];
  const taken = new Set(VIDEOS.map((video) => video.id));

  rows.forEach((row, index) => {
    if (!isRow(row)) {
      problems.push(`clip ${index + 1}: not an object`);
      return;
    }
    const id = textOf(row, "id");
    const name = id ?? `clip ${index + 1}`;
    const mediaUrl = mediaUrlOf(textOf(row, "file"), base);
    if (id === undefined || mediaUrl === undefined) {
      problems.push(`${name}: needs an id and a file inside the media folder`);
      return;
    }
    // Older exports include rejected posts with tags but no description.
    // They must never get as far as ranking, including on a sparse topic.
    if (
      Array.isArray(row.tags) &&
      (row.tags.includes("care:off-topic") ||
        row.tags.includes("care:ask-first"))
    )
      return;
    if (taken.has(id)) {
      problems.push(`${name}: this id is already used`);
      return;
    }
    const facts = standInOf(row, mediaUrl, base);
    const replaces = textOf(row, "replaces");
    if (replaces !== undefined) {
      if (standIns.has(replaces)) {
        problems.push(`${name}: ${replaces} already has a stand-in`);
        return;
      }
      if (replaces.startsWith("ad-")) {
        const sponsor = textOf(row, "sponsor");
        if (sponsor === undefined) {
          problems.push(`${name}: ad is missing its sponsor`);
          return;
        }
        facts.sponsorName = sponsor;
        facts.adKind = row.adKind === "brand" ? "brand" : "creator";
        if (Array.isArray(row.tags)) {
          for (const tag of row.tags) {
            if (typeof tag === "string" && tag.startsWith("format:")) {
              facts.adFormat = tag.slice("format:".length);
              break;
            }
          }
        }
      }
      taken.add(id);
      standIns.set(replaces, facts);
      return;
    }
    const video = newVideoOf(row, id, facts);
    if (typeof video === "string") {
      problems.push(`${name}: ${video}`);
      return;
    }
    taken.add(id);
    added.push(video);
  });

  const cards = VIDEOS.map((video) => dressed(video, standIns));
  const real = [...cards.filter((v) => v.mediaUrl !== undefined), ...added];
  const realIn = new Map<Category, number>();
  for (const video of real) {
    realIn.set(video.category, (realIn.get(video.category) ?? 0) + 1);
  }
  const videos = [
    ...cards.filter(
      (video) =>
        video.mediaUrl !== undefined ||
        (realIn.get(video.category) ?? 0) < REAL_TOPIC_MIN,
    ),
    ...added,
  ];

  return {
    videos,
    standIns,
    attached: added.length + standIns.size,
    problems,
  };
}
