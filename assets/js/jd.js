// Job-description analysis: keep only what the job asks for (duties, requirements),
// drop company pitch, perks and legal text, then pull out skills, keyphrases,
// title, years and degree requirements.
import {
  COMPANY_SENTENCE, DEGREES, GENERIC_JD_WORDS, JD_DROP_HEADINGS, JD_DUTY_HEADINGS,
  JD_PREFERRED_HEADINGS, JD_REQUIRED_HEADINGS, SOFT_SKILLS, STOPWORDS,
} from "./lexicon.js";
import { findSkills, sentences, stem, tokens } from "./text.js";

const KEEP_ABOUT = /about (you|the role|the job|the position|this role|the opportunity)/i;
const WEIGHT = { required: 1.5, preferred: 0.7, duty: 1.0, intro: 0.9, other: 1.0 };

function classifyHeading(line) {
  const h = line.replace(/[:\-–—#*]+\s*$/, "").replace(/^[#*\s]+/, "").trim();
  const words = h.split(/\s+/).length;
  const looksLikeHeading = h.length <= 60 && words <= 8 &&
    (/[:]\s*$/.test(line) || /^#+\s/.test(line) || (!/[.,;]$/.test(h) && (h === h.toUpperCase() || words <= 5)));
  if (!looksLikeHeading) return null;
  if (KEEP_ABOUT.test(h)) return /you/i.test(h) ? "required" : "duty";
  if (JD_PREFERRED_HEADINGS.some((r) => r.test(h))) return "preferred";
  if (JD_REQUIRED_HEADINGS.some((r) => r.test(h))) return "required";
  if (JD_DUTY_HEADINGS.some((r) => r.test(h))) return "duty";
  if (JD_DROP_HEADINGS.some((r) => r.test(h))) return "drop";
  return null;
}

function lineWeight(sectionType, sentence) {
  let w = WEIGHT[sectionType] ?? 1;
  if (/\b(preferred|nice to have|bonus|a plus|is a plus|ideally|desirable|familiarity with)\b/i.test(sentence)) w = Math.min(w, 0.7);
  else if (/\b(required|must|minimum|at least|proficien|expert|deep|strong)\b/i.test(sentence)) w = Math.max(w, 1.5);
  return w;
}

function isCompanyTalk(sentence, sectionType, hasSkill) {
  if (COMPANY_SENTENCE.test(sentence)) return true;
  if (sectionType === "required" || sectionType === "preferred" || hasSkill) return false;
  // "We/our" sentences with no "you" are usually about the employer.
  return /\b(we|our|us)\b/i.test(sentence) && !/\byou('|r)?\b/i.test(sentence) && !/\b(looking for|seeking|hiring)\b/i.test(sentence);
}

function extractTitle(raw) {
  const lines = raw.split(/\n/).map((l) => l.trim()).filter(Boolean);
  for (const l of lines.slice(0, 15)) {
    const m = l.match(/^(job title|position|role|title|job)\s*[:\-–]\s*(.{3,80})$/i);
    if (m) return clean(m[2]);
  }
  const m = raw.match(/\b(?:looking for|seeking|hiring)\s+(?:an?|our next|a talented|an experienced)?\s*([A-Z][\w+#./-]*(?:\s+[A-Z(][\w+#./()-]*){0,5})/);
  const first = lines[0];
  if (first && first.length <= 80 && first.split(/\s+/).length <= 10 && !/[.!?]$/.test(first) && !classifyHeading(first)
      && !/^(about|we|our|at)\b/i.test(first)) return clean(first);
  if (m) return clean(m[1]);
  return "";
  function clean(t) { return t.replace(/\s*[-–|@(].*$/, "").replace(/[*#]/g, "").trim(); }
}

function extractYears(sents) {
  let req = null;
  const re = /(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?\+?\s*(?:years?|yrs?)/gi;
  for (const s of sents) {
    if (!/experience|exp\b|working|professional|industry/i.test(s.text)) continue;
    for (const m of s.text.matchAll(re)) {
      const n = parseInt(m[1], 10);
      if (n > 0 && n <= 15 && s.weight >= 0.9) req = Math.max(req ?? 0, n);
    }
  }
  return req;
}

function extractDegree(sents) {
  let best = null;
  for (const s of sents) {
    if (!/degree|bachelor|master|ph\.?d|b\.?s\.?|m\.?s\.?|graduate|diploma/i.test(s.text)) continue;
    for (const d of DEGREES) {
      if (d.re.test(s.text)) {
        const preferred = s.weight < 1;
        if (!best || d.level < best.level) best = { level: d.level, label: d.label, preferred };
      }
    }
  }
  return best;
}

function extractKeyphrases(sents, skillWords) {
  const scores = new Map();
  for (const s of sents) {
    const chunks = s.text.toLowerCase().split(/[,;:()|/•]|\band\b|\bor\b|\bwith\b|\bto\b|\bfor\b|\bin\b|\bof\b/);
    for (const chunk of chunks) {
      const toks = tokens(chunk).filter((t) => !/\d/.test(t));
      for (let n = 1; n <= 3; n++) {
        for (let i = 0; i + n <= toks.length; i++) {
          const gram = toks.slice(i, i + n);
          const first = gram[0], last = gram[n - 1];
          if ([first, last].some((t) => STOPWORDS.has(t) || GENERIC_JD_WORDS.has(t) || t.length < 3)) continue;
          if (gram.some((t) => STOPWORDS.has(t))) continue;
          if (gram.every((t) => skillWords.has(t))) continue; // already scored as a skill
          const key = gram.join(" ");
          const prev = scores.get(key) || { phrase: key, stems: gram.map(stem), score: 0, count: 0, weight: 0, context: s.text };
          prev.count++;
          prev.weight = Math.max(prev.weight, s.weight);
          prev.score += s.weight * (1 + 0.6 * (n - 1));
          scores.set(key, prev);
        }
      }
    }
  }
  const cands = [...scores.values()]
    .filter((c) => (c.stems.length > 1 ? c.count >= 1 && c.score >= 1.5 : c.score >= 1.5))
    .sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of cands) {
    // Skip phrases that overlap one already picked (avoids "data", "data pipelines", "pipelines").
    const overlaps = picked.some((p) => {
      const a = p.stems.join(" "), b = c.stems.join(" ");
      return a.includes(b) || b.includes(a);
    });
    if (!overlaps) picked.push(c);
    if (picked.length >= 18) break;
  }
  return picked;
}

export function analyzeJD(raw) {
  const lines = raw.replace(/\r/g, "").split("\n");
  let section = "intro";
  const kept = [], dropped = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const heading = classifyHeading(t);
    if (heading) {
      section = heading;
      (section === "drop" ? dropped : kept).push({ text: t, heading: true, section });
      continue;
    }
    if (classifyHeading(t) === null && t.length <= 40 && /:$/.test(t)) {
      section = "other"; // unknown labelled section: keep but neutral weight
    }
    for (const s of sentences(t)) {
      const hasSkill = findSkills(s).size > 0;
      if (section === "drop" || isCompanyTalk(s, section, hasSkill)) dropped.push({ text: s, section });
      else kept.push({ text: s, section, weight: lineWeight(section, s) });
    }
  }

  const body = kept.filter((k) => !k.heading);

  // Skills, weighted by where/how often they are asked for.
  const skillMap = new Map();
  for (const s of body) {
    for (const [name, hit] of findSkills(s.text)) {
      const prev = skillMap.get(name);
      if (!prev) skillMap.set(name, { name, form: hit.form, weight: s.weight, mentions: 1, context: s.text });
      else {
        prev.mentions++;
        if (s.weight > prev.weight) { prev.weight = s.weight; prev.context = s.text; }
      }
    }
  }
  const skills = [...skillMap.values()].map((s) => {
    let w = s.weight * (1 + Math.min(s.mentions - 1, 3) * 0.2);
    if (SOFT_SKILLS.has(s.name)) w *= 0.35;
    return { ...s, weight: +w.toFixed(2), required: s.weight >= 1.5, soft: SOFT_SKILLS.has(s.name) };
  }).sort((a, b) => b.weight - a.weight);

  const skillWords = new Set(skills.flatMap((s) => tokens(s.form)));
  const title = extractTitle(raw);
  const phraseSource = body.filter((s) => s.text !== title && !(title && s.text.startsWith(title)));

  return {
    raw,
    title,
    kept,
    dropped,
    skills,
    keyphrases: extractKeyphrases(phraseSource, skillWords),
    years: extractYears(body),
    degree: extractDegree(body),
  };
}
