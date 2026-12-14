/**
 * Whether a checked claim goes on screen. The bar is high on purpose: every
 * card names a real person, and a weak call costs the whole video its
 * credibility. "disputed", "supported" and "not-checkable" never show.
 *
 * Confidence is the model's own estimate, poorly calibrated; it only screens
 * out calls the model itself hedged on. The second, independent check
 * (verify-claims.ts) is the stronger filter.
 */

import type { Claim, StoredCheck, Verdict } from "./schemas.js";

const PROBLEM_VERDICTS: Verdict[] = [
  "false",
  "contrary-to-consensus",
  "misleading",
];
export const MIN_VERDICT_CONFIDENCE = 0.65;
export const MIN_FALLACY_CONFIDENCE = 0.75;

function verdictProblem(check: StoredCheck): boolean {
  return (
    PROBLEM_VERDICTS.includes(check.verdict) &&
    check.confidence >= MIN_VERDICT_CONFIDENCE
  );
}

function fallacyProblem(check: StoredCheck): boolean {
  return (
    check.fallacies.length > 0 && check.confidence >= MIN_FALLACY_CONFIDENCE
  );
}

/** The first check alone would put this claim on screen. */
export function firstCheckFlags(check: StoredCheck | undefined): boolean {
  return (
    check !== undefined && (verdictProblem(check) || fallacyProblem(check))
  );
}

/**
 * Whether the second check backs the first: it also finds a factual problem
 * (the exact verdict may differ), or, where the first flagged only a
 * fallacy, it also finds a fallacy (the name may differ).
 */
export function verificationAgrees(
  check: StoredCheck,
  verification: StoredCheck,
): boolean {
  if (
    verdictProblem(check) &&
    PROBLEM_VERDICTS.includes(verification.verdict)
  ) {
    return true;
  }
  return fallacyProblem(check) && verification.fallacies.length > 0;
}

/** Flag state for a claim: first check flags it, and any second check agrees. */
export function flagState(claim: Claim): {
  flagged: boolean;
  contested?: boolean;
} {
  if (!firstCheckFlags(claim.check)) return { flagged: false };
  if (!claim.verification) return { flagged: true };
  const agrees = verificationAgrees(claim.check!, claim.verification);
  if (agrees) return { flagged: true };
  // The reviewer has the last word: an approved contested claim shows.
  return { flagged: claim.review.status === "approved", contested: true };
}
