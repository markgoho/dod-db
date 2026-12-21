/**
 * Assemble a Claim Check long-form video from its timeline segments:
 * a title card, each segment in order, a narrated scoreboard and an end card.
 *
 *   bun run src/scripts/claim-check-longform.ts <videoId>
 *
 * Reads data/claim-checks/<videoId>/longform.json. Segments must already be
 * rendered by claim-check-timeline.ts (wide). Writes
 * data/claim-checks/.media/<videoId>/<videoId>-longform.mp4.
 */

import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { KOKORO_SPEED, KOKORO_VOICE } from "../claim-check/kokoro.js";
import { renderFrames } from "../claim-check/timeline/frames.js";
import type { Word } from "../claim-check/timeline/schema.js";

const FPS = 30;
const LOUDNESS = "loudnorm=I=-15:TP=-1.5:LRA=11";
const TIMELINE = path.resolve("src/claim-check/timeline");

const LongformSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  order: z.array(z.string()).min(1),
  scoreboard: z.object({
    kicker: z.string(),
    title: z.string(),
    voiceover: z.string(),
    tiles: z.array(
      z.object({
        name: z.string(),
        label: z.string(),
        detail: z.string(),
        tier: z.string(),
        cue: z.string(),
      }),
    ),
    key: z.array(z.object({ tier: z.string(), label: z.string() })),
  }),
  end: z.object({ title: z.string(), lines: z.array(z.string()) }),
});

const videoId = Bun.argv[2];
if (!videoId) throw new Error("usage: claim-check-longform.ts <videoId>");
const dataDir = path.resolve("data/claim-checks", videoId);
const mediaDir = path.resolve("data/claim-checks/.media", videoId);
const segDir = path.join(mediaDir, "timeline");
const work = path.join(mediaDir, "work-longform");
await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
const plan = LongformSchema.parse(
  await Bun.file(path.join(dataDir, "longform.json")).json(),
);

async function run(command: string[]): Promise<void> {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  const errors = await new Response(proc.stderr).text();
  if ((await proc.exited) !== 0)
    throw new Error(`${command[0]} failed:\n${errors.trim().slice(-800)}`);
}

const ENCODE = [
  "-c:v",
  "libx264",
  "-preset",
  "veryfast",
  "-crf",
  "18",
  "-pix_fmt",
  "yuv420p",
  "-r",
  String(FPS),
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-ar",
  "48000",
  "-ac",
  "2",
];

/** A still card held for `seconds` over silence. */
async function card(
  name: string,
  html: string,
  seconds: number,
): Promise<string> {
  const dir = path.join(work, name);
  await mkdir(path.join(dir, "frames"), { recursive: true });
  await Bun.write(path.join(dir, "index.html"), html);
  await renderFrames({
    url: `file://${path.join(dir, "index.html")}`,
    outDir: path.join(dir, "frames"),
    frames: 1,
    fps: FPS,
    width: 1920,
    height: 1080,
  });
  const out = path.join(work, `${name}.mp4`);
  await run([
    "ffmpeg",
    "-y",
    "-v",
    "error",
    "-loop",
    "1",
    "-t",
    String(seconds),
    "-i",
    path.join(dir, "frames/00000.png"),
    "-f",
    "lavfi",
    "-t",
    String(seconds),
    "-i",
    "anullsrc=r=48000:cl=stereo",
    "-vf",
    `fade=t=in:d=0.4,fade=t=out:st=${seconds - 0.4}:d=0.4`,
    "-shortest",
    ...ENCODE,
    out,
  ]);
  return out;
}

const esc = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const cardStyle = `<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Inter:wght@500;700&display=block"><style>*{margin:0}html,body{width:1920px;height:1080px;background:#11100e;color:#efe8dc;font-family:Inter;display:flex;flex-direction:column;justify-content:center;padding:0 180px}h1{font:600 92px/1.05 "Cormorant Garamond",serif;max-width:1400px}p{font:500 30px/1.5 Inter;color:#b8ad9c;margin-top:28px;max-width:1300px}small{font:700 18px Inter;letter-spacing:.22em;color:#d9b45a;margin-bottom:22px}</style>`;

const title = await card(
  "title",
  `${cardStyle}<small>CLAIM CHECK</small><h1>${esc(plan.title)}</h1><p>${esc(plan.subtitle)}</p>`,
  4.5,
);

