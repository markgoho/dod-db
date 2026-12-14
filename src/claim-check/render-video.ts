/**
 * Render a Claim Check video with ffmpeg.
 *
 * - "sidebar": the whole video, shrunk into the frame, with each card in the
 *   sidebar from the moment the claim is made.
 * - "supercut": only the flagged claims. Each plays from just before the quote,
 *   then the last frame holds while the viewer reads the card.
 *
 * Only approved claims are used, unless `draft` is set: then pending claims
 * are used too and every card is stamped DRAFT.
 */

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { screenshot } from "../hugo/chrome.js";
import {
  FRAME,
  SIDEBAR_BOX,
  VIDEO_BOX,
  cardPanelHtml,
  claimTagHtml,
  endCardHtml,
  frameHtml,
  idlePanelHtml,
  overlayCardHtml,
  titleCardHtml,
} from "./panels.js";
import type { Claim, ClaimsFile, Speakers, VideoMetadata } from "./schemas.js";

export type RenderMode = "sidebar" | "supercut";

/** A card stays up at least this long, or until the next card. */
export const MIN_CARD_MS = 12_000;
const FPS = 30;
const LEAD_IN_MS = 2000;
const TAIL_MS = 600;

export function claimsToRender(file: ClaimsFile, draft: boolean): Claim[] {
  return file.claims.filter(
    c =>
      c.flagged &&
      c.check &&
      (c.review.status === "approved" ||
        (draft && c.review.status === "pending")),
  );
}

/** When each card is on screen in the sidebar video, in seconds. */
export function cardWindows(
  claims: Claim[],
  durationSeconds: number,
): { from: number; to: number }[] {
  return claims.map((claim, i) => {
    const from = claim.start / 1000;
    const next = claims[i + 1]?.start;
    const wanted = Math.max(claim.end, claim.start + MIN_CARD_MS) / 1000;
    const to = Math.min(
      wanted,
      next === undefined ? wanted : next / 1000,
      durationSeconds,
    );
    return { from, to: Math.max(to, from + 1) };
  });
}

/** Seconds a card holds on a frozen frame in the supercut: time to read it. */
export function readingSeconds(claim: Claim): number {
  const text = `${claim.review.headline ?? claim.check?.headline ?? ""} ${
    claim.review.explanation ?? claim.check?.explanation ?? ""
  } ${claim.check?.fallacies[0]?.explanation ?? ""}`;
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.min(14, Math.max(6, words / 3.3));
}

const VIDEO_FIT = `scale=${VIDEO_BOX.width}:${VIDEO_BOX.height}:force_original_aspect_ratio=decrease,pad=${VIDEO_BOX.width}:${VIDEO_BOX.height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${FPS}`;

/**
 * The filter graph for sidebar mode. Inputs: 0 frame, 1 video, 2 idle panel,
 * 3… one panel per window.
 */
export function sidebarFilter(windows: { from: number; to: number }[]): string {
  const lines = [
    `[1:v]${VIDEO_FIT}[vid]`,
    `[0:v][vid]overlay=${VIDEO_BOX.x}:${VIDEO_BOX.y}:shortest=1[f0]`,
    `[f0][2:v]overlay=${SIDEBAR_BOX.x}:${SIDEBAR_BOX.y}[s0]`,
  ];
  windows.forEach(({ from, to }, i) => {
    const out = i === windows.length - 1 ? "out" : `s${i + 1}`;
    lines.push(
      `[s${i}][${i + 3}:v]overlay=${SIDEBAR_BOX.x}:${SIDEBAR_BOX.y}:enable='between(t,${from.toFixed(2)},${to.toFixed(2)})'[${out}]`,
    );
  });
  if (windows.length === 0) lines.push(`[s0]null[out]`);
  return lines.join(";\n");
}

const FULL_FIT = `scale=${FRAME.width}:${FRAME.height}:force_original_aspect_ratio=decrease,pad=${FRAME.width}:${FRAME.height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${FPS},setpts=PTS-STARTPTS`;

/**
 * One supercut segment. Inputs: 0 the clip, 1 the claim tag, 2 the card.
 * The clip plays full-frame under the tag and quote caption; then its last
 * frame holds for `hold` seconds, blurred and dimmed, under the card.
 */
export function overlayFilter(clipSeconds: number, hold: number): string {
  const d = clipSeconds.toFixed(2);
  return [
    `[0:v]${FULL_FIT},tpad=stop_mode=clone:stop_duration=${hold.toFixed(2)},boxblur=14:enable='gte(t,${d})',eq=brightness=-0.22:enable='gte(t,${d})'[v]`,
    `[v][1:v]overlay=0:0:shortest=1:enable='lt(t,${d})'[a]`,
    `[a][2:v]overlay=0:0:shortest=1:enable='gte(t,${d})',format=yuv420p[out]`,
    `[0:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,apad=pad_dur=${hold.toFixed(2)}[aud]`,
  ].join(";");
}

