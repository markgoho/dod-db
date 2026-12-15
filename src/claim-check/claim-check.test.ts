import { describe, expect, test } from "bun:test";
import { sampleClaims } from "./__fixtures__/sample.js";
import { credibleSources, isCredible } from "./credible-sources.js";
import { isDuplicate } from "./extract-claims.js";
import { chunkTurns, clock } from "./format-transcript.js";
import { extractJson } from "./gemini.js";
import { excerpt } from "./hugo-page.js";
import {
  firstCheckFlags as isFlagged,
  flagState,
  verificationAgrees,
} from "./is-flagged.js";
import { locateQuote } from "./locate-quote.js";
import {
  claimsToRender,
  readingSeconds,
  segmentFilter,
  segmentPlan,
} from "./render-video.js";
import type { Utterance } from "./schemas.js";
import { findRelevant, loadScholarship } from "./scholarship-context.js";
import { cueTime, timeWords } from "./shorts.js";
import { anchorWindowTimes, parseClock } from "./transcribe.js";

function timed(speaker: string, start: number, text: string): Utterance {
  const words = text.split(" ").map((w, i) => ({
    text: w,
    start: start + i * 300,
    end: start + i * 300 + 250,
  }));
  return { speaker, start, end: start + words.length * 300, text, words };
}

const utterances: Utterance[] = [
  timed("A", 0, "So tell us why you trust the Gospels."),
  timed(
    "B",
    3000,
    "Well, you know, virtually all scholars agree, uh, the Gospels were written by eyewitnesses. And that matters.",
  ),
  timed("A", 9000, "Interesting. What about Daniel?"),
  {
    speaker: "B",
    start: 12_000,
    end: 20_000,
    text: "Daniel was written in the sixth century BC by Daniel himself.",
    words: [],
  },
];

describe("locateQuote", () => {
  test("finds a verbatim quote at word precision", () => {
    const at = locateQuote("And that matters.", utterances, ["B"], 1);
    expect(at?.timing).toBe("word");
    expect(at?.start).toBe(3000 + 14 * 300);
  });

  test("tolerates dropped fillers and small edits", () => {
    const at = locateQuote(
      "Virtually all scholars agree the Gospels were written by eyewitnesses.",
      utterances,
      ["B"],
      1,
    );
    expect(at).toBeDefined();
    expect(at!.start).toBe(3000 + 3 * 300);
    expect(at!.score).toBeGreaterThan(0.9);
  });

  test("interpolates within a turn that has no word times", () => {
    const at = locateQuote(
      "written in the sixth century BC",
      utterances,
      ["B"],
      3,
    );
    expect(at?.timing).toBe("turn");
    expect(at!.start).toBeGreaterThan(12_000);
    expect(at!.end).toBeLessThanOrEqual(20_000);
  });

  test("ignores other speakers and unrelated text", () => {
    expect(
      locateQuote("tell us why you trust the Gospels", utterances, ["B"], 0),
    ).toBeUndefined();
    expect(
      locateQuote("the moon is made of cheese entirely", utterances, ["B"], 1),
    ).toBeUndefined();
  });
});

describe("Gemini transcript times", () => {
  test("parseClock", () => {
    expect(parseClock("1:02:03")).toBe(3723);
    expect(parseClock("4:05")).toBe(245);
    expect(parseClock("x")).toBeNaN();
  });

  test("anchorWindowTimes shifts clip-relative times", () => {
    expect(anchorWindowTimes([5, 100, 400], 600, 1200)).toEqual([
      605, 700, 1000,
    ]);
    expect(anchorWindowTimes([610, 700], 600, 1200)).toEqual([610, 700]);
    expect(anchorWindowTimes([5, 10], 0, 600)).toEqual([5, 10]);
  });
});

