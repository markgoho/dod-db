/** Check each claim: Scholarship Pages first, then Google Search. */

import { formatTurn } from "./format-transcript.js";
import { generateGrounded, mapLimit, resolveRedirect } from "./gemini.js";
import { isFlagged } from "./is-flagged.js";
import { checkClaimPrompt } from "./prompts.js";
import {
  CheckSchema,
  type Claim,
  type Source,
  type Transcript,
  type VideoMetadata,
} from "./schemas.js";
import { findRelevant, loadScholarship } from "./scholarship-context.js";

const CONTEXT_TURNS = 3;

function contextFor(
  claim: Claim,
  transcript: Transcript,
  names: Map<string, string>,
): string {
  const { utterances } = transcript;
  let at = utterances.findIndex(u => u.end >= claim.start);
  if (at === -1) at = utterances.length - 1;
  const from = Math.max(0, at - CONTEXT_TURNS);
  return utterances
    .slice(from, at + CONTEXT_TURNS + 1)
    .map((u, i) => formatTurn(u, from + i, names))
    .join("\n");
}

export async function checkClaims(
  metadata: VideoMetadata,
  transcript: Transcript,
  claims: Claim[],
  names: Map<string, string>,
  options: { only?: Set<string> } = {},
): Promise<Claim[]> {
  const scholarship = await loadScholarship();
  console.log(`  ${scholarship.length} Scholarship statements loaded`);

  return mapLimit(claims, 5, async (claim, index) => {
    // Already checked (a resumed run) unless asked to re-check this one.
    if (claim.check && !options.only?.has(claim.id)) return claim;
    console.log(`  Checking ${claim.id} (${index + 1}/${claims.length})...`);
    const relevant = findRelevant(`${claim.quote} ${claim.claim}`, scholarship);
    try {
      const { value, webSources } = await generateGrounded(
        `Check ${claim.id}`,
        CheckSchema,
        checkClaimPrompt({
          metadata,
          speaker: claim.speaker,
          quote: claim.quote,
          claim: claim.claim,
          kind: claim.kind,
          argumentRole: claim.argumentRole,
          context: contextFor(claim, transcript, names),
          scholarship: relevant,
        }),
      );

      const byId = new Map(scholarship.map(s => [s.id, s]));
      const sources: Source[] = [];
      for (const source of value.sources) {
        const ours = source.scholarshipStatementId
          ? byId.get(source.scholarshipStatementId)
          : undefined;
        if (ours) {
          sources.push({
            title: `${ours.pageTitle}: ${ours.question}`,
            url: ours.url,
            origin: "scholarship",
          });
        } else {
          sources.push({
            title: source.title,
            url: source.url ?? undefined,
            origin: "model",
          });
        }
      }
      // Pages search actually returned beat URLs the model may have recalled.
      const seen = new Set(sources.map(s => s.url));
      for (const web of webSources.slice(0, 6)) {
        const url = await resolveRedirect(web.uri);
        if (seen.has(url)) {
          const match = sources.find(s => s.url === url);
          if (match) match.origin = "web";
          continue;
        }
        seen.add(url);
        sources.push({ title: web.title, url, origin: "web" });
      }

      const check = { ...value, sources };
      return { ...claim, check, flagged: isFlagged(check) };
    } catch (error) {
      console.error(`  ❌ ${claim.id} not checked: ${String(error)}`);
      return claim;
    }
  });
}
