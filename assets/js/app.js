// UI wiring. Scoring happens in the browser. Network is used only when you load/save
// a resume from the repo or click "Download PDF" (LaTeX compile service).
import { analyzeJD } from "./jd.js";
import { analyzeResume, readResumeFile } from "./resume.js";
import { LABELS, WEIGHTS, labelFor, scoreMatch } from "./scorer.js";
import { applyEdits, applyEditsTex, buildSuggestions } from "./suggest.js";
import { escapeLatex, isLatex, latexToText } from "./latex.js";
import { editUrl, getToken, listResumes, loadResume, saveResume, setToken } from "./github.js";
import { compileLatex } from "./compile.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STORE = "ats-scorer:v1";

const blankResume = (type = "txt") => ({ text: "", source: "", meta: { type }, fileName: "", path: "" });
const state = {
  mode: "single",
  source: "file", // "file" (PDF/Word/TXT) or "tex" (LaTeX/Overleaf)
  stash: { file: blankResume(), tex: blankResume("tex") },
  resume: null,
  jdSingle: "",
  jds: [{ title: "", body: "" }, { title: "", body: "" }],
  filter: "all",
};

// ---------- persistence ----------
function save() {
  state.stash[state.source] = state.resume;
  const { mode, source, stash, jdSingle, jds } = state;
  try { localStorage.setItem(STORE, JSON.stringify({ mode, source, stash, jdSingle, jds })); } catch { /* storage full or blocked */ }
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE)) || {};
    if (saved.resume && !saved.stash) { // older version kept one resume
      saved.stash = { file: blankResume(), tex: blankResume("tex") };
      saved.stash[saved.resume.meta?.type === "tex" ? "tex" : "file"] = saved.resume;
      delete saved.resume;
    }
    Object.assign(state, saved);
  } catch { /* ignore */ }
  state.resume = state.stash[state.source] || blankResume(state.source === "tex" ? "tex" : "txt");
}

// ---------- inputs ----------
const els = {
  drop: $("#drop"), file: $("#resume-file"), dropTitle: $("#drop-title"), dropSub: $("#drop-sub"),
  resumeText: $("#resume-text"), pasteBtn: $("#paste-resume"), toggleText: $("#toggle-resume-text"),
  jdText: $("#jd-text"), single: $("#single-jd"), multi: $("#multi-jd"), jdList: $("#jd-list"),
  addJd: $("#add-jd"), savedRow: $("#saved-row"), savedSelect: $("#saved-select"), loadSaved: $("#load-saved"),
  editGh: $("#edit-on-github"), texActions: $("#tex-actions"), tokenBox: $("#token-box"), tokenInput: $("#token-input"), texHint: $("#tex-hint"), jdCount: $("#jd-count"), scoreBtn: $("#score-btn"), status: $("#status"), results: $("#results"),
};

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".tab").forEach((t) => {
    const on = t.dataset.mode === mode;
    t.classList.toggle("is-active", on);
    t.setAttribute("aria-selected", on);
  });
  els.single.hidden = mode !== "single";
  els.multi.hidden = mode !== "multi";
  els.results.innerHTML = "";
  save();
}

function renderResumeState() {
  const { text, fileName } = state.resume;
  const words = text.split(/\s+/).filter(Boolean).length;
  els.drop.classList.toggle("has-file", !!fileName && !!text);
  els.toggleText.hidden = !text;
  els.pasteBtn.hidden = !!text || !els.resumeText.hidden;
  const shown = isTex() ? state.resume.source : text;
  if (els.resumeText.value !== shown) els.resumeText.value = shown;
  const tex = state.source === "tex";
  els.dropSub.textContent = fileName
    ? `${words} words read${tex ? " from LaTeX" : ""} · click to replace`
    : tex ? "Your Overleaf .tex file" : "PDF, DOCX or TXT";
  els.dropTitle.textContent = fileName || (tex ? "Drop main.tex here or browse" : "Drop your resume here or browse");
  els.texHint.hidden = state.resume.meta?.type !== "pdf";
  els.texActions.hidden = !tex || !state.resume.source;
  els.toggleText.textContent = els.resumeText.hidden ? (tex ? "Edit LaTeX" : "Edit text") : "Hide";
  els.resumeText.classList.toggle("is-tex", isTex());
}

