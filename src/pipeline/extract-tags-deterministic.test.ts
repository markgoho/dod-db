import { describe, expect, test } from "bun:test";
import { tagVocabulary } from "../config/tag-vocabulary.js";
import { extractTagsDeterministic } from "./extract-tags-deterministic.js";

async function countMagdalene(transcript: string): Promise<number> {
  const tags = await extractTagsDeterministic(transcript);
  return tags.find(tag => tag.tag === "Mary Magdalene")?.mentions ?? 0;
}

describe("Mary Magdalene tag", () => {
  test.each([
    "Gabriel visits Mary, and Mary and Joseph go to Bethlehem.",
    "The Virgin Mary is the mother of Jesus.",
    "Mary of Bethany anoints his feet.",
    "Mary Todd was an avid spiritualist.",
    "I swung by Magdalen College in Oxford.",
  ])("does not tag %p", async transcript => {
    expect(await countMagdalene(transcript)).toBe(0);
  });

  test("tags the full name, the epithet alone and Luke's wording", async () => {
    expect(
      await countMagdalene(
        "Mary Magdalene came first. The blessing of the Magdalene. Mary called Magdalene, from whom seven demons had gone out.",
      ),
    ).toBe(3);
  });
});

describe("Mary, mother of Jesus tag", () => {
  test("never counts a bare Mary without LLM verification", async () => {
    const tag = tagVocabulary.find(
      entry => entry.canonical === "Mary, mother of Jesus",
    );
    expect(tag?.llmVerify).toBe(true);
    expect(tag?.variations).toContain("Mary");

    const tags = await extractTagsDeterministic("Mary greets Elizabeth.");
    expect(tags.map(entry => entry.tag)).not.toContain("Mary, mother of Jesus");
  });
});
