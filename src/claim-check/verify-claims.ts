/**
 * A blind second check of every claim the first check flagged, by a model
 * from a different lab (CLAIM_VERIFY_MODEL). It sees the same prompt, does its
 * own search, and never sees the first verdict, so that the two can be
 * compared. Only flagged claims are verified: the point is to catch cards that
 * should not go on screen.
 *
 * Two cheap models reading similar search results can be wrong together, so
 * agreement is a filter, not proof. Human review still decides.
 */

import { checkOne, type CheckContext } from "./check-claims.js";
import { mapLimit } from "./gemini.js";
import { firstCheckFlags } from "./is-flagged.js";
import { verifyModel } from "./openrouter.js";
import type { Claim } from "./schemas.js";

export async function verifyClaims(
  ctx: CheckContext,
  claims: Claim[],
  options: { redo?: boolean } = {},
): Promise<Claim[]> {
  const model = verifyModel();
  const todo = claims.filter(
    c => firstCheckFlags(c.check) && (options.redo || !c.verification),
  );
  console.log(`  ${todo.length} flagged claim(s) to verify with ${model}`);
  let done = 0;
  const verified = new Map<string, Claim>();
  await mapLimit(todo, 5, async claim => {
    try {
      const verification = await checkOne(claim, ctx, model);
      verified.set(claim.id, { ...claim, verification });
    } catch (error) {
      console.error(`  ❌ ${claim.id} not verified: ${String(error)}`);
    }
    done++;
    if (done % 10 === 0) console.log(`  ${done}/${todo.length} verified`);
  });
  return claims.map(c => verified.get(c.id) ?? c);
}
