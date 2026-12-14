/**
 * Get a YouTube video's metadata and, where YouTube allows it, the video file.
 *
 * YouTube often refuses downloads from datacenter machines (CI runners), so
 * each step is allowed to fail: without the file the pipeline transcribes
 * from the YouTube URL with Gemini, and only video rendering is skipped.
 */

import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { generateStructured } from "./gemini.js";
import type { VideoMetadata } from "./schemas.js";

/** yt-dlp clients to try in turn; some get past the bot check where others don't. */
const PLAYER_CLIENTS = ["default", "tv_embedded,web", "ios,mweb", "android"];

export function youtubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

async function ytDlp(args: string[]): Promise<{ ok: boolean; out: string }> {
  if (!Bun.which("yt-dlp")) return { ok: false, out: "yt-dlp not installed" };
  // YouTube needs a JS runtime to unlock all formats; Bun is always present.
  const runtime = ["--js-runtimes", `bun:${process.execPath}`];
  const proc = Bun.spawn(["yt-dlp", "--no-warnings", ...runtime, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { ok: code === 0, out: code === 0 ? out : err };
}

async function ytDlpAnyClient(
  args: string[],
): Promise<{ ok: boolean; out: string }> {
  let last = { ok: false, out: "" };
  for (const client of PLAYER_CLIENTS) {
    const clientArgs =
      client === "default"
        ? []
        : ["--extractor-args", `youtube:player_client=${client}`];
    last = await ytDlp([...clientArgs, ...args]);
    if (last.ok) return last;
    console.warn(
      `  yt-dlp (${client}) failed: ${last.out.trim().split("\n").at(-1)}`,
    );
  }
  return last;
}

const YtDlpInfoSchema = z.object({
  title: z.string(),
  channel: z.string().optional(),
  uploader: z.string().optional(),
  duration: z.number(),
  description: z.string().optional(),
});

const SurveySchema = z.object({
  title: z.string(),
  channel: z.string(),
  durationSeconds: z.number(),
});

export async function fetchMetadata(videoId: string): Promise<VideoMetadata> {
  const url = youtubeUrl(videoId);
  const info = await ytDlpAnyClient(["--skip-download", "--dump-json", url]);
  if (info.ok) {
    const parsed = YtDlpInfoSchema.parse(JSON.parse(info.out));
    return {
      videoId,
      url,
      title: parsed.title,
      channel: parsed.channel ?? parsed.uploader ?? "Unknown channel",
      durationSeconds: parsed.duration,
      description: parsed.description?.slice(0, 2000),
    };
  }

  console.log("  yt-dlp could not read the video; asking Gemini instead");
  const survey = await generateStructured("Video survey", SurveySchema, [
    {
      role: "user",
      parts: [
        { fileData: { fileUri: url, mimeType: "video/*" } },
        {
          text: "Give this video's title as shown on screen or spoken (else a short descriptive title), the channel or show name if identifiable (else 'Unknown channel'), and its total duration in seconds.",
        },
      ],
    },
  ]);
  return { videoId, url, ...survey };
}

/** Download the video (≤1080p mp4) into `dir`. Returns the file path, or undefined if YouTube refused. */
export async function downloadVideo(
  videoId: string,
  dir: string,
): Promise<string | undefined> {
  await mkdir(dir, { recursive: true });
  const existing = (await readdir(dir)).find(name =>
    name.startsWith(`${videoId}.video.`),
  );
  if (existing) return path.join(dir, existing);

  const result = await ytDlpAnyClient([
    "-f",
    // The original-language track: dubbed videos carry several audio tracks.
    "bv*[height<=1080][vcodec^=avc1]+ba[format_note*=original][ext=m4a]/bv*[height<=1080][ext=mp4]+ba[format_note*=original]/bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b",
    "--merge-output-format",
    "mp4",
    "-o",
    path.join(dir, `${videoId}.video.%(ext)s`),
    youtubeUrl(videoId),
  ]);
  if (!result.ok) return undefined;
  const file = (await readdir(dir)).find(name =>
    name.startsWith(`${videoId}.video.`),
  );
  return file ? path.join(dir, file) : undefined;
}

/** Extract the audio track for transcription. */
export async function extractAudio(videoFile: string): Promise<string> {
  const out = videoFile.replace(/\.video\.\w+$/, ".audio.m4a");
  if (await Bun.file(out).exists()) return out;
  const proc = Bun.spawn(
    ["ffmpeg", "-y", "-v", "error", "-i", videoFile, "-vn", "-c:a", "aac", out],
    { stderr: "inherit" },
  );
  if ((await proc.exited) !== 0) throw new Error("ffmpeg audio extract failed");
  return out;
}
