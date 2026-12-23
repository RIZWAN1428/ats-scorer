// LaTeX resume support (Overleaf). Converts .tex to plain text line by line
// (same line count, so plain line i == source line i) and keeps a map from each
// plain character back to its source position. That lets suggestions computed
// on plain text be written back into the LaTeX without touching its formatting.

export const isLatex = (s) => /\\documentclass|\\begin\{document\}|\\section\*?\{|\\resumeItem/.test(s);

// Commands whose brace/bracket arguments are layout, not text: drop them entirely.
const DROP_ALL_ARGS = new Set(["begin", "end", "vspace", "hspace", "setlength", "addtolength", "titleformat", "titlespacing",
  "newcommand", "renewcommand", "pagestyle", "fancyhf", "includegraphics", "label", "input", "usepackage", "documentclass",
  "color", "definecolor", "fontsize", "geometry", "raisebox", "rule", "setlist", "linespread", "pdfgentounicode", "newenvironment"]);
// Commands whose FIRST argument is not text (URL, colour), the rest is.
const DROP_FIRST_ARG = new Set(["href", "textcolor", "colorbox", "hyperlink"]);
const SYMBOLS = { "%": "%", "&": "&", "$": "$", "#": "#", "_": "_", "{": "{", "}": "}", ",": " ", " ": " ", ";": " ", "\\": " ", "-": "" };

/** Convert one LaTeX line. Returns { text, map } where map[k] = source index of text[k]. */
export function convertLine(src) {
  const out = [], map = [];
  const emit = (s, at) => { for (const ch of s) { out.push(ch); map.push(at); } };
  let i = 0;

  const skipGroup = () => { // skip one {...} or [...] starting at i (after spaces); returns false if none
    let j = i;
    while (src[j] === " ") j++;
    const open = src[j];
    if (open !== "{" && open !== "[") return false;
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    for (; j < src.length; j++) {
      if (src[j] === "\\") { j++; continue; }
      if (src[j] === open) depth++;
      else if (src[j] === close && --depth === 0) { i = j + 1; return true; }
    }
    i = src.length; return true;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === "%") break; // comment
    if (c === "\\") {
      const next = src[i + 1] ?? "";
      if (/[a-zA-Z@]/.test(next)) {
        let j = i + 1;
        while (j < src.length && /[a-zA-Z@*]/.test(src[j])) j++;
        const name = src.slice(i + 1, j).replace(/\*$/, "");
        i = j;
        if (DROP_ALL_ARGS.has(name)) { while (skipGroup()); continue; }
        if (DROP_FIRST_ARG.has(name)) { skipGroup(); continue; }
        if (name === "item") { while (src[i] === "[") skipGroup(); continue; }
        if (name === "textbar") { emit("|", i - 1); continue; }
        if (name === "LaTeX" || name === "TeX") { emit(name, i - name.length - 1); continue; }
        // Any other command (\textbf, \resumeItem, \section, \faPhone…): drop the name, keep its text.
        continue;
      }
      if (next in SYMBOLS) { emit(SYMBOLS[next], i + 1); i += 2; continue; }
      i += 2; continue;
    }
    if (c === "{") { i++; continue; }
    if (c === "}") {
      // "}{" between arguments (e.g. \resumeSubheading{Role}{Dates}) becomes a column gap.
      let j = i + 1;
      while (src[j] === " ") j++;
      if (src[j] === "{" && !/^[:,.;]/.test(src[j + 1] ?? "") && out.length && out.at(-1) !== " ") emit("   ", i);
      i++; continue;
    }
    if (c === "&") { emit("   ", i); i++; continue; } // tabular column
    if (c === "$") { i++; continue; }
    if (c === "~") { emit(" ", i); i++; continue; }
    if (c === "-" && src[i + 1] === "-") {
      const n = src[i + 2] === "-" ? 3 : 2;
      emit(n === 3 ? "—" : "–", i); i += n; continue;
    }
    emit(c, i); i++;
  }

  // Collapse runs of 4+ spaces, then trim, keeping the map aligned.
  let text = "", m = [];
  for (let k = 0; k < out.length; k++) {
    if (out[k] === " " && text.endsWith("   ")) continue;
    text += out[k]; m.push(map[k]);
  }
  const lead = text.length - text.trimStart().length;
  const trimmed = text.trim();
  return { text: trimmed, map: m.slice(lead, lead + trimmed.length) };
}

function bodyRange(lines) {
  const start = lines.findIndex((l) => /\\begin\{document\}/.test(l));
  const end = lines.findIndex((l) => /\\end\{document\}/.test(l));
  return { start: start < 0 ? -1 : start, end: end < 0 ? lines.length : end };
}

/** Whole document → plain text with the same number of lines (preamble lines are blank). */
export function latexToText(source) {
  const lines = source.replace(/\r/g, "").split("\n");
  const { start, end } = bodyRange(lines);
  return lines.map((l, i) => (i <= start || i >= end ? "" : convertLine(l).text)).join("\n");
}

export function escapeLatex(s) {
  return s.replace(/\\/g, "\\textbackslash{}").replace(/([%&$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}").replace(/–/g, "--").replace(/—/g, "---");
}

/** Rewrite one source line so its plain text goes from what it is now to `newPlain`. */
export function patchLine(srcLine, newPlain) {
  const { text, map } = convertLine(srcLine);
  if (text === newPlain) return srcLine;
  if (!text) return srcLine + escapeLatex(newPlain);
  let i = 0; while (i < text.length && text[i] === newPlain[i]) i++;
  let j = 0; while (j < text.length - i && j < newPlain.length - i && text[text.length - 1 - j] === newPlain[newPlain.length - 1 - j]) j++;
  const mid = escapeLatex(newPlain.slice(i, newPlain.length - j));
  const after = (k) => map[k - 1] + 1; // source position right after plain char k-1
  const n = text.length;
  let from, to;
  if (i === n - j) { from = to = i > 0 ? after(i) : map[0]; } // pure insertion
  else { from = map[i]; to = after(n - j); }
  return srcLine.slice(0, from) + mid + srcLine.slice(to);
}
