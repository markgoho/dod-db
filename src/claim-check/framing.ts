/**
 * Where to crop a 16:9 clip for a vertical Short: the clip is split into its
 * camera shots, and a vision model finds the apologist in a frame of each, so
 * the crop can follow him from shot to shot. Results are cached per claim in
 * `data/claim-checks/<videoId>/framing.json`: the model's reading of a frame
 * is a judgement worth keeping, and re-renders should not move the crop.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ai } from "../ai.js";
import { claimCheckModel } from "../config/models.js";

/** One camera shot of a clip; times in seconds from the clip's start. */
export interface Shot {
  start: number;
  /** Horizontal centre of the subject, 0 (left edge) to 1 (right edge). */
  x: number;
}

export const FramingFileSchema = z.record(
  z.string(),
  z.array(z.object({ start: z.number(), x: z.number() })),
);
export type FramingFile = z.infer<typeof FramingFileSchema>;

/** A cut is a frame this different from the last (ffmpeg's scene score). */
const SCENE_THRESHOLD = 0.3;
/** Shots shorter than this are merged into the shot before (flashes, dissolves). */
const MIN_SHOT_SECONDS = 0.6;

async function capture(args: string[]): Promise<string> {
  const proc = Bun.spawn(["ffmpeg", "-hide_banner", ...args], {
    stdout: "ignore",
    stderr: "pipe",
  });
  const log = await new Response(proc.stderr).text();
  const code = await proc.exited;
  if (code !== 0) throw new Error(`ffmpeg exited ${code}: ${log.slice(-400)}`);
  return log;
}

/** The start times of the camera shots in [from, to], relative to `from`. */
export async function findShots(
  videoFile: string,
  from: number,
  to: number,
): Promise<number[]> {
  const log = await capture([
    "-ss",
    from.toFixed(2),
    "-to",
    to.toFixed(2),
    "-i",
    videoFile,
    "-an",
    "-vf",
    `select='gt(scene,${SCENE_THRESHOLD})',showinfo`,
    "-f",
    "null",
    "-",
  ]);
  const cuts = [...log.matchAll(/pts_time:([\d.]+)/g)].map(m => Number(m[1]));
  const starts = [0];
  for (const cut of cuts) {
    if (
      cut - starts.at(-1)! >= MIN_SHOT_SECONDS &&
      to - from - cut >= MIN_SHOT_SECONDS
    )
      starts.push(cut);
  }
  return starts;
}

const LocateSchema = z.object({
  frames: z.array(
    z.object({
      frame: z.number().describe("The frame's number, as labelled"),
      x: z
        .number()
        .nullable()
        .describe(
          "Horizontal centre of the person's face, 0 = left edge, 1 = right edge; null if he is not in the frame",
        ),
    }),
  ),
});

/**
 * Locate `person` in one frame of each shot, by asking the vision model.
 * Where he is not in shot, the crop stays where it was in the shot before
 * (or the centre, for a first shot).
 */
export async function locate(
  videoFile: string,
  from: number,
  to: number,
  starts: number[],
  person: string,
  workDir: string,
): Promise<Shot[]> {
  await mkdir(workDir, { recursive: true });
  const parts: (
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  )[] = [];
  for (const [i, start] of starts.entries()) {
    const end = starts[i + 1] ?? to - from;
    const at = from + (start + end) / 2;
    const file = path.join(workDir, `frame-${at.toFixed(2)}.jpg`);
    await capture([
      "-y",
      "-v",
      "error",
      "-ss",
      at.toFixed(2),
      "-i",
      videoFile,
      "-frames:v",
      "1",
      "-vf",
      "scale=960:-2",
      "-q:v",
      "4",
      file,
    ]);
    parts.push(
      { text: `Frame ${i + 1}:` },
      {
        inlineData: {
          mimeType: "image/jpeg",
          data: (await Bun.file(file).bytes()).toBase64(),
        },
      },
    );
  }
  parts.push({
    text: `These are frames from consecutive camera shots of an interview. ${person}. For each frame, give the horizontal centre of his face as a fraction of the frame's width, or null if he is not visible (for instance a close-up of the other person).`,
  });
  const response = await ai.models.generateContent({
    model: claimCheckModel,
    contents: [{ role: "user", parts }],
    config: {
      responseMimeType: "application/json",
      responseSchema: z.toJSONSchema(LocateSchema),
      temperature: 0,
    },
  });
  const { frames } = LocateSchema.parse(JSON.parse(response.text ?? "{}"));
  const shots: Shot[] = [];
  for (const [i, start] of starts.entries()) {
    const found = frames.find(f => f.frame === i + 1)?.x;
    const x =
      found === null || found === undefined
        ? (shots.at(-1)?.x ?? 0.5)
        : Math.min(1, Math.max(0, found));
    shots.push({ start, x });
  }
  return shots;
}

/**
 * ffmpeg crop `x` expression for a crop `cropWidth` wide out of a frame
 * `frameWidth` wide, centred on each shot's subject from its start time on.
 * Quote it in a filter graph: it has commas.
 */
export function cropX(
  shots: Shot[],
  cropWidth: number,
  frameWidth: number,
): string {
  const left = (x: number) =>
    Math.round(
      Math.min(
        frameWidth - cropWidth,
        Math.max(0, x * frameWidth - cropWidth / 2),
      ),
    );
  let expr = String(left(shots[0]?.x ?? 0.5));
  for (const shot of shots.slice(1)) {
    expr = `if(gte(t,${shot.start.toFixed(3)}),${left(shot.x)},${expr})`;
  }
  return expr;
}
