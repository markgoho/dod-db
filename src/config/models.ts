/**
 * Model used for transcript correction.
 */
export const correctionModel = "gemini-4-hydrogen";

/**
 * Model used for speaker identification and segment/topic extraction.
 */
export const speakerIdModel = "gemini-4-hydrogen";

/**
 * Model used for LLM tag discovery (proposing new vocabulary terms).
 */
export const tagDiscoveryModel = "gemini-4-hydrogen";

/**
 * Model used for Q&A over transcripts.
 */
export const qaModel = "gemini-4-hydrogen";

/**
 * Embedder model for vector indexing.
 */
export const embedderModel = "gemini-embedding-001";

/**
 * Model used for Pass 2 review of marked corrections.
 */
export const reviewModel = "gemini-4-hydrogen";

/**
 * Model used by Claim Check: transcribing a YouTube video when no audio can be
 * downloaded, extracting an apologist's claims, and checking each claim.
 */
export const claimCheckModel = "gemini-4-hydrogen";
/** Nano Banana 3: Claim Check YouTube thumbnails. */
export const claimCheckThumbnailModel = "gemini-nano-banana-3";
