/** Transcript text for prompts: one turn per line, with its index and time. */

import type { Utterance } from "./schemas.js";

export function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60)
    .toString()
    .padStart(h > 0 ? 2 : 1, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

export function formatTurn(
  utterance: Utterance,
  index: number,
  names?: Map<string, string>,
): string {
  const who = names?.get(utterance.speaker) ?? utterance.speaker;
  return `[#${index}] (${clock(utterance.start)}) ${who}: ${utterance.text}`;
}

/** Split turns into chunks of about `maxWords` words, each chunk whole turns. */
export function chunkTurns(
  utterances: Utterance[],
  maxWords: number,
): { from: number; to: number }[] {
  const chunks: { from: number; to: number }[] = [];
  let from = 0;
  let words = 0;
  utterances.forEach((utterance, index) => {
    const count = utterance.text.split(/\s+/).length;
    if (words > 0 && words + count > maxWords) {
      chunks.push({ from, to: index });
      from = index;
      words = 0;
    }
    words += count;
  });
  if (from < utterances.length) chunks.push({ from, to: utterances.length });
  return chunks;
}
