/**
 * The still images a rendered Claim Check video is built from, as HTML pages
 * photographed by headless Chrome: one note per claim (a transparent
 * full-frame PNG laid over the playing video, as a lower third), and the
 * supercut's title and end cards.
 */

import type { Claim, Speakers, VideoMetadata } from "./schemas.js";

export const FRAME = { width: 1920, height: 1080 };

export const VERDICT_LABEL: Record<string, string> = {
  false: "False",
  "contrary-to-consensus": "Against scholarly consensus",
  misleading: "Misleading",
  disputed: "Disputed",
  supported: "Supported",
};
const VERDICT_COLOR: Record<string, string> = {
  false: "#ef4444",
  "contrary-to-consensus": "#f97316",
  misleading: "#eab308",
  disputed: "#3b82f6",
  supported: "#22c55e",
};

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function clockLabel(ms: number): string {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; }
body { font-family: "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #e8eaf0; background: #0f1115; }
`;

function page(css: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;
}

/** A full-frame title card for the supercut. */
export function titleCardHtml(
  metadata: VideoMetadata,
  speakers: Speakers,
  shown: number,
  total: number,
): string {
  const apologists = speakers.speakers
    .filter(s => speakers.apologistLabels.includes(s.label))
    .map(s => s.name)
    .join(" & ");
  return page(
    `body { display: flex; flex-direction: column; justify-content: center; padding: 0 160px; gap: 28px; }
.brand { font-size: 30px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #93c5fd; }
h1 { font-size: 76px; line-height: 1.1; font-weight: 800; }
p { font-size: 32px; color: #9aa3b2; line-height: 1.4; }`,
    `<div class="brand">Claim Check</div><h1>${esc(metadata.title)}</h1>
<p>${esc(apologists)} · ${esc(metadata.channel)}</p>
<p>${shown} of the ${total} claims we checked had a factual problem or a logical fallacy. Here they are, in order.</p>`,
  );
}

export function endCardHtml(metadata: VideoMetadata, draft: boolean): string {
  return page(
    `body { display: flex; flex-direction: column; justify-content: center; padding: 0 160px; gap: 28px; }
h1 { font-size: 64px; font-weight: 800; }
p { font-size: 30px; color: #9aa3b2; line-height: 1.45; }`,
    `<h1>Sources and full reasoning</h1>
<p>Every card links its sources in the description. Original video: ${esc(metadata.url)}</p>
<p>${draft ? "DRAFT: these checks were drafted with AI assistance and have not been reviewed yet." : "Checks were drafted with AI assistance and reviewed by a person."} Spot an error? Say so in the comments and we'll correct it.</p>`,
  );
}

/** The note's on-screen text: the reviewer's edit, else the model's. */
export function noteText(claim: Claim): string {
  const check = claim.check!;
  return (
    claim.review.noteText ??
    check.note ??
    claim.review.headline ??
    check.headline
  );
}

/**
 * A lower-third note over the playing video: a tab naming the verdict, and
 * one or two sentences on a white band. `number` points to the claim's
 * entry, with its sources, in the video description.
 */
export function noteOverlayHtml(
  claim: Claim,
  options: { number: number; draft: boolean; top?: boolean },
): string {
  const check = claim.check!;
  const verdict =
    check.verdict !== "supported" && VERDICT_LABEL[check.verdict]
      ? {
          label: VERDICT_LABEL[check.verdict]!,
          color: VERDICT_COLOR[check.verdict]!,
        }
      : undefined;
  const fallacy = check.fallacies[0];
  const labels = [
    verdict
      ? `<span class="v" style="color:${verdict.color}">${esc(verdict.label)}</span>`
      : "",
    fallacy
      ? `<span class="v" style="color:#c084fc">${esc(fallacy.name)}</span>`
      : "",
  ].filter(Boolean);
  const ref = options.draft
    ? `${claim.id} · DRAFT`
    : `Sources: description #${options.number}`;
  return page(
    `html, body { background: transparent; }
.note { position: absolute; left: 0; right: 0; ${options.top ? "top: 0; display: flex; flex-direction: column-reverse;" : "bottom: 0;"} }
.note .tab { align-self: flex-start; }
.tab { display: inline-flex; align-items: center; gap: 22px; background: #0b0d11; color: #fff; padding: 16px 30px; font-size: 32px; font-weight: 800; }
.tab .brand { letter-spacing: .02em; }
.tab .v { font-weight: 800; }
.tab .sep { width: 2px; height: 30px; background: #3a404c; }
.band { background: #fff; color: #0b0d11; padding: 26px 48px 30px; font-size: 46px; line-height: 1.22; font-weight: 500; display: flex; align-items: flex-end; gap: 32px; }
.band p { flex: 1; }
.band .ref { flex: none; font-size: 20px; font-weight: 700; color: ${options.draft ? "#b45309" : "#6b7280"}; text-align: right; padding-bottom: 6px; }`,
    `<div class="note"><div class="tab"><span class="brand">Claim Check</span>${labels.map(l => `<span class="sep"></span>${l}`).join("")}</div>
<div class="band"><p>${esc(noteText(claim))}</p><span class="ref">${esc(ref)}</span></div></div>
<script>
// Shrink the text until the whole note fits on two lines (three at the smallest size).
const p = document.querySelector(".band p");
for (let size = 46; size >= 32; size -= 2) {
  p.style.fontSize = size + "px";
  if (p.scrollHeight <= size * 1.22 * 2 + 4) break;
}
</script>`,
  );
}
