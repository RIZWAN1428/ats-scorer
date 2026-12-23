// Resume ↔ JD match score. Modelled on how modern ATS rank candidates:
// hard-skill coverage (with evidence), keyword search hits, title match,
// knockout requirements (years, degree) and how cleanly the resume parses.
import { SENIORITY } from "./lexicon.js";
import { clamp, containsPhrase, stem, tokens } from "./text.js";

export const WEIGHTS = { skills: 38, keywords: 22, title: 10, experience: 13, education: 7, format: 10 };

export const LABELS = {
  skills: "Hard skills", keywords: "Keywords", title: "Job title",
  experience: "Experience", education: "Education", format: "Parse quality",
};

function scoreSkills(jd, r) {
  if (!jd.skills.length) return { score: null, items: [] };
  let got = 0, total = 0;
  const items = jd.skills.map((s) => {
    const any = r.skills.get(s.name);
    let credit = 0, where = "missing";
    if (any) {
      const inEvidence = r.evidenceSkills.has(s.name);
      credit = inEvidence || !r.hasSections ? 1 : 0.8;
      where = inEvidence || !r.hasSections ? "experience" : "skills list";
      // Literal-match ATS search (Greenhouse, Lever) won't find "k8s" when the JD says "Kubernetes".
      const exact = any.form.toLowerCase() === s.form.toLowerCase();
      if (!exact) credit *= 0.85;
      return { ...s, found: true, credit, where, resumeForm: any.form, exact };
    }
    return { ...s, found: false, credit, where };
  });
  for (const it of items) { got += it.weight * it.credit; total += it.weight; }
  return { score: (got / total) * 100, items };
}

function scoreKeywords(jd, r) {
  if (!jd.keyphrases.length) return { score: null, items: [] };
  let got = 0, total = 0;
  const items = jd.keyphrases.map((k) => {
    const found = containsPhrase(r.stems, k.stems);
    // Partial credit for multi-word phrases when every word appears somewhere.
    const partial = !found && k.stems.length > 1 && k.stems.every((s) => r.stems.includes(s));
    const credit = found ? 1 : partial ? 0.5 : 0;
    got += k.weight * credit; total += k.weight;
    return { ...k, found, partial, credit };
  });
  return { score: (got / total) * 100, items };
}

export function titleCore(title) {
  return tokens(title).filter((t) => !SENIORITY.has(t) && t.length > 1);
}

function scoreTitle(jd, r) {
  const core = titleCore(jd.title);
  if (!core.length) return { score: null };
  const phrase = core.map(stem);
  if (containsPhrase(r.stems, phrase)) return { score: 100, note: `"${jd.title}" appears on your resume.` };
  const hits = phrase.filter((p) => r.stems.includes(p)).length;
  const score = (hits / phrase.length) * 70;
  const note = hits === phrase.length ? `The words of "${jd.title}" appear, but not as the exact title.`
    : hits ? `Partial title match (${hits} of ${phrase.length} words).` : `Your resume never mentions "${jd.title}".`;
  return { score, note };
}

function scoreExperience(jd, r) {
  if (!jd.years) return { score: null };
  const has = r.years;
  if (has >= jd.years) return { score: 100, note: `${has} yrs found, ${jd.years}+ asked.` };
  return { score: clamp((has / jd.years) * 100, 15), note: `${has} yrs found, ${jd.years}+ asked.` };
}

function scoreEducation(jd, r) {
  if (!jd.degree) return { score: null };
  if (r.degree >= jd.degree.level) return { score: 100, note: `${jd.degree.label} requirement met.` };
  const score = jd.degree.preferred ? 70 : r.degree ? 50 : 25;
  return { score, note: `${jd.degree.label} ${jd.degree.preferred ? "preferred" : "required"}; not found on resume.` };
}

export function formatChecks(r) {
  const m = r.meta || {};
  const checks = [
    { id: "email", label: "Email address", ok: r.contact.email, weight: 12, fix: "Add an email address in the header as plain text." },
    { id: "phone", label: "Phone number", ok: r.contact.phone, weight: 8, fix: "Add a phone number in the header." },
    { id: "exp", label: "\"Experience\" section heading", ok: r.headings.experience !== undefined, weight: 16, fix: "Use a standard heading: \"Experience\" or \"Work Experience\"." },
    { id: "edu", label: "\"Education\" section heading", ok: r.headings.education !== undefined, weight: 8, fix: "Add an \"Education\" section with a standard heading." },
    { id: "skills", label: "\"Skills\" section heading", ok: r.headings.skills !== undefined, weight: 12, fix: "Add a \"Skills\" section listing tools and technologies as plain comma-separated text." },
    { id: "text", label: "Text is machine-readable", ok: r.words >= 150, weight: 14, fix: "Very little text could be read. Export from Word/Google Docs as a text PDF, not a scan or image." },
    { id: "length", label: "Length 300–1,200 words", ok: r.words >= 300 && r.words <= 1200, weight: 5, fix: r.words < 300 ? "Resume is thin. Add detail to your most relevant roles." : "Resume is long. Trim older or unrelated roles." },
    { id: "metrics", label: "Bullets with numbers (30%+)", ok: r.quantifiedRatio >= 0.3, weight: 10, fix: "Add numbers to bullets: %, $, time saved, users, scale." },
    { id: "verbs", label: "Strong action verbs", ok: r.weakCount <= 1, weight: 5, fix: "Replace \"Responsible for\", \"Worked on\", \"Helped\" with direct verbs." },
  ];
  if (m.type === "pdf") {
    checks.push(
      { id: "columns", label: "Single-column layout", ok: !m.twoColumn, weight: 6, fix: "Two-column layouts get read out of order by many parsers. Use one column." },
      { id: "images", label: "No images or icons", ok: m.images === 0, weight: 2, fix: `Found ${m.images} image(s). Icons, photos and logos are ignored or garble parsing.` },
      { id: "pages", label: "1–2 pages", ok: m.pages <= 2, weight: 2, fix: `${m.pages} pages. Keep it to 2 at most.` },
    );
  }
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const got = checks.reduce((a, c) => a + (c.ok ? c.weight : 0), 0);
  return { score: (got / total) * 100, checks };
}

export function labelFor(score) {
  if (score >= 80) return { text: "Strong match", tone: "good" };
  if (score >= 65) return { text: "Good match", tone: "ok" };
  if (score >= 50) return { text: "Fair match", tone: "warn" };
  return { text: "Low match", tone: "bad" };
}

export function scoreMatch(jd, r) {
  const parts = {
    skills: scoreSkills(jd, r),
    keywords: scoreKeywords(jd, r),
    title: scoreTitle(jd, r),
    experience: scoreExperience(jd, r),
    education: scoreEducation(jd, r),
    format: formatChecks(r),
  };
  let sum = 0, wsum = 0;
  for (const [k, p] of Object.entries(parts)) {
    if (p.score == null) continue;
    sum += p.score * WEIGHTS[k]; wsum += WEIGHTS[k];
  }
  const total = wsum ? Math.round((sum / wsum) * 10) / 10 : 0;

  const knockouts = [];
  const missingRequired = parts.skills.items.filter((s) => s.required && !s.found && !s.soft);
  if (missingRequired.length) knockouts.push(`Missing required: ${missingRequired.map((s) => s.name).join(", ")}`);
  if (jd.years && r.years < jd.years * 0.7) knockouts.push(`Experience: ${r.years} yrs vs ${jd.years}+ required`);
  if (jd.degree && !jd.degree.preferred && r.degree < jd.degree.level) knockouts.push(`${jd.degree.label} degree required`);

  return { total, label: labelFor(total), parts, knockouts };
}
