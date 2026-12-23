// Small text helpers: tokenizing, light stemming, skill matching.
import { SKILLS, STOPWORDS } from "./lexicon.js";

export const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lowercase word tokens, keeping tech characters like c++, c#, node.js. */
export function tokens(text) {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#./-]*[a-z0-9+#]|[a-z0-9]/g) || [])
    .map((t) => t.replace(/[./-]+$/, ""));
}

/** Very light stemmer: enough to match develop/developed/developing/development. */
export function stem(word) {
  let w = word.toLowerCase();
  if (w.length <= 4) return w;
  for (const suf of ["ational", "ization", "ations", "ation", "ments", "ment", "ings", "ing", "ies", "ers", "er", "ed", "es", "s"]) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) {
      w = w.slice(0, -suf.length);
      if (suf === "ies") w += "y";
      break;
    }
  }
  if (w.endsWith("e") && w.length > 4) w = w.slice(0, -1);
  return w.replace(/(.)\1$/, "$1");
}

export const stemTokens = (text) => tokens(text).map(stem);

export function contentTokens(text) {
  return tokens(text).filter((t) => t.length > 1 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

/** Split into lines, then into sentences (keeps bullets as their own unit). */
export function sentences(text) {
  return text.split(/\n+/).flatMap((line) => line.split(/(?<=[.!?;])\s+(?=[A-Z])/))
    .map((s) => s.replace(/^[\s•·▪●◦\-–*>]+/, "").trim()).filter(Boolean);
}

// Pre-compile one regex per alias.
const lowerBoundary = (a) => new RegExp(`(?<![a-z0-9+#]|[a-z0-9]\\.)${escapeRe(a)}(?![a-z0-9+#]|\\.[a-z0-9])`, "i");
const caseBoundary = (a) => new RegExp(`(?<![A-Za-z0-9+#])${escapeRe(a)}(?![A-Za-z0-9+#-])`);
const COMPILED = SKILLS.map((s) => ({
  ...s,
  forms: [
    ...s.alias.map((a) => ({ text: a, re: lowerBoundary(a) })),
    ...s.cs.map((a) => ({ text: a, re: caseBoundary(a) })),
  ],
}));

/**
 * Find skills in text. Returns Map<canonical name, { form, index }>.
 * `form` is the exact surface text matched (e.g. "k8s" for Kubernetes).
 */
export function findSkills(text) {
  const found = new Map();
  for (const s of COMPILED) {
    for (const f of s.forms) {
      const m = f.re.exec(text);
      if (m) {
        const prev = found.get(s.name);
        if (!prev || m.index < prev.index) found.set(s.name, { form: m[0], index: m.index, canonical: f.text === s.alias[0] });
      }
    }
  }
  return found;
}

/** Does `text` contain skill `name` (any alias)? Returns the matched form or null. */
export function skillForms(name) {
  return COMPILED.find((s) => s.name === name)?.forms || [];
}

/** Does the stemmed phrase appear as a contiguous run in the stemmed token list? */
export function containsPhrase(stemmedHaystack, stemmedPhrase) {
  const n = stemmedPhrase.length;
  outer: for (let i = 0; i + n <= stemmedHaystack.length; i++) {
    for (let j = 0; j < n; j++) if (stemmedHaystack[i + j] !== stemmedPhrase[j]) continue outer;
    return true;
  }
  return false;
}

export const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