async function handleFile(file) {
  if (!file) return;
  const wantTex = /\.tex$/i.test(file.name);
  if (wantTex !== (state.source === "tex")) setSource(wantTex ? "tex" : "file");
  setStatus(`Reading ${file.name}…`);
  try {
    const { text, meta, source = "" } = await readResumeFile(file);
    state.resume = { text, source, meta, fileName: file.name, path: "" };
    els.results.innerHTML = "";
    renderResumeState();
    setStatus(text.trim().length < 200 ? "Very little text could be read. Is this a scanned PDF?" : "");
    save();
  } catch (err) {
    setStatus(err.message || "Could not read that file.");
  }
}

function setSource(src) {
  state.stash[state.source] = state.resume;
  state.source = src;
  state.resume = state.stash[src] || blankResume(src === "tex" ? "tex" : "txt");
  const tex = src === "tex";
  document.querySelectorAll("#source-toggle button").forEach((b) => b.classList.toggle("is-active", b.dataset.source === src));
  els.file.accept = tex ? ".tex" : ".pdf,.docx,.txt,.md";
  els.savedRow.hidden = !tex;
  els.tokenBox.hidden = true;
  els.resumeText.placeholder = tex ? "…or paste your LaTeX source" : "…or paste your resume as plain text";
  els.pasteBtn.textContent = tex ? "Paste LaTeX instead" : "Paste text instead";
  els.resumeText.hidden = true;
  els.results.innerHTML = "";
  renderResumeState(); save();
  if (tex) refreshSaved({ autoload: !state.resume.source });
}

async function refreshSaved({ autoload = false } = {}) {
  const files = await listResumes();
  const current = state.resume.path;
  els.savedSelect.innerHTML = files.map((f) => `<option value="${esc(f)}"${f === current ? " selected" : ""}>${esc(f.split("/").pop())}</option>`).join("");
  els.editGh.href = editUrl(els.savedSelect.value);
  if (autoload && files.length) loadSaved(files[0], { quiet: true });
}

async function loadSaved(path, { quiet = false } = {}) {
  texStatus("Loading…");
  try {
    const source = await loadResume(path);
    state.resume = { text: latexToText(source), source, meta: { type: "tex" }, fileName: path.split("/").pop(), path };
    els.results.innerHTML = "";
    renderResumeState(); save(); texStatus("");
    if (!quiet) toast(`Loaded ${path}`);
  } catch (e) {
    texStatus(""); if (!quiet) setStatus(e.message);
  }
}

function texStatus(msg) { const el = $(".tex-status"); if (el) el.textContent = msg; }

const baseName = () => (state.resume.fileName || "resume").replace(/\.[^.]+$/, "");

