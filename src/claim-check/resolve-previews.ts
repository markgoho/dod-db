/**
 * Interview shows often open with a teaser: a montage of clips from later in
 * the video. A claim made in a teaser is the same claim as one made later, so
 * it should appear once, where it is actually argued.
 *
 * One model call reads the opening minutes, says where the teaser ends, and
 * matches each claim inside it to the later claim that asserts the same
 * thing. Then, for each teaser claim:
 * - a later claim asserts the same thing → drop the teaser claim;
 * - its quote is spoken again later, word for word → move it there;
 * - otherwise keep it (the teaser is the only place it is said).
 */

import { z } from "zod";
import { isDuplicate } from "./extract-claims.js";
import { clock, formatTurn } from "./format-transcript.js";
import { generateStructured } from "./gemini.js";
import { locateQuote } from "./locate-quote.js";
import type { Claim, Utterance } from "./schemas.js";

/** How much of the start to look at for a teaser. */
const OPENING_MS = 5 * 60_000;
const MIN_GAP_MS = 60_000;
const MIN_SCORE = 0.8;

const TeaserSchema = z.object({
  teaserEndSeconds: z
    .number()
    .describe(
      "When the teaser montage ends and the conversation proper begins, in seconds; 0 if the video has no teaser",
    ),
  matches: z.array(
    z.object({
      teaserClaimId: z.string(),
      laterClaimId: z
        .string()
        .nullish()
        .describe("The later claim asserting the same thing, if any"),
    }),
  ),
});
export type TeaserAnalysis = z.infer<typeof TeaserSchema>;

function list(claims: Claim[]): string {
  return claims
    .map(c => `- ${c.id} (${clock(c.start)}): ${c.claim}`)
    .join("\n");
}

export async function analyzeTeaser(
  claims: Claim[],
  utterances: Utterance[],
): Promise<TeaserAnalysis> {
  const opening = utterances
    .map((u, i) => ({ u, i }))
    .filter(({ u }) => u.start < OPENING_MS)
    .map(({ u, i }) => formatTurn(u, i))
    .join("\n");
  const early = claims.filter(c => c.start < OPENING_MS);
  if (early.length === 0) return { teaserEndSeconds: 0, matches: [] };
  const later = claims.filter(c => c.start >= OPENING_MS);

  return generateStructured(
    "Teaser",
    TeaserSchema,
    `Many interview videos open with a teaser: a fast montage of short clips taken from later in the conversation, often ending with a sponsor or subscribe message before the conversation proper begins.

Here are the opening minutes of a transcript (times in m:ss):
${opening}

1. Say when the teaser ends, in seconds (0 if there is none). The conversation proper usually starts with the host's first full question after any "before we start" message.
2. For each of these claims from the opening minutes, if it is inside the teaser, give the id of the later claim (below) that asserts substantially the same thing, or null if none does. Skip claims after the teaser.

Claims from the opening minutes:
${list(early)}

Later claims:
${list(later)}`,
  );
}

export interface PreviewResult {
  claims: Claim[];
  teaserEndMs: number;
  moved: string[];
  dropped: string[];
}

export function resolvePreviews(
  claims: Claim[],
  utterances: Utterance[],
  apologists: string[],
  teaser: TeaserAnalysis,
): PreviewResult {
  const teaserEndMs = teaser.teaserEndSeconds * 1000;
  const ids = new Set(claims.map(c => c.id));
  const sameAs = new Map(
    teaser.matches
      .filter(m => m.laterClaimId && ids.has(m.laterClaimId))
      .map(m => [m.teaserClaimId, m.laterClaimId!]),
  );
  const moved: string[] = [];
  const dropped: string[] = [];
  const kept: Claim[] = [];

  for (const claim of claims) {
    if (claim.start >= teaserEndMs) {
      kept.push(claim);
      continue;
    }
    if (sameAs.has(claim.id)) {
      dropped.push(claim.id);
      continue;
    }
    const again = locateQuote(claim.quote, utterances, apologists, -10, {
      after: claim.end + MIN_GAP_MS,
      minScore: MIN_SCORE,
    });
    if (!again) {
      kept.push(claim);
      continue;
    }
    const relocated: Claim = {
      ...claim,
      start: again.start,
      end: Math.max(again.end, again.start + 1500),
      timing: again.timing,
    };
    if (claims.some(o => o.id !== claim.id && isDuplicate(o, relocated))) {
      dropped.push(claim.id);
    } else {
      moved.push(claim.id);
      kept.push(relocated);
    }
  }

  return {
    claims: kept.toSorted((a, b) => a.start - b.start),
    teaserEndMs,
    moved,
    dropped,
  };
}
