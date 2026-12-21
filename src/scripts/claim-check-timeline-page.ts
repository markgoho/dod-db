/**
 * Write the site page for a timeline-style Claim Check: one entry per segment
 * of the long-form video, each with its verdict, the words checked, and every
 * source shown on screen, linked.
 *
 *   bun run src/scripts/claim-check-timeline-page.ts <videoId> --slug=<page-slug> --youtube=<long-form id> [--check-links]
 *
 * Reads timeline/*.json, longform.json and longform-chapters.json (written by
 * claim-check-longform.ts). Writes hugo/content/claim-checks/<slug>.md.
 */

import path from "node:path";
import {
  ClaimsFileSchema,
  VideoMetadataSchema,
} from "../claim-check/schemas.js";
import {
  TimelineSchema,
  type Timeline,
} from "../claim-check/timeline/schema.js";

const args = Bun.argv.slice(2);
const videoId = args.find(arg => !arg.startsWith("--"));
const flag = (name: string) =>
  args
    .find(arg => arg.startsWith(`--${name}=`))
    ?.split("=")
    .slice(1)
    .join("=");
const slug = flag("slug");
const youtube = flag("youtube");
if (!videoId || !slug || !youtube) {
  throw new Error(
    "usage: claim-check-timeline-page.ts <videoId> --slug=<slug> --youtube=<id> [--check-links]",
  );
}
const dataDir = path.resolve("data/claim-checks", videoId);
const metadata = VideoMetadataSchema.parse(
  await Bun.file(path.join(dataDir, "metadata.json")).json(),
);
const claims = ClaimsFileSchema.parse(
  await Bun.file(path.join(dataDir, "claims.json")).json(),
);
const plan = (await Bun.file(path.join(dataDir, "longform.json")).json()) as {
  title: string;
  order: string[];
  scoreboard: { tiles: { name: string; label: string; tier: string }[] };
};
const chapters = (await Bun.file(
  path.join(dataDir, "longform-chapters.json"),
).json()) as { name: string; at: number }[];

/** The page's verdict badge for a timeline tier. */
const VERDICT: Record<string, { label: string; key: string }> = {
  t1: { label: "Holds up", key: "supported" },
  t2: { label: "Partly right", key: "partly" },
  t3: { label: "Later tradition", key: "later-tradition" },
  t4: { label: "Contradicted", key: "false" },
};

/** Turn a card's "Read:" line into a link. */
export function readToUrl(read: string): string | undefined {
  const first = read.split(" · ")[0]?.trim() ?? "";
  const rest = read.split(" · ").slice(1).join(" · ").trim();
  if (/^[\w.-]+\.\w+\/\S+$/.test(first)) return `https://${first}`;
  if (first === "biblegateway.com" && rest) {
    return `https://www.biblegateway.com/passage/?search=${encodeURIComponent(rest)}&version=NRSVUE`;
  }
  if (/^https?:\/\//.test(first)) return first;
  return undefined;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const entries = [];
const missing: string[] = [];
for (const [index, name] of plan.order.entries()) {
  const timeline: Timeline = TimelineSchema.parse(
    await Bun.file(path.join(dataDir, "timeline", `${name}.json`)).json(),
  );
  const claim = claims.claims.find(
    candidate => candidate.id === timeline.claimId,
  );
  const span = timeline.clip ?? claim;
  const chapter = chapters.findIndex(entry => entry.name === name);
  const at = chapters[chapter]?.at ?? 0;
  const next = chapters[chapter + 1]?.at ?? at;
  const tile =
    plan.scoreboard.tiles[
      index === 0 ? plan.scoreboard.tiles.length - 1 : index - 1
    ];
  const tier = tile?.tier ?? timeline.rows[0]?.tier ?? "t3";
  const seen = new Set<number>();
  const sources = [];
  for (const row of timeline.rows) {
    for (const mark of row.marks) {
      if (!mark.ref || seen.has(mark.n)) continue;
      seen.add(mark.n);
      const url = readToUrl(mark.ref.read);
      if (!url) {
        missing.push(`${name} #${mark.n}: ${mark.ref.read}`);
        continue;
      }
      sources.push({ title: `${mark.ref.name} (${mark.ref.kind})`, url });
    }
  }
  entries.push({
    n: index + 1,
    id: timeline.claimId,
    verdict: tile?.label ?? VERDICT[tier]?.label,
    verdictKey: VERDICT[tier]?.key ?? "misleading",
    fallacies: [],
    note: timeline.verdict,
    start: (span?.start ?? 0) / 1000,
    end: (span?.end ?? 0) / 1000,
    clock: clock((span?.start ?? 0) / 1000),
    supercutAt: at,
    supercutEnd: next,
    supercutClock: clock(at),
    excerpt: [
      {
        speaker: metadata.channel,
        start: (span?.start ?? 0) / 1000,
        text: timeline.shortSays,
        clock: clock((span?.start ?? 0) / 1000),
      },
    ],
    sources,
  });
}
if (missing.length > 0)
  throw new Error(`Sources without a link:\n${missing.join("\n")}`);

if (args.includes("--check-links")) {
  const bad: string[] = [];
  for (const entry of entries) {
    for (const source of entry.sources) {
      try {
        const response = await fetch(source.url, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(20_000),
          headers: { "user-agent": "Mozilla/5.0" },
        });
        if (response.status >= 400 && response.status !== 403)
          bad.push(`${response.status} ${source.url}`);
      } catch (error) {
        bad.push(`${(error as Error).message} ${source.url}`);
      }
    }
  }
  if (bad.length > 0)
    console.warn(`Links that did not load:\n${bad.join("\n")}`);
  else console.log("Every link loads.");
}

const front = {
  title: `${metadata.channel}: “${metadata.title}”`,
  description: `${entries.length} claims from a ${metadata.channel} Short about the deaths of the twelve apostles, each phrase dated by its earliest source.`,
  date: new Date().toISOString().slice(0, 10),
  apologist: metadata.channel,
  show: "YouTube Shorts",
  originalTitle: metadata.title,
  originalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  videoId,
  supercutYouTubeId: youtube,
  claims: entries,
};
const out = path.resolve("hugo/content/claim-checks", `${slug}.md`);
await Bun.write(out, `${JSON.stringify(front, null, 1)}\n`);
console.log(out);
