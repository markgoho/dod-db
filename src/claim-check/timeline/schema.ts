/**
 * One timeline segment of a Claim Check long-form video: every phrase the
 * speaker says about one claim, each dated by its earliest source and
 * measured against the subject's death (or last mention).
 * `data/claim-checks/<videoId>/timeline/<slug>.json`.
 */

import { z } from "zod";

export const TierSchema = z.enum(["t1", "t2", "t3", "t4"]);

export const ReferenceSchema = z.object({
  /** Date and status, e.g. "c. 180–190 · not in the Bible". */
  kind: z.string(),
  name: z.string(),
  /** What the source is and what it says, with a short quote. */
  about: z.string(),
  /** Where to read it: domain and path. */
  read: z.string(),
});

export const MarkSchema = z.object({
  n: z.number(),
  year: z.number(),
  /** A source from the subject's lifetime, or a silence. */
  hollow: z.number().optional(),
  tier: TierSchema.optional(),
  /** The voiceover word this marker comes in on. */
  cue: z.string(),
  ref: ReferenceSchema.optional(),
});

export const RowSchema = z.object({
  phrase: z.string(),
  tier: TierSchema,
  bar: z.number().optional(),
  note: z.string(),
  marks: z.array(MarkSchema).min(1),
});

export const TimelineSchema = z.object({
  slug: z.string(),
  claimId: z.string(),
  /** Overrides the claim's clip, in ms of the source video (e.g. a title claim). */
  clip: z.object({ start: z.number(), end: z.number() }).optional(),
  shortSays: z.string(),
  /** v3: a row per phrase. gap: few rows, each labelled beside its marker. */
  style: z.enum(["v3", "gap"]),
  /** The question over the clip in the Short: posed, not answered. */
  hook: z.string().optional(),
  verdict: z.string(),
  kicker: z.string(),
  title: z.string(),
  from: z.number(),
  to: z.number(),
  ticks: z.array(z.number()),
  death: z.object({ year: z.number(), label: z.string() }),
  rows: z.array(RowSchema).min(1),
  voiceover: z.string(),
  mcdowell: z.string().nullable().optional(),
  notes: z.string().optional(),
});
export type Timeline = z.infer<typeof TimelineSchema>;

export interface Word {
  w: string;
  s: number;
}

const norm = (word: string) => word.toLowerCase().replaceAll(/[^a-z0-9-]/g, "");

/**
 * Give the death line, each row and each marker the time its cue word is
 * spoken, `offset` seconds into the segment. Cues are matched in order, so a
 * word that recurs matches its next use. Returns the data the page draws.
 */
export function cueTimeline(timeline: Timeline, words: Word[], offset: number) {
  let position = 0;
  const at = (cue: string): number => {
    const parts = cue.split(" ").map(norm);
    for (let index = position; index < words.length; index++) {
      if (
        parts.every((part, k) =>
          norm(words[index + k]?.w ?? "").startsWith(part),
        )
      ) {
        position = index;
        return Number((offset + (words[index]?.s ?? 0)).toFixed(3));
      }
    }
    throw new Error(
      `${timeline.slug}: cue "${cue}" not spoken after word ${position}`,
    );
  };
  const deathAt = offset + 0.4;
  const rows = timeline.rows.map(row => {
    const marks = row.marks.map(mark => ({ ...mark, at: at(mark.cue) }));
    return { ...row, marks, at: Math.min(...marks.map(mark => mark.at)) };
  });
  const last = words.at(-1)?.s ?? 0;
  return {
    ...timeline,
    death: { ...timeline.death, at: deathAt },
    rows,
    end: offset + last + 0.8,
  };
}

/** Turn a card's "Read:" line into a link. */
export function readToUrl(read: string): string | undefined {
  const first = read.split(" · ")[0]?.trim() ?? "";
  const rest = read
    .split(" · ")
    .slice(1)
    .join(" · ")
    .split(";")
    .filter(part => !part.includes("/"))
    .join(";")
    .trim();
  if (/^[\w.-]+\.\w+\/\S+$/.test(first)) return `https://${first}`;
  if (first === "biblegateway.com" && rest) {
    return `https://www.biblegateway.com/passage/?search=${encodeURIComponent(rest)}&version=NRSVUE`;
  }
  if (/^https?:\/\//.test(first)) return first;
  // Several reads in one line ("a.org/x (3.31) · b.org/y"): link the first.
  const path = /([\w-]+(?:\.[\w-]+)+\/[^\s;,()]+)/.exec(read)?.[1];
  return path ? `https://${path}` : undefined;
}
