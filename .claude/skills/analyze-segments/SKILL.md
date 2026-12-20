---
name: analyze-segments
description: Analyze verified podcast segments for a specific episode and generate instance-level topic labels plus short summaries. Use when the user asks to analyze segments for an episode, enrich segment cards, or run /analyze-segments <episode-number>.
---

# Analyze Segments

Use this skill to generate instance-specific segment descriptions for a processed episode.

## Goal

Given an episode number, analyze each verified non-structural segment and generate:

- `topicLabel` — a 1-2 word label for what that specific segment instance is about
- `summary` — a short 5-10 word summary of the segment's discussion

If — and only if — the episode has **no named non-structural segments at all**, generate:

- `episodeTopic` — a short human-friendly topic label for the episode's main discussion subject

**Hard rule: never save an `episodeTopic` for an episode that has any named non-structural segments**, even if those segments are already labeled and gather returns `episode-topic` mode by default. Named segments always take precedence — episode topics are a fallback only for segmentless episodes (typically guest/interview shows).

Before saving an episode topic, always re-run gather with `--force` to confirm there are no named non-structural segments. If `--force` surfaces any, the correct action is either to improve those segment labels or to do nothing — never to add an episode topic.

## Workflow

1. Gather deterministic context. **Always pass `--force`** so existing labels are surfaced and re-analyzed — every invocation of this skill is a request for a fresh take, including on segments and episode topics that already have labels:
   ```bash
   bun run src/scripts/gather-segment-context.ts <episode-number> --force
   ```
2. If gather returns `unverified-segments`, resolve those segments first (see "Unverified segments" below), then re-run gather with `--force`.
3. Reason directly in the agent from the JSON output. Treat any pre-existing labels you happen to see as prior art only — do not anchor to them. Independently pick the best label from the transcript context and only keep the prior label if it is genuinely the best choice.
4. Save results with stdin using a quoted heredoc:
   ```bash
   bun run src/scripts/save-segment-results.ts <<'EOF'
   {
     "mode": "episode-topic",
     "episodeNumber": 6,
     "videoId": "...",
     "episodeTopic": "Divine Council"
   }
   EOF
   ```
   Prefer stdin via a quoted heredoc. Avoid inline `printf` JSON because quotes and apostrophes inside the payload can break shell parsing. Do not create temporary JSON files unless stdin is genuinely unavailable.
5. Check the stable review summary printed by the save script and make sure it matches the intended outcome before reporting completion. Do not assume the save did the right thing without verifying the output.

## Gather output

The gather script returns one of these modes:

- `segments` — includes a `segments` array with gathered transcript context
- `episode-topic` — includes `guestNames` and `transcriptPath`
- `no-op` — nothing needs updating
- `unverified-segments` — some segments are still `auto`; includes `transcriptPath` and the unverified `segments` (`type`, `startTimestamp`, `endTimestamp`, `detectionMethod`)

## Unverified segments

New episodes usually arrive with every segment still `auto`. Normally the user verifies them in the tool server (`bun run tools`) before running this skill. When gather returns `unverified-segments`, verify them yourself only when the transcript makes each one unambiguous:

- Read the transcript near each `startTimestamp`. The hosts usually preview the segments in the intro and announce each one when it starts, for example "let's just dive in here with Taking Issue" or "move on to our... What's that?"
- Treat the `intro` and `outro` as structural. Verify them when their boundaries look right.
- A generic `segment` type from audio detection needs its real type (for example `what-is-that`). Use the announced name.
- Check types the pipeline already assigned too. Pattern detection can match a segment name the hosts say in the intro preview instead of the announcement at the segment start. Correct the type when the announcement near `startTimestamp` names a different segment.
- Verify with stdin:
  ```bash
  bun run src/scripts/verify-segments.ts <<'EOF'
  {
    "episodeNumber": 180,
    "segments": [
      { "startTimestamp": "[00:00:00.000]", "type": "intro" },
      { "startTimestamp": "[00:03:49.420]", "type": "taking-issue" },
      { "startTimestamp": "[00:26:57.098]", "type": "what-is-that" }
    ]
  }
  EOF
  ```
