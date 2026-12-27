import type { BookDefinition } from "../config/scripture-books.js";
import { escapeRegex } from "./escape-regex.js";

/**
 * Build all possible name patterns for a book (canonical, abbreviations, variants).
 * Handles numbered books specially (e.g., "1 Samuel", "1st Samuel", "I Samuel").
 *
 * Abbreviations match only in their written case, even in a case-insensitive
 * regex: "Is", "Am" and "Re" are otherwise the English words in "is 40 days",
 * "I am 6 for 6" and "we're 12". Full names stay case-insensitive because
 * transcription does not reliably capitalize them ("second kings 18").
 */
export function buildBookNamePatterns(book: BookDefinition): string[] {
  const patterns: string[] = [escapeRegex(book.canonical)];

  for (const abbreviation of book.abbreviations) {
    patterns.push(String.raw`(?-i:${escapeRegex(abbreviation)})\.?`);
  }

  for (const variant of book.variants) {
    patterns.push(escapeRegex(variant));
  }

  return patterns;
}
