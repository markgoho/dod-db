/**
 * Render the Claim Check supercut with ffmpeg: a title card, then each
 * flagged claim as a clip from just before the quote, playing full-frame with
 * a lower-third note; if the clip ends before the note can be read, its last
 * frame holds. An end card follows, and a description text lists every
 * claim's timestamp and sources (YouTube links aren't clickable in video).
 *
 * Only approved claims are used, unless `draft` is set: then pending claims
 * are used too and every note is stamped DRAFT with its claim id.
 */

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { screenshot } from "../hugo/chrome.js";
import { credibleSources } from "./credible-sources.js";
import {
  FRAME,
  endCardHtml,
  noteOverlayHtml,
  noteText,
  titleCardHtml,
} from "./panels.js";
import type { Claim, ClaimsFile, Speakers, VideoMetadata } from "./schemas.js";

export type RenderMode = "supercut";

const FPS = 30;
const LEAD_IN_MS = 2000;
const TAIL_MS = 800;
const TITLE_SECONDS = 5;
const END_SECONDS = 6;

/**
 * The claims a render shows: approved ones with at least one credible,
 * working source; with `draft`, pending ones too, sources or not.
 */
export function claimsToRender(file: ClaimsFile, draft: boolean): Claim[] {
  return file.claims.filter(c => {
    if (!c.flagged || !c.check) return false;
    if (draft) return c.review.status !== "rejected";
    return (
      c.review.status === "approved" && (c.check.published?.length ?? 0) > 0
    );
  });
}

/** Seconds a note needs on screen to be read. */
export function readingSeconds(claim: Claim): number {
  const words = noteText(claim).split(/\s+/).filter(Boolean).length;
  return Math.min(9, Math.max(4.5, words / 2.8 + 1));
}

/** One claim's segment: where the clip is cut, and how long the last frame holds. */
export function segmentPlan(claim: Claim): {
  from: number;
  to: number;
  noteFrom: number;
  hold: number;
  length: number;
} {
  const from = Math.max(0, (claim.start - LEAD_IN_MS) / 1000);
  const to = (claim.end + TAIL_MS) / 1000;
  const noteFrom = claim.start / 1000 - from;
  const hold = Math.max(0, noteFrom + readingSeconds(claim) - (to - from));
  return { from, to, noteFrom, hold, length: to - from + hold };
}

const FIT = `scale=${FRAME.width}:${FRAME.height}:force_original_aspect_ratio=decrease,pad=${FRAME.width}:${FRAME.height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${FPS},setpts=PTS-STARTPTS`;

/** Filter for one segment. Inputs: 0 the clip, 1 the note. */
export function segmentFilter(
  noteFrom: number,
  hold: number,
  clipSeconds: number,
): string {
  // Short fades so hard cuts don't click, and 2 dB of headroom: the source
  // is mastered loud (about -14 LUFS, peaks near -1 dBFS).
  const fadeOut = Math.max(0, clipSeconds - 0.25).toFixed(2);
  return [
    `[0:v]${FIT},tpad=stop_mode=clone:stop_duration=${hold.toFixed(2)}[v]`,
    `[v][1:v]overlay=0:0:shortest=1:enable='gte(t,${noteFrom.toFixed(2)})',format=yuv420p[out]`,
    `[0:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=-2dB,afade=t=in:d=0.12,afade=t=out:st=${fadeOut}:d=0.25,apad=pad_dur=${hold.toFixed(2)}[aud]`,
  ].join(";");
}

/**
 * Whether the source shows its own lower third (e.g. DOAC's Community Notes,
 * a white band) at any point in the clip: the bottom strip's mean luma jumps
 * from under 110 on the set to over 170 on a white band.
 */
async function lowerThirdBusy(
  videoFile: string,
  from: number,
  to: number,
): Promise<boolean> {
  const proc = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-ss",
      from.toFixed(2),
      "-to",
      to.toFixed(2),
      "-i",
      videoFile,
      "-an",
      "-vf",
      "fps=2,crop=iw:ih*0.1:0:ih*0.86,signalstats,metadata=print:key=lavfi.signalstats.YAVG",
      "-f",
      "null",
      "-",
    ],
    { stdout: "ignore", stderr: "pipe" },
  );
  const log = await new Response(proc.stderr).text();
  await proc.exited;
  return [...log.matchAll(/YAVG=([\d.]+)/g)].some(m => Number(m[1]) > 170);
}

async function run(args: string[]): Promise<void> {
  const proc = Bun.spawn(
    ["ffmpeg", "-y", "-hide_banner", "-v", "error", ...args],
    { stdout: "inherit", stderr: "inherit" },
  );
  const code = await proc.exited;
  if (code !== 0) throw new Error(`ffmpeg exited ${code}`);
}

