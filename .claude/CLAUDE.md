# CLAUDE.md

## Project Overview

DoD database project built with Bun and Google AI SDK. Transcribes podcast audio, corrects transcripts with AI, identifies speakers, extracts tags, and generates Hugo episode pages.

## Development Commands

- `bun install` - Install dependencies
- `bun run check` - Run both typecheck and lint (use this to confirm code is error-free)
- `bun test` - Run tests (Bun native test framework, coverage enabled by default)
- `bun run tools` - Start internal tools server (API on :3001, UI on :3000)
- `cd hugo && hugo server` - Preview Hugo site

## Processing Pipeline

**Episode 143+ note:** Starting at episode 143, episode identity and audio come from RSS rather than YouTube, because YouTube uploads no longer map 1:1 to podcast episodes. Treat YouTube as legacy for episodes through 142, and touch it only when asked.

**Which RSS feed:** next-episode processing uses the Patreon subscriber feed and its enclosure audio only, never the public feed. The feed URL is private: it is read from `PATREON_RSS_URL` in the local `.env` and is never committed. Leave `PUBLIC_RSS_URL` and `CANONICAL_RSS_URL` unset, because `src/config/youtube.ts` prefers them. Patreon bonus items (After Party, Pre-Game and the like) are never numbered episodes: the patterns live in `NON_CANONICAL_PATREON_PATTERNS` in `src/rss/is-after-party-item.ts`, and a new bonus naming convention is a new pattern in that array. Episode numbers come from the order of main episodes in the feed, not from `itunes:episode` or a title.

**Primary command:**

```bash
bun run src/scripts/process-youtube.ts <youtube-url-or-id> [options]
```

**Options:**

- `--force` - Reprocess even if already processed
- `--start-from=correct` - Resume from correction stage (saves transcription API costs)

**Pipeline stages:** Extract metadata → Download audio → Transcribe (AssemblyAI) → Identify speakers → Save raw transcript → Correct (deterministic + Gemini) → Save final transcript → Extract tags → Detect segments → Update tracking → Generate Hugo page

**Output files:**

- `data/transcripts/YYYY-MM-DD-episode-title-raw.txt` - Raw with speaker names (committed for raw-vs-final comparisons)
- `data/transcripts/YYYY-MM-DD-episode-title.txt` - Final corrected (committed)

**Other pipeline scripts:**

- `bun run src/scripts/check-new-episodes.ts` - Check for new episodes (GitHub Actions)
- `bun run src/scripts/reprocess-tags.ts` - Reprocess tags after vocabulary changes
- `bun run src/scripts/generate-hugo-episodes.ts --all|--newest|--episode N` - Generate Hugo pages

## Architecture

Pipeline orchestrated by `src/pipeline/youtube-processor.ts`:

1. **Transcription** (`src/pipeline/transcribe.ts`) - AssemblyAI with speaker labels
2. **Speaker ID** (`src/pipeline/identify-speakers.ts`) - Gemini maps speakers to real names
3. **Correction** (`src/pipeline/correct.ts`) - Deterministic find/replace from `src/config/corrections.ts`, then Gemini for remainder. Chunked, parallel processing.
4. **Tag Extraction** (`src/pipeline/extract-tags*.ts`) - Three-tier: deterministic regex → LLM discovery → learning loop. Vocabulary in `src/config/tag-vocabulary.ts`.
5. **Segment Detection** (`src/pipeline/detect-segments.ts`) - Audio jingle matching via librosa/Python
6. **Storage** (`src/storage/`) - Transcripts to `data/transcripts/`, tracking in `data/processed-videos.json`

**Key patterns:**

- Config centralized in `src/config/` (chunking, models, corrections, tag vocabulary)
- Prompts in `src/prompts/`
- AI client in `src/ai.ts` using `@google/genai` SDK
- Structured output via Zod schemas + `zod-to-json-schema`

## Code Conventions

- **Runtime**: Bun is primary. **Always prefer Bun APIs** over Node.js:
  - `Bun.file()`, `Bun.write()` not `fs.readFileSync()`, `fs.writeFileSync()`
  - `Bun.spawn()` not `child_process`
  - `node:path` is fine (no Bun equivalent)
