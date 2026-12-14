/**
 * Whether a checked claim goes on screen. The bar is high on purpose: every
 * card names a real person, and a weak call costs the whole video its
 * credibility. "disputed", "supported" and "not-checkable" never show.
 */

import type { Claim, Verdict } from "./schemas.js";

const SHOWN_VERDICTS: Verdict[] = [
  "false",
  "contrary-to-consensus",
  "misleading",
];
export const MIN_VERDICT_CONFIDENCE = 0.65;
export const MIN_FALLACY_CONFIDENCE = 0.75;

export function isFlagged(check: Claim["check"]): boolean {
  if (!check) return false;
  if (
    SHOWN_VERDICTS.includes(check.verdict) &&
    check.confidence >= MIN_VERDICT_CONFIDENCE
  ) {
    return true;
  }
  return (
    check.fallacies.length > 0 && check.confidence >= MIN_FALLACY_CONFIDENCE
  );
}
