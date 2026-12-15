/**
 * Claim Check Shorts: one claim as a vertical video (1080×1920). A hook asks
 * the question at the top; the clip plays below it, cropped to 4:5 around the
 * apologist and captioned word by word. When he finishes the claim the frame
 * holds, dimmed, under the verdict, and Mark's recorded answer plays over it,
 * captioned, with evidence cards coming in as he names each fact. Without a
 * recording the held frame shows the supercut's note instead. A short end card
 * points to the sources.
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
/** How long the frame holds under the verdict before the recording starts. */
const STAMP_SECONDS = 0.9;
const LOUDNESS = "loudnorm=I=-15:TP=-1.5:LRA=11";

export const EvidenceCardSchema = z.object({
  /** The spoken word the card comes in on (its first occurrence). */
  cue: z.string(),
  /** What the apologist said, struck through above the record. */
  said: z.string().optional(),
  /** The fact, as large as fits: a figure or a short quote. */
  big: z.string(),
  label: z.string(),
  source: z.string(),
});
export type EvidenceCard = z.infer<typeof EvidenceCardSchema>;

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
      /** What the recording actually says, where it strays from the script: the captions. */
      spoken: z.string().optional(),
      /** Evidence on screen during the recording, each from the claim's published sources. */
      cards: z.array(EvidenceCardSchema).default([]),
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

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** The transcript's words between `from` and `from + until`, in seconds from `from`. */
export function wordsBetween(
  transcript: Transcript,
  from: number,
  until: number,
): TimedWord[] {
  return transcript.utterances
    .flatMap(u => u.words)
    .filter(w => w.end / 1000 > from && w.start / 1000 < from + until)
    .map(w => ({
      text: w.text,
      start: w.start / 1000 - from,
      end: w.end / 1000 - from,
    }));
}

/**
 * Captions as an ASS subtitle file: a few words at a time, broken at
 * punctuation and pauses. With `highlight` the word being spoken is amber;
 * without it (when the word times are estimates) the chunk shows plain.
 * Nothing shows from `until` on.
 */