// The scoreboard: tiles come in on the words that name them.
const sb = path.join(work, "scoreboard");
await mkdir(path.join(sb, "frames"), { recursive: true });
const wav = path.join(sb, "vo.wav");
const python =
  process.env.KOKORO_PYTHON ??
  path.join(
    process.env.HOME ?? "",
    ".local/share/voice-clone/.venv/bin/python",
  );
await run([
  python,
  "-I",
  path.join(TIMELINE, "kokoro-timed.py"),
  plan.scoreboard.voiceover,
  wav,
  KOKORO_VOICE,
  String(KOKORO_SPEED),
]);
const words = (await Bun.file(`${wav}.json`).json()) as Word[];
const norm = (word: string) => word.toLowerCase().replaceAll(/[^a-z0-9-]/g, "");
let position = 0;
const lead = 1;
const tiles = plan.scoreboard.tiles.map(tile => {
  const index = words.findIndex(
    (word, i) => i >= position && norm(word.w).startsWith(norm(tile.cue)),
  );
  if (index < 0) throw new Error(`scoreboard cue not spoken: ${tile.cue}`);
  position = index;
  return { ...tile, at: lead + (words[index]?.s ?? 0) };
});
const voEnd = lead + (words.at(-1)?.s ?? 0) + 1;
const boardSeconds = voEnd + 4;
await Bun.write(
  path.join(sb, "data.js"),
  `window.DATA=${JSON.stringify({ ...plan.scoreboard, tiles, keyAt: voEnd - 1 })};`,
);
await copyFile(
  path.join(TIMELINE, "scoreboard.html"),
  path.join(sb, "index.html"),
);
await copyFile(path.join(TIMELINE, "fresco.jpg"), path.join(sb, "fresco.jpg"));
await renderFrames({
  url: `file://${path.join(sb, "index.html")}`,
  outDir: path.join(sb, "frames"),
  frames: Math.round(boardSeconds * FPS),
  fps: FPS,
  width: 1920,
  height: 1080,
});
const board = path.join(work, "scoreboard.mp4");
await run([
  "ffmpeg",
  "-y",
  "-v",
  "error",
  "-framerate",
  String(FPS),
  "-i",
  path.join(sb, "frames/%05d.png"),
  "-i",
  wav,
  "-filter_complex",
  `[1:a]aresample=48000,aformat=channel_layouts=stereo,${LOUDNESS},adelay=${lead * 1000}|${lead * 1000},apad[a]`,
  "-map",
  "0:v",
  "-map",
  "[a]",
  "-t",
  boardSeconds.toFixed(2),
  ...ENCODE,
  board,
]);

const end = await card(
  "end",
  `${cardStyle}<small>SOURCES</small><h1>${esc(plan.end.title)}</h1>${plan.end.lines.map(line => `<p>${esc(line)}</p>`).join("")}`,
  6,
);

// Re-encode every part to the same format, then join them.
const parts = [
  title,
  ...plan.order.map(slug => path.join(segDir, `${slug}.mp4`)),
  board,
  end,
];
const names = ["Title", ...plan.order, "Scoreboard", "Sources"];
const list: string[] = [];
const chapters: { name: string; at: number }[] = [];
let clock = 0;
for (const [index, part] of parts.entries()) {
  if (!(await Bun.file(part).exists()))
    throw new Error(`missing segment: ${part}`);
  const out = path.join(work, `part-${String(index).padStart(2, "0")}.mp4`);
  await run([
    "ffmpeg",
    "-y",
    "-v",
    "error",
    "-i",
    part,
    "-vf",
    "scale=1920:1080,setsar=1,fps=30",
    "-af",
    "aresample=48000",
    ...ENCODE,
    out,
  ]);
  list.push(`file '${out}'`);
  chapters.push({
    name: names[index] ?? `part ${index}`,
    at: Math.round(clock),
  });
  const probe = Bun.spawnSync([
    "ffprobe",
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    out,
  ]);
  clock += Number(probe.stdout.toString().trim());
}
// Where each segment starts: YouTube chapters and the site page's links.
await Bun.write(
  path.join(dataDir, "longform-chapters.json"),
  JSON.stringify(chapters, null, 1) + "\n",
);
await Bun.write(path.join(work, "list.txt"), list.join("\n"));
const out = path.join(mediaDir, `${videoId}-longform.mp4`);
await run([
  "ffmpeg",
  "-y",
  "-v",
  "error",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  path.join(work, "list.txt"),
  "-c",
  "copy",
  "-movflags",
  "+faststart",
  out,
]);
console.log(out);
