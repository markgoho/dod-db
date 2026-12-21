/**
 * Write the YouTube title and description for a timeline-style Claim Check:
 * the long-form video and one Short per timeline.
 *
 *   bun run src/scripts/claim-check-timeline-uploads.ts <videoId> --page=<page-slug> [--main=<long-form YouTube id>]
 *
 * Writes data/claim-checks/.media/<videoId>/timeline/uploads/<name>.txt. Run
 * again with --main once the long-form video has an id, so the Shorts link it.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { VideoMetadataSchema } from "../claim-check/schemas.js";
import { readToUrl, TimelineSchema } from "../claim-check/timeline/schema.js";

const LIMIT = 5000;
const args = Bun.argv.slice(2);
const videoId = args.find(arg => !arg.startsWith("--"));
const flag = (name: string) =>
  args.find(arg => arg.startsWith(`--${name}=`))?.split("=")[1];
const page = flag("page");
if (!videoId || !page) {
  throw new Error(
    "usage: claim-check-timeline-uploads.ts <videoId> --page=<slug> [--main=<id>]",
  );
}
const main = flag("main");
const dataDir = path.resolve("data/claim-checks", videoId);
const outDir = path.resolve(
  "data/claim-checks/.media",
  videoId,
  "timeline/uploads",
);
await mkdir(outDir, { recursive: true });
const metadata = VideoMetadataSchema.parse(
  await Bun.file(path.join(dataDir, "metadata.json")).json(),
);
const plan = (await Bun.file(path.join(dataDir, "longform.json")).json()) as {
  order: string[];
  scoreboard: { tiles: { name: string }[] };
};
const chapters = (await Bun.file(
  path.join(dataDir, "longform-chapters.json"),
).json()) as { name: string; at: number }[];
const pageUrl = `https://metadataoverdogma.fyi/claim-checks/${page}/`;
const original = `https://www.youtube.com/shorts/${videoId}`;
const mainUrl = main
  ? `https://www.youtube.com/watch?v=${main}`
  : "(link coming)";

const stamp = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const chapterName = (name: string): string => {
  if (name === "cold-open") return "Only one died of old age?";
  const index = plan.order.indexOf(name);
  return plan.scoreboard.tiles[index - 1]?.name ?? name;
};

const HOW =
  "How this was made: every phrase was dated by the earliest source we could read, by AI research agents working from primary texts and reference works, then checked by an independent second review. The narration is a synthetic voice.";
const FOOTER =
  "Metadata over Dogma is an independent project, not affiliated with Data Over Dogma, Dan McClellan or Dan Beecher, nor with the video's creators. Clips are used for commentary and criticism. Spotted a mistake? Say so in the comments, with a source, and we'll correct it.";

function write(name: string, title: string, description: string): void {
  if (title.length > 100) throw new Error(`${name}: title over 100 characters`);
  if (description.length > LIMIT) {
    throw new Error(`${name}: description is ${description.length} characters`);
  }
  void Bun.write(
    path.join(outDir, `${name}.txt`),
    `TITLE\n${title}\n\nDESCRIPTION\n${description}\n`,
  );
}

write(
  "longform",
  `Fact-Checking ${metadata.channel} on the 12 Apostles: 12 Claims`,
  [
    `A ${metadata.durationSeconds ?? 94}-second Short tells how each of the twelve apostles died. We took it one phrase at a time and put every phrase on a timeline: when it supposedly happened, and when someone first wrote it down.`,
    "",
    `Original Short: ${original}`,
    `Every source, linked: ${pageUrl}`,
    "",
    HOW,
    "",
    "Chapters",
    ...chapters
      .filter(chapter => !["Title", "Sources"].includes(chapter.name))
      .map(
        (chapter, index) =>
          // YouTube drops every chapter if one is under 10 seconds, so the
          // 5-second title card joins the first chapter.
          `${stamp(index === 0 ? 0 : chapter.at)} ${chapterName(chapter.name)}`,
      ),
    "",
    FOOTER,
    "",
    "#ClaimCheck #FactCheck #BiblicalScholarship",
  ].join("\n"),
);

for (const name of plan.order) {
  const timeline = TimelineSchema.parse(
    await Bun.file(path.join(dataDir, "timeline", `${name}.json`)).json(),
  );
  const seen = new Set<number>();
  const sources: string[] = [];
  for (const row of timeline.rows) {
    for (const mark of row.marks) {
      if (!mark.ref || seen.has(mark.n)) continue;
      seen.add(mark.n);
      sources.push(
        `${mark.n}. ${mark.ref.name} · ${mark.ref.kind}: ${readToUrl(mark.ref.read) ?? mark.ref.read}`,
      );
    }
  }
  write(
    name,
    `${timeline.hook ?? timeline.title} | Fact-check #shorts`,
    [
      `${metadata.channel}: "${timeline.shortSays}"`,
      "",
      timeline.verdict,
      "",
      "Sources, numbered as on screen:",
      ...sources,
      "",
      `All 12 apostles in one video: ${mainUrl}`,
      `Every source, linked: ${pageUrl}`,
      `Original Short: ${original}`,
      "",
      "The narration is a synthetic voice.",
      "",
      "#ClaimCheck #FactCheck #Shorts",
    ].join("\n"),
  );
}
console.log(outDir);
