/**
 * Render Claim Check Shorts: one vertical video per claim listed in
 * `data/claim-checks/<videoId>/shorts.json`, with its upload text.
 *
 *   bun run src/scripts/claim-check-shorts.ts <videoId> [--only=34,3] [--reframe] [--kokoro]
 *
 * The crop for each claim is cached in framing.json; --reframe asks the
 * vision model again. Mark's recorded answer for Short n is read from
 * data/claim-checks/.media/<videoId>/shorts/voice-<n>.m4a when it exists;
 * without one the answer is spoken by Kokoro (bf_emma, 0.9x) from `spoken`.
 */

import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  findShots,
  FramingFileSchema,
  locate,
} from "../claim-check/framing.js";
import { PublicationSchema } from "../claim-check/hugo-page.js";
import {
  KOKORO_SPEED,
  KOKORO_VOICE,
  synthesizeKokoro,
} from "../claim-check/kokoro.js";
import {
  ClaimsFileSchema,
  SpeakersSchema,
  TranscriptSchema,
  VideoMetadataSchema,
} from "../claim-check/schemas.js";
import {
  renderShort,
  shortPlan,
  ShortsFileSchema,
  shortUploadText,
} from "../claim-check/shorts.js";

const [videoId, ...flags] = process.argv.slice(2);
if (!videoId) {
  console.error(
    "Usage: claim-check-shorts.ts <videoId> [--only=34,3] [--reframe]",
  );
  process.exit(1);
}
const only = flags
  .find(f => f.startsWith("--only="))
  ?.slice(7)
  .split(",")
  .map(Number);
const reframe = flags.includes("--reframe");
/** Ignore a recording and use Kokoro, to compare the voice. */
const forceKokoro = flags.includes("--kokoro");

const dir = path.join("data/claim-checks", videoId);
const read = async <T>(name: string, schema: { parse: (v: unknown) => T }) =>
  schema.parse(await Bun.file(path.join(dir, name)).json());
const metadata = await read("metadata.json", VideoMetadataSchema);
const speakers = await read("speakers.json", SpeakersSchema);
const transcript = await read("transcript.json", TranscriptSchema);
const { claims } = await read("claims.json", ClaimsFileSchema);
const publication = await read("publication.json", PublicationSchema);
const shorts = await read("shorts.json", ShortsFileSchema);
const framingPath = path.join(dir, "framing.json");
const framing = (await Bun.file(framingPath).exists())
  ? FramingFileSchema.parse(await Bun.file(framingPath).json())
  : {};

if (!metadata.videoFile)
  throw new Error("No video file: run the claim-check render stage first");
const pageUrl = `https://metadataoverdogma.fyi/claim-checks/${publication.slug}/`;
const speaker = speakers.speakers
  .filter(s => speakers.apologistLabels.includes(s.label))
  .map(s => s.name)
  .join(" & ");
const outDir = path.join("data/claim-checks/.media", videoId, "shorts");
await mkdir(outDir, { recursive: true });
const exportDir = process.env.CLAIM_CHECK_EXPORT_DIR;

for (const { n, hook, script, spoken, cards } of shorts.shorts) {
  if (only && !only.includes(n)) continue;
  const id = publication.claims.find(c => c.n === n)?.id;
  const claim = claims.find(c => c.id === id);
  if (!claim) throw new Error(`#${n} is not in the publication`);
  const plan = shortPlan(claim);

  if (reframe || !framing[claim.id]) {
    console.log(`#${n} ${claim.id}: finding shots and framing...`);
    const starts = await findShots(metadata.videoFile, plan.from, plan.to);
    framing[claim.id] = await locate(
      metadata.videoFile,
      plan.from,
      plan.to,
      starts,
      shorts.subject,
      path.join(outDir, `frames-${n}`),
    );
    await Bun.write(framingPath, `${JSON.stringify(framing, null, 2)}\n`);
  }

  console.log(`#${n} ${claim.id}: rendering...`);
  const url = `${pageUrl}#claim-${n}`;
  const out = path.resolve(outDir, `${videoId}-short-${n}.mp4`);
  const voiceFile = path.resolve(outDir, `voice-${n}.m4a`);
  const text = spoken ?? script;
  let voice: { file: string; spoken: string; cards: typeof cards } | undefined;
  let source = "no recording: note only";
  if (!forceKokoro && text && (await Bun.file(voiceFile).exists())) {
    voice = { file: voiceFile, spoken: text, cards };
    source = "with Mark's recorded answer";
  } else if (text) {
    const ttsFile = path.resolve(
      outDir,
      `voice-${n}.${KOKORO_VOICE}-${KOKORO_SPEED}.wav`,
    );
    await synthesizeKokoro({ text, out: ttsFile });
    voice = { file: ttsFile, spoken: text, cards };
    source = `with the Kokoro answer (${KOKORO_VOICE} ${KOKORO_SPEED}x)`;
  }
  console.log(`  ${source}`);
  await renderShort({
    voice,
    claim,
    n,
    hook,
    url: `metadataoverdogma.fyi/claim-checks`,
    shots: framing[claim.id]!,
    transcript,
    videoFile: metadata.videoFile,
    out,
  });
  const upload = out.replace(/\.mp4$/, ".txt");
  await Bun.write(
    upload,
    shortUploadText({
      claim,
      n,
      hook,
      url,
      speaker,
      show: metadata.channel,
      mainVideoUrl: `https://youtu.be/${publication.supercutYouTubeId}`,
    }),
  );
  if (exportDir) {
    const to = path.join(exportDir, "Shorts");
    await mkdir(to, { recursive: true });
    await copyFile(out, path.join(to, path.basename(out)));
    await copyFile(upload, path.join(to, path.basename(upload)));
  }
  console.log(`  ✓ ${out}`);
}
