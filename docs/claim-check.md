# Claim Check

Fact-checks the claims a Christian apologist makes in a YouTube video, one statement at a time, and flags two things:

- **Factual problems**: claims that are false, against mainstream scholarly consensus, or misleading.
- **Logical fallacies** in the reasoning offered for a conclusion.

It produces a **viewer** (the YouTube video with the cards synced beside it, which is also the review tool) and, when the video can be downloaded, two **rendered videos**: a full-length video with a sidebar, and a supercut of only the flagged claims.

## Run it

```bash
bun run claim-check <youtube-url-or-id>             # whole pipeline, renders only approved claims
bun run claim-check <id> --draft                    # also render unreviewed claims, stamped DRAFT
bun run claim-check <id> --from=checks --recheck    # re-check every claim (e.g. after a prompt change)
bun run claim-check <id> --from=render --render=supercut
bun run claim-check:view <id>                       # open the viewer at http://localhost:4173
```

Text steps (speakers, claims, checks) use OpenRouter when `OPENROUTER_API_KEY` is set, with `CLAIM_CHECK_MODEL` (default `deepseek/deepseek-v4.1-flash-1214`, a pinned dated version) and OpenRouter's web search plugin for checks; otherwise Gemini with Google Search grounding. Transcribing straight from a YouTube URL (when no audio can be downloaded) always needs `GEMINI_API_KEY`. It also needs `ASSEMBLYAI_API_KEY` for word-precise timing, `yt-dlp` and `ffmpeg` to download and render, and Chrome to draw the cards (`CHROME_BIN` if it isn't on `PATH`).

In CI: add a URL to `data/claim-checks/requests.txt` and push to a `claude/**` branch, or run the **Claim Check** workflow by hand. The workflow commits the JSON files and the viewer, and uploads draft videos as the `claim-check-videos` artifact.

## Stages

Each stage writes a file to `data/claim-checks/<videoId>/`. A run with no `--from` resumes at the first missing file.

| Stage      | File                | What it does                                                                                                                                                                |
| ---------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| metadata   | `metadata.json`     | Gets the title, channel and duration with yt-dlp (Gemini if YouTube refuses), and downloads the video into `.media/` (gitignored)                                           |
| transcript | `transcript.json`   | AssemblyAI with word times when there's an audio file; otherwise Gemini transcribes the YouTube URL in 10-minute windows (accurate to about ±2 s, marked `≈` in the viewer) |
| speakers   | `speakers.json`     | Names the speakers and picks out the apologist(s)                                                                                                                           |
| claims     | `claims.json`       | Extracts checkable claims from the apologist's turns, then finds each verbatim quote in the transcript to get its start and end time                                        |
| checks     | `claims.json`       | Checks each claim against the site's Scholarship Pages first, then Google Search; returns a verdict, any fallacies, card text, a steelman, sources and a confidence         |
| viewer     | `viewer.html`       | Builds the synced player and review page                                                                                                                                    |
| render     | `.media/<id>/*.mp4` | Draws cards with headless Chrome, then lays them over the video with ffmpeg; writes a YouTube description with sources and timestamps                                       |

## What goes on screen

`is-flagged.ts` sets the bar:

- a verdict of `false`, `contrary-to-consensus` or `misleading` at confidence ≥ 0.65; or
- a fallacy at confidence ≥ 0.75.

`disputed`, `supported` and `not-checkable` never show. A flagged claim then needs the blind second check (`CLAIM_VERIFY_MODEL`) to agree, or it is `contested` and held back.

Each claim shows as a short lower-third note over the playing clip, numbered to its entry in the generated YouTube description. When the source video has its own lower third (DOAC's Community Notes), the note moves to the top.

A final (non-`--draft`) render also checks sources: only credible ones count (`credible-sources.ts` allowlist: publishers, journals, universities, reference works, museums, mainstream news, Scholarship Pages), and every link must load. An approved claim with no credible, working source is held back.

## Review

Watch the draft supercut (`--draft`; each note shows its claim id), then record decisions from the command line:

```bash
bun run claim-check <id> --from=render --reject=c012,c030 --note='c010:New note text' --approve=all
```

`--approve=all` approves every flagged claim still pending; rejections stick. The viewer (`bun run claim-check:view <id>`) is an alternative: export its claims.json over `data/claim-checks/<id>/claims.json`.

Every note names a real person, so don't publish without a review. Models over-call fallacies, and a "consensus" claim needs a source that actually says so.

## Publish

`bun run src/scripts/claim-check-publish.ts <id> --youtube=<supercut id> --slug=<slug>` freezes what went out (each claim's number and supercut offset) in `publication.json` and writes the site page, `/claim-checks/<slug>/`: each note with the speaker's words around it (click to play the original there) and its sources. The page never carries the whole transcript. Artwork (channel banner, avatar, thumbnail) renders from `src/claim-check/art/` with `src/scripts/claim-check-art.ts`.

## Shorts

`bun run src/scripts/claim-check-shorts.ts <id>` renders one vertical Short per entry in `shorts.json`:

- **The claim:** the clip, cropped to 4:5 around the apologist (`framing.json` caches the crop per camera shot) and captioned word by word.
- **The verdict:** the frame holds under it.
- **The answer:** with a recording at `.media/<id>/shorts/voice-<n>.m4a`, Mark's recorded answer plays over the blurred frame. Without one, the same text (`spoken` in `shorts.json`) is spoken by Kokoro (voice `bf_emma`, 0.9x) in the local venv `~/.local/share/voice-clone/.venv` (`KOKORO_PYTHON` overrides the interpreter); `--kokoro` forces it. Captions are timed from the pauses in the audio, so no audio leaves the machine, and an evidence card comes in as each fact is named.
- **The end card**, pointing to the sources.

The voice is a stock one, so the answer depicts no real person and YouTube needs no altered-content label. Without `spoken` or a recording, the held frame shows the supercut's note instead.

A note found wrong after publishing keeps its number. `review.noteText` replaces it on the page, and `review.correction` says what changed and when.
