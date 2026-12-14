/** A small made-up Claim Check for tests and render previews. */

import type { ClaimsFile, Speakers, VideoMetadata } from "../schemas.js";

export const sampleMetadata: VideoMetadata = {
  videoId: "SAMPLEVIDEO",
  url: "https://www.youtube.com/watch?v=SAMPLEVIDEO",
  title: "Why the Gospels Are Reliable Eyewitness Testimony",
  channel: "Sample Apologetics",
  durationSeconds: 60,
};

export const sampleSpeakers: Speakers = {
  speakers: [
    { label: "A", name: "Host", role: "interviewer" },
    { label: "B", name: "Dr. Sample", role: "apologist" },
  ],
  apologistLabels: ["B"],
};

export const sampleClaims: ClaimsFile = {
  videoId: "SAMPLEVIDEO",
  generatedAt: "2026-12-14T00:00:00.000Z",
  claims: [
    {
      id: "c001",
      speaker: "Dr. Sample",
      quote:
        "Virtually all scholars agree the four Gospels were written by eyewitnesses or their close companions.",
      claim:
        "There is a scholarly consensus that the Gospels were written by eyewitnesses or their companions.",
      kind: "consensus",
      argumentRole: "The Gospels are reliable history",
      start: 4000,
      end: 9000,
      timing: "word",
      flagged: true,
      review: { status: "pending" },
      check: {
        verdict: "contrary-to-consensus",
        fallacies: [],
        headline: "Most scholars think the Gospels are anonymous",
        explanation:
          "Mainstream scholarship holds the Gospels were written anonymously, decades after Jesus, by Greek-speaking authors; the traditional names were attached in the 2nd century.",
        detail: "Detail paragraph.",
        steelman:
          "A minority of scholars, such as Richard Bauckham, argue for eyewitness sources.",
        sources: [
          {
            title: "Bart Ehrman, The New Testament: A Historical Introduction",
            url: "https://global.oup.com/example",
            origin: "web",
          },
        ],
        confidence: 0.85,
      },
    },
    {
      id: "c002",
      speaker: "Dr. Sample",
      quote:
        "Either Jesus was a liar, a lunatic, or he really was Lord. There's no other option.",
      claim: "Jesus was either a liar, a lunatic or Lord.",
      kind: "argument",
      argumentRole: "Jesus is divine",
      start: 30000,
      end: 35000,
      timing: "turn",
      flagged: true,
      review: { status: "approved" },
      check: {
        verdict: "not-checkable",
        fallacies: [
          {
            name: "False dilemma",
            explanation:
              "It leaves out that the sayings may be legendary or later attributions, or that Jesus was sincerely mistaken.",
          },
        ],
        headline: "Three options aren't the only options",
        explanation:
          "The trilemma assumes the Gospels record Jesus' own words about himself. If those sayings developed later, 'legend' is a fourth option the argument ignores.",
        detail: "Detail paragraph.",
        steelman: "",
        sources: [],
        confidence: 0.9,
      },
    },
    {
      id: "c003",
      speaker: "Dr. Sample",
      quote: "Jesus was crucified under Pontius Pilate.",
      claim: "Jesus was crucified under Pontius Pilate.",
      kind: "historical",
      argumentRole: "The resurrection happened",
      start: 45000,
      end: 47000,
      timing: "word",
      flagged: false,
      review: { status: "pending" },
      check: {
        verdict: "supported",
        fallacies: [],
        headline: "Broadly accepted",
        explanation: "Historians broadly accept this.",
        detail: "",
        steelman: "",
        sources: [],
        confidence: 0.95,
      },
    },
  ],
};