async function downloadPdf(btn) {
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Compiling…"; }
  try {
    const blob = await compileLatex(state.resume.source);
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${baseName()}.pdf` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("PDF ready");
  } catch (e) {
    setStatus(`${e.message} You can also use “Open in Overleaf”.`);
    toast("PDF compile failed");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

async function saveToGithub(btn) {
  if (!getToken()) { els.tokenBox.hidden = false; els.tokenInput.focus(); els.tokenBox.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
  const path = state.resume.path || `resumes/${state.resume.fileName || "main.tex"}`;
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
  try {
    await saveResume(path, state.resume.source, `Update ${path.split("/").pop()} from ATS scorer`);
    state.resume.path = path; save();
    toast(`Saved to GitHub: ${path}`);
    refreshSaved();
  } catch (e) {
    setStatus(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

function renderJdList() {
  els.jdList.innerHTML = "";
  state.jds.forEach((jd, i) => {
    const node = $("#jd-item-tpl").content.firstElementChild.cloneNode(true);
    const title = $(".jd-title", node), body = $(".jd-body", node);
    title.value = jd.title; body.value = jd.body;
    title.addEventListener("input", () => { state.jds[i].title = title.value; save(); });
    body.addEventListener("input", () => { state.jds[i].body = body.value; save(); });
    $(".jd-remove", node).addEventListener("click", () => {
      state.jds.splice(i, 1);
      if (!state.jds.length) state.jds.push({ title: "", body: "" });
      renderJdList(); save();
    });
    els.jdList.appendChild(node);
  });
  els.jdCount.textContent = `${state.jds.length} job${state.jds.length === 1 ? "" : "s"}`;
}

const isTex = () => state.resume.meta?.type === "tex";

function setStatus(msg) { els.status.textContent = msg; }

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- scoring ----------
function analyze(jdText) {
  const jd = analyzeJD(jdText);
  const r = analyzeResume(state.resume.text, state.resume.meta);
  return { jd, r, result: scoreMatch(jd, r) };
}

function run() {
  if (!state.resume.text.trim()) return setStatus("Add your resume first.");
  if (state.mode === "single") {
    if (!state.jdSingle.trim()) return setStatus("Paste a job description.");
    runSingle();
  } else {
    const jds = state.jds.filter((j) => j.body.trim());
    if (!jds.length) return setStatus("Paste at least one job description.");
    runMulti(jds);
  }
}

let last = null;
function runSingle({ scroll = true, previous = null } = {}) {
  setStatus("");
  const a = analyze(state.jdSingle);
  a.sugg = buildSuggestions(a.jd, a.r, a.result);
  last = a;
  renderSingle(a, previous);
  if (scroll) els.results.scrollIntoView({ behavior: "smooth", block: "start" });
}

function runMulti(jds) {
  setStatus("");
  const rows = jds.map((j) => {
    const a = analyze(j.body);
    return { ...a, title: j.title.trim() || a.jd.title || "Untitled role", body: j.body };
  }).sort((x, y) => y.result.total - x.result.total);
  renderMulti(rows);
  els.results.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- rendering ----------
const tone = (v) => (v >= 80 ? "good" : v >= 65 ? "ok" : v >= 50 ? "warn" : "bad");

function ring(score) {
  const c = 2 * Math.PI * 64, off = c * (1 - score / 100);
  return `<div class="ring">
    <svg viewBox="0 0 148 148"><circle class="track" cx="74" cy="74" r="64"/>
      <circle class="bar stroke-${tone(score)}" cx="74" cy="74" r="64" stroke-dasharray="${c}" stroke-dashoffset="${off}"/></svg>
    <div class="ring-label"><b>${Math.round(score)}</b><span>out of 100</span></div></div>`;
}

function breakdown(parts) {
  return Object.keys(WEIGHTS).map((k) => {
    const p = parts[k];
    if (p.score == null) return `<div class="brow na"><span>${LABELS[k]}<span class="w">not in JD</span></span><div class="meter"></div><span class="v">–</span></div>`;
    const v = Math.round(p.score);
    return `<div class="brow"><span>${LABELS[k]}<span class="w">${WEIGHTS[k]}% weight</span></span>
      <div class="meter"><i class="fill-${tone(v)}" style="width:${v}%"></i></div><span class="v">${v}</span></div>`;
  }).join("");
}

function skillChips(items) {
  if (!items.length) return `<p class="muted small">No hard skills from our dictionary were found in this JD; see keywords below.</p>`;
  return `<div class="chips">${items.map((s) => {
    const cls = !s.found ? "missing" : s.credit < 1 ? "partial" : "found";
    const tip = !s.found ? "Not on your resume"
      : !s.exact ? `You wrote "${s.resumeForm}"; the JD says "${s.form}"`
      : s.where === "skills list" ? "Only in your Skills list; mention it in a bullet too" : "Found in your experience";
    return `<span class="chip ${cls}" title="${esc(tip)}">${esc(s.name)}${s.required && !s.soft ? ' <span class="req">req</span>' : ""}</span>`;
  }).join("")}</div>`;
}

function keywordChips(items) {
  if (!items.length) return `<p class="muted small">No extra keyphrases found.</p>`;
  return `<div class="chips">${items.map((k) =>
    `<span class="chip ${k.found ? "found" : k.partial ? "partial" : "missing"}" title="${k.partial ? "All words present, but not together" : ""}">${esc(k.phrase)}</span>`).join("")}</div>`;
}

function markAdded(before, after) {
  if (!before) return esc(after);
  let i = 0; while (i < before.length && before[i] === after[i]) i++;
  let j = 0; while (j < before.length - i && before[before.length - 1 - j] === after[after.length - 1 - j]) j++;
  const mid = after.slice(i, after.length - j);
  if (!mid.trim()) return esc(after);
  return esc(after.slice(0, i)) + `<mark>${esc(mid)}</mark>` + esc(after.slice(after.length - j));
}

const stripBullet = (s) => s.replace(/^[•·▪●◦\-–*>]\s*/, "");
const TYPE_LABEL = { all: "All", skill: "Skills", keyword: "Keywords", wording: "Wording", title: "Title", impact: "Impact", format: "Format" };

function suggestionCard(c, i) {
  const gain = c.gain > 0 ? `<span class="gain">+${c.gain}</span>`
    : c.template ? `<span class="gain zero">fill in a real number</span>`
    : c.edits.length ? `<span class="gain zero">readability</span>` : `<span class="gain zero">layout fix</span>`;
  const diffs = c.edits.map((e) => `<div class="diff">
      ${e.before ? `<div class="del">${esc(stripBullet(e.before))}</div>` : ""}
      <div class="add">${markAdded(stripBullet(e.before), stripBullet(e.after))}</div></div>`).join("");
  const actions = c.edits.length ? `<div class="sugg-actions">
      <button class="btn-sm accent" data-apply="${i}">Apply to resume</button>
      <button class="btn-sm" data-copy="${i}">${isTex() ? "Copy LaTeX line" : "Copy new line"}</button>
      ${c.honest ? `<span class="honest">Only if it's true for you.</span>` : ""}</div>` : "";
  return `<div class="sugg" data-type="${c.type}">
    <div class="sugg-top"><div><div class="sugg-title">${esc(c.title)}</div><div class="sugg-why">${esc(c.why)}</div></div>${gain}</div>
    ${diffs}${actions}</div>`;
}

function renderSingle({ jd, result, sugg }, previous) {
  const { parts, knockouts, total, label } = result;
  const pot = Math.round(sugg.potential);
  const types = ["all", ...new Set(sugg.cards.map((c) => c.type))];
  const delta = previous != null ? Math.round((total - previous) * 10) / 10 : null;

  els.results.innerHTML = `
    <div class="card summary">
      ${ring(total)}
      <div>
        <span class="pill tone-${label.tone}">${label.text}</span>
        <h2 style="margin-top:8px">${esc(jd.title || "This role")}</h2>
        <p>${parts.skills.items.filter((s) => s.found).length} of ${parts.skills.items.length} skills ·
           ${parts.keywords.items.filter((k) => k.found).length} of ${parts.keywords.items.length} keyphrases matched
           ${delta ? ` · <b style="color:var(--good)">${delta > 0 ? "+" : ""}${delta} from your last edit</b>` : ""}</p>
        ${pot > total + 0.5 ? `<div class="potential"><span class="muted">Apply the edits below:</span>
          <span class="pill tone-${tone(total)}">${Math.round(total)}</span> → <b>${pot}</b>
          <span class="pill tone-${labelFor(pot).tone}">${labelFor(pot).text}</span></div>` : ""}
        ${knockouts.length ? `<div class="knockouts"><strong>Likely screen-out flags</strong><ul>${knockouts.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></div>` : ""}
      </div>
    </div>

    <div class="grid-2">
      <div class="card"><h3>Score breakdown</h3><div class="breakdown">${breakdown(parts)}</div>
        <p class="note">${[parts.title.note, parts.experience.note, parts.education.note].filter(Boolean).map(esc).join(" ")}</p></div>
      <div class="card"><h3>Match against the JD</h3>
        <div class="subhead">Hard skills</div>${skillChips(parts.skills.items)}
        <div class="subhead">Keyphrases</div>${keywordChips(parts.keywords.items)}
        <div class="legend"><span><i class="fill-good"></i>On resume</span><span><i class="fill-warn"></i>Partial / different wording</span><span><i style="border:1px solid #ecc5be"></i>Missing</span></div>
      </div>
    </div>

    <div class="card">
      <div class="sugg-head">
        <h3 style="margin:0">Edits that raise your score</h3>
        <div class="sugg-filters">${types.map((t) => `<button class="filter${t === state.filter ? " is-active" : ""}" data-filter="${t}">${TYPE_LABEL[t] || t}</button>`).join("")}
          </div>
      </div>
      <p class="muted small" style="margin:0">Ranked by score gain. Each gain is measured by re-scoring your resume with that one change.</p>
      <div class="export">
        ${isTex()
          ? `<span><b>LaTeX mode:</b> edits are written into your .tex, your design is kept. Download the PDF, or save the .tex back to your repo.</span>
             <span class="export-btns"><button class="btn-sm accent" data-act="pdf">Download PDF</button><button class="btn-sm" data-act="save">Save to GitHub</button>
             <button class="btn-sm" id="copy-resume">Copy LaTeX</button><button class="btn-sm" id="download-resume">Download .tex</button><button class="btn-sm accent" id="apply-all">Apply all</button>
             <button class="btn-sm" id="overleaf" title="Opens the edited .tex as a new Overleaf project. Custom .cls files from your project are not included.">Open in Overleaf</button></span>`
          : `<span>Edits change the text copy of your resume. ${state.resume.meta?.type === "pdf" ? "Built in Overleaf? Switch to <b>LaTeX</b> and upload the .tex to get edits that keep your design." : "Paste the new lines back into your document."}</span>
             <span class="export-btns"><button class="btn-sm" id="copy-resume">Copy edited text</button><button class="btn-sm" id="download-resume">Download .txt</button><button class="btn-sm accent" id="apply-all">Apply all</button></span>`}
      </div>
      <div class="sugg-list">${sugg.cards.length ? sugg.cards.map(suggestionCard).join("") : `<p class="muted">Nothing left to fix. Nice.</p>`}</div>
    </div>

    <div class="grid-2">
      <div class="card"><h3>Parse quality</h3><ul class="checks">${parts.format.checks.map((c) =>
        `<li class="${c.ok ? "ok" : "bad"}"><span class="ic">${c.ok ? "✓" : "!"}</span><span>${esc(c.label)}${c.ok ? "" : `<span class="fix">${esc(c.fix)}</span>`}</span></li>`).join("")}</ul></div>
      <details class="card"><summary>What was scored from the JD</summary>
        <p class="muted small">Kept lines are scored (accent bar = requirement). Struck-through lines were treated as company info, perks or legal text and ignored.</p>
        <div class="jd-lines">${[...jd.kept.map((k) => ({ ...k, keep: true })), ...jd.dropped.map((d) => ({ ...d, keep: false }))]
          .sort((a, b) => jd.raw.indexOf(a.text) - jd.raw.indexOf(b.text))
          .map((l) => `<div class="${l.keep ? "kept" : "dropped"}${l.heading ? " head" : ""}${l.weight >= 1.5 ? " req" : ""}">${esc(l.text)}</div>`).join("")}</div>
      </details>
    </div>`;

  applyFilter();
  els.results.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => { state.filter = b.dataset.filter; applyFilter(); }));
  els.results.querySelectorAll("[data-apply]").forEach((b) => b.addEventListener("click", () => applyCard(sugg.cards[+b.dataset.apply])));
  els.results.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => {
    copy(newLines(sugg.cards[+b.dataset.copy]));
  }));
  $("#copy-resume").addEventListener("click", () => copy(isTex() ? state.resume.source : state.resume.text));
  $("#download-resume").addEventListener("click", downloadResume);
  $("#apply-all").addEventListener("click", () => applyCards(applyAllCards()));
  $("#overleaf")?.addEventListener("click", openInOverleaf);
}

// The edited line(s) to paste: LaTeX source lines in .tex mode, plain text otherwise.
function newLines(card) {
  const edits = card.template ? card.edits.map((e) => ({ ...e, apply: () => e.after })) : card.edits;
  if (!isTex()) return card.edits.map((e) => stripBullet(e.after)).join("\n");
  const out = applyEditsTex(state.resume.source, edits.filter((e) => e.kind === "replace")).split("\n");
  return edits.map((e) => (e.kind === "replace" ? out[e.index].trim() : escapeLatex(e.text))).join("\n");
}

function downloadResume() {
  const tex = isTex();
  const base = (state.resume.fileName || "resume").replace(/\.[^.]+$/, "");
  const blob = new Blob([tex ? state.resume.source : state.resume.text], { type: "text/plain" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${base}-edited.${tex ? "tex" : "txt"}` });
  a.click(); URL.revokeObjectURL(a.href);
}

