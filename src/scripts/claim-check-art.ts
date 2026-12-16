/**
 * Render Claim Check artwork from the HTML templates in src/claim-check/art
 * (site fonts and colours, plus Gemini-drawn art kept beside them): the
 * YouTube channel banner and avatar, the X header, and a video's thumbnail from an
 * untouched frame of the original.
 *
 * Usage:
 *   bun run src/scripts/claim-check-art.ts channel
 *   bun run src/scripts/claim-check-art.ts thumbnail <videoId> --at=<seconds> [--focus=62%]
 */

import path from "node:path";
import { mediaDir, readStage } from "../claim-check/files.js";
import { claimsToRender } from "../claim-check/render-video.js";
import {
  ClaimsFileSchema,
  VideoMetadataSchema,
} from "../claim-check/schemas.js";
import { screenshot } from "../hugo/chrome.js";

const ART = path.resolve("src/claim-check/art");
const [what, videoId] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const flag = (name: string) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.split("=")[1];

async function render(
  html: string,
  out: string,
  width: number,
  height: number,
) {
  const page = path.join(
    path.dirname(out),
    `${path.basename(out, ".png")}.html`,
  );
  await Bun.write(page, html);
  await screenshot(`file://${page}`, out, { width, height, scale: 1 });
  console.log(`✓ ${out}`);
  const exportDir = process.env.CLAIM_CHECK_EXPORT_DIR;
  if (exportDir)
    await Bun.write(path.join(exportDir, path.basename(out)), Bun.file(out));
}

if (what === "channel") {
  const dir = path.resolve("data/claim-checks/.media/channel");
  for (const [name, w, h] of [
    ["youtube-banner", 2560, 1440],
    ["youtube-avatar", 800, 800],
    ["x-header", 1500, 500],
  ] as const) {
    // The templates use Gemini-drawn art that sits beside them.
    await render(
      (await Bun.file(path.join(ART, `${name}.html`)).text()).replace(
        "<html>",
        `<html><base href="file://${ART}/" />`,
      ),
      path.join(dir, `${name}.png`),
      w,
      h,
    );
  }
} else if (what === "thumbnail" && videoId) {
  const at = Number(flag("at"));
  const metadata = await readStage(videoId, "metadata", VideoMetadataSchema);
  const claims = await readStage(videoId, "claims", ClaimsFileSchema);
  if (!metadata?.videoFile || !claims || Number.isNaN(at)) {
    throw new Error("Needs a downloaded, checked video and --at=<seconds>.");
  }
  const dir = path.resolve(mediaDir(videoId));
  const frame = path.join(dir, `thumbnail-frame-${at}.png`);
  const grab = Bun.spawn([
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
  ]);
  if ((await grab.exited) !== 0)
    throw new Error("ffmpeg failed to grab the frame");
  const html = (await Bun.file(path.join(ART, "youtube-thumbnail.html")).text())
    .replace("{{FRAME}}", `file://${frame}`)
    .replace("{{FOCUS}}", flag("focus") ?? "62%")
    .replace("{{COUNT}}", String(claimsToRender(claims, false).length));
  await render(html, path.join(dir, `${videoId}-thumbnail.png`), 1280, 720);
} else {
  console.error(
    "Usage: claim-check-art channel | thumbnail <videoId> --at=<seconds>",
  );
  process.exit(1);
}
