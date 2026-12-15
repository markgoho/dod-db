/**
 * Claim Check Shorts: one claim as a vertical video (1080×1920). A hook asks
 * the question at the top; the clip plays below it, cropped to 4:5 around the
 * apologist and captioned word by word; when he finishes the claim the frame
 * holds, dimmed, under the same note as the supercut until it can be read; a
 * short end card points to the sources.
 *
 * Layout keeps clear of what YouTube draws over a Short: the top bar, the
 * buttons down the right side, and the title and channel along the bottom.
 */

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { cropX, type Shot } from "./framing.js";
import { VERDICT_LABEL, noteText } from "./panels.js";
import { ENCODE, FPS, photograph, run } from "./render-video.js";
import type { Claim, Transcript } from "./schemas.js";

export const SHORT = { width: 1080, height: 1920 };
/** The clip: a 4:5 crop of the 1920×1080 source, scaled to the full width. */
const CROP = { width: 864, height: 1080 };
const VIDEO = { y: 400, width: 1080, height: 1350 };
const LEAD_IN_MS = 1000;
const TAIL_MS = 600;
const END_SECONDS = 2.5;

/** `data/claim-checks/<videoId>/shorts.json`: which claims, and each one's hook. */
export const ShortsFileSchema = z.object({
  /** How to tell the apologist from the others in a frame, for the crop. */
  subject: z.string(),
  shorts: z.array(
    z.object({
      /** The claim's published number. */
      n: z.number(),
      /** The question at the top: a few words, posed, not answered. */
      hook: z.string(),
      /** The voice-over for the refutation, in Mark's voice, about 10 seconds. */
      script: z.string().optional(),
    }),
  ),
});
export type ShortsFile = z.infer<typeof ShortsFileSchema>;

/** Seconds a note needs on a phone: a little longer than in the supercut. */
export function shortReadingSeconds(claim: Claim): number {
  const words = noteText(claim).split(/\s+/).filter(Boolean).length;
  return Math.min(10, Math.max(5.5, words / 2.6 + 1.5));
}

/** Where the clip is cut, when the note comes in, and how long the frame holds. */
export function shortPlan(claim: Claim): {
  from: number;
  to: number;
  noteFrom: number;
  hold: number;
} {
  const from = Math.max(0, (claim.start - LEAD_IN_MS) / 1000);
  const to = (claim.end + TAIL_MS) / 1000;
  const noteFrom = claim.end / 1000 - from;
  const hold = Math.max(0, noteFrom + shortReadingSeconds(claim) - (to - from));
  return { from, to, noteFrom, hold };
}

function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/**
 * Word-by-word captions as an ASS subtitle file: a few words at a time, the
 * one being spoken in amber. Times are relative to `from` (seconds); nothing
 * shows from `until` on, when the note takes over.
 */