test("extractJson reads fenced and bare JSON", () => {
  expect(extractJson('Here:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  expect(extractJson('text {"b": {"c": 2}} more')).toEqual({ b: { c: 2 } });
  expect(() => extractJson("no json")).toThrow();
});

test("chunkTurns keeps whole turns under the word budget", () => {
  const chunks = chunkTurns(utterances, 20);
  expect(chunks[0]).toEqual({ from: 0, to: 1 });
  expect(chunks.at(-1)!.to).toBe(utterances.length);
});

test("clock", () => {
  expect(clock(65_000)).toBe("1:05");
  expect(clock(3_725_000)).toBe("1:02:05");
});

describe("isFlagged", () => {
  const [consensus, fallacy, supported] = sampleClaims.claims;
  test("shows strong verdicts and clear fallacies only", () => {
    expect(isFlagged(consensus!.check)).toBe(true);
    expect(isFlagged(fallacy!.check)).toBe(true);
    expect(isFlagged(supported!.check)).toBe(false);
    expect(isFlagged(undefined)).toBe(false);
  });
  test("holds back low-confidence calls", () => {
    expect(isFlagged({ ...consensus!.check!, confidence: 0.5 })).toBe(false);
    expect(isFlagged({ ...fallacy!.check!, confidence: 0.7 })).toBe(false);
  });
});

test("isDuplicate compares time overlap", () => {
  const [a, b] = sampleClaims.claims;
  expect(isDuplicate(a!, { ...a!, start: a!.start + 500 })).toBe(true);
  expect(isDuplicate(a!, b!)).toBe(false);
});

describe("render plan", () => {
  test("only approved claims with a working credible source unless drafting", () => {
    expect(claimsToRender(sampleClaims, false)).toEqual([]);
    const vetted = {
      ...sampleClaims,
      claims: sampleClaims.claims.map(c =>
        c.check
          ? {
              ...c,
              check: {
                ...c.check,
                published: [source("https://en.wikipedia.org/wiki/Trilemma")],
              },
            }
          : c,
      ),
    };
    expect(claimsToRender(vetted, false).map(c => c.id)).toEqual(["c002"]);
    expect(claimsToRender(sampleClaims, true).map(c => c.id)).toEqual([
      "c001",
      "c002",
    ]);
  });

  test("a segment holds its last frame only when the note needs more time", () => {
    const [a] = sampleClaims.claims;
    const plan = segmentPlan(a!);
    expect(plan.from).toBe(2);
    expect(plan.noteFrom).toBe(2);
    expect(plan.hold).toBe(0); // 5.8 s clip covers 2 s lead + reading time
    const short = segmentPlan({ ...a!, end: a!.start + 1000 });
    expect(short.hold).toBeGreaterThan(0);
    expect(short.length).toBeCloseTo(short.noteFrom + readingSeconds(a!), 5);
  });

  test("segmentFilter shows the note from the quote on", () => {
    expect(segmentFilter(2, 1.5, 6)).toContain("enable='gte(t,2.00)'");
    expect(segmentFilter(2, 1.5, 6)).toContain("stop_duration=1.50");
  });

  test("readingSeconds stays between 4.5 and 9", () => {
    for (const claim of sampleClaims.claims) {
      const s = readingSeconds(claim);
      expect(s).toBeGreaterThanOrEqual(4.5);
      expect(s).toBeLessThanOrEqual(9);
    }
  });
});

test("Scholarship statements load and match", async () => {
  const statements = await loadScholarship();
  expect(statements.length).toBeGreaterThan(10);
  const hits = findRelevant(
    "The book of Daniel was written in the sixth century by the prophet Daniel",
    statements,
  );
  expect(hits[0]?.page).toBe("daniel-date");
});

describe("second check", () => {
  const [consensus, fallacy] = sampleClaims.claims;
  test("agreement on any problem verdict keeps the card", () => {
    const claim = {
      ...consensus!,
      verification: { ...consensus!.check!, verdict: "false" as const },
    };
    expect(flagState(claim)).toEqual({ flagged: true, contested: undefined });
  });
  test("a clean second verdict contests the card", () => {
    const claim = {
      ...consensus!,
      verification: { ...consensus!.check!, verdict: "supported" as const },
    };
    expect(flagState(claim)).toEqual({ flagged: false, contested: true });
  });
  test("a fallacy card needs any fallacy from the second check", () => {
    const named = {
      ...fallacy!,
      verification: {
        ...fallacy!.check!,
        fallacies: [{ name: "Bifurcation", explanation: "x" }],
      },
    };
    const none = {
      ...fallacy!,
      verification: { ...fallacy!.check!, fallacies: [] },
    };
    expect(verificationAgrees(fallacy!.check!, named.verification)).toBe(true);
    expect(flagState(none).contested).toBe(true);
  });
  test("unverified claims follow the first check", () => {
    expect(flagState(consensus!)).toEqual({ flagged: true });
  });
});

const source = (
  url: string,
  origin: "web" | "model" | "scholarship" = "web",
) => ({
  title: url,
  url,
  origin,
});

describe("credible sources", () => {
  test("keeps scholarly, reference, news and university sources", () => {
    for (const url of [
      "https://doi.org/10.1038/337611a0",
      "https://en.wikipedia.org/wiki/Shroud_of_Turin",
      "https://www.theguardian.com/x",
      "https://history.stanford.edu/x",
      "https://www.ox.ac.uk/x",
      "https://metadataoverdogma.fyi/scholarship/x/#s1",
    ]) {
      expect(isCredible(source(url))).toBe(true);
    }
  });
  test("drops advocacy, transcripts and video", () => {
    for (const url of [
      "https://www.reasonablefaith.org/x",
      "https://vridar.org/x",
      "https://podcasts.happyscribe.com/x",
      "https://www.youtube.com/watch?v=x",
      "https://singjupost.com/x",
      "not a url",
    ]) {
      expect(isCredible(source(url))).toBe(false);
    }
  });
  test("dedupes by url", () => {
    const s = source("https://en.wikipedia.org/wiki/X");
    expect(
      credibleSources([s, { ...s }, source("https://youtube.com/x")]),
    ).toHaveLength(1);
  });
});

test("an approved contested claim shows", () => {
  const claim = sampleClaims.claims.find(c => c.flagged && c.check)!;
  const verification = {
    ...claim.check!,
    verdict: "supported" as const,
    fallacies: [],
  };
  const contested = {
    ...claim,
    verification,
    review: { status: "pending" as const },
  };
  expect(flagState(contested)).toEqual({ flagged: false, contested: true });
  expect(
    flagState({ ...contested, review: { status: "approved" as const } }),
  ).toEqual({ flagged: true, contested: true });
});

const w = (text: string, start: number, speaker = "A") => ({
  text,
  start,
  end: start + 400,
  speaker,
});

describe("Claim Check page excerpt", () => {
  const words = [
    w("Earlier.", 0, "B"),
    w("Some", 1000),
    w("context", 1500),
    w("here.", 2000),
    w("The", 3000),
    w("claim", 3500),
    w("is", 4000),
    w("made.", 4500),
    w("After", 5000),
    w("that.", 5500),
  ];
  test("runs from the sentence before the claim to the end of its own", () => {
    const claim = { ...sampleClaims.claims[0]!, start: 3500, end: 4200 };
    expect(excerpt(claim, words, new Map([["A", "Dr Sample"]]))).toEqual([
      {
        speaker: "Dr Sample",
        start: 1,
        text: "Some context here. The claim is made.",
      },
    ]);
  });
});

describe("timeWords", () => {
  test("pins a pause to the punctuation nearest it, and stays inside the speech", () => {
    // "One two three." then a pause, then "Four five six."
    const words = timeWords("One two three. Four five six.", [
      [0, 1.5],
      [2.5, 4],
    ]);
    expect(words.map(word => word.text)).toEqual([
      "One",
      "two",
      "three.",
      "Four",
      "five",
      "six.",
    ]);
    expect(words[2]!.end).toBeCloseTo(1.5);
    expect(words[3]!.start).toBeCloseTo(2.5);
    expect(words.at(-1)!.end).toBeCloseTo(4);
    for (const word of words) expect(word.end).toBeGreaterThan(word.start);
  });

  test("finds a card's cue by its first spoken word", () => {
    const words = timeWords("Caesar enslaved about a million Gauls.", [[1, 4]]);
    expect(cueTime(words, "million")).toBeGreaterThan(cueTime(words, "Caesar"));
  });
});
