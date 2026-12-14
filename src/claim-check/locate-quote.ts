/**
 * Place a quoted claim in time: find the quote's words in the transcript and
 * return when its first and last words are spoken.
 *
 * The extractor is told to quote verbatim, but models still drop fillers or
 * fix grammar, so the match is fuzzy: a window that holds most of the quote's
 * words in order wins.
 */

import type { Utterance, Word } from "./schemas.js";

export interface QuoteLocation {
  start: number;
  end: number;
  utteranceIndex: number;
  /** Share of the quote's words found in order, 0 to 1. */
  score: number;
  timing: "word" | "turn";
}

const MIN_SCORE = 0.6;
/** Words the matcher may skip in the transcript between two quote words. */
const MAX_GAP = 4;

export function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replaceAll(/[’']/g, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, "");
}

export function tokenize(text: string): string[] {
  return text.split(/\s+/).map(normalizeToken).filter(Boolean);
}

/**
 * Words with times for an utterance. When the transcript has no word times,
 * spread the turn's duration evenly over its words: rough, but good to a
 * second or two inside a short turn.
 */
export function wordsOf(utterance: Utterance): {
  words: Word[];
  timing: "word" | "turn";
} {
  if (utterance.words.length > 0) {
    return { words: utterance.words, timing: "word" };
  }
  const texts = utterance.text.split(/\s+/).filter(Boolean);
  const span = Math.max(utterance.end - utterance.start, texts.length * 250);
  const step = span / Math.max(texts.length, 1);
  return {
    timing: "turn",
    words: texts.map((text, index) => ({
      text,
      start: Math.round(utterance.start + index * step),
      end: Math.round(utterance.start + (index + 1) * step),
    })),
  };
}

interface IndexedWord {
  token: string;
  start: number;
  end: number;
  utteranceIndex: number;
  timing: "word" | "turn";
}

function flatten(utterances: Utterance[], indices: number[]): IndexedWord[] {
  const out: IndexedWord[] = [];
  for (const utteranceIndex of indices) {
    const utterance = utterances[utteranceIndex];
    if (!utterance) continue;
    const { words, timing } = wordsOf(utterance);
    for (const word of words) {
      const token = normalizeToken(word.text);
      if (token) {
        out.push({
          token,
          start: word.start,
          end: word.end,
          utteranceIndex,
          timing,
        });
      }
    }
  }
  return out;
}

function bestMatch(
  quote: string[],
  words: IndexedWord[],
): QuoteLocation | undefined {
  let best: QuoteLocation | undefined;
  for (let first = 0; first < words.length; first++) {
    // A match must start on one of the quote's first three words.
    const lead = quote.indexOf(words[first]!.token);
    if (lead === -1 || lead > 2) continue;

    let matched = 1;
    let q = lead + 1;
    let w = first + 1;
    let last = first;
    while (q < quote.length && w < words.length) {
      const limit = Math.min(w + MAX_GAP + 1, words.length);
      let found = -1;
      for (let probe = w; probe < limit; probe++) {
        if (words[probe]!.token === quote[q]) {
          found = probe;
          break;
        }
      }
      if (found === -1) {
        q++; // the transcript lacks this quote word; try the next one
        continue;
      }
      matched++;
      last = found;
      w = found + 1;
      q++;
    }

    const score = matched / quote.length;
    if (!best || score > best.score) {
      const head = words[first]!;
      const tail = words[last]!;
      best = {
        start: head.start,
        end: tail.end,
        utteranceIndex: head.utteranceIndex,
        score,
        timing:
          head.timing === "word" && tail.timing === "word" ? "word" : "turn",
      };
      if (score === 1) break;
    }
  }
  return best;
}

/**
 * Find `quote` in the turns of `speakers`, looking first near `hint` (the
 * turn the extractor named), then in all of that speaker's turns.
 */
export function locateQuote(
  quote: string,
  utterances: Utterance[],
  speakers: string[],
  hint: number,
  options: { after?: number; minScore?: number } = {},
): QuoteLocation | undefined {
  const tokens = tokenize(quote);
  if (tokens.length === 0) return undefined;
  const minScore = options.minScore ?? MIN_SCORE;
  const after = options.after ?? -1;

  const own = utterances
    .map((utterance, index) => ({ utterance, index }))
    .filter(
      ({ utterance }) =>
        speakers.includes(utterance.speaker) && utterance.start > after,
    )
    .map(({ index }) => index);

  const near = own.filter(index => Math.abs(index - hint) <= 2);
  for (const indices of [near, own]) {
    const match = bestMatch(tokens, flatten(utterances, indices));
    if (match && match.score >= minScore) return match;
  }
  return undefined;
}
