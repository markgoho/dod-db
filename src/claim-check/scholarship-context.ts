/**
 * The site's Scholarship Pages as evidence for Claim Check: each statement's
 * question and short answer, found by word overlap with a claim.
 *
 * These are the most carefully sourced material in the repo (every statement
 * rests on cited scholarship), so the checker sees them before it searches the web.
 */

import { Glob } from "bun";
import path from "node:path";
import { tokenize } from "./locate-quote.js";

export interface ScholarshipStatement {
  id: string;
  page: string;
  pageTitle: string;
  question: string;
  short: string;
  url: string;
  tokens: Set<string>;
}

const STOPWORDS = new Set(
  "the a an and or of to in on for is was were are be by that this it as at with from his her their its not but which who what when why how did does do has have had there they them he she we you i about into than then so if no yes most some all also".split(
    " ",
  ),
);

function keyTokens(text: string): string[] {
  return tokenize(text).filter(t => t.length > 2 && !STOPWORDS.has(t));
}

interface Frontmatter {
  title?: string;
  watch?: string[];
  statements?: { id: string; question: string; short: string }[];
}

export async function loadScholarship(
  dir = "hugo/content/scholarship",
): Promise<ScholarshipStatement[]> {
  const out: ScholarshipStatement[] = [];
  for await (const file of new Glob("*.md").scan(dir)) {
    if (file.startsWith("_")) continue;
    const text = await Bun.file(path.join(dir, file)).text();
    const match = /^---\n([\s\S]*?)\n---/.exec(text);
    if (!match?.[1]) continue;
    const front = Bun.YAML.parse(match[1]) as Frontmatter | null;
    const page = file.replace(/\.md$/, "");
    const watch = (front?.watch ?? []).join(" ");
    for (const statement of front?.statements ?? []) {
      out.push({
        id: `${page}#${statement.id}`,
        page,
        pageTitle: front?.title ?? page,
        question: statement.question,
        short: statement.short,
        url: `https://metadataoverdogma.fyi/scholarship/${page}/#${statement.id}`,
        tokens: new Set(
          keyTokens(
            `${front?.title} ${watch} ${statement.question} ${statement.short}`,
          ),
        ),
      });
    }
  }
  return out;
}

/** The statements sharing the most key words with `text`, best first. */
export function findRelevant(
  text: string,
  statements: ScholarshipStatement[],
  limit = 4,
  minShared = 2,
): ScholarshipStatement[] {
  const wanted = new Set(keyTokens(text));
  return statements
    .map(statement => ({
      statement,
      shared: [...wanted].filter(t => statement.tokens.has(t)).length,
    }))
    .filter(({ shared }) => shared >= minShared)
    .toSorted((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map(({ statement }) => statement);
}
