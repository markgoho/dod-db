/**
 * Pull the apologist's checkable claims out of the transcript and place each
 * in time.
 */

import { chunkTurns, formatTurn } from "./format-transcript.js";
import { generateStructured, mapLimit } from "./gemini.js";
import { locateQuote } from "./locate-quote.js";
import { extractClaimsPrompt } from "./prompts.js";
import {
  ExtractedClaimsSchema,
  type Claim,
  type Speakers,
  type Transcript,
  type VideoMetadata,
} from "./schemas.js";

const CHUNK_WORDS = 3500;

/** Two claims are the same if their times overlap by more than half the shorter one. */
export function isDuplicate(a: Claim, b: Claim): boolean {
  const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const shorter = Math.min(a.end - a.start, b.end - b.start);
  return overlap > 0 && overlap > shorter / 2;
}

export async function extractClaims(
  metadata: VideoMetadata,
  transcript: Transcript,
  speakers: Speakers,
  names: Map<string, string>,
): Promise<Claim[]> {
  const { utterances } = transcript;
  const apologists = speakers.apologistLabels;
  const apologistNames = apologists.map(l => names.get(l) ?? l);
  const chunks = chunkTurns(utterances, CHUNK_WORDS);

  const perChunk = await mapLimit(chunks, 4, async ({ from, to }, index) => {
    console.log(`  Extracting claims, chunk ${index + 1}/${chunks.length}...`);
    const text = utterances
      .slice(from, to)
      .map((u, i) => formatTurn(u, from + i, names))
      .join("\n");
    const result = await generateStructured(
      `Extract claims ${index + 1}`,
      ExtractedClaimsSchema,
      extractClaimsPrompt(metadata, apologistNames, text),
    );
    return result.claims;
  });

  const claims: Claim[] = [];
  let missed = 0;
  for (const extracted of perChunk.flat()) {
    const place = locateQuote(
      extracted.quote,
      utterances,
      apologists,
      extracted.utteranceIndex,
    );
    if (!place) {
      missed++;
      console.warn(`  ⚠️ Quote not found: "${extracted.quote.slice(0, 80)}"`);
      continue;
    }
    const speakerLabel = utterances[place.utteranceIndex]!.speaker;
    const claim: Claim = {
      id: "",
      speaker: names.get(speakerLabel) ?? speakerLabel,
      quote: extracted.quote,
      claim: extracted.claim,
      kind: extracted.kind,
      argumentRole: extracted.argumentRole,
      start: place.start,
      end: Math.max(place.end, place.start + 1500),
      timing: place.timing,
      flagged: false,
      review: { status: "pending" },
    };
    if (!claims.some(existing => isDuplicate(existing, claim))) {
      claims.push(claim);
    }
  }
  if (missed > 0) console.warn(`  ${missed} claim(s) dropped: quote not found`);

  return claims
    .toSorted((a, b) => a.start - b.start)
    .map((claim, i) => ({
      ...claim,
      id: `c${String(i + 1).padStart(3, "0")}`,
    }));
}
