---
name: claim-check
description: Fact-check an apologetics YouTube video and produce a Claim Check supercut (lower-third notes on each flagged claim) plus a YouTube description with sources. Use when the user asks to claim-check, fact-check or make a supercut of a YouTube video, or runs /claim-check <url>.
---

# Claim Check

Turn a YouTube video into a reviewed supercut: each false, misleading or contrary-to-consensus claim (or fallacy) the apologist makes, with a one-or-two-sentence note on screen and its sources in the description. How the pipeline works, its stages and flag rules: `docs/claim-check.md`. Flags: the header of `src/scripts/claim-check.ts`.

Every note names a real person, and goes out under the user's name. The user's review of the draft is the gate: never render the final without it.

## 1. Draft

```bash
bun run claim-check <url-or-id> --draft
```

Runs every stage (download, AssemblyAI transcript, apologist identification, claim extraction, check with `CLAIM_CHECK_MODEL`, blind second check with `CLAIM_VERIFY_MODEL`, on-screen notes, draft render). A 2-hour video takes about 30 minutes and well under $1 of OpenRouter. Run it in the background and wait for it to exit.

Done when the log ends with the draft `.mp4` path (and "Copied to …" when `CLAIM_CHECK_EXPORT_DIR` is set; that is where the user watches it).

Gotchas:

- Keys come from `.env` (`ASSEMBLYAI_API_KEY`, `OPENROUTER_API_KEY`). A 402 means credits ran out: tell the user, don't switch providers on your own.
- A rerun resumes at the first missing stage. `--from=<stage>` redoes from there; `--recheck` re-checks claims already checked.
- Loud audio is the source's mastering (DOAC is about -14 LUFS); the render already takes 2 dB off.

## 2. Hand over for review

Read `data/claim-checks/<id>/claims.json` and give the user, in one compact table: each flagged claim's id, its note, and verdict. Then list the `contested` claims (the second check disagreed) with both verdicts and your call on each: say which model you believe and why, not just that they disagree.

Mark any note you doubt yourself: a "consensus" claim resting on one author, a fallacy called on a passing remark, a note that overstates its source. Stop here for the user's cuts, rewordings and calls on contested claims.

## 3. Final

```bash
bun run claim-check <id> --from=render --reject=<ids> --note='<id>:<text>' --approve=all
```

`--approve=all` approves only uncontested claims; contested claims the user wants back need their ids named (`--approve=all,c008`).

The final render checks sources: only credible sources count, and their links must load. Report the claims it held back for having none ("Held back, no credible working source"): the user may want sources found for them, which means re-checking (`--from=checks --recheck` on that claim) or adding a host to the allowlist in `src/claim-check/credible-sources.ts` when it is genuinely credible (publisher, journal, university, reference work, museum, mainstream news). Never allowlist an advocacy site on either side.

Done when the final `.mp4` and `.description.txt` exist without `-draft` in the name.

## 4. Upload

In YouTube Studio, read the channel name on screen before anything is uploaded: it must be **Metadata Over Dogma**, not the personal channel. The user picks the video file (it is too big for the browser tool); fill in:

- Title: `Fact-Checking <speaker> on <show>: <N> Claims` (name and show first, under 70 characters).
- Description: the `.description.txt` text. Sources don't fit in YouTube's 5,000 characters; they live on the site page it links to.
- Thumbnail: `bun run src/scripts/claim-check-art.ts thumbnail <id> --at=<seconds>` (an untouched frame with our text; never an AI-redrawn face). The browser tool's file_upload sets it in Studio (Details → Thumbnail file input, then Save) when the PNG is under 10 MB and sits in the scratchpad or a worktree; Downloads paths are refused.
- Not made for kids, no paid promotion, AI use: No (the footage is real and unaltered), Education, English, remixing off, automatic concepts and places off.
- Visibility: Private, until the site page is live.

## 5. Publish the page

```bash
bun run src/scripts/claim-check-publish.ts <id> --youtube=<supercut id> --slug=<speaker>-<show>
```

Freezes the numbering in `data/claim-checks/<id>/publication.json` (the numbers are burned into the video; never renumber) and writes `hugo/content/claim-checks/<slug>.md`. Re-run `--from=render` without re-uploading only to refresh the description text: its sources link now points to the page. Check the page at localhost:1313, commit `data/claim-checks/<id>/` and the page, push, check the deploy, then paste the new description into Studio and make the video Public.

## 6. Shorts (optional)

1. In `data/claim-checks/<id>/shorts.json`, list 3–5 of the plainest false claims, each with a hook (a question, not an answer).
2. Write each `script` in the user's voice. The voice profile is in their artifacts ("voice profile").
3. Re-hear any number the claim turns on before writing: transcripts mishear numbers. #34 of the first Claim Check was "34 trillion", transcribed as 34 million.
4. Add `spoken` (the words to speak; equals the script unless the user recorded it) and `cards`. Each card fact must come from a page actually read, not from a model-made source. No recording is needed: without `.media/<id>/shorts/voice-<n>.m4a`, Kokoro speaks `spoken` as `bf_emma` at 0.9x. A recording of the user's own still wins when present.
5. Run `bun run src/scripts/claim-check-shorts.ts <id> [--only=n]`. Check frames, then upload each Short to Metadata Over Dogma as Private.
6. If a published note turns out wrong, set `review.noteText` and a dated `review.correction` in claims.json, and re-run claim-check-publish so the page shows the correction.