async function run(args: string[]): Promise<void> {
  const proc = Bun.spawn(
    ["ffmpeg", "-y", "-hide_banner", "-v", "error", "-stats", ...args],
    {
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  const code = await proc.exited;
  if (code !== 0) throw new Error(`ffmpeg exited ${code}`);
}

async function photograph(
  html: string,
  dir: string,
  name: string,
  size: { width: number; height: number },
  transparent = false,
): Promise<string> {
  const htmlPath = path.resolve(dir, `${name}.html`);
  const pngPath = path.resolve(dir, `${name}.png`);
  await Bun.write(htmlPath, html);
  await screenshot(`file://${htmlPath}`, pngPath, {
    ...size,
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
  const { mode, metadata, speakers, videoFile, outDir, draft } = options;
  const claims = claimsToRender(options.claims, draft);
  const work = path.join(outDir, `work-${mode}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });

  console.log(`  Drawing ${claims.length} card(s)...`);
  const numbering = (i: number) => ({
    index: i + 1,
    total: claims.length,
    draft,
  });
  const panels: string[] = [];
  const tags: string[] = [];
  const cards: string[] = [];
  for (const [i, claim] of claims.entries()) {
    if (mode === "sidebar") {
      panels.push(
        await photograph(
          cardPanelHtml(claim, numbering(i)),
          work,
          `card-${claim.id}`,
          SIDEBAR_BOX,
        ),
      );
    } else {
      tags.push(
        await photograph(
          claimTagHtml(claim, numbering(i)),
          work,
          `tag-${claim.id}`,
          FRAME,
          true,
        ),
      );
      cards.push(
        await photograph(
          overlayCardHtml(claim, numbering(i)),
          work,
          `card-${claim.id}`,
          FRAME,
          true,
        ),
      );
    }
  }

  const suffix = draft ? "-draft" : "";
  const out = path.resolve(outDir, `${metadata.videoId}-${mode}${suffix}.mp4`);

  if (mode === "sidebar") {
    const frame = await photograph(
      frameHtml(metadata, speakers),
      work,
      "frame",
      FRAME,
    );
    const idle = await photograph(idlePanelHtml(), work, "idle", SIDEBAR_BOX);
    const windows = cardWindows(claims, metadata.durationSeconds);
    const script = path.join(work, "filter.txt");
    await Bun.write(script, sidebarFilter(windows));
    console.log(
      `  Rendering sidebar video (${Math.round(metadata.durationSeconds / 60)} min)...`,
    );
    await run([
      "-loop",
      "1",
      "-framerate",
      String(FPS),
      "-i",
      frame,
      "-i",
      videoFile,
      "-i",
      idle,
      ...panels.flatMap(p => ["-i", p]),
      "-filter_complex_script",
      script,
      "-map",
      "[out]",
      "-map",
      "1:a?",
      ...ENCODE,
      "-movflags",
      "+faststart",
      out,
    ]);
    return out;
  }

  // Supercut: title card, one segment per claim, end card, then concatenate.
  const segments: string[] = [];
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

  const total = options.claims.claims.length;
  segments.push(
    await still(
      await photograph(
        titleCardHtml(metadata, speakers, claims.length, total),
        work,
        "title",
        FRAME,
      ),
      5,
      "seg-000-title",
    ),
  );

  for (const [i, claim] of claims.entries()) {
    console.log(`  Cutting ${claim.id} (${i + 1}/${claims.length})...`);
    const from = Math.max(0, (claim.start - LEAD_IN_MS) / 1000);
    const to = (claim.end + TAIL_MS) / 1000;
    const hold = readingSeconds(claim);
    const file = path.join(work, `seg-${String(i + 1).padStart(3, "0")}.mp4`);
    await run([
      "-ss",
      from.toFixed(2),
      "-to",
      to.toFixed(2),
      "-i",
      videoFile,
      "-loop",
      "1",
      "-framerate",
      String(FPS),
      "-i",
      tags[i]!,
      "-loop",
      "1",
      "-framerate",
      String(FPS),
      "-i",
      cards[i]!,
      "-filter_complex",
      overlayFilter(to - from, hold),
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
      await photograph(endCardHtml(metadata, draft), work, "end", FRAME),
      6,
      "seg-999-end",
    ),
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

/** Text for the YouTube description: every shown card with its sources. */
export function descriptionText(
  metadata: VideoMetadata,
  claims: Claim[],
  mode: RenderMode,
): string {
  let t = 5; // supercut title card
  const lines = [
    `Claim Check of "${metadata.title}" (${metadata.channel}): ${metadata.url}`,
    "",
    "Each claim below, with its sources:",
    "",
  ];
  for (const claim of claims) {
    const check = claim.check!;
    const at = mode === "supercut" ? t : claim.start / 1000;
    const stamp = `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, "0")}`;
    lines.push(`${stamp} ${claim.review.headline ?? check.headline}`);
    for (const source of check.sources
      .filter(s => s.url && s.origin !== "model")
      .slice(0, 3)) {
      lines.push(`   • ${source.title}: ${source.url}`);
    }
    if (mode === "supercut") {
      t +=
        (claim.end + TAIL_MS - Math.max(0, claim.start - LEAD_IN_MS)) / 1000 +
        readingSeconds(claim);
    }
  }
  return lines.join("\n");
}