async function photograph(
  html: string,
  dir: string,
  name: string,
  transparent = false,
): Promise<string> {
  const htmlPath = path.resolve(dir, `${name}.html`);
  const pngPath = path.resolve(dir, `${name}.png`);
  await Bun.write(htmlPath, html);
  await screenshot(`file://${htmlPath}`, pngPath, {
    ...FRAME,
    scale: 1,
    transparent,
  });
  return pngPath;
}

const ENCODE = [
  "-c:v",
  "libx264",
  "-preset",
  process.env.CLAIM_CHECK_PRESET ?? "veryfast",
  "-crf",
  "20",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "160k",
  "-ar",
  "48000",
  "-ac",
  "2",
];

export async function renderVideo(options: {
  mode: RenderMode;
  metadata: VideoMetadata;
  speakers: Speakers;
  claims: ClaimsFile;
  videoFile: string;
  outDir: string;
  draft: boolean;
}): Promise<string> {
  const { metadata, speakers, videoFile, outDir, draft } = options;
  const claims = claimsToRender(options.claims, draft);
  const work = path.join(outDir, "work-supercut");
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });

  const still = async (png: string, seconds: number, name: string) => {
    const file = path.join(work, `${name}.mp4`);
    await run([
      "-loop",
      "1",
      "-framerate",
      String(FPS),
      "-t",
      String(seconds),
      "-i",
      png,
      "-f",
      "lavfi",
      "-t",
      String(seconds),
      "-i",
      "anullsrc=r=48000:cl=stereo",
      "-vf",
      `scale=${FRAME.width}:${FRAME.height},setsar=1,fps=${FPS}`,
      ...ENCODE,
      "-shortest",
      file,
    ]);
    return file;
  };

  const segments: string[] = [
    await still(
      await photograph(
        titleCardHtml(
          metadata,
          speakers,
          claims.length,
          options.claims.claims.length,
        ),
        work,
        "title",
      ),
      TITLE_SECONDS,
      "seg-000-title",
    ),
  ];

  for (const [i, claim] of claims.entries()) {
    console.log(`  Cutting ${claim.id} (${i + 1}/${claims.length})...`);
    const plan = segmentPlan(claim);
    const top = await lowerThirdBusy(videoFile, plan.from, plan.to);
    if (top)
      console.log(
        `    ${claim.id}: the video has its own lower third; note goes on top`,
      );
    const note = await photograph(
      noteOverlayHtml(claim, { number: i + 1, draft, top }),
      work,
      `note-${claim.id}`,
      true,
    );
    const file = path.join(work, `seg-${String(i + 1).padStart(3, "0")}.mp4`);
    await run([
      "-ss",
      plan.from.toFixed(2),
      "-to",
      plan.to.toFixed(2),
      "-i",
      videoFile,
      "-loop",
      "1",
      "-framerate",
      String(FPS),
      "-i",
      note,
      "-filter_complex",
      segmentFilter(plan.noteFrom, plan.hold, plan.to - plan.from),
      "-map",
      "[out]",
      "-map",
      "[aud]",
      ...ENCODE,
      "-shortest",
      file,
    ]);
    segments.push(file);
  }

  segments.push(
    await still(
      await photograph(endCardHtml(metadata, draft), work, "end"),
      END_SECONDS,
      "seg-999-end",
    ),
  );

  const out = path.resolve(
    outDir,
    `${metadata.videoId}-supercut${draft ? "-draft" : ""}.mp4`,
  );
  const list = path.join(work, "segments.txt");
  await Bun.write(
    list,
    segments.map(s => `file '${path.resolve(s)}'`).join("\n"),
  );
  await run([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    list,
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    out,
  ]);
  return out;
}

function stamp(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * The YouTube description: a 0:00 line (so YouTube makes chapters), then each
 * claim numbered as on its note, with its supercut timestamp, where it is in
 * the original, and its sources.
 */
export function descriptionText(
  metadata: VideoMetadata,
  claims: Claim[],
): string {
  const lines = [
    `Claim Check of "${metadata.title}" (${metadata.channel}).`,
    `Original video: ${metadata.url}`,
    "",
    "0:00 Intro",
  ];
  const sources: string[] = [];
  let t = TITLE_SECONDS;
  for (const [i, claim] of claims.entries()) {
    const check = claim.check!;
    lines.push(
      `${stamp(t)} #${i + 1} ${claim.review.headline ?? check.headline}`,
    );
    sources.push(
      `#${i + 1} (${stamp(claim.start / 1000)} in the original: ${metadata.url}&t=${Math.floor(claim.start / 1000)}s)`,
      `   ${noteText(claim)}`,
      ...(check.published ?? credibleSources(check.sources))
        .slice(0, 4)
        .map(s => `   • ${s.title}: ${s.url}`),
      "",
    );
    t += segmentPlan(claim).length;
  }
  return [...lines, "", "Sources", "", ...sources].join("\n");
}