- In the final report, list each verified segment and the transcript line that confirms it.

When the transcript clearly announces a segment that detection missed (for example one generic audio segment that spans two named segments), add or split it yourself before any commit. An episode is never published with `auto` segments.

- `verify-segments.ts` only retypes. To change boundaries, call the tool server's save path: `updateVideoSegments(videoId, segments)` then `generateHugoEpisode`, with each boundary at the jingle or the announcement line. Do not hand-edit `data/processed-videos.json`.
- When the hosts name a segment that has no type in `src/config/segment-patterns.ts`, add the type with the add-segment skill, even if it may be a one-off. Do not fold it into Get Topical or a similar type.

Stop and ask the user to verify in the tool server only when the transcript is truly ambiguous:

- A segment's type is unclear, or no announcement in the transcript supports it.
- A segment boundary looks wrong and the transcript does not show where it belongs.
- Detection found a segment that the transcript does not support.

Do not save labels or an episode topic while any segment is still `auto`.

For `segments`, each item includes:

- `segmentType`
- `startTimestamp`
- `segmentLabel`
- `segmentDescription`
- `contextText`
- `scriptureCandidates`
- `primaryScriptureCandidate`
- `forwardScriptureCandidate`
- `fallbackScriptureCandidate`

## Segment reasoning rules

General rules:

- Be specific to this segment instance, not the generic segment type.
- Prefer concrete concepts or terms stated in the transcript. A technical term the hosts neither say nor introduce is the wrong label, however accurate: `Anarthrous Theos` was rejected for a segment that never used the phrase.
- Name the subject, not the metaphor, analogy or hook that introduces it. Read the whole segment and pick what it is about: `Women as Property`, not `Garden Metaphor`; `Textual Transmission`, not `Telephone Game`.
- Drop generic framing words like `Biblical` when the underlying concept stands on its own.
- Do not use quotation marks.
- Do not repeat the generic segment label unless that is genuinely the topic.
- Keep `topicLabel` to 1-2 words maximum. Short connector words such as `of` do not count: `Star of Remphan`, `Letter of Jeremiah`.
- Put `&shy;` at a natural syllable or morpheme boundary in every displayed word longer than 12 letters, before saving. Do not rely on CSS word-breaking.
- Keep `summary` to 5-10 words maximum.
- Return `confidence` from 0 to 100.
- Include brief `reasoning`.

Segment-specific rules:

- `chapter-and-verse`
  - The label is always a scripture reference: Book, Book Chapter, Book Chapter:Verse or Book Chapter:Verse-Range. Never a motif such as `Bears`.
  - Write the book name in full, with or without a chapter and verse: `Romans 1:26`, `Hosea 1:2`, `Judges 6`, `Psalms 82`, `Jude`. Two exceptions: `Deut` and `1 Thess` / `2 Thess`. The scripture candidates arrive abbreviated (`Rom 1:26`); expand them in `topicLabel`.
  - Prefer the single most central scripture reference when one is clearly central.
  - Treat `primaryScriptureCandidate` as definitive when present unless the transcript clearly introduces a different main passage.
  - Next prefer references explicitly introduced as the verse or passage under discussion.
  - Deprioritize examples, comparisons, and side mentions.
  - Treat deuterocanonical and other supported non-Protestant books the same as canonical books when a clear reference is present.
  - If the topic label is a scripture reference, preserve the chapter when that is the clearest focal passage, even for books outside the usual canon.
  - If the topic label is a scripture reference, the summary should describe the interpretive issue or claim about that passage.
- `what-does-that-mean`
  - Prefer the key term or concept being defined.
  - The summary should explain what the term means or why it matters.
- `conspiracy-watch`
  - Prefer a compact recognizable shorthand for the claim, symbol, or entity being debunked.
  - Avoid vague labels and generic framing like `Conspiracy`.
