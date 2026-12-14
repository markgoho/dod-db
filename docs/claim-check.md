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

Text steps (speakers, claims, checks) use OpenRouter when `OPENROUTER_API_KEY` is set, with `CLAIM_CHECK_MODEL` (default `deepseek/deepseek-v4.1-flash`) and OpenRouter's web search plugin for checks; otherwise Gemini with Google Search grounding. Transcribing straight from a YouTube URL (when no audio can be downloaded) always needs `GEMINI_API_KEY`. It also needs `ASSEMBLYAI_API_KEY` for word-precise timing, `yt-dlp` and `ffmpeg` to download and render, and Chrome to draw the cards (`CHROME_BIN` if it isn't on `PATH`).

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

`disputed`, `supported` and `not-checkable` never show. Renders use **approved** claims only, unless `--draft` is passed.

## Review

Run `bun run claim-check:view <id>` and go through the flagged claims:

1. Approve or reject each one, and edit the card text where needed. Your choices are saved in the browser.
2. Click **Export reviewed claims.json** and replace `data/claim-checks/<id>/claims.json` with the exported file.
3. Run `bun run claim-check <id> --from=render`.

Every card names a real person, so don't publish without a review. Models over-call fallacies, and a "consensus" claim needs a source that actually says so.
