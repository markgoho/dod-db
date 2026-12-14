/** Name the speakers and pick out the apologist(s) whose claims get checked. */

import { formatTurn } from "./format-transcript.js";
import { generateStructured } from "./gemini.js";
import { speakersPrompt } from "./prompts.js";
import {
  SpeakersSchema,
  type Speakers,
  type Transcript,
  type VideoMetadata,
} from "./schemas.js";

const EXCERPT_TURNS = 120;

export async function identifyApologist(
  metadata: VideoMetadata,
  transcript: Transcript,
): Promise<Speakers> {
  const excerpt = transcript.utterances
    .slice(0, EXCERPT_TURNS)
    .map((u, i) => formatTurn(u, i))
    .join("\n");
  const speakers = await generateStructured(
    "Identify speakers",
    SpeakersSchema,
    speakersPrompt(metadata, excerpt),
  );
  const labels = new Set(transcript.utterances.map(u => u.speaker));
  const apologistLabels = speakers.apologistLabels.filter(l => labels.has(l));
  if (apologistLabels.length === 0) {
    // Fall back to whoever talks most.
    const words = new Map<string, number>();
    for (const u of transcript.utterances) {
      words.set(u.speaker, (words.get(u.speaker) ?? 0) + u.text.length);
    }
    const top = [...words].toSorted((a, b) => b[1] - a[1])[0]?.[0];
    if (top) apologistLabels.push(top);
  }
  return { ...speakers, apologistLabels };
}

export function speakerNames(speakers: Speakers): Map<string, string> {
  return new Map(speakers.speakers.map(s => [s.label, s.name]));
}
