/**
 * Serve a Claim Check viewer on localhost. The YouTube player refuses to play
 * in a page opened from file://, so the viewer needs an http origin.
 *
 * Usage: bun run claim-check:view <videoId> [--port=4173]
 */

import { stagePath } from "../claim-check/files.js";

const videoId = process.argv[2];
if (!videoId) {
  console.error("Usage: bun run claim-check:view <videoId> [--port=4173]");
  process.exit(1);
}
const port = Number(
  process.argv.find(a => a.startsWith("--port="))?.split("=")[1] ?? 4173,
);
const file = Bun.file(stagePath(videoId, "viewer"));
if (!(await file.exists())) {
  console.error(
    `No viewer for ${videoId}. Run: bun run claim-check ${videoId} --from=viewer --render=none`,
  );
  process.exit(1);
}

Bun.serve({
  port,
  hostname: "localhost",
  fetch: async () =>
    new Response(await file.text(), {
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
});
console.log(`Claim Check viewer: http://localhost:${port}/`);
