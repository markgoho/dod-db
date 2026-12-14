/**
 * Claim Check: fact-check the claims an apologist makes in a YouTube video,
 * and produce a synced viewer and (when the video can be downloaded) a video
 * with the checks on screen.
 *
 * Usage:
 *   bun run claim-check <youtube-url-or-id> [options]
 *
 * Options:
 *   --from=<stage>     Re-run from a stage: metadata | transcript | speakers |
 *                      claims | checks | viewer | render. Earlier stages are
 *                      read from data/claim-checks/<id>/. Default: resume at
 *                      the first stage without a file.
 *   --recheck          With --from=checks, check every claim again (default:
 *                      only claims without a check).
 *   --render=<mode>    supercut (default) or none.
 *   --no-verify        Skip the blind second check (CLAIM_VERIFY_MODEL,
 *                      default z-ai/glm-5.3) of flagged claims. With
 *                      --from=verify --recheck, verify them all again.
 *   --draft            Render pending (unreviewed) claims too, stamped DRAFT.
 *                      Without it, only approved claims are rendered.
 *   --approve=<ids>    Mark claims approved: comma-separated ids, or "all"
 *                      (every flagged claim still pending). Rejected claims
 *                      stay rejected.
 *   --reject=<ids>     Mark claims rejected (comma-separated ids).
 *   --note=<id>:<text> Replace a claim's on-screen note. Repeatable.
 *   --no-download      Don't try to download the video (transcribe from the
 *                      YouTube URL with Gemini; no video render).
 */

import path from "node:path";
import { checkClaims, loadCheckContext } from "../claim-check/check-claims.js";
import { vetSources } from "../claim-check/credible-sources.js";
import { extractClaims } from "../claim-check/extract-claims.js";
import {
  downloadVideo,
  extractAudio,
  fetchMetadata,
} from "../claim-check/fetch-video.js";
import {
  claimCheckDir,
  mediaDir,
  readStage,
  stagePath,
  writeStage,
} from "../claim-check/files.js";
import {
  identifyApologist,
  speakerNames,
} from "../claim-check/identify-apologist.js";
import { flagState } from "../claim-check/is-flagged.js";
import { openRouterModel, useOpenRouter } from "../claim-check/openrouter.js";
import {
  claimsToRender,
  descriptionText,
  sourcesText,
  renderVideo,
  type RenderMode,
} from "../claim-check/render-video.js";
import {
  analyzeTeaser,
  resolvePreviews,
} from "../claim-check/resolve-previews.js";
import {
  ClaimsFileSchema,
  SpeakersSchema,
  TranscriptSchema,
  VideoMetadataSchema,
  type ClaimsFile,
} from "../claim-check/schemas.js";
import {
  transcribeWithAssemblyAI,
  transcribeWithGemini,
} from "../claim-check/transcribe.js";
import { verifyClaims } from "../claim-check/verify-claims.js";
import { renderViewer } from "../claim-check/viewer-template.js";
import { writeMissingNotes } from "../claim-check/write-notes.js";
import { extractVideoId } from "../pipeline/extract-video-id.js";

const STAGES = [
  "metadata",
  "transcript",
  "speakers",
  "claims",
  "checks",
  "verify",
  "viewer",
  "render",
] as const;
type Stage = (typeof STAGES)[number];

function parseArgs(argv: string[]) {
  const input = argv.find(a => !a.startsWith("--"));
  const flag = (name: string) =>
    argv.find(a => a.startsWith(`--${name}=`))?.split("=")[1];
  const from = flag("from") as Stage | undefined;
  if (from && !STAGES.includes(from)) {
    throw new Error(`--from must be one of ${STAGES.join(", ")}`);
  }
  const render = flag("render") ?? "supercut";
  return {
    input,
    from,
    recheck: argv.includes("--recheck"),
    draft: argv.includes("--draft"),
    approve: flag("approve")?.split(",").filter(Boolean) ?? [],
    reject: flag("reject")?.split(",").filter(Boolean) ?? [],
    notes: argv
      .filter(a => a.startsWith("--note="))
      .map(a => a.slice("--note=".length))
      .map(a => ({
        id: a.slice(0, a.indexOf(":")),
        text: a.slice(a.indexOf(":") + 1).trim(),
      })),
    verify: !argv.includes("--no-verify"),
    download: !argv.includes("--no-download"),
    modes: (render === "none" ? [] : render.split(",")) as RenderMode[],
  };
}

/**
 * Without --from, pick up where the last run stopped: the first stage with no
 * file. Checks resume claim by claim, so "checks" is the latest start.
 */
