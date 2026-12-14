/**
 * Give every flagged claim an on-screen note: one or two sentences for the
 * lower third. Checks made before notes existed lack one; this condenses
 * their existing explanation, in batches, without checking again.
 */

import { z } from "zod";
import { generateStructured, mapLimit } from "./gemini.js";
import type { Claim } from "./schemas.js";

const BATCH = 15;
const MAX_CHARS = 170;

const NotesSchema = z.object({
  notes: z.array(z.object({ id: z.string(), note: z.string() })),
});

export async function writeMissingNotes(claims: Claim[]): Promise<Claim[]> {
  const todo = claims.filter(c => c.flagged && c.check && !c.check.note);
  if (todo.length === 0) return claims;
  console.log(`  Writing on-screen notes for ${todo.length} claim(s)...`);
  const batches: Claim[][] = [];
  for (let i = 0; i < todo.length; i += BATCH) {
    batches.push(todo.slice(i, i + BATCH));
  }
  const written = new Map<string, string>();
  await mapLimit(batches, 3, async (batch, index) => {
    const list = batch
      .map(
        c =>
          `- id: ${c.id}\n  quote: "${c.quote}"\n  verdict: ${c.check!.verdict}${c.check!.fallacies.length ? `; fallacy: ${c.check!.fallacies.map(f => f.name).join(", ")}` : ""}\n  finding: ${c.check!.explanation}${c.check!.fallacies[0] ? ` ${c.check!.fallacies[0].explanation}` : ""}`,
      )
      .join("\n");
    const result = await generateStructured(
      `Notes ${index + 1}`,
      NotesSchema,
      `Each item below is a fact-check of a claim from a video. Write the on-screen note for each: shown as a lower third while the speaker talks, like a community note.

Rules: one or two plain sentences, at most 160 characters. State what the evidence shows (or what is wrong with the reasoning), neutrally and specifically. Do not say "the speaker", "he claims" or "this is false"; just give the corrected fact. Keep the key number, date or name.
Example: "Radiocarbon dating by three labs places the Shroud's linen between 1260 and 1390 CE."

${list}`,
    );
    for (const { id, note } of result.notes) written.set(id, note.trim());
  });
  let long = 0;
  const out = claims.map(c => {
    const note = written.get(c.id);
    if (!note || !c.check) return c;
    if (note.length > MAX_CHARS) long++;
    return { ...c, check: { ...c.check, note } };
  });
  if (long > 0)
    console.warn(`  ⚠️ ${long} note(s) over ${MAX_CHARS} characters`);
  return out;
}
