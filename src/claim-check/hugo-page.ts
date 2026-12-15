/**
 * The site's Claim Check page for one published video: front matter for
 * hugo/content/claim-checks/<slug>.md, built from the stage files and the
 * frozen publication record.
 *
 * The page shows only what was reviewed for the video (each note, its verdict
 * and fallacy labels, its credible working sources) next to the stretch of
 * transcript it is about. Never the whole transcript: it is someone else's
 * show.
 */

import { z } from "zod";
import { wordsOf } from "./locate-quote.js";
import { VERDICT_LABEL, noteText } from "./panels.js";
import type {
  Claim,
  Speakers,
  Transcript,
  VideoMetadata,
  Word,
} from "./schemas.js";

/** What was published, frozen at upload: the numbers are burned into the video. */
export const PublicationSchema = z.object({
  slug: z.string(),
  supercutYouTubeId: z.string(),
  publishedAt: z.string(),
  claims: z.array(
    z.object({
      n: z.number(),
      id: z.string(),
      /** Where its segment starts in the supercut, in seconds. */
      supercutAt: z.number(),
    }),
  ),
});
export type Publication = z.infer<typeof PublicationSchema>;

/** How far an excerpt reaches beyond the claim for whole sentences, in words. */
const CONTEXT_WORDS = 35;

interface TimedWord extends Word {
  speaker: string;
}

function allWords(transcript: Transcript): TimedWord[] {
  return transcript.utterances.flatMap(u =>
    wordsOf(u).words.map(w => ({ ...w, speaker: u.speaker })),
  );
}

const endsSentence = (w: TimedWord) => /[.?!]["'”’)]*$/.test(w.text);

/**
 * The transcript around a claim, as speaker turns: from the start of the
 * sentence the claim begins in to the end of the one it ends in.
 */
export function excerpt(
  claim: Claim,
  words: TimedWord[],
  names: Map<string, string>,
): { speaker: string; start: number; text: string }[] {
  let first = words.findIndex(w => w.end > claim.start);
  if (first === -1) return [];
  let last = words.findLastIndex(w => w.start < claim.end);
  if (last < first) last = first;
  // Back to the start of the sentence before the claim's, for context.
  for (let sentences = 0; sentences < 2; sentences++) {
    if (sentences > 0 && first > 0) first--;
    for (let i = 0; i < CONTEXT_WORDS && first > 0; i++) {
      if (endsSentence(words[first - 1]!)) break;
      first--;
    }
  }
  for (let i = 0; i < CONTEXT_WORDS && last < words.length - 1; i++) {
    if (endsSentence(words[last]!)) break;
    last++;
  }
  const turns: { speaker: string; start: number; text: string }[] = [];
  for (const w of words.slice(first, last + 1)) {
    const speaker = names.get(w.speaker) ?? w.speaker;
    const turn = turns.at(-1);
    if (turn?.speaker === speaker) turn.text += ` ${w.text}`;
    else turns.push({ speaker, start: w.start / 1000, text: w.text });
  }
  return turns;
}

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function claimCheckPage(options: {
  metadata: VideoMetadata;
  speakers: Speakers;
  transcript: Transcript;
  claims: Claim[];
  publication: Publication;
}): Record<string, unknown> {
  const { metadata, speakers, transcript, claims, publication } = options;
  const names = new Map(speakers.speakers.map(s => [s.label, s.name]));
  const words = allWords(transcript);
  const byId = new Map(claims.map(c => [c.id, c]));
  const apologist = speakers.apologistLabels
    .map(l => names.get(l) ?? l)
    .join(" and ");
  const published = publication.claims.map(({ n, id, supercutAt }, i) => {
    const claim = byId.get(id);
    if (!claim?.check) throw new Error(`Published claim ${id} has no check`);
    const check = claim.check;
    return {
      n,
      id,
      verdict: VERDICT_LABEL[check.verdict],
      verdictKey: check.verdict,
      fallacies: check.fallacies.map(f => f.name),
      note: noteText(claim),
      correction: claim.review.correction,
      start: claim.start / 1000,
      end: claim.end / 1000,
      clock: clock(claim.start / 1000),
      supercutAt,
      supercutEnd: publication.claims[i + 1]?.supercutAt ?? supercutAt + 20,
      supercutClock: clock(supercutAt),
      excerpt: excerpt(claim, words, names).map(t => ({
        ...t,
        clock: clock(t.start),
      })),
      sources: (check.published ?? []).map(s => ({
        title: s.title,
        url: s.url,
        scholarship: s.origin === "scholarship" || undefined,
      })),
    };
  });
  return {
    title: `${apologist} on ${metadata.channel}`,
    description: `${published.length} claims from ${apologist} on ${metadata.channel}, checked against published scholarship, with sources for each.`,
    date: publication.publishedAt,
    apologist,
    show: metadata.channel,
    originalTitle: metadata.title,
    originalUrl: metadata.url,
    videoId: metadata.videoId,
    supercutYouTubeId: publication.supercutYouTubeId,
    claims: published,
  };
}
