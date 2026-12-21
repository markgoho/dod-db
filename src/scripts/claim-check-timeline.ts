/**
 * Render Claim Check timeline segments: the speaker's clip, then a narrated,
 * animated timeline dating every phrase of the claim by its earliest source.
 *
 *   bun run src/scripts/claim-check-timeline.ts <videoId> [slug ...] [--tall] [--revoice]
 *
 * Reads data/claim-checks/<videoId>/timeline/<slug>.json (every slug when none
 * is named). Wide (16:9): the vertical source clip on the left, the timeline on
 * the right. --tall: a 1080×1920 Short, the clip full-screen and then the
 * timeline over a darkened, blurred hold of its last frame. Narration is Kokoro
 * (bf_emma, 0.9x), cached in .media/<videoId>/timeline/ with word times; each
 * marker comes in on the word that names it. --revoice speaks it again.
 */

import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { KOKORO_SPEED, KOKORO_VOICE } from "../claim-check/kokoro.js";
import { ClaimsFileSchema } from "../claim-check/schemas.js";
import { renderFrames } from "../claim-check/timeline/frames.js";
import {
  cueTimeline,
  TimelineSchema,
  type Timeline,
  type Word,
} from "../claim-check/timeline/schema.js";

const FPS = 30;
const LOUDNESS = "loudnorm=I=-15:TP=-1.5:LRA=11";
const TEMPLATE = path.resolve("src/claim-check/timeline/template.html");
const TIMED = path.resolve("src/claim-check/timeline/kokoro-timed.py");
/** Seconds between the clip ending and the narration starting. */
const BREATH = 0.5;
/** Seconds the finished timeline and its source list hold at the end. */
const HOLD = 4;

const args = Bun.argv.slice(2);
const videoId = args.find(arg => !arg.startsWith("--"));
if (!videoId)
  throw new Error(
    "usage: claim-check-timeline.ts <videoId> [slug ...] [--tall] [--revoice]",
  );
const tall = args.includes("--tall");
const revoice = args.includes("--revoice");
const dataDir = path.resolve("data/claim-checks", videoId);
const mediaDir = path.resolve("data/claim-checks/.media", videoId);
const outDir = path.join(mediaDir, "timeline");
await mkdir(outDir, { recursive: true });

let slugs = args.filter(arg => !arg.startsWith("--") && arg !== videoId);
if (slugs.length === 0) {
  slugs = (await readdir(path.join(dataDir, "timeline")))
    .filter(name => name.endsWith(".json"))
    .map(name => name.replace(/\.json$/, ""));
}
const claims = ClaimsFileSchema.parse(
  await Bun.file(path.join(dataDir, "claims.json")).json(),
);
const source = path.join(mediaDir, `${videoId}.video.mp4`);

async function run(command: string[]): Promise<void> {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  const errors = await new Response(proc.stderr).text();
  if ((await proc.exited) !== 0)
    throw new Error(`${command[0]} failed:\n${errors.trim().slice(-800)}`);
}

async function voice(
  timeline: Timeline,
): Promise<{ wav: string; words: Word[] }> {
  const wav = path.join(outDir, `${timeline.slug}.wav`);
  const textFile = Bun.file(`${wav}.txt`);
  const same =
    (await textFile.exists()) && (await textFile.text()) === timeline.voiceover;
  if (revoice || !same || !(await Bun.file(`${wav}.json`).exists())) {
    const python =
      process.env.KOKORO_PYTHON ??
      path.join(
        process.env.HOME ?? "",
        ".local/share/voice-clone/.venv/bin/python",
      );
    await run([
      python,
      "-I",
      TIMED,
      timeline.voiceover,
      wav,
      KOKORO_VOICE,
      String(KOKORO_SPEED),
    ]);
    await Bun.write(textFile, timeline.voiceover);
  }
  return { wav, words: (await Bun.file(`${wav}.json`).json()) as Word[] };
}

for (const slug of slugs) {
  const timeline = TimelineSchema.parse(
    await Bun.file(path.join(dataDir, "timeline", `${slug}.json`)).json(),
  );
  const claim = claims.claims.find(
    candidate => candidate.id === timeline.claimId,
  );
  const span = timeline.clip ?? claim;
  if (!span)
    throw new Error(`${slug}: no claim ${timeline.claimId} and no clip`);
  const clipStart = span.start / 1000;
  const clipLength = (span.end - span.start) / 1000 + 0.3;
  const { wav, words } = await voice(timeline);

  // The page runs from the start; the narration begins after the clip. In a
  // Short the page shows only the hook until the clip ends.
  const offset = clipLength + BREATH;
  const data = {
    ...cueTimeline(timeline, words, offset),
    layout: tall ? "tall" : "wide",
    startAt: tall ? clipLength : 0,
  };
  const pageSeconds = data.end + HOLD;
  const work = path.join(outDir, `work-${slug}${tall ? "-tall" : ""}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(path.join(work, "frames"), { recursive: true });
  await Bun.write(
    path.join(work, "data.js"),
    `window.DATA=${JSON.stringify(data)};`,
  );
  await Bun.write(path.join(work, "index.html"), Bun.file(TEMPLATE));
  console.log(`${slug}: ${Math.round(pageSeconds * FPS)} frames…`);
  await renderFrames({
    url: `file://${path.join(work, "index.html")}`,
    outDir: path.join(work, "frames"),
    frames: Math.round(pageSeconds * FPS),
    fps: FPS,
    width: tall ? 1080 : 1312,
    height: tall ? 1080 * (16 / 9) : 1080,
    transparent: tall,
  });

  const out = path.join(outDir, `${slug}${tall ? "-short" : ""}.mp4`);
  const total = pageSeconds;
  const clip = [
    "-ss",
    clipStart.toFixed(3),
    "-t",
    clipLength.toFixed(3),
    "-i",
    source,
  ];
  const frames = [
    "-framerate",
    String(FPS),
    "-i",
    path.join(work, "frames/%05d.png"),
  ];
  const narration = ["-i", wav];
  const audio = `[0:a]aresample=48000,aformat=channel_layouts=stereo,${LOUDNESS},apad=whole_dur=${offset.toFixed(3)}[clipa];[2:a]aresample=48000,aformat=channel_layouts=stereo,${LOUDNESS}[voa];[clipa][voa]concat=n=2:v=0:a=1,apad[a]`;
  const video = tall
    ? `[0:v]scale=1080:1920,setsar=1,fps=${FPS},tpad=stop_mode=clone:stop_duration=${pageSeconds.toFixed(2)}[full];` +
      `[full]split[a][b];[b]trim=start=${clipLength.toFixed(3)},setpts=PTS-STARTPTS,boxblur=24:2,eq=brightness=-0.42:saturation=0.5[bg];` +
      `[1:v]setpts=PTS-STARTPTS[ov];[a]trim=end=${clipLength.toFixed(3)}[head];[head][bg]concat=n=2:v=1:a=0[base];[base][ov]overlay=0:0:eof_action=pass,format=yuv420p[v]`
    : `[0:v]scale=608:1080,setsar=1,fps=${FPS},tpad=stop_mode=clone:stop_duration=${pageSeconds.toFixed(2)}[l];[l][1:v]hstack=2:shortest=1,format=yuv420p[v]`;
  await run([
    "ffmpeg",
    "-y",
    "-v",
    "error",
    ...clip,
    ...frames,
    ...narration,
    "-filter_complex",
    `${video};${audio}`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-t",
    total.toFixed(3),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    out,
  ]);
  await rm(path.join(work, "frames"), { recursive: true, force: true });
  console.log(`  ${out}`);
}
