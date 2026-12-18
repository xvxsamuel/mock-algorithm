/*
 * Hides the app's brand name in the feed's own text (captions, hashtags,
 * handles, sounds, comments). Display only: the data keeps the real words,
 * because the engine reads captions.
 */

/** "tiktok", "TikTok", "tik tok", "tik-tok", "tik_tok", "tik.tok", any case. */
const BRAND = /tik[\s._-]?tok/gi;

/** A run of text: shown as is, or covered by a bar `length` letters wide. */
export type CensorPart =
  { censored: false; text: string } | { censored: true; length: number };

/** Splits `text` into plain runs and the brand words to cover. */
export function censorParts(text: string): CensorPart[] {
  const parts: CensorPart[] = [];
  let from = 0;
  for (const match of text.matchAll(BRAND)) {
    const at = match.index;
    if (at > from) parts.push({ censored: false, text: text.slice(from, at) });
    parts.push({ censored: true, length: match[0].length });
    from = at + match[0].length;
  }
  if (from < text.length) {
    parts.push({ censored: false, text: text.slice(from) });
  }
  return parts;
}

/** The same text as a plain string, for labels: each brand word becomes `mask`. */
export function censorText(text: string, mask = "[censored]"): string {
  return text.replace(BRAND, mask);
}
