/**
 * Data shapes for a Claim Check: one video, its transcript, the claims made
 * by the apologist in it, and the check of each claim.
 *
 * Everything for a video lives in `data/claim-checks/<videoId>/`, one JSON file
 * per stage, so any stage can be re-run from the files of the stage before it.
 */

import { z } from "zod";

/** One spoken word, times in milliseconds from the start of the video. */
export const WordSchema = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
});
export type Word = z.infer<typeof WordSchema>;

/** One speaker turn. `words` is empty when the transcript came without word times. */
export const UtteranceSchema = z.object({
  speaker: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string(),
  words: z.array(WordSchema),
});
export type Utterance = z.infer<typeof UtteranceSchema>;

export const TranscriptSchema = z.object({
  /** "assemblyai" gives word times; "gemini" gives turn times only (about ±2 s). */
  source: z.enum(["assemblyai", "gemini"]),
  utterances: z.array(UtteranceSchema),
});
export type Transcript = z.infer<typeof TranscriptSchema>;

export const VideoMetadataSchema = z.object({
  videoId: z.string(),
  url: z.string(),
  title: z.string(),
  channel: z.string(),
  durationSeconds: z.number(),
  description: z.string().optional(),
  /** Set when the video file itself was downloaded (needed only to render video). */
  videoFile: z.string().optional(),
});
export type VideoMetadata = z.infer<typeof VideoMetadataSchema>;

export const SpeakersSchema = z.object({
  speakers: z.array(
    z.object({
      label: z.string().describe("The transcript's speaker label, e.g. 'A'"),
      name: z
        .string()
        .describe("Real name if stated or clear from context, else a role"),
      role: z
        .string()
        .describe("e.g. apologist, interviewer, debate opponent, narrator"),
    }),
  ),
  apologistLabels: z
    .array(z.string())
    .describe(
      "Labels of the speaker(s) presenting the Christian apologetic case. Usually one.",
    ),
});
export type Speakers = z.infer<typeof SpeakersSchema>;

export const CLAIM_KINDS = [
  "historical",
  "textual",
  "scientific",
  "statistical",
  "consensus",
  "argument",
  "other",
] as const;

/** A claim as the extractor returns it, before it is placed in time. */
export const ExtractedClaimSchema = z.object({
  quote: z
    .string()
    .describe(
      "The speaker's words, copied verbatim from the transcript: one or two sentences, never paraphrased",
    ),
  claim: z
    .string()
    .describe("The claim restated plainly in one sentence, in third person"),
  kind: z.enum(CLAIM_KINDS),
  argumentRole: z
    .string()
    .describe(
      "What larger conclusion this claim is being used to support, in a few words",
    ),
  utteranceIndex: z
    .number()
    .describe("The [#n] index of the transcript turn the quote starts in"),
});
export type ExtractedClaim = z.infer<typeof ExtractedClaimSchema>;

export const ExtractedClaimsSchema = z.object({
  claims: z.array(ExtractedClaimSchema),
});

export const VERDICTS = [
  "false",
  "contrary-to-consensus",
  "misleading",
  "disputed",
  "supported",
  "not-checkable",
] as const;
export type Verdict = (typeof VERDICTS)[number];

export const SourceSchema = z.object({
  title: z.string(),
  url: z.string().optional(),
  /** "scholarship" = one of this site's Scholarship Pages; "web" = found by search; "model" = named by the model, unverified. */
  origin: z.enum(["scholarship", "web", "model"]),
});
export type Source = z.infer<typeof SourceSchema>;

export const FallacySchema = z.object({
  name: z.string().describe("Standard name, e.g. 'False dilemma'"),
  explanation: z
    .string()
    .describe("One or two sentences: how this argument commits it"),
});

/** What the checker model returns for one claim. */
export const CheckSchema = z.object({
  verdict: z.enum(VERDICTS),
  fallacies: z.array(FallacySchema),
  headline: z
    .string()
    .describe("At most 70 characters, for the overlay card title"),
  explanation: z
    .string()
    .describe("At most 280 characters, for the overlay card body"),
  note: z
    .string()
    .describe(
      "The on-screen note: one or two plain sentences, at most 160 characters, stating the correction neutrally",
    ),
  detail: z
    .string()
    .describe("A fuller paragraph for the viewer: the evidence and reasoning"),
  steelman: z
    .string()
    .describe(
      "What is right or reasonable in the claim, in one sentence; empty if nothing",
    ),
  sources: z.array(
    z.object({
      title: z.string(),
      // Some models send null for "not set".
      url: z.string().nullish(),
      scholarshipStatementId: z
        .string()
        .nullish()
        .describe("Set when citing one of the provided Scholarship statements"),
    }),
  ),
  confidence: z.number().min(0).max(1),
});
export type Check = z.infer<typeof CheckSchema>;

export const StoredCheckSchema = CheckSchema.omit({ sources: true }).extend({
  sources: z.array(SourceSchema),
  /** Optional here: checks made before notes existed get one from write-notes.ts. */
  note: z.string().optional(),
  /** The model that made this check. */
  model: z.string().optional(),
  /** Credible sources whose links load (credible-sources.ts); what the description cites. */
  published: z.array(SourceSchema).optional(),
});
export type StoredCheck = z.infer<typeof StoredCheckSchema>;

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;

export const ClaimSchema = z.object({
  id: z.string(),
  speaker: z.string(),
  quote: z.string(),
  claim: z.string(),
  kind: z.enum(CLAIM_KINDS),
  argumentRole: z.string(),
  start: z.number(),
  end: z.number(),
  /** "word" when the quote was found in the word times; "turn" when only the turn's start is known. */
  timing: z.enum(["word", "turn"]),
  check: StoredCheckSchema.optional(),
  /** A blind second check by a model from another lab (see verify-claims.ts). */
  verification: StoredCheckSchema.optional(),
  /** Set when the second check did not find the problem the first one did. */
  contested: z.boolean().optional(),
  /** Whether the check is strong enough to put on screen (see is-flagged.ts). */
  flagged: z.boolean().default(false),
  review: z
    .object({
      status: z.enum(REVIEW_STATUSES),
      note: z.string().optional(),
      /** A human edit of the card text, which renderers use in place of the model's. */
      headline: z.string().optional(),
      explanation: z.string().optional(),
      noteText: z.string().optional(),
      /** A dated correction shown under the note, once the video's note is known to be wrong. */
      correction: z.string().optional(),
    })
    .default({ status: "pending" }),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const ClaimsFileSchema = z.object({
  videoId: z.string(),
  generatedAt: z.string(),
  /** Where the opening teaser montage ends; set once teaser claims are resolved. */
  teaserEndMs: z.number().optional(),
  claims: z.array(ClaimSchema),
});
export type ClaimsFile = z.infer<typeof ClaimsFileSchema>;
