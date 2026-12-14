/**
 * Transcribe a video into speaker turns.
 *
 * With the audio file: AssemblyAI, with word times (precise to ~50 ms).
 * Without it: Gemini watches the YouTube URL in 10-minute windows and returns
 * turns with start times (precise to a second or two).
 */

import { AssemblyAI } from "assemblyai";
import { z } from "zod";
import { generateStructured, mapLimit } from "./gemini.js";
import type { Transcript, Utterance, VideoMetadata } from "./schemas.js";

export async function transcribeWithAssemblyAI(
  audioFile: string,
): Promise<Transcript> {
  const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });
  console.log("  Uploading audio to AssemblyAI...");
  const audio = await client.files.upload(audioFile);
  const transcript = await client.transcripts.transcribe({
    audio,
    speaker_labels: true,
  });
  if (transcript.status === "error") {
    throw new Error(`AssemblyAI: ${transcript.error}`);
  }
  const utterances: Utterance[] = (transcript.utterances ?? []).map(u => ({
    speaker: u.speaker,
    start: u.start,
    end: u.end,
    text: u.text,
    words: u.words.map(w => ({ text: w.text, start: w.start, end: w.end })),
  }));
  return { source: "assemblyai", utterances };
}

const WINDOW_SECONDS = 600;

const RosterSchema = z.object({
  speakers: z.array(
    z.object({
      label: z.string().describe("A, B, C … in order of first speaking"),
      description: z
        .string()
        .describe(
          "Name if given, plus how to recognise them: voice, appearance, role",
        ),
    }),
  ),
});

const WindowSchema = z.object({
  utterances: z.array(
    z.object({
      speaker: z.string(),
      start: z
        .string()
        .describe("When the turn starts, as H:MM:SS from the video's start"),
      text: z.string().describe("Verbatim words spoken"),
    }),
  ),
});

export function parseClock(clock: string): number {
  const parts = clock.trim().split(":").map(Number);
  if (parts.some(Number.isNaN)) return Number.NaN;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/**
 * Times in one window should fall inside it. Some models count from the clip
 * start instead of the video's; shift those.
 */
export function anchorWindowTimes(
  seconds: number[],
  windowStart: number,
  windowEnd: number,
): number[] {
  if (windowStart === 0 || seconds.length === 0) return seconds;
  const inside = seconds.filter(
    s => s >= windowStart - 5 && s <= windowEnd + 5,
  ).length;
  const relative = seconds.filter(
    s => s >= 0 && s <= windowEnd - windowStart + 5,
  ).length;
  return relative > inside ? seconds.map(s => s + windowStart) : seconds;
}

export async function transcribeWithGemini(
  metadata: VideoMetadata,
): Promise<Transcript> {
  const video = { fileUri: metadata.url, mimeType: "video/*" };

  const roster = await generateStructured("Speaker roster", RosterSchema, [
    {
      role: "user",
      parts: [
        { fileData: video },
        {
          text: "List every distinct person who speaks in this video. Label them A, B, C… in order of first speaking. Describe each so a transcriber could tell them apart.",
        },
      ],
    },
  ]);
  const rosterText = roster.speakers
    .map(s => `${s.label}: ${s.description}`)
    .join("\n");

  const windows: [number, number][] = [];
  for (let s = 0; s < metadata.durationSeconds; s += WINDOW_SECONDS) {
    windows.push([s, Math.min(s + WINDOW_SECONDS, metadata.durationSeconds)]);
  }

  const parts = await mapLimit(windows, 3, async ([from, to], index) => {
    console.log(`  Transcribing window ${index + 1}/${windows.length}...`);
    const result = await generateStructured(
      `Transcribe ${from}-${to}s`,
      WindowSchema,
      [
        {
          role: "user",
          parts: [
            {
              fileData: video,
              videoMetadata: { startOffset: `${from}s`, endOffset: `${to}s` },
            },
            {
              text: `Transcribe everything spoken in this clip verbatim, one entry per speaker turn (split turns longer than about 30 seconds at a sentence break).
The clip runs from ${from} to ${to} seconds of the full video. Give each start time measured from the start of the FULL video.
Use exactly these speaker labels:
${rosterText}`,
            },
          ],
        },
      ],
    );
    const seconds = anchorWindowTimes(
      result.utterances.map(u => parseClock(u.start)),
      from,
      to,
    );
    return result.utterances.map((u, i) => ({
      speaker: u.speaker,
      start: Math.round((seconds[i] ?? from) * 1000),
      text: u.text,
    }));
  });

  const turns = parts
    .flat()
    .filter(t => Number.isFinite(t.start) && t.text.trim())
    .toSorted((a, b) => a.start - b.start);
  const utterances: Utterance[] = turns.map((turn, i) => ({
    ...turn,
    end: turns[i + 1]?.start ?? metadata.durationSeconds * 1000,
    words: [],
  }));
  return { source: "gemini", utterances };
}