- **TypeScript**: Strict mode, ESNext target, bundler resolution
- **Linting**: ESLint + TypeScript ESLint + Unicorn plugin
- **Google AI SDK**: `@google/genai` for all Gemini calls
- Use `bunx` to run local dependency scripts. Run repo scripts with `bun run src/scripts/...`, never `bunx tsx`: the code uses Bun globals and fails under tsx.
- **Browser support:** Chrome only. Firefox and Safari need a working fallback, not parity: feature-detect newer CSS and JS (`@supports`, `CSS.supports`), and let the page work without them.

## Working agreements

**Where work happens**

- Work in a worktree (`.claude/worktrees/<name>`), created before the first edit. Never edit the main checkout on `trunk`, and leave its `git status` clean: prototypes and research live on their own branch.
- Finished work lands straight on `trunk` and is pushed. There is no PR by default.
- Trunk never carries a failing check, and an old failure is fixed, not worked around. The pre-push hook runs `bun run check:all` before a push to trunk, and the Checks workflow runs it again on trunk and on every PR. Never push with `--no-verify`. Merge a PR only once Checks passes. The hooks install with `bun install`.
- The Checks workflow pins its Bun version, because `bun fmt` ships inside Bun. When local Bun changes, change the pin and run `bun run format` in the same commit.
- After the push, check the deploy with `gh run list --limit 1` before calling anything live.
- Check a deployed page at `https://dod-db-a9c10.web.app/<path>`, not the production domain, which counts scripted visits in its analytics. Links written for people still use the production URL.
- Last, stop any worktree preview server and return the session to the main checkout on `trunk`.
- Extra work you notice: if it is tiny and in files you are already changing, fix it now. Otherwise search the open issues first and add to a match; file a new issue, linked from its parent, only if the work is worth doing. Never hand it off as a name or a brief in a comment.

**Reports**

- A report of landed work ends with `Committed and pushed: <sha> on trunk, deploy <status>.`
- A finished job opens by saying it is done and needs nothing from the owner. Name an item only when the owner must act on it, as "You need to: ...". Detail belongs in commits and files.

**Preview and browser**

- Hugo preview is `localhost:1313`, served from the main checkout. Check the port first: reuse a running server, and start one yourself (background, from `hugo/`, `--bind 0.0.0.0`) when none is running. A worktree previews from its own `hugo server` on another port.
- Use Claude in Chrome for every browser check.

**Data and copy**

- `data/processed-videos.json` is the source of every episode's front matter. Change it (or the config in `src/config/` and `src/hugo/shared.ts`) and regenerate with `bun run src/scripts/generate-hugo-episodes.ts`; never hand-edit `hugo/content/episodes/*/index.md`. A label fix, including an added `&shy;`, goes in the JSON. Hand-authored pages (guest `_index.md`, topic pages) are edited directly.
- No Amazon link carries an affiliate `tag=` parameter. Use `https://www.amazon.com/dp/<ASIN>` or the publisher's page.
- A skill's save script takes its JSON on stdin. Do not write a temporary input file.

**CI Hugo version**

CI's Hugo is `ARG HUGO_VERSION` in the `Dockerfile`, baked into the image the deploy workflow runs in. It must equal the local Hugo, or a build passes locally and fails on deploy. When it changes, push the Dockerfile alone, wait for `docker-image.yml` to pass, then push the `hugo/**` changes.

## Environment Variables

- `ASSEMBLYAI_API_KEY` - Audio transcription
- `GEMINI_API_KEY` - Gemini models
- `PATREON_RSS_URL` - Private subscriber feed for next-episode processing (local `.env` only)
- `FIREBASE_PROJECT_ID` - (Optional) Experimental Firestore features

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `markgoho/dod-db`. See `docs/agents/issue-tracker.md`.

### Triage labels

Triage uses default five-role label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Domain docs use a single-context layout. See `docs/agents/domain.md`.
