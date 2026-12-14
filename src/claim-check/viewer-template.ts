/**
 * The Claim Check viewer: one self-contained HTML file that plays the YouTube
 * video with the claim cards beside it, in sync, and doubles as the review
 * tool (approve, reject, edit card text, export claims.json).
 */

import type { ClaimsFile, Speakers, VideoMetadata } from "./schemas.js";

function embedJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", String.raw`<`)
    .replaceAll(" ", String.raw` `)
    .replaceAll(" ", String.raw` `);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderViewer(
  metadata: VideoMetadata,
  speakers: Speakers,
  claims: ClaimsFile,
): string {
  const data = embedJson({ metadata, speakers, claims });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claim Check: ${escapeHtml(metadata.title)}</title>
<style>
:root {
  --bg: #0f1115; --panel: #171a21; --line: #2a2f3a; --text: #e8eaf0; --muted: #9aa3b2;
  --false: #ef4444; --consensus: #f97316; --misleading: #eab308; --fallacy: #a855f7;
  --disputed: #3b82f6; --supported: #22c55e; --none: #6b7280;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
header { padding: 16px 24px; border-bottom: 1px solid var(--line); display: flex; gap: 16px; align-items: baseline; flex-wrap: wrap; }
header h1 { font-size: 18px; margin: 0; }
header .meta { color: var(--muted); font-size: 13px; }
.stage { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 0; border-bottom: 1px solid var(--line); }
.player-wrap { position: relative; aspect-ratio: 16 / 9; background: #000; }
.player-wrap iframe, #player { position: absolute; inset: 0; width: 100%; height: 100%; }
.sidebar { background: var(--panel); border-left: 1px solid var(--line); padding: 16px; display: flex; flex-direction: column; gap: 12px; overflow: auto; max-height: calc((100vw - 400px) * 9 / 16); }
.sidebar .empty { color: var(--muted); margin: auto; text-align: center; font-size: 14px; }
.card { border-radius: 10px; background: #1e222b; border-left: 6px solid var(--none); padding: 12px 14px; animation: in .25s ease-out; }
@keyframes in { from { opacity: 0; transform: translateX(12px); } to { opacity: 1; transform: none; } }
.card .tags { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
.tag { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding: 2px 7px; border-radius: 99px; background: var(--none); color: #fff; }
.card h3 { margin: 0 0 4px; font-size: 16px; line-height: 1.3; }
.card .quote { color: var(--muted); font-style: italic; font-size: 13px; margin: 0 0 8px; }
.card p { margin: 0 0 6px; }
.card .src { font-size: 12px; color: var(--muted); }
.card .src a { color: #93c5fd; }
.v-false { border-color: var(--false); } .t-false { background: var(--false); }
.v-contrary-to-consensus { border-color: var(--consensus); } .t-contrary-to-consensus { background: var(--consensus); }
.v-misleading { border-color: var(--misleading); } .t-misleading { background: var(--misleading); color: #111; }
.v-fallacy { border-color: var(--fallacy); } .t-fallacy { background: var(--fallacy); }
.v-disputed { border-color: var(--disputed); } .t-disputed { background: var(--disputed); }
.v-supported { border-color: var(--supported); } .t-supported { background: var(--supported); color: #111; }
.t-contested { background: #be123c; } .t-verified { background: #0f766e; }
.t-pending { background: #374151; } .t-approved { background: #15803d; } .t-rejected { background: #7f1d1d; }
main { padding: 16px 24px 64px; max-width: 1200px; }
.toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.toolbar label { color: var(--muted); font-size: 13px; }
button, select { background: #252a35; color: var(--text); border: 1px solid var(--line); border-radius: 6px; padding: 5px 10px; font: inherit; font-size: 13px; cursor: pointer; }
button:hover { border-color: #4b5563; }
button.primary { background: #2563eb; border-color: #2563eb; }
.row { display: grid; grid-template-columns: 70px minmax(0, 1fr) 190px; gap: 14px; padding: 14px 0; border-top: 1px solid var(--line); }
.row.active { background: #1a1f29; }
.row .time { font-variant-numeric: tabular-nums; color: #93c5fd; cursor: pointer; }
.row h4 { margin: 0 0 4px; font-size: 15px; }
.row .claim { margin: 0 0 6px; color: var(--muted); font-size: 13px; }
.row details { font-size: 13px; color: #cbd5e1; }
.row details p { margin: 6px 0; }
.row .actions { display: flex; flex-direction: column; gap: 6px; align-items: stretch; }
.row textarea, .row input { width: 100%; background: #0b0d11; color: var(--text); border: 1px solid var(--line); border-radius: 6px; padding: 6px; font: inherit; font-size: 13px; }
.row .edit { display: none; margin-top: 8px; gap: 6px; flex-direction: column; }
.row.editing .edit { display: flex; }
.note { color: var(--muted); font-size: 12px; }
.stats { color: var(--muted); font-size: 13px; }
@media (max-width: 900px) { .stage { grid-template-columns: 1fr; } .sidebar { max-height: none; } .row { grid-template-columns: 60px 1fr; } .row .actions { grid-column: 2; flex-direction: row; flex-wrap: wrap; } }
</style>
</head>
<body>
<header>
  <h1 id="title"></h1>
  <span class="meta" id="meta"></span>
</header>
<section class="stage">
  <div class="player-wrap"><div id="player"></div></div>
  <aside class="sidebar" id="sidebar" aria-live="polite"><div class="empty">Cards appear here as claims are made.</div></aside>
</section>
<main>
  <div class="toolbar">
    <label>Show <select id="filter">
      <option value="flagged">Flagged claims</option>
      <option value="all">All claims</option>
      <option value="approved">Approved only</option>
      <option value="contested">Contested (second check disagreed)</option>
    </select></label>
    <label><input type="checkbox" id="sidebarApproved"> Sidebar: approved only</label>
    <span class="stats" id="stats"></span>
    <span style="flex:1"></span>
    <button class="primary" id="export">Export reviewed claims.json</button>
  </div>
  <p class="note">Review is saved in this browser. Export, then replace <code>data/claim-checks/&lt;id&gt;/claims.json</code> with the file and re-run the render stage. Only approved claims go into the rendered video.</p>
  <div id="list"></div>
</main>
<script id="data" type="application/json">${data}</script>
<script>
const { metadata, speakers, claims: file } = JSON.parse(document.getElementById("data").textContent);
const storeKey = "claim-check-review:" + metadata.videoId;
const saved = JSON.parse(localStorage.getItem(storeKey) || "{}");
for (const c of file.claims) if (saved[c.id]) c.review = saved[c.id];

const LABEL = { "false": "False", "contrary-to-consensus": "Against consensus", "misleading": "Misleading", "disputed": "Disputed", "supported": "Supported", "not-checkable": "Not checkable" };
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const clock = (ms) => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };
const headline = (c) => c.review.headline || c.check?.headline || c.claim;
const explanation = (c) => c.review.explanation || c.check?.explanation || "";
function kindClass(c) {
  const v = c.check?.verdict;
  if (["false", "contrary-to-consensus", "misleading", "disputed", "supported"].includes(v)) return v;
  return c.check?.fallacies?.length ? "fallacy" : "none";
}
function tags(c) {
  const out = [];
  const v = c.check?.verdict;
  if (v && v !== "not-checkable") out.push('<span class="tag t-' + v + '">' + LABEL[v] + "</span>");
  for (const f of c.check?.fallacies || []) out.push('<span class="tag t-fallacy">' + esc(f.name) + "</span>");
  if (c.contested) out.push('<span class="tag t-contested">Contested</span>');
  else if (c.verification) out.push('<span class="tag t-verified">2nd check agrees</span>');
  return out.join("");
}
function sourcesHtml(c) {
  const s = (c.check?.sources || []).filter((x) => x.url).slice(0, 3);
  if (!s.length) return "";
  return '<div class="src">Sources: ' + s.map((x) => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.title.slice(0, 60)) + "</a>").join(" · ") + "</div>";
}

$("#title").textContent = "Claim Check: " + metadata.title;
const apologists = speakers.speakers.filter((s) => speakers.apologistLabels.includes(s.label)).map((s) => s.name).join(", ");
$("#meta").textContent = metadata.channel + " · claims by " + apologists + " · generated " + file.generatedAt.slice(0, 10);

// Player
let player, playerReady = false;
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player("player", { videoId: metadata.videoId, playerVars: { rel: 0, modestbranding: 1 }, events: { onReady: () => { playerReady = true; } } });
};
const api = document.createElement("script");
api.src = "https://www.youtube.com/iframe_api";
document.head.append(api);
function seek(ms) { if (playerReady) { player.seekTo(Math.max(0, ms / 1000 - 2), true); player.playVideo(); } window.scrollTo({ top: 0, behavior: "smooth" }); }

// Sidebar: a card stays up from the claim's start for at least 12 s.
const HOLD = 12000;
let shown = "";
function tick() {
  if (!playerReady || typeof player.getCurrentTime !== "function") return;
  const now = player.getCurrentTime() * 1000;
  const approvedOnly = $("#sidebarApproved").checked;
  const active = file.claims.filter((c) => c.flagged && c.review.status !== "rejected" && (!approvedOnly || c.review.status === "approved") && now >= c.start && now <= Math.max(c.end, c.start + HOLD)).slice(-3);
  const key = active.map((c) => c.id).join();
  if (key === shown) return;
  shown = key;
  $("#sidebar").innerHTML = active.length ? active.map((c) =>
    '<div class="card v-' + kindClass(c) + '"><div class="tags">' + tags(c) + "</div><h3>" + esc(headline(c)) + '</h3><p class="quote">“' + esc(c.quote) + '” — ' + esc(c.speaker) + "</p><p>" + esc(explanation(c)) + "</p>" + sourcesHtml(c) + "</div>"
  ).join("") : '<div class="empty">Cards appear here as claims are made.</div>';
  document.querySelectorAll(".row").forEach((r) => r.classList.toggle("active", active.some((c) => c.id === r.dataset.id)));
}
setInterval(tick, 250);

// List and review
function save() {
  const out = {};
  for (const c of file.claims) if (c.review.status !== "pending" || c.review.headline || c.review.explanation || c.review.note) out[c.id] = c.review;
  localStorage.setItem(storeKey, JSON.stringify(out));
}
function renderList() {
  const filter = $("#filter").value;
  const items = file.claims.filter((c) => filter === "all" || (filter === "flagged" ? c.flagged : filter === "contested" ? c.contested : c.review.status === "approved"));
  const flagged = file.claims.filter((c) => c.flagged);
  $("#stats").textContent = file.claims.length + " claims · " + flagged.length + " flagged · " + flagged.filter((c) => c.review.status === "approved").length + " approved · " + flagged.filter((c) => c.review.status === "pending").length + " pending";
  $("#list").innerHTML = items.map((c) => {
    const ch = c.check;
    const fallacies = (ch?.fallacies || []).map((f) => "<p><b>" + esc(f.name) + ":</b> " + esc(f.explanation) + "</p>").join("");
    const sources = (ch?.sources || []).map((s) => "<li>" + (s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a>" : esc(s.title)) + " <span class=note>(" + s.origin + ")</span></li>").join("");
    return '<div class="row" data-id="' + c.id + '">' +
      '<div class="time" data-seek="' + c.start + '">' + clock(c.start) + (c.timing === "turn" ? " ≈" : "") + "</div>" +
      "<div>" + '<div class="tags">' + tags(c) + '<span class="tag t-' + c.review.status + '">' + c.review.status + "</span>" + (ch ? '<span class="tag">conf ' + Math.round(ch.confidence * 100) + "%</span>" : "") + "</div>" +
      "<h4>" + esc(headline(c)) + "</h4>" +
      '<p class="claim">“' + esc(c.quote) + "” — " + esc(c.speaker) + "</p>" +
      (ch ? "<details><summary>" + esc(explanation(c)) + "</summary><p>" + esc(ch.detail) + "</p>" + fallacies + (ch.steelman ? "<p><b>Steelman:</b> " + esc(ch.steelman) + "</p>" : "") +
        (c.verification ? "<p><b>Second check (" + esc(c.verification.model || "") + "):</b> " + esc(LABEL[c.verification.verdict] || c.verification.verdict) + (c.verification.fallacies.length ? "; " + c.verification.fallacies.map((f) => esc(f.name)).join(", ") : "") + " — " + esc(c.verification.explanation) + "</p>" : "") + "<p><b>Claim:</b> " + esc(c.claim) + " <span class=note>(" + c.kind + "; supports: " + esc(c.argumentRole) + ")</span></p><ul>" + sources + "</ul></details>" : "<p class=note>Not checked.</p>") +
      '<div class="edit"><input data-field="headline" placeholder="Card headline" value="' + esc(headline(c)) + '"><textarea data-field="explanation" rows="3" placeholder="Card text">' + esc(explanation(c)) + '</textarea><input data-field="note" placeholder="Review note (not shown on screen)" value="' + esc(c.review.note) + '"></div>' +
      "</div>" +
      '<div class="actions"><button data-act="approved">Approve</button><button data-act="rejected">Reject</button><button data-act="pending">Reset</button><button data-act="edit">Edit card text</button></div>' +
      "</div>";
  }).join("");
  shown = "";
}
$("#list").addEventListener("click", (e) => {
  const t = e.target.closest("[data-seek],[data-act]");
  if (!t) return;
  if (t.dataset.seek) return seek(Number(t.dataset.seek));
  const row = t.closest(".row");
  const c = file.claims.find((x) => x.id === row.dataset.id);
  if (t.dataset.act === "edit") { row.classList.toggle("editing"); return; }
  c.review = { ...c.review, status: t.dataset.act };
  save(); renderList();
});
$("#list").addEventListener("change", (e) => {
  const field = e.target.dataset.field;
  if (!field) return;
  const c = file.claims.find((x) => x.id === e.target.closest(".row").dataset.id);
  c.review = { ...c.review, [field]: e.target.value.trim() || undefined };
  save();
});
$("#filter").addEventListener("change", renderList);
$("#export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(file, null, 2) + "\\n"], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "claims.json" });
  a.click();
});
renderList();
</script>
</body>
</html>
`;
}