async function firstMissingStage(videoId: string): Promise<Stage> {
  for (const stage of [
    "metadata",
    "transcript",
    "speakers",
    "claims",
  ] as const) {
    if (!(await Bun.file(stagePath(videoId, stage)).exists())) return stage;
  }
  return "checks";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) {
    console.error(
      "Usage: bun run claim-check <youtube-url-or-id> [--from=stage] [--render=sidebar,supercut|none] [--draft] [--recheck] [--no-download]",
    );
    process.exit(1);
  }
  const videoId = extractVideoId(args.input);
  const from = args.from ?? (await firstMissingStage(videoId));
  const runs = (stage: Stage) => STAGES.indexOf(stage) >= STAGES.indexOf(from);
  console.log(`🔎 Claim Check ${videoId} → ${claimCheckDir(videoId)}`);
  console.log(
    `  Text model: ${useOpenRouter() ? `${openRouterModel()} (OpenRouter)` : "Gemini"}`,
  );

  // 1. Metadata and (if YouTube allows) the video file.
  let metadata = await readStage(videoId, "metadata", VideoMetadataSchema);
  if (runs("metadata") || !metadata) {
    console.log("📋 Metadata...");
    metadata = await fetchMetadata(videoId);
    console.log(
      `  "${metadata.title}" (${metadata.channel}), ${Math.round(metadata.durationSeconds / 60)} min`,
    );
  }
  const wantsVideo =
    args.download && (runs("transcript") || args.modes.length > 0);
  if (wantsVideo) {
    console.log("⬇️  Downloading video...");
    const file = await downloadVideo(videoId, mediaDir(videoId));
    metadata = { ...metadata, videoFile: file };
    console.log(
      file
        ? `  ${file}`
        : "  YouTube refused the download; continuing without the file",
    );
  }
  await writeStage(videoId, "metadata", metadata);

  // 2. Transcript.
  let transcript = await readStage(videoId, "transcript", TranscriptSchema);
  if (runs("transcript") || !transcript) {
    console.log("🎙️  Transcribing...");
    transcript =
      metadata.videoFile && process.env.ASSEMBLYAI_API_KEY
        ? await transcribeWithAssemblyAI(await extractAudio(metadata.videoFile))
        : await transcribeWithGemini(metadata);
    await writeStage(videoId, "transcript", transcript);
    console.log(
      `  ${transcript.utterances.length} turns (${transcript.source})`,
    );
  }

  // 3. Speakers.
  let speakers = await readStage(videoId, "speakers", SpeakersSchema);
  if (runs("speakers") || !speakers) {
    console.log("🗣️  Identifying speakers...");
    speakers = await identifyApologist(metadata, transcript);
    await writeStage(videoId, "speakers", speakers);
  }
  const names = speakerNames(speakers);
  console.log(
    `  Apologist: ${speakers.apologistLabels.map(l => names.get(l) ?? l).join(", ")}`,
  );

  // 4. Claims.
  let claims = await readStage(videoId, "claims", ClaimsFileSchema);
  if (runs("claims") || !claims) {
    console.log("🧩 Extracting claims...");
    const extracted = await extractClaims(
      metadata,
      transcript,
      speakers,
      names,
    );
    claims = {
      videoId,
      generatedAt: new Date().toISOString(),
      claims: extracted,
    };
    await writeStage(videoId, "claims", claims);
    console.log(`  ${extracted.length} claims`);
  }

  // Teaser clips at the start repeat claims made later: keep one of each.
  // Done once per claims file (teaserEndMs records it).
  if (claims.teaserEndMs === undefined) {
    console.log("🎞️  Looking for a teaser...");
    const teaser = await analyzeTeaser(claims.claims, transcript.utterances);
    const previews = resolvePreviews(
      claims.claims,
      transcript.utterances,
      speakers.apologistLabels,
      teaser,
    );
    console.log(
      `  Teaser ends ${previews.teaserEndMs / 1000}s; moved ${previews.moved.join(", ") || "none"}; dropped ${previews.dropped.join(", ") || "none"}`,
    );
    claims = {
      ...claims,
      teaserEndMs: previews.teaserEndMs,
      claims: previews.claims,
    };
    await writeStage(videoId, "claims", claims);
  }

  // 5. Checks, then 6. a blind second check of the flagged ones.
  if (runs("checks") || runs("verify")) {
    const ctx = await loadCheckContext(metadata, transcript, names);
    if (runs("checks")) {
      console.log("✅ Checking claims...");
      claims = {
        ...claims,
        generatedAt: new Date().toISOString(),
        claims: await checkClaims(ctx, claims.claims, {
          only: args.recheck
            ? new Set(claims.claims.map(c => c.id))
            : undefined,
        }),
      };
      await writeStage(videoId, "claims", claims);
    }
    if (args.verify && useOpenRouter()) {
      console.log("🔁 Second check...");
      claims = {
        ...claims,
        claims: await verifyClaims(ctx, claims.claims, {
          redo: args.from === "verify" && args.recheck,
        }),
      };
    }
  }
  // The flag rule may have changed since the checks ran; apply the current one.
  claims = {
    ...claims,
    claims: claims.claims.map(c => {
      const state = flagState(c);
      return { ...c, flagged: state.flagged, contested: state.contested };
    }),
  } satisfies ClaimsFile;
  await writeStage(videoId, "claims", claims);
  const flagged = claims.claims.filter(c => c.flagged);
  const contested = claims.claims.filter(c => c.contested);
  console.log(
    `  ${claims.claims.filter(c => c.check).length}/${claims.claims.length} checked, ${flagged.length} flagged, ${contested.length} contested (second check disagreed: ${contested.map(c => c.id).join(", ") || "none"})`,
  );

  // On-screen notes for flagged claims checked before notes existed.
  const withNotes = await writeMissingNotes(claims.claims);
  if (withNotes !== claims.claims) {
    claims = { ...claims, claims: withNotes };
    await writeStage(videoId, "claims", claims);
  }

  // Review decisions from the command line.
  if (args.approve.length + args.reject.length + args.notes.length > 0) {
    const known = new Set(claims.claims.map(c => c.id));
    const unknown = [
      ...args.approve,
      ...args.reject,
      ...args.notes.map(n => n.id),
    ].filter(id => id !== "all" && !known.has(id));
    if (unknown.length > 0)
      throw new Error(`Unknown claim id(s): ${unknown.join(", ")}`);
    const all = args.approve.includes("all");
    claims = {
      ...claims,
      claims: claims.claims.map(c => {
        const note = args.notes.find(n => n.id === c.id);
        const review = {
          ...c.review,
          ...(note ? { noteText: note.text } : {}),
        };
        if (args.reject.includes(c.id)) review.status = "rejected";
        else if (
          args.approve.includes(c.id) ||
          (all && c.flagged && review.status === "pending")
        ) {
          review.status = "approved";
        }
        const reviewed = { ...c, review };
        const state = flagState(reviewed);
        return {
          ...reviewed,
          flagged: state.flagged,
          contested: state.contested,
        };
      }),
    };
    await writeStage(videoId, "claims", claims);
    const reviewed = claims.claims;
    const count = (s: string) =>
      reviewed.filter(c => c.review.status === s).length;
    console.log(
      `📝 Review: ${count("approved")} approved, ${count("rejected")} rejected`,
    );
  }

  // 6. Viewer.
  if (runs("viewer")) {
    await Bun.write(
      stagePath(videoId, "viewer"),
      renderViewer(metadata, speakers, claims),
    );
    console.log(
      `🖥️  Viewer: ${stagePath(videoId, "viewer")} (open with: bun run claim-check:view ${videoId})`,
    );
  }

  // 7. Render.
  if (args.modes.length === 0) return;
  if (!metadata.videoFile || !(await Bun.file(metadata.videoFile).exists())) {
    console.warn(
      "🎬 No video file, so no video render. Run where YouTube allows downloads (e.g. your own machine).",
    );
    return;
  }
  if (!args.draft) {
    console.log("🔗 Checking sources...");
    claims = { ...claims, claims: await vetSources(claims.claims) };
    await writeStage(videoId, "claims", claims);
    const unsourced = claims.claims.filter(
      c =>
        c.review.status === "approved" &&
        c.check &&
        (c.check.published?.length ?? 0) === 0,
    );
    if (unsourced.length > 0) {
      console.warn(
        `  ⚠️ Held back, no credible working source: ${unsourced.map(c => c.id).join(", ")}`,
      );
    }
  }
  const toRender = claimsToRender(claims, args.draft);
  if (toRender.length === 0) {
    console.warn(
      args.draft
        ? "🎬 No flagged claims to render."
        : "🎬 No approved claims yet. Review them in the viewer, or pass --draft.",
    );
    return;
  }
  for (const mode of args.modes) {
    console.log(`🎬 Rendering ${mode}${args.draft ? " (draft)" : ""}...`);
    const out = await renderVideo({
      mode,
      metadata,
      speakers,
      claims,
      videoFile: metadata.videoFile,
      outDir: mediaDir(videoId),
      draft: args.draft,
    });
    const description = out.replace(/\.mp4$/, ".description.txt");
    // Once published, the description points to the site page's sources.
    const publication = Bun.file(
      stagePath(videoId, "claims").replace(/claims\.json$/, "publication.json"),
    );
    const sourcesUrl = (await publication.exists())
      ? `https://metadataoverdogma.fyi/claim-checks/${(await publication.json()).slug}/`
      : undefined;
    await Bun.write(
      description,
      descriptionText(metadata, toRender, sourcesUrl),
    );
    await Bun.write(
      out.replace(/\.mp4$/, ".sources.txt"),
      sourcesText(metadata, toRender),
    );
    console.log(`  ${out}\n  ${description}`);
    // Also copy renders somewhere easy to open (e.g. a Windows folder from WSL).
    const exportDir = process.env.CLAIM_CHECK_EXPORT_DIR;
    if (exportDir) {
      for (const file of [out, description]) {
        await Bun.write(
          path.join(exportDir, path.basename(file)),
          Bun.file(file),
        );
      }
      console.log(`  Copied to ${exportDir}`);
    }
  }
}

await main();
