/** Where a Claim Check keeps its stage files, and reading and writing them. */

import path from "node:path";
import type { z } from "zod";

export const CLAIM_CHECK_ROOT = "data/claim-checks";

/** Large media (video, audio, rendered output) is kept out of git, here. */
export const MEDIA_ROOT = "data/claim-checks/.media";

export function claimCheckDir(videoId: string): string {
  return path.join(CLAIM_CHECK_ROOT, videoId);
}

export function mediaDir(videoId: string): string {
  return path.join(MEDIA_ROOT, videoId);
}

export const STAGE_FILES = {
  metadata: "metadata.json",
  transcript: "transcript.json",
  speakers: "speakers.json",
  claims: "claims.json",
  viewer: "viewer.html",
} as const;

export function stagePath(
  videoId: string,
  stage: keyof typeof STAGE_FILES,
): string {
  return path.join(claimCheckDir(videoId), STAGE_FILES[stage]);
}

export async function readStage<T extends z.ZodType>(
  videoId: string,
  stage: keyof typeof STAGE_FILES,
  schema: T,
): Promise<z.infer<T> | undefined> {
  const file = Bun.file(stagePath(videoId, stage));
  if (!(await file.exists())) return undefined;
  return schema.parse(await file.json());
}

export async function writeStage(
  videoId: string,
  stage: keyof typeof STAGE_FILES,
  value: unknown,
): Promise<void> {
  await Bun.write(
    stagePath(videoId, stage),
    `${JSON.stringify(value, null, 2)}\n`,
  );
}
