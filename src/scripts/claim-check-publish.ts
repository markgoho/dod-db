/**
 * Record a Claim Check as published and write its site page.
 *
 * The first run freezes the publication (slug, YouTube id, each claim's
 * number and supercut offset) in data/claim-checks/<id>/publication.json:
 * the numbers are burned into the uploaded video, so later renders or
 * reviews must not renumber them. Every run rewrites the page,
 * hugo/content/claim-checks/<slug>.md, from the stage files.
 *
 * Usage:
 *   bun run src/scripts/claim-check-publish.ts <videoId> --youtube=<supercut id> --slug=<url slug>
 *   bun run src/scripts/claim-check-publish.ts <videoId>   # rewrite the page
 */

import { readStage, stagePath } from "../claim-check/files.js";
import {
  PublicationSchema,
  claimCheckPage,
  type Publication,
} from "../claim-check/hugo-page.js";
import { claimsToRender, segmentPlan } from "../claim-check/render-video.js";
import {
  ClaimsFileSchema,
  SpeakersSchema,
  TranscriptSchema,
  VideoMetadataSchema,
} from "../claim-check/schemas.js";

const [videoId] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const flag = (name: string) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.split("=")[1];
if (!videoId) {
  console.error(
    "Usage: claim-check-publish <videoId> [--youtube=<id> --slug=<slug>]",
  );
  process.exit(1);
}

const metadata = await readStage(videoId, "metadata", VideoMetadataSchema);
const speakers = await readStage(videoId, "speakers", SpeakersSchema);
const transcript = await readStage(videoId, "transcript", TranscriptSchema);
const claims = await readStage(videoId, "claims", ClaimsFileSchema);
if (!metadata || !speakers || !transcript || !claims) {
  throw new Error(`Run claim-check ${videoId} first.`);
}

const file = stagePath(videoId, "claims").replace(
  /claims\.json$/,
  "publication.json",
);
let publication: Publication;
if (await Bun.file(file).exists()) {
  publication = PublicationSchema.parse(await Bun.file(file).json());
} else {
  const youtube = flag("youtube");
  const slug = flag("slug");
  if (!youtube || !slug)
    throw new Error("First publish needs --youtube and --slug.");
  // Same order and offsets as the render and its description.
  let at = 0;
  publication = {
    slug,
    supercutYouTubeId: youtube,
    publishedAt: new Date().toISOString().slice(0, 10),
    claims: claimsToRender(claims, false).map((claim, i) => {
      const entry = { n: i + 1, id: claim.id, supercutAt: Math.floor(at) };
      at += (i === 0 ? 5 : 0) + segmentPlan(claim).length;
      return entry;
    }),
  };
  await Bun.write(file, `${JSON.stringify(publication, null, 2)}\n`);
  console.log(
    `📌 Froze ${publication.claims.length} published claims in ${file}`,
  );
}

const page = claimCheckPage({
  metadata,
  speakers,
  transcript,
  claims: claims.claims,
  publication,
});
const out = `hugo/content/claim-checks/${publication.slug}.md`;
await Bun.write(out, `---\n${Bun.YAML.stringify(page, null, 2)}\n---\n`);
console.log(`📝 ${out}`);
