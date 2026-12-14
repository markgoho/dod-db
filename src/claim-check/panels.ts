/**
 * The still images a rendered Claim Check video is built from, as HTML pages
 * photographed by headless Chrome: the frame around the video, one sidebar
 * panel per card, and the supercut's title and end cards.
 *
 * Layout (1920×1080): header band on top, video at VIDEO_BOX, sidebar on the
 * right at SIDEBAR_BOX.
 */

import type { Claim, Speakers, VideoMetadata } from "./schemas.js";

export const FRAME = { width: 1920, height: 1080 };
export const VIDEO_BOX = { x: 32, y: 152, width: 1408, height: 792 };
export const SIDEBAR_BOX = { x: 1472, y: 0, width: 448, height: 1080 };

const VERDICT_LABEL: Record<string, string> = {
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
const FALLACY_COLOR = "#a855f7";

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

function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; }
body { font-family: "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #e8eaf0; background: #0f1115; }
`;

function page(css: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;
}

/** The frame: header band, an empty video box, the sidebar's background. */
export function frameHtml(metadata: VideoMetadata, speakers: Speakers): string {
  const apologists = speakers.speakers
    .filter(s => speakers.apologistLabels.includes(s.label))
    .map(s => s.name)
    .join(" & ");
  return page(
    `
header { position: absolute; left: ${VIDEO_BOX.x}px; top: 32px; width: ${VIDEO_BOX.width}px; display: flex; flex-direction: column; gap: 8px; }
.brand { font-size: 22px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #93c5fd; }
h1 { font-size: 40px; line-height: 1.1; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sub { font-size: 20px; color: #9aa3b2; }
.video { position: absolute; left: ${VIDEO_BOX.x}px; top: ${VIDEO_BOX.y}px; width: ${VIDEO_BOX.width}px; height: ${VIDEO_BOX.height}px; background: #000; }
.side { position: absolute; left: ${SIDEBAR_BOX.x}px; top: 0; width: ${SIDEBAR_BOX.width}px; height: 100%; background: #171a21; border-left: 1px solid #2a2f3a; }
.legend { position: absolute; left: ${VIDEO_BOX.x}px; top: ${VIDEO_BOX.y + VIDEO_BOX.height + 28}px; display: flex; gap: 28px; font-size: 18px; color: #9aa3b2; }
.legend i { display: inline-block; width: 14px; height: 14px; border-radius: 3px; margin-right: 8px; vertical-align: -1px; }
`,
    `<header><div class="brand">Claim Check</div><h1>${esc(metadata.title)}</h1><div class="sub">${esc(metadata.channel)} · claims by ${esc(apologists)}</div></header>
<div class="video"></div><div class="side"></div>
<div class="legend"><span><i style="background:${VERDICT_COLOR.false}"></i>False</span><span><i style="background:${VERDICT_COLOR["contrary-to-consensus"]}"></i>Against consensus</span><span><i style="background:${VERDICT_COLOR.misleading}"></i>Misleading</span><span><i style="background:${FALLACY_COLOR}"></i>Logical fallacy</span></div>`,
  );
}

/** The sidebar with nothing on screen: a note on what will appear. */
export function idlePanelHtml(): string {
  return page(
    `body { background: #171a21; border-left: 1px solid #2a2f3a; display: flex; align-items: center; justify-content: center; padding: 48px; }
p { color: #6b7280; font-size: 22px; line-height: 1.5; text-align: center; }`,
    `<p>Factual problems and logical fallacies appear here as each claim is made.</p>`,
  );
}

/** One claim's sidebar panel. */
export function cardPanelHtml(
  claim: Claim,
  options: { index: number; total: number; draft: boolean },
): string {
  const check = claim.check!;
  const headline = claim.review.headline ?? check.headline;
  const explanation = claim.review.explanation ?? check.explanation;
  const verdictShown =
    VERDICT_LABEL[check.verdict] && check.verdict !== "supported";
  const color =
    (verdictShown ? VERDICT_COLOR[check.verdict] : undefined) ?? FALLACY_COLOR;
  const tags = [
    verdictShown
      ? `<span class="tag" style="background:${VERDICT_COLOR[check.verdict]}">${VERDICT_LABEL[check.verdict]}</span>`
      : "",
    ...check.fallacies.map(
      f =>
        `<span class="tag" style="background:${FALLACY_COLOR}">${esc(f.name)}</span>`,
    ),
  ].join("");
  const fallacyText = check.fallacies
    .slice(0, 1)
    .map(
      f =>
        `<p class="fallacy"><b>${esc(f.name)}:</b> ${esc(f.explanation)}</p>`,
    )
    .join("");
  const hosts = [
    ...new Set(
      check.sources
        .filter(s => s.origin !== "model")
        .map(s =>
          s.origin === "scholarship" ? "metadataoverdogma.fyi" : hostOf(s.url),
        )
        .filter(Boolean),
    ),
  ].slice(0, 3);

  return page(
    `body { background: #171a21; border-left: 1px solid #2a2f3a; padding: 36px 30px; display: flex; flex-direction: column; gap: 20px; }
.top { display: flex; justify-content: space-between; color: #9aa3b2; font-size: 17px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.card { background: #1e222b; border-radius: 14px; border-left: 8px solid ${color}; padding: 22px 22px 24px; display: flex; flex-direction: column; gap: 14px; }
.tags { display: flex; flex-wrap: wrap; gap: 8px; }
.tag { color: #fff; font-size: 15px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; padding: 4px 10px; border-radius: 99px; }
h2 { font-size: 30px; line-height: 1.2; font-weight: 800; }
.quote { font-size: 18px; line-height: 1.4; color: #9aa3b2; font-style: italic; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.body { font-size: 21px; line-height: 1.45; }
.fallacy { font-size: 18px; line-height: 1.4; color: #d8b4fe; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.sources { font-size: 16px; color: #9aa3b2; }
.draft { margin-top: auto; text-align: center; font-size: 16px; font-weight: 800; letter-spacing: .1em; color: #fbbf24; border: 2px dashed #fbbf24; border-radius: 8px; padding: 8px; }`,
    `<div class="top"><span>Claim ${options.index} of ${options.total}</span><span>${clockLabel(claim.start)}</span></div>
<div class="card"><div class="tags">${tags}</div><h2>${esc(headline)}</h2>
<p class="quote">“${esc(claim.quote)}” — ${esc(claim.speaker)}</p>
<p class="body">${esc(explanation)}</p>${fallacyText}
${hosts.length > 0 ? `<p class="sources">Sources: ${hosts.map(h => esc(h!)).join(" · ")}</p>` : ""}</div>
${options.draft ? `<div class="draft">DRAFT · NOT YET REVIEWED</div>` : ""}`,
  );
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

/*
 * On-video overlays for the supercut: full-frame transparent PNGs laid over
 * the video itself.
 */

function transparentPage(css: string, body: string): string {
  return page(`html, body { background: transparent; } ${css}`, body);
}

function cardColor(claim: Claim): string {
  const check = claim.check!;
  return (
    (check.verdict === "supported"
      ? undefined
      : VERDICT_COLOR[check.verdict]) ?? FALLACY_COLOR
  );
}

/** While the clip plays: which claim this is, and the quote as a caption. */
export function claimTagHtml(
  claim: Claim,
  options: { index: number; total: number; draft: boolean },
): string {
  const label = options.draft
    ? `${claim.id} · DRAFT`
    : `Claim ${options.index} of ${options.total}`;
  return transparentPage(
    `.tag { position: absolute; left: 64px; top: 56px; display: flex; gap: 14px; align-items: center; background: rgba(12,14,18,.82); border-left: 8px solid ${cardColor(claim)}; border-radius: 10px; padding: 14px 22px; font-size: 26px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.tag .brand { color: #93c5fd; }
.tag .time { color: #9aa3b2; font-weight: 600; }
.quote { position: absolute; left: 50%; transform: translateX(-50%); bottom: 64px; width: 1500px; background: rgba(0,0,0,.74); border-radius: 12px; padding: 22px 32px; font-size: 36px; line-height: 1.35; font-style: italic; text-align: center; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.quote b { font-style: normal; color: #9aa3b2; font-weight: 600; font-size: 26px; display: block; margin-top: 6px; }`,
    `<div class="tag"><span class="brand">Claim Check</span><span>${esc(label)}</span><span class="time">${clockLabel(claim.start)}</span></div>
<div class="quote">“${esc(claim.quote)}”<b>— ${esc(claim.speaker)}</b></div>`,
  );
}

/** On the frozen frame: the full card, over the dimmed video. */
export function overlayCardHtml(
  claim: Claim,
  options: { index: number; total: number; draft: boolean },
): string {
  const check = claim.check!;
  const headline = claim.review.headline ?? check.headline;
  const explanation = claim.review.explanation ?? check.explanation;
  const verdictShown =
    VERDICT_LABEL[check.verdict] && check.verdict !== "supported";
  const tags = [
    verdictShown
      ? `<span class="pill" style="background:${VERDICT_COLOR[check.verdict]}">${VERDICT_LABEL[check.verdict]}</span>`
      : "",
    ...check.fallacies.map(
      f =>
        `<span class="pill" style="background:${FALLACY_COLOR}">${esc(f.name)}</span>`,
    ),
  ].join("");
  const fallacy = check.fallacies[0];
  const hosts = [
    ...new Set(
      check.sources
        .filter(s => s.origin !== "model")
        .map(s =>
          s.origin === "scholarship" ? "metadataoverdogma.fyi" : hostOf(s.url),
        )
        .filter(Boolean),
    ),
  ].slice(0, 3);
  const corner = options.draft
    ? `${claim.id} · DRAFT · NOT REVIEWED`
    : `Claim ${options.index} of ${options.total}`;

  return transparentPage(
    `.card { position: absolute; right: 80px; top: 50%; transform: translateY(-50%); width: 900px; background: rgba(12,14,18,.93); border-radius: 18px; border-left: 12px solid ${cardColor(claim)}; padding: 40px 44px 44px; display: flex; flex-direction: column; gap: 22px; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
.top { display: flex; justify-content: space-between; color: #9aa3b2; font-size: 22px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.top .brand { color: #93c5fd; }
.pills { display: flex; flex-wrap: wrap; gap: 10px; }
.pill { color: #fff; font-size: 22px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; padding: 6px 14px; border-radius: 99px; }
h2 { font-size: 52px; line-height: 1.12; font-weight: 800; }
.body { font-size: 31px; line-height: 1.42; }
.fallacy { font-size: 27px; line-height: 1.4; color: #d8b4fe; }
.sources { font-size: 22px; color: #9aa3b2; }
.draft { color: #fbbf24; }`,
    `<div class="card"><div class="top"><span class="brand">Claim Check</span><span${options.draft ? ' class="draft"' : ""}>${esc(corner)}</span></div>
<div class="pills">${tags}</div><h2>${esc(headline)}</h2>
<p class="body">${esc(explanation)}</p>
${fallacy ? `<p class="fallacy"><b>${esc(fallacy.name)}:</b> ${esc(fallacy.explanation)}</p>` : ""}
${hosts.length > 0 ? `<p class="sources">Sources: ${hosts.map(h => esc(h!)).join(" · ")}</p>` : ""}</div>`,
  );
}