export function captionsAss(
  transcript: Transcript,
  from: number,
  until: number,
): string {
  const words = transcript.utterances
    .flatMap(u => u.words)
    .filter(w => w.end / 1000 > from && w.start / 1000 < from + until)
    .map(w => ({
      text: w.text.replaceAll(/[{}\\]/g, ""),
      start: w.start / 1000 - from,
      end: w.end / 1000 - from,
    }));

  // Chunks of up to three words, broken at sentence ends and pauses.
  const chunks: (typeof words)[] = [];
  for (const word of words) {
    const last = chunks.at(-1);
    const prev = last?.at(-1);
    if (
      !last ||
      last.length >= 3 ||
      /[.?!,;:]$/.test(prev!.text) ||
      word.start - prev!.end > 0.5
    )
      chunks.push([word]);
    else last.push(word);
  }

  const events: string[] = [];
  for (const chunk of chunks) {
    for (const [i, word] of chunk.entries()) {
      const start = Math.max(0, word.start);
      const end = Math.min(until, chunk[i + 1]?.start ?? word.end + 0.15);
      if (end <= start) continue;
      const text = chunk
        .map((w, j) => (j === i ? `{\\c&H002ECAFF&}${w.text}{\\r}` : w.text))
        .join(" ");
      events.push(
        `Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,${text}`,
      );
    }
  }

  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${SHORT.width}
PlayResY: ${SHORT.height}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Lato Black,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,7,0,2,110,150,560,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const FONTS = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Epilogue:ital,wght@1,900&family=Work+Sans:wght@500;600;700&display=swap">`;

function page(css: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${FONTS}<style>
* { box-sizing: border-box; margin: 0; }
html, body { width: ${SHORT.width}px; height: ${SHORT.height}px; overflow: hidden; }
body { font-family: "Work Sans", sans-serif; }
${css}</style></head><body>${body}
<script>document.fonts.ready.then(() => document.body.dataset.ready = "1")</script></body></html>`;
}

const HEADER_CSS = `
body { background: #0b0d11; color: #fff; }
.top { position: absolute; left: 60px; right: 60px; top: 150px; height: 230px; display: flex; flex-direction: column; justify-content: flex-end; gap: 18px; }
.tags { display: flex; align-items: center; gap: 18px; }
.tag { background: #fff; color: #0b0d11; font: 700 30px "Work Sans", sans-serif; padding: 6px 16px; letter-spacing: .04em; }
.brand { font: italic 900 30px Epilogue, sans-serif; text-transform: uppercase; color: #fff; opacity: .85; }
.hook { font: italic 900 76px/0.98 Epilogue, sans-serif; text-transform: uppercase; color: hsl(47, 100%, 58%); letter-spacing: -.02em; }
`;

/** Shrink the hook until it fits two lines. */
const FIT_HOOK = `<script>
const h = document.querySelector(".hook");
for (let size = 76; size >= 52; size -= 4) {
  h.style.fontSize = size + "px";
  if (h.scrollHeight <= size * 0.98 * 2 + 4) break;
}
</script>`;

/** The still frame around the clip: hook on top, black where the clip goes. */
export function shortBackgroundHtml(n: number, hook: string): string {
  return page(
    HEADER_CSS,
    `<div class="top"><div class="tags"><span class="tag">CLAIM CHECK #${n}</span><span class="brand">Metadata over Dogma</span></div>
<div class="hook">${esc(hook)}</div></div>${FIT_HOOK}`,
  );
}

/** The note over the held, dimmed frame: verdict tab and a white band. */
export function shortNoteHtml(claim: Claim): string {
  const verdict = VERDICT_LABEL[claim.check!.verdict] ?? "";
  return page(
    `html, body { background: transparent; }
.dim { position: absolute; left: 0; right: 0; top: ${VIDEO.y}px; height: ${VIDEO.height}px; background: rgba(0, 0, 0, .5); }
.note { position: absolute; left: 40px; right: 40px; top: 760px; }
.tab { display: inline-flex; gap: 20px; background: #0b0d11; color: #fff; padding: 14px 26px; font: 700 34px "Work Sans", sans-serif; }
.tab .v { color: #ef4444; }
.band { background: #fff; color: #0b0d11; padding: 30px 110px 34px 36px; font: 600 50px/1.22 "Work Sans", sans-serif; }`,
    `<div class="dim"></div><div class="note"><div class="tab"><span>Claim Check</span><span class="v">${esc(verdict)}</span></div>
<div class="band">${esc(noteText(claim))}</div></div>`,
  );
}

export function shortEndHtml(n: number, url: string): string {
  return page(
    `${HEADER_CSS}
.end { position: absolute; left: 60px; right: 150px; top: 640px; display: grid; gap: 34px; }
.end h2 { font: italic 900 84px/0.98 Epilogue, sans-serif; text-transform: uppercase; color: #fff; }
.end p { font: 600 44px/1.3 "Work Sans", sans-serif; color: #d1d5db; }
.end .url { color: hsl(47, 100%, 58%); font-weight: 700; }`,
    `<div class="top"><div class="tags"><span class="tag">CLAIM CHECK #${n}</span><span class="brand">Metadata over Dogma</span></div></div>
<div class="end"><h2>The sources</h2><p>Every source for this note, and the full Claim Check, at</p><p class="url">${esc(url)}</p></div>`,
  );
}

/** The filter graph for the clip part. Inputs: 0 clip, 1 background, 2 note. */
export function shortFilter(options: {
  shots: Shot[];
  noteFrom: number;
  hold: number;
  clipSeconds: number;
  captions: string;
}): string {
  const { shots, noteFrom, hold, clipSeconds, captions } = options;
  const x = cropX(shots, CROP.width, 1920);
  const fadeOut = Math.max(0, clipSeconds - 0.25).toFixed(2);
  return [
    `[0:v]setpts=PTS-STARTPTS,fps=${FPS},crop=${CROP.width}:${CROP.height}:'${x}':0,scale=${VIDEO.width}:${VIDEO.height},setsar=1[clip]`,
    `[1:v]scale=${SHORT.width}:${SHORT.height},setsar=1,fps=${FPS}[bg]`,
    `[bg][clip]overlay=0:${VIDEO.y}:shortest=1,subtitles=filename='${captions}',tpad=stop_mode=clone:stop_duration=${hold.toFixed(2)}[v]`,
    `[v][2:v]overlay=0:0:shortest=1:enable='gte(t,${noteFrom.toFixed(2)})',format=yuv420p[out]`,
    `[0:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=-2dB,afade=t=in:d=0.12,afade=t=out:st=${fadeOut}:d=0.25,apad=pad_dur=${hold.toFixed(2)}[aud]`,
  ].join(";");
}

export async function renderShort(options: {
  claim: Claim;
  n: number;
  hook: string;
  url: string;
  shots: Shot[];
  transcript: Transcript;
  videoFile: string;
  out: string;
}): Promise<string> {
  const { claim, n, hook, url, shots, transcript, videoFile, out } = options;
  const work = path.join(path.dirname(out), `work-short-${n}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const plan = shortPlan(claim);
  const clipSeconds = plan.to - plan.from;

  const captions = path.resolve(work, "captions.ass");
  await Bun.write(captions, captionsAss(transcript, plan.from, plan.noteFrom));
  const background = await photograph(
    shortBackgroundHtml(n, hook),
    work,
    "background",
    false,
    SHORT,
  );
  const note = await photograph(
    shortNoteHtml(claim),
    work,
    "note",
    true,
    SHORT,
  );
  const end = await photograph(shortEndHtml(n, url), work, "end", false, SHORT);

  const main = path.join(work, "main.mp4");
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
    background,
    "-loop",
    "1",
    "-framerate",
    String(FPS),
    "-i",
    note,
    "-filter_complex",
    shortFilter({
      shots,
      noteFrom: plan.noteFrom,
      hold: plan.hold,
      clipSeconds,
      captions,
    }),
    "-map",
    "[out]",
    "-map",
    "[aud]",
    ...ENCODE,
    "-shortest",
    main,
  ]);

  const tail = path.join(work, "end.mp4");
  await run([
    "-loop",
    "1",
    "-framerate",
    String(FPS),
    "-t",
    String(END_SECONDS),
    "-i",
    end,
    "-f",
    "lavfi",
    "-t",
    String(END_SECONDS),
    "-i",
    "anullsrc=r=48000:cl=stereo",
    "-vf",
    `scale=${SHORT.width}:${SHORT.height},setsar=1,fps=${FPS}`,
    ...ENCODE,
    "-shortest",
    tail,
  ]);

  const list = path.join(work, "parts.txt");
  await Bun.write(
    list,
    [main, tail].map(f => `file '${path.resolve(f)}'`).join("\n"),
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

/** Title and description for the Short's upload. */
export function shortUploadText(options: {
  claim: Claim;
  n: number;
  hook: string;
  url: string;
  speaker: string;
  show: string;
  mainVideoUrl: string;
}): string {
  const { claim, n, hook, url, speaker, show, mainVideoUrl } = options;
  const sources = (claim.check!.published ?? [])
    .map(s => `- ${s.title}${s.url ? `: ${s.url}` : ""}`)
    .join("\n");
  return `TITLE
${hook} | Fact-checking ${speaker} #shorts

DESCRIPTION
${speaker} on ${show}: "${claim.quote.trim()}"

${noteText(claim)}

Sources:
${sources}

The full check, note #${n}: ${url}
All 37 claims in one video: ${mainVideoUrl}

#ClaimCheck #FactCheck #Shorts
`;
}