// Overleaf's public "open a snippet" endpoint: creates a new project from this .tex.
function openInOverleaf() {
  const f = Object.assign(document.createElement("form"), { method: "post", action: "https://www.overleaf.com/docs", target: "_blank" });
  f.appendChild(Object.assign(document.createElement("input"), { type: "hidden", name: "encoded_snip", value: encodeURIComponent(state.resume.source) }));
  document.body.appendChild(f); f.submit(); f.remove();
}

function applyFilter() {
  els.results.querySelectorAll(".filter").forEach((b) => b.classList.toggle("is-active", b.dataset.filter === state.filter));
  els.results.querySelectorAll(".sugg").forEach((s) => { s.hidden = state.filter !== "all" && s.dataset.type !== state.filter; });
  const btn = $("#apply-all");
  if (btn) {
    const n = applyAllCards().length;
    btn.textContent = `Apply all${state.filter === "all" ? "" : ` ${TYPE_LABEL[state.filter] || state.filter}`} (${n})`;
    btn.disabled = !n;
    btn.title = "Applies every suggestion shown below except “Add a number” placeholders, which need your real figures.";
  }
}

// Suggestions "Apply all" covers: the ones visible under the current filter, with edits,
// skipping number placeholders (they'd put "[result: …]" into the resume).
function applyAllCards() {
  if (!last) return [];
  return last.sugg.cards.filter((c) => c.edits.length && !c.template && (state.filter === "all" || c.type === state.filter));
}

