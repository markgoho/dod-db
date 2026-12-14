/** Prompts for Claim Check. */

import type { VideoMetadata } from "./schemas.js";
import type { ScholarshipStatement } from "./scholarship-context.js";

export function speakersPrompt(
  metadata: VideoMetadata,
  transcriptExcerpt: string,
): string {
  return `This is the start of a transcript of a YouTube video that presents Christian apologetics.

Video title: ${metadata.title}
Channel: ${metadata.channel}
${metadata.description ? `Description: ${metadata.description.slice(0, 1200)}\n` : ""}
Identify each speaker label: the person's real name where the transcript, title or description makes it clear (otherwise a role such as "Interviewer"), and their role.
Then list the label(s) of the speaker(s) presenting the Christian apologetic case. Those are the people whose claims will be fact-checked. If two speakers both argue for it (e.g. two apologists in conversation), list both. Do not list a host who only asks questions.

Transcript:
${transcriptExcerpt}`;
}

export function extractClaimsPrompt(
  metadata: VideoMetadata,
  apologists: string[],
  transcriptChunk: string,
): string {
  return `You are preparing a fact-check of a Christian apologetics video, "${metadata.title}" (${metadata.channel}).
The apologist speaker label(s): ${apologists.join(", ")}. Each transcript turn starts with [#n].

From the apologist's turns ONLY, list the claims a careful fact-checker would want to examine:
- Factual claims about history, archaeology, manuscripts, the text or authorship of scripture, science, statistics, or what scholars believe ("most scholars agree…").
- Key steps in an argument: premises and inferences the conclusion depends on, so that their logic can be examined.

Leave out: personal testimony and feelings, statements of faith offered as faith ("I believe Jesus is Lord"), plain quotations of scripture with no claim about them, small talk, and claims that merely repeat an earlier one.
Prefer fewer, substantive claims over many trivial ones. A typical 10 minutes of argument yields 3 to 10 claims.

For each claim:
- quote: copy the apologist's words EXACTLY as they appear in the transcript, one or two sentences, enough to show the claim. Do not paraphrase, fix grammar or drop words.
- claim: the claim restated plainly and fairly, as its maker would accept it.
- kind: historical | textual | scientific | statistical | consensus (a claim about what experts think) | argument (a reasoning step) | other.
- argumentRole: the larger conclusion it supports.
- utteranceIndex: the n of the [#n] turn the quote starts in.

Transcript:
${transcriptChunk}`;
}

function scholarshipBlock(statements: ScholarshipStatement[]): string {
  if (statements.length === 0) return "(none matched this claim)";
  return statements
    .map(
      s =>
        `- id: ${s.id}\n  page: ${s.pageTitle}\n  question: ${s.question}\n  answer: ${s.short}`,
    )
    .join("\n");
}

export function checkClaimPrompt(input: {
  metadata: VideoMetadata;
  speaker: string;
  quote: string;
  claim: string;
  kind: string;
  argumentRole: string;
  context: string;
  scholarship: ScholarshipStatement[];
}): string {
  return `You are a scrupulously fair fact-checker reviewing one claim from a Christian apologetics video, "${input.metadata.title}" (${input.metadata.channel}). Your work will be shown on screen next to the speaker, under their name, so an unfair or wrong call does real harm. When in doubt, do not flag.

Speaker: ${input.speaker}
Quote: "${input.quote}"
Claim (restated): ${input.claim}
Kind: ${input.kind}
Used to support: ${input.argumentRole}

Surrounding transcript, for context:
${input.context}

Statements from our own Scholarship Pages that may bear on it. Each rests on cited academic sources; prefer them where they apply, and cite them by id:
${scholarshipBlock(input.scholarship)}

Use Google Search to check the claim against reliable sources: peer-reviewed scholarship, academic reference works, university presses, recognised scientific bodies. Apologetics ministries and polemical sites on either side are not evidence of consensus.

Choose ONE verdict:
- "false": clearly contradicted by the evidence (a wrong date, a misquote, a non-existent source, a misstated fact).
- "contrary-to-consensus": the relevant mainstream academic field (critical biblical scholarship, history, archaeology, science) broadly disagrees. Use only when you can name a source saying so. A view held mainly in confessional or apologetic scholarship is not the consensus.
- "misleading": literally defensible but presented so as to leave a false impression (cherry-picked, missing crucial context, overstated certainty).
- "disputed": experts genuinely disagree, or it is a philosophical premise reasonable people contest. Not a criticism.
- "supported": broadly correct.
- "not-checkable": a value judgement, theology or faith claim, or too vague to check.

Logical fallacies: list one ONLY when the reasoning in the quote and its context clearly commits it, judged charitably (interpret the argument in its strongest reasonable form first). Citing a relevant expert is not an appeal to authority; drawing an analogy is not a fallacy by itself; a summary is not a strawman unless it misrepresents. Most claims commit no fallacy; return an empty list then.

Write for a general YouTube audience, plainly and without sneering:
- headline: at most 70 characters, e.g. "Most scholars date Daniel to the 160s BCE".
- explanation: at most 280 characters, the correction or the problem with the reasoning, with the key fact.
- note: the on-screen note, shown over the video as the speaker talks: one or two plain sentences, at most 160 characters, stating what the evidence shows (or what is wrong with the reasoning), neutrally. Do not say "the speaker" or "he claims". E.g. "Radiocarbon dating by three labs places the Shroud's linen between 1260 and 1390 CE."
- detail: a paragraph with the evidence.
- steelman: one sentence on what is right or reasonable in the claim (empty if nothing).
- sources: the pages or works that support your verdict (title and url; set scholarshipStatementId when citing one of ours).
- confidence: 0 to 1, how sure you are the verdict and any fallacy would survive review by an expert in the field.

Answer with ONLY a JSON object, in a \`\`\`json block, with exactly these keys:
{"verdict": "...", "fallacies": [{"name": "...", "explanation": "..."}], "headline": "...", "explanation": "...", "note": "...", "detail": "...", "steelman": "...", "sources": [{"title": "...", "url": "...", "scholarshipStatementId": "..."}], "confidence": 0.0}`;
}
