/**
 * Generate YouTube thumbnail candidates for a Claim Check supercut with
 * Nano Banana 3, around a real frame from the video: the person stays as
 * filmed (an AI-drawn likeness of a real person has no place in a fact-check).
 *
 * Usage:
 *   bun run src/scripts/claim-check-thumbnail.ts <videoId> --at=<seconds> [--count=3]
 *
 * Writes data/claim-checks/.media/<videoId>/thumbnail-<n>.png (1280×720).
 */

import path from "node:path";
import { ai } from "../ai.js";
import { mediaDir, readStage } from "../claim-check/files.js";
import { claimsToRender } from "../claim-check/render-video.js";
import {
  ClaimsFileSchema,
  VideoMetadataSchema,
} from "../claim-check/schemas.js";
import { claimCheckThumbnailModel } from "../config/models.js";

const [videoId] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const flag = (name: string) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.split("=")[1];
const at = Number(flag("at"));
const count = Number(flag("count") ?? 3);
if (!videoId || Number.isNaN(at)) {
  console.error(
    "Usage: claim-check-thumbnail <videoId> --at=<seconds> [--count=3]",
  );
  process.exit(1);
}

const metadata = await readStage(videoId, "metadata", VideoMetadataSchema);
const claims = await readStage(videoId, "claims", ClaimsFileSchema);
if (!metadata?.videoFile || !claims) throw new Error("Run claim-check first.");
const shown = claimsToRender(claims, false).length;

const dir = mediaDir(videoId);
const frame = path.join(dir, `thumbnail-frame-${at}.png`);
const grab = Bun.spawn(
  [
    "ffmpeg",
    "-y",
    "-v",
    "error",
    "-ss",
    String(at),
    "-i",
    metadata.videoFile,
    "-frames:v",
    "1",
    frame,
  ],
  { stderr: "inherit" },
);
if ((await grab.exited) !== 0)
  throw new Error("ffmpeg failed to grab the frame");

/** Short headline options; each candidate uses the next one. */
const HEADLINES = [
  `${shown} CLAIMS CHECKED`,
  "FACT-CHECKED",
  `${shown} CLAIMS. CHECKED.`,
];

const prompt = (
  headline: string,
) => `Design a YouTube thumbnail (16:9) for a fact-check video, using the attached frame from the interview being fact-checked.

YouTube thumbnail best practice: one clear focal point; the person large, cropped tight (head and shoulders, or the object they hold) and filling the right half or two-thirds; very high contrast and saturated, but natural, colour; text of at most three or four words, huge, bold, sans-serif, with a thick outline or solid block behind it so it reads on a phone at 160 pixels wide; nothing important in the bottom-right corner (YouTube's timestamp covers it); no clutter.

Rules:
- The person must stay exactly as photographed: same face, expression, features, glasses, clothes and pose. Don't redraw, beautify, exaggerate or caricature them, and don't change their expression. You may crop, scale, relight the background, and cut them out against a new background.
- The headline, exactly: "${headline}"
- A small badge or tag reading "CLAIM CHECK", in white on near-black, like a lower-third tag.
- A small wordmark "Metadata over Dogma" in one corner (not bottom-right).
- Fair and sober in tone: no red X over the person, no mocking arrows or emoji, no shocked-face effects. The design should say "checked against the evidence", not "destroyed".
- Don't use any Diary of a CEO logo or branding, and no other text than the above.`;

for (let n = 1; n <= count; n++) {
  const headline = HEADLINES[(n - 1) % HEADLINES.length]!;
  console.log(
    `Generating thumbnail ${n} ("${headline}") with ${claimCheckThumbnailModel}...`,
  );
  const response = await ai.models.generateContent({
    model: claimCheckThumbnailModel,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "image/png",
              data: (await Bun.file(frame).bytes()).toBase64(),
            },
          },
          { text: prompt(headline) },
        ],
      },
    ],
    config: {
      responseModalities: ["TEXT", "IMAGE"],
      imageConfig: { aspectRatio: "16:9", imageSize: "2K" },
    },
  });
  const data = response.candidates?.[0]?.content?.parts?.find(
    p => p.inlineData?.data,
  )?.inlineData?.data;
  if (!data) {
    console.error(
      `  ✗ no image: ${response.candidates?.[0]?.finishReason ?? "unknown"}`,
    );
    continue;
  }
  const raw = path.join(dir, `thumbnail-${n}.raw.png`);
  const out = path.join(dir, `thumbnail-${n}.png`);
  await Bun.write(raw, Uint8Array.fromBase64(data));
  // YouTube's size: 1280×720, under 2 MB.
  const scale = Bun.spawn(
    [
      "ffmpeg",
      "-y",
      "-v",
      "error",
      "-i",
      raw,
      "-vf",
      "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
      out,
    ],
    { stderr: "inherit" },
  );
  await scale.exited;
  console.log(`  ✓ ${out}`);
  const exportDir = process.env.CLAIM_CHECK_EXPORT_DIR;
  if (exportDir)
    await Bun.write(
      path.join(exportDir, `${videoId}-thumbnail-${n}.png`),
      Bun.file(out),
    );
}