- `archaeology-of-israel`
  - Prefer the most specific site, inscription, artifact, or excavation.
  - Avoid generic labels like `Archaeology` or `Israel`.
- `watch-your-language`
  - Prefer the word, phrase, or language issue under discussion.
- `what-is-that`
  - Prefer the object, artifact, or item being explained.
- `whos-that` / `who-dat`
  - Prefer the person or figure's full name. Never abbreviate a person's name.
- `taking-issue`
  - Do not abbreviate. A book name is written in full: `Revelation`, not `Rev`.
- default
  - Prefer the most concrete focal concept, term, text, figure, or artifact named in the transcript.

## Episode-topic mode

Episode-topic mode is a fallback only for episodes with **no named non-structural segments** (typically guest interviews). If the episode has any named non-structural segments — even fully labeled ones — do not save an `episodeTopic`.

Because step 1 always runs gather with `--force`, the mode it returns is authoritative:

- If gather returns `segments`, the episode has named segments. Do not save an episode topic. Either improve a segment's label or do nothing.
- If gather returns `episode-topic`, the episode is genuinely segmentless and you may proceed.

When proceeding, read the transcript from `transcriptPath` and produce one short topic label for the central discussion.

Rules:

- Return a concise human-friendly label, usually 1-3 words.
- Prefer the full named concept when the transcript makes it clear.
- Prefer `Star of Bethlehem` over `Star`.
- Prefer `Divine Council` over `Council`.
- Prefer `Ancient Astronomy` over `Astronomy` when that is the real topic.
- Prefer a broad topic area or named concept, not a sentence.
- Do not return the guest's name.
- Do not return a segment title like `Guest Topic`.
- Pick the dominant topic, not a minor tangent.
- Avoid vague single-word labels when a clearer multi-word concept is evident.
- Never append `in the Bible` or `and the Bible`.
- Avoid leading generic framing like `Biblical` when the clearer topic is the underlying concept itself, such as `Marriage` instead of `Biblical Marriage`.
- Only save an `episodeTopic` when it adds real value beyond the episode title.
- If the best label would just restate or lightly normalize the episode title without improving searchability, canonical wording, or clarity, treat it as a no-op instead of saving it.
- Save an `episodeTopic` when it meaningfully improves on the title by being shorter, more canonical, less rhetorical, or more discoverable.
- If an `episodeTopic` or `topicLabel` is a long single word that may overflow in the UI, insert `&shy;` at a natural syllable or morpheme boundary before saving it.
- Prefer readable breaks like `Decon&shy;struction`, not arbitrary splits like `Decons&shy;truction`.

## Save input shape

For `segments` mode, send JSON like:

```json
{
  "mode": "segments",
  "episodeNumber": 6,
  "videoId": "...",
  "segmentResults": [
    {
      "startTimestamp": "00:05:23",
      "segmentType": "chapter-and-verse",
      "topicLabel": "Romans 1:26",
      "summary": "Paul's rhetoric on same-sex relations in Romans",
      "confidence": 90,
      "reasoning": "The hosts center the discussion on Romans 1:26.",
      "primaryScriptureCandidate": "Rom 1:26",
      "forwardScriptureCandidate": "Rom 1:26",
      "fallbackScriptureCandidate": "Rom 1:26"
    }
  ]
}
```

For `episode-topic` mode, send JSON like:

```json
{
  "mode": "episode-topic",
  "episodeNumber": 6,
  "videoId": "...",
  "episodeTopic": "Divine Council",
  "episodeTopicConfidence": 0.9
}
```

## Expected output

Every successful save prints a stable review summary for manual inspection. Treat guest-episode no-op outcomes as normal unless other evidence suggests recurring segments were missed: note them in one line and do not raise them as a decision.

## Batches

When reviewing several episodes, work through them in batches of about 3 to 5 without asking between episodes. Give a short checkpoint per batch. Stop only for bad output, a rule that needs changing, missing metadata or a pipeline failure.