export function captionsAss(
  timed: TimedWord[],
  until: number,
  highlight = true,
): string {
  const words = timed.map(w => ({
    ...w,
    text: w.text.replaceAll(/[{}\\]/g, ""),
  }));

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
  const event = (start: number, end: number, text: string) => {
    if (end > start)
      events.push(
        `Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,${text}`,
      );
  };
  for (const [c, chunk] of chunks.entries()) {
    if (!highlight) {
      const next = chunks[c + 1]?.[0]?.start;
      const end = Math.min(until, next ?? chunk.at(-1)!.end + 0.3);
      event(
        Math.max(0, chunk[0]!.start),
        end,
        chunk.map(w => w.text).join(" "),
      );
      continue;
    }
    for (const [i, word] of chunk.entries()) {
      const end = Math.min(until, chunk[i + 1]?.start ?? word.end + 0.15);
      event(
        Math.max(0, word.start),
        end,
        chunk
          .map((w, j) => (j === i ? `{\\c&H002ECAFF&}${w.text}{\\r}` : w.text))
          .join(" "),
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

/** Rough speaking length of a word: digits take longer to say than letters. */
function wordWeight(word: string): number {
  const letters = word.replaceAll(/[^a-z]/gi, "").length;
  const digits = word.replaceAll(/\D/g, "").length;
  return letters + digits * 3 + 1;
}

/**
 * Word times for a recording we have the text of but no word-level
 * transcript: spread the words over the stretches of speech by their length,
 * and pin each pause to the nearest punctuation, so captions break where the
 * speaker breaks. `speech` is the list of [start, end] seconds of sound.
 */
export function timeWords(
  text: string,
  speech: [number, number][],
): TimedWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0 || speech.length === 0) return [];
  const weights = words.map(w => wordWeight(w));
  const total = weights.reduce((a, b) => a + b, 0);
  const lengths = speech.map(([a, b]) => b - a);
  const talk = lengths.reduce((a, b) => a + b, 0);

  // Speaking time before each word, if spread evenly by weight.
  const cumulative = [0];
  for (const w of weights) cumulative.push(cumulative.at(-1)! + w);
  const even = (i: number) => (cumulative[i]! / total) * talk;

  // Pin each pause to the nearest unused break after punctuation.
  const breaks = words
    .map((w, i) => (/[.?!,;:]$/.test(w) ? i + 1 : -1))
    .filter(i => i > 0 && i < words.length);
  const anchors: [number, number][] = [[0, 0]];
  let spoken = 0;
  for (const length of lengths.slice(0, -1)) {
    spoken += length;
    const after = anchors.at(-1)![0];
    const best = breaks
      .filter(i => i > after)
      .toSorted(
        (a, b) => Math.abs(even(a) - spoken) - Math.abs(even(b) - spoken),
      )[0];
    if (best !== undefined && Math.abs(even(best) - spoken) < 1.2)
      anchors.push([best, spoken]);
  }
  anchors.push([words.length, talk]);

  // Speaking time to clock time, skipping the pauses.
  const clock = (t: number, atEnd: boolean) => {
    let left = t;
    for (const [i, [a, b]] of speech.entries()) {
      const length = b - a;
      if (left < length || (atEnd && left <= length) || i === speech.length - 1)
        return a + Math.min(left, length);
      left -= length;
    }
    return speech.at(-1)![1];
  };

  const times: number[] = [];
  for (const [k, [from, at]] of anchors.slice(0, -1).entries()) {
    const [to, until] = anchors[k + 1]!;
    const span = cumulative[to]! - cumulative[from]!;
    for (let i = from; i < to; i++)
      times[i] =
        at + ((cumulative[i]! - cumulative[from]!) / span) * (until - at);
  }
  times[words.length] = talk;
  return words.map((word, i) => ({
    text: word,
    start: clock(times[i]!, false),
    end: clock(times[i + 1]!, true),
  }));
}

/** When a card's cue word is first spoken, in seconds; the start if never. */
const norm = (t: string) => t.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

export function cueTime(words: TimedWord[], cue: string): number {
  const want = norm(cue);
  return words.find(w => norm(w.text).startsWith(want))?.start ?? 0;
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

/** The verdict alone over the held, dimmed frame, before the recording. */
export function shortStampHtml(claim: Claim, dim = true): string {
  const verdict = VERDICT_LABEL[claim.check!.verdict] ?? "";
  return page(
    `html, body { background: transparent; }
.dim { position: absolute; left: 0; right: 0; top: ${VIDEO.y}px; height: ${VIDEO.height}px; background: rgba(0, 0, 0, .62); }
.tab { position: absolute; left: 40px; top: ${VIDEO.y + 30}px; display: inline-flex; gap: 20px; background: #0b0d11; color: #fff; padding: 14px 26px; font: 700 38px "Work Sans", sans-serif; }
.tab .v { color: #ef4444; }`,
    `${dim ? '<div class="dim"></div>' : ""}<div class="tab"><span>Claim Check</span><span class="v">${esc(verdict)}</span></div>`,
  );
}

/**
 * Every card laid out together, with only card `show` visible, so each one
 * renders as its own transparent layer in the place it has among the rest.
 */
export function shortCardHtml(cards: EvidenceCard[], show: number): string {
  const items = cards
    .map(
      (
        card,
        i,
      ) => `<div class="card" style="visibility:${i === show ? "visible" : "hidden"}">
${card.said ? `<div class="said"><span>He said</span> <s>${esc(card.said)}</s></div>` : ""}
<div class="big">${esc(card.big)}</div><div class="label">${esc(card.label)}</div><div class="source">${esc(card.source)}</div></div>`,
    )
    .join("");
  return page(
    `html, body { background: transparent; }
.cards { position: absolute; left: 40px; right: 130px; top: ${VIDEO.y + 140}px; display: grid; gap: 28px; }
.card { background: rgba(11, 13, 17, .92); border-left: 10px solid hsl(47, 100%, 58%); padding: 26px 32px 28px; display: grid; gap: 10px; }
.said { font: 600 30px "Work Sans", sans-serif; color: #9ca3af; }
.said span { text-transform: uppercase; letter-spacing: .06em; font-weight: 700; font-size: 24px; }
.said s { text-decoration-thickness: 3px; text-decoration-color: #ef4444; }
.big { font: italic 900 96px/1 Epilogue, sans-serif; color: hsl(47, 100%, 58%); letter-spacing: -.02em; }
.label { font: 600 40px/1.22 "Work Sans", sans-serif; color: #fff; }
.source { font: 500 27px/1.3 "Work Sans", sans-serif; color: #9ca3af; }`,
    `<div class="cards">${items}</div>
<script>for (const b of document.querySelectorAll(".big")) for (let size = 96; size >= 44; size -= 4) { b.style.fontSize = size + "px"; if (b.scrollHeight <= size * 2.1) break; }</script>`,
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

/** The filter graph for the clip part. Inputs: 0 clip, 1 background, 2 overlay. */
export function shortFilter(options: {
  shots: Shot[];
  overlayFrom: number;
  hold: number;
  clipSeconds: number;
  captions: string;
}): string {
  const { shots, overlayFrom, hold, clipSeconds, captions } = options;
  const x = cropX(shots, CROP.width, 1920);
  const fadeOut = Math.max(0, clipSeconds - 0.25).toFixed(2);
  return [
    `[0:v]setpts=PTS-STARTPTS,fps=${FPS},crop=${CROP.width}:${CROP.height}:'${x}':0,scale=${VIDEO.width}:${VIDEO.height},setsar=1[clip]`,
    `[1:v]scale=${SHORT.width}:${SHORT.height},setsar=1,fps=${FPS}[bg]`,
    `[bg][clip]overlay=0:${VIDEO.y}:shortest=1,subtitles=filename='${captions}',tpad=stop_mode=clone:stop_duration=${hold.toFixed(2)}[v]`,
    `[v][2:v]overlay=0:0:shortest=1:enable='gte(t,${overlayFrom.toFixed(2)})',format=yuv420p[out]`,
    `[0:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,${LOUDNESS},aresample=48000,afade=t=in:d=0.12,afade=t=out:st=${fadeOut}:d=0.25,apad=pad_dur=${hold.toFixed(2)}[aud]`,
  ].join(";");
}

/** The [start, end] seconds of sound in a recording, from ffmpeg's silence detector. */
export async function speechIntervals(
  file: string,
): Promise<{ speech: [number, number][]; duration: number }> {
  const proc = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-i",
      file,
      "-af",
      "highpass=f=90,silencedetect=n=-38dB:d=0.18",
      "-f",
      "null",
      "-",
    ],
    { stdout: "ignore", stderr: "pipe" },
  );
  const log = await new Response(proc.stderr).text();
  await proc.exited;
  const clock = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const duration = clock
    ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
    : 0;
  const speech: [number, number][] = [];
  let soundFrom = 0;
  for (const [, kind, at] of log.matchAll(/silence_(start|end): ([\d.]+)/g)) {
    const t = Number(at);
    if (kind === "start") {
      if (t - soundFrom > 0.05) speech.push([soundFrom, t]);
      soundFrom = Number.POSITIVE_INFINITY;
    } else soundFrom = t;
  }
  if (soundFrom < duration - 0.05) speech.push([soundFrom, duration]);
  return { speech, duration };
}

/** The answer: Mark's recording over the held frame, with captions and cards. */
async function renderAnswer(options: {
  still: string;
  /** The verdict tab alone, kept sharp over the blurred frame. */
  tab: string;
  voice: { file: string; spoken: string; cards: EvidenceCard[] };
  work: string;
  out: string;
}): Promise<void> {
  const { still, tab, voice, work, out } = options;
  const { speech } = await speechIntervals(voice.file);
  if (speech.length === 0) throw new Error(`No speech found in ${voice.file}`);
  const lead = Math.max(0, speech[0]![0] - 0.15);
  const end = speech.at(-1)![1] + 0.35;
  const words = timeWords(
    voice.spoken,
    speech.map(([a, b]) => [a - lead, b - lead]),
  );
  const seconds = end - lead + 0.6;

  const captions = path.resolve(work, "answer.ass");
  await Bun.write(captions, captionsAss(words, seconds, false));
  const layers: { png: string; at: number }[] = [];
  for (const [i, card] of voice.cards.entries()) {
    layers.push({
      png: await photograph(
        shortCardHtml(voice.cards, i),
        work,
        `card-${i}`,
        true,
        SHORT,
      ),
      at: Math.max(0, cueTime(words, card.cue) - 0.1),
    });
  }

  const loop = (file: string) => [
    "-loop",
    "1",
    "-framerate",
    String(FPS),
    "-t",
    seconds.toFixed(2),
    "-i",
    file,
  ];
  const tabInput = layers.length + 2;
  const graph = [
    `[0:v]scale=${SHORT.width}:${SHORT.height},setsar=1,fps=${FPS},split[s0][s1]`,
    `[s1]crop=${VIDEO.width}:${VIDEO.height}:0:${VIDEO.y},gblur=sigma=28[blur]`,
    `[s0][blur]overlay=0:${VIDEO.y}[still]`,
    `[still][${tabInput}:v]overlay=0:0[b0]`,
  ];
  for (const [i, { at }] of layers.entries()) {
    const settle = (at + 0.3).toFixed(2);
    graph.push(
      `[${i + 2}:v]format=rgba,fade=t=in:st=${at.toFixed(2)}:d=0.3:alpha=1[c${i}]`,
      `[b${i}][c${i}]overlay=0:'if(lt(t,${settle}),(${settle}-t)*150,0)':enable='gte(t,${at.toFixed(2)})'[b${i + 1}]`,
    );
  }
  graph.push(
    `[b${layers.length}]subtitles=filename='${captions}',format=yuv420p[out]`,
    `[1:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,highpass=f=80,${LOUDNESS},aresample=48000,afade=t=in:d=0.05,afade=t=out:st=${(end - lead - 0.1).toFixed(2)}:d=0.1,apad=pad_dur=0.6[aud]`,
  );

  await run([
    ...loop(still),
    "-ss",
    lead.toFixed(2),
    "-to",
    end.toFixed(2),
    "-i",
    voice.file,
    ...layers.flatMap(l => loop(l.png)),
    ...loop(tab),
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[out]",
    "-map",
    "[aud]",
    ...ENCODE,
    "-t",
    seconds.toFixed(2),
    out,
  ]);
}

export async function renderShort(options: {
  claim: Claim;
  n: number;
  hook: string;
  url: string;
  shots: Shot[];
  transcript: Transcript;
  videoFile: string;
  /** Mark's recorded answer; without it the held frame shows the note. */
  voice?: { file: string; spoken: string; cards: EvidenceCard[] };
  out: string;
}): Promise<string> {
  const { claim, n, hook, url, shots, transcript, videoFile, voice, out } =
    options;
  const work = path.join(path.dirname(out), `work-short-${n}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const plan = shortPlan(claim);
  const clipSeconds = plan.to - plan.from;
  const hold = voice
    ? Math.max(0, plan.noteFrom + STAMP_SECONDS - clipSeconds)
    : plan.hold;

  const captions = path.resolve(work, "captions.ass");
  await Bun.write(
    captions,
    captionsAss(
      wordsBetween(transcript, plan.from, plan.noteFrom),
      plan.noteFrom,
    ),
  );
  const background = await photograph(
    shortBackgroundHtml(n, hook),
    work,
    "background",
    false,
    SHORT,
  );
  const overlay = await photograph(
    voice ? shortStampHtml(claim) : shortNoteHtml(claim),
    work,
    "overlay",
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
    overlay,
    "-filter_complex",
    shortFilter({
      shots,
      overlayFrom: plan.noteFrom,
      hold,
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

  const parts = [main];
  if (voice) {
    const still = path.join(work, "still.png");
    await run([
      "-sseof",
      "-0.1",
      "-i",
      main,
      "-update",
      "1",
      "-frames:v",
      "1",
      still,
    ]);
    const answer = path.join(work, "answer.mp4");
    const tab = await photograph(
      shortStampHtml(claim, false),
      work,
      "tab",
      true,
      SHORT,
    );
    await renderAnswer({ still, tab, voice, work, out: answer });
    parts.push(answer);
  }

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
  parts.push(tail);

  const list = path.join(work, "parts.txt");
  await Bun.write(list, parts.map(f => `file '${path.resolve(f)}'`).join("\n"));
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