const applyCard = (card) => applyCards([card]);

function applyCards(cards) {
  if (!cards.length) return;
  const before = last.result.total;
  const edits = cards.flatMap((card) => (card.template ? card.edits.map((e) => ({ ...e, apply: () => e.after })) : card.edits));
  if (isTex()) {
    state.resume.source = applyEditsTex(state.resume.source, edits);
    state.resume.text = latexToText(state.resume.source);
  } else {
    state.resume.text = applyEdits(state.resume.text, edits);
  }
  renderResumeState(); save();
  runSingle({ scroll: false, previous: before });
  const diff = Math.round((last.result.total - before) * 10) / 10;
  const what = cards.length > 1 ? `Applied ${cards.length} edits` : "Applied";
  toast(diff > 0 ? `${what}. Score ${Math.round(before)} → ${Math.round(last.result.total)}` : `${what} to your resume`);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Copy failed. Select and copy manually."); }
}

function renderMulti(rows) {
  els.results.innerHTML = `<div class="card">
    <h3>Ranked by match</h3>
    <table class="rank"><thead><tr><th>Score</th><th>Role</th><th></th><th>Required skills</th><th class="missing-col">Top gaps</th><th></th></tr></thead>
    <tbody>${rows.map((row, i) => {
      const { result } = row, v = result.total;
      const req = result.parts.skills.items.filter((s) => s.required && !s.soft);
      const gaps = result.parts.skills.items.filter((s) => !s.found && !s.soft).slice(0, 4).map((s) => s.name);
      return `<tr>
        <td class="num">${Math.round(v)}</td>
        <td><div class="title">${esc(row.title)}</div><span class="pill tone-${result.label.tone}">${result.label.text}</span></td>
        <td><div class="meter"><i class="fill-${tone(v)}" style="width:${v}%"></i></div></td>
        <td>${req.length ? `${req.filter((s) => s.found).length} / ${req.length}` : "–"}</td>
        <td class="missing missing-col">${gaps.length ? esc(gaps.join(", ")) : "No skill gaps"}</td>
        <td><button class="btn-sm accent" data-tailor="${i}">Tailor →</button></td></tr>`;
    }).join("")}</tbody></table>
    <p class="note">Open “Tailor” to get line-by-line edits for that job.</p></div>`;
  els.results.querySelectorAll("[data-tailor]").forEach((b) => b.addEventListener("click", () => {
    const row = rows[+b.dataset.tailor];
    state.jdSingle = row.body; els.jdText.value = row.body;
    setMode("single"); runSingle();
  }));
}

