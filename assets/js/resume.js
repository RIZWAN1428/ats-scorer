// Resume input: read PDF / DOCX / TXT in the browser, then split into sections the
// way an ATS parser (Greenhouse, Lever, Ashby) does.
import { DEGREES, RESUME_SECTIONS, WEAK_PHRASES } from "./lexicon.js";
import { findSkills, stemTokens } from "./text.js";
import { latexToText } from "./latex.js";

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
const MAMMOTH = "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js";

let pdfjsPromise;
const loadPdfjs = () => (pdfjsPromise ??= import(PDFJS).then((m) => {
  m.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  return m;
}));

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.onload = resolve; el.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(el);
  });
}

/** Read a resume file. Returns { text, meta } where meta holds layout facts for the format check. */
export async function readResumeFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (ext === "pdf") return readPdf(file);
  if (ext === "docx") {
    if (!window.mammoth) await loadScript(MAMMOTH);
    const { value } = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { text: value, meta: { type: "docx" } };
  }
  if (ext === "tex") {
    const source = await file.text();
    return { text: latexToText(source), source, meta: { type: "tex" } };
  }
  if (ext === "txt" || ext === "md") return { text: await file.text(), meta: { type: "txt" } };
  throw new Error("Use a PDF, DOCX, TXT or LaTeX (.tex) file.");
}

async function readPdf(file) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines = [];
  let images = 0, rows = 0, rightStartRows = 0;
  const fonts = new Set();

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { width } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    // Group text items into visual rows by their y position.
    const rowMap = new Map();
    for (const it of content.items) {
      if (!it.str || !it.str.trim()) continue;
      fonts.add(it.fontName);
      const y = Math.round(it.transform[5] / 3) * 3;
      if (!rowMap.has(y)) rowMap.set(y, []);
      rowMap.get(y).push({ x: it.transform[4], str: it.str, w: it.width });
    }
    const ys = [...rowMap.keys()].sort((a, b) => b - a);
    for (const y of ys) {
      const items = rowMap.get(y).sort((a, b) => a.x - b.x);
      rows++;
      if (items[0].x > width * 0.45) rightStartRows++;
      let line = "", lastEnd = null;
      for (const it of items) {
        if (lastEnd !== null) line += it.x - lastEnd > 25 ? "   " : (it.x - lastEnd > 1 && !line.endsWith(" ") ? " " : "");
        line += it.str;
        lastEnd = it.x + it.w;
      }
      lines.push(line.trim());
    }

    try {
      const ops = await page.getOperatorList();
      const { OPS } = pdfjs;
      images += ops.fnArray.filter((f) => f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject).length;
    } catch { /* operator list is best-effort */ }
  }

  return {
    text: lines.join("\n"),
    meta: { type: "pdf", pages: doc.numPages, images, fonts: fonts.size, twoColumn: rows > 15 && rightStartRows / rows > 0.2 },
  };
}

// ---------------------------------------------------------------------------

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const DATE_RANGE = new RegExp(
  `(?:${MON}\\s*,?\\s*|(\\d{1,2})[/.-])?((?:19|20)\\d{2})\\s*(?:-|–|—|to|until|till)\\s*` +
  `(?:(?:${MON}\\s*,?\\s*|(\\d{1,2})[/.-])?((?:19|20)\\d{2})|(present|current|now|today|date|ongoing))`, "gi");

function monthIndex(name, num) {
  if (name) return MONTHS[name.slice(0, 3).toLowerCase()] ?? 0;
  if (num) return Math.min(11, Math.max(0, parseInt(num, 10) - 1));
  return null;
}

/** Total years of experience from date ranges, overlaps merged. */
export function yearsFromText(text, now = new Date()) {
  const spans = [];
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  for (const m of text.matchAll(DATE_RANGE)) {
    const sm = monthIndex(m[1], m[2]) ?? 0;
    const start = parseInt(m[3], 10) * 12 + sm;
    const end = m[7] ? nowIdx : parseInt(m[6], 10) * 12 + (monthIndex(m[4], m[5]) ?? 11);
    if (start <= end && end <= nowIdx + 1 && start > 1980 * 12) spans.push([start, end + 1]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let months = 0, cur = null;
  for (const s of spans) {
    if (!cur || s[0] > cur[1]) { if (cur) months += cur[1] - cur[0]; cur = [...s]; }
    else cur[1] = Math.max(cur[1], s[1]);
  }
  if (cur) months += cur[1] - cur[0];
  return Math.round((months / 12) * 10) / 10;
}

function headingFor(line) {
  const h = line.replace(/[:|]+\s*$/, "").trim();
  if (h.length > 40 || h.split(/\s+/).length > 5) return null;
  for (const [name, re] of Object.entries(RESUME_SECTIONS)) if (re.test(h)) return name;
  return null;
}

export function analyzeResume(text, meta = {}) {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const lineSection = [];
  const headings = {};
  let section = "header";
  lines.forEach((line, i) => {
    const h = line && headingFor(line);
    if (h) { section = h; headings[h] ??= i; }
    lineSection.push(h ? "heading" : section);
  });

  const hasSections = Object.keys(headings).length > 0;
  const bySection = (names) => lines.filter((_, i) => names.includes(lineSection[i])).join("\n");
  const evidenceText = hasSections ? bySection(["experience", "projects", "summary", "header"]) : text;
  const skillsText = hasSections ? bySection(["skills", "certifications"]) : "";
  const expText = hasSections && headings.experience !== undefined ? bySection(["experience"]) : text;

  // Bullet-like lines in the experience/projects part: candidates for rewriting.
  const bullets = [];
  lines.forEach((line, i) => {
    const sec = lineSection[i];
    if ((hasSections && !["experience", "projects"].includes(sec)) || line.length < 30) return;
    if (/^[A-Z][\w&.,' -]+\s{2,}/.test(line) && line.length < 70) return; // job header row
    if (/^\S+@\S+$|linkedin\.com|^\+?\d[\d\s()-]{8,}$/i.test(line)) return;
    if (line.split(/\s+/).length < 6) return;
    bullets.push({ index: i, text: line.replace(/^[•·▪●◦\-–*>]\s*/, "") });
  });

  const words = text.split(/\s+/).filter(Boolean).length;
  const quantified = bullets.filter((b) => /\d|%|\$/.test(b.text)).length;
  const weak = bullets.filter((b) => WEAK_PHRASES.some(([re]) => re.test(b.text))).length;
  let degree = 0;
  for (const d of DEGREES) if (d.re.test(bySection(["education"]) || text)) degree = Math.max(degree, d.level);

  return {
    text, lines, lineSection, headings, hasSections, meta, bullets,
    stems: stemTokens(text),
    skills: findSkills(text),
    evidenceSkills: findSkills(evidenceText),
    skillsSectionSkills: findSkills(skillsText),
    years: yearsFromText(expText),
    degree,
    words,
    quantifiedRatio: bullets.length ? quantified / bullets.length : 0,
    weakCount: weak,
    contact: {
      email: /[\w.+-]+@[\w-]+\.[\w.-]+/.test(text),
      phone: /(\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/.test(text),
      linkedin: /linkedin\.com\/in\//i.test(text),
    },
  };
}