// ---------- events ----------
function init() {
  load();
  els.jdText.value = state.jdSingle;
  renderJdList();
  renderResumeState();
  setMode(state.mode);
  setSource(state.source);

  document.querySelectorAll("#source-toggle button").forEach((b) => b.addEventListener("click", () => setSource(b.dataset.source)));
  els.savedSelect.addEventListener("change", () => { els.editGh.href = editUrl(els.savedSelect.value); });
  els.loadSaved.addEventListener("click", () => loadSaved(els.savedSelect.value));
  // Download PDF / Save buttons live in the resume card and in results; handle both.
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "pdf") downloadPdf(b);
    if (b.dataset.act === "save") saveToGithub(b);
  });
  $("#token-save").addEventListener("click", () => {
    setToken(els.tokenInput.value); els.tokenInput.value = ""; els.tokenBox.hidden = true;
    if (getToken()) { toast("Token saved on this device"); saveToGithub($('#tex-actions [data-act="save"]')); }
  });

  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  els.file.addEventListener("change", (e) => handleFile(e.target.files[0]));
  ["dragenter", "dragover"].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.remove("is-over"); }));
  els.drop.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
  els.pasteBtn.addEventListener("click", () => { els.resumeText.hidden = false; els.pasteBtn.hidden = true; els.resumeText.focus(); });
  els.toggleText.addEventListener("click", () => {
    els.resumeText.hidden = !els.resumeText.hidden;
    renderResumeState();
  });
  els.resumeText.addEventListener("input", () => {
    const v = els.resumeText.value;
    if (state.source === "tex" || isLatex(v)) {
      if (state.source !== "tex") { setSource("tex"); els.resumeText.hidden = false; els.resumeText.value = v; }
      state.resume.source = v; state.resume.text = latexToText(v); state.resume.meta = { type: "tex" };
    } else {
      state.resume.text = v;
      if (!state.resume.fileName) state.resume.meta = { type: "txt" };
    }
    els.toggleText.hidden = !state.resume.text;
    els.texActions.hidden = state.source !== "tex" || !state.resume.source; save();
  });
  els.jdText.addEventListener("input", () => { state.jdSingle = els.jdText.value; save(); });
  els.addJd.addEventListener("click", () => { state.jds.push({ title: "", body: "" }); renderJdList(); save(); });
  els.scoreBtn.addEventListener("click", run);
  document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
}

init();
