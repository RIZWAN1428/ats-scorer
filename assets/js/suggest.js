// Turns a score into concrete edits: "change this line to this", each with the
// score gain it would give (measured by re-scoring the edited resume).
import { PHRASE_VERBS, WEAK_PHRASES, pastTense } from "./lexicon.js";
import { analyzeResume } from "./resume.js";
import { escapeLatex, latexToText, patchLine } from "./latex.js";
import { scoreMatch } from "./scorer.js";
import { contentTokens, escapeRe, stem } from "./text.js";

/** Same edits, written into LaTeX source (Overleaf) instead of plain text. Formatting is kept. */
export function applyEditsTex(source, edits) {
  const lines = source.replace(/\r/g, "").split("\n");
  for (const e of edits.filter((x) => x.kind === "replace")) {
    const plain = latexToText(lines.join("\n")).split("\n")[e.index];
    lines[e.index] = patchLine(lines[e.index], e.apply(plain));
  }
  const inserts = edits.filter((e) => e.kind === "insert");
  if (inserts.length) {
    const r = analyzeResume(latexToText(lines.join("\n")));
    const docEnd = lines.findIndex((l) => /\\end\{document\}/.test(l));
    const plan = inserts.map((e) => {
      const start = r.headings[e.section];
      const text = escapeLatex(e.text);
      if (start !== undefined) {
        let end = start;
        while (end + 1 < lines.length && r.lineSection[end + 1] === e.section) end++;
        return { at: end + 1, lines: [text] };
      }
      const name = e.section === "summary" ? "Summary" : e.heading || "Skills";
      if (e.section === "summary") {
        const first = Math.min(...Object.values(r.headings), docEnd < 0 ? lines.length : docEnd);
        return { at: first, lines: [`\\section{${name}}`, text, ""] };
      }
      return { at: docEnd < 0 ? lines.length : docEnd, lines: [`\\section{${name}}`, text, ""] };
    });
    plan.sort((a, b) => b.at - a.at).forEach((p) => lines.splice(p.at, 0, ...p.lines));
  }
  return lines.join("\n");
}

// Word a skill the way the JD does (ATS keyword search is literal): "data pipelines", not "ETL".
const jdTerm = (s) => {
  const f = s.form.toLowerCase(), n = s.name.toLowerCase();
  if (f === n || n.includes(f)) return s.name; // "event-driven" is a fragment of "Event-driven architecture"
  return s.form.charAt(0).toUpperCase() + s.form.slice(1);
};

const withPhrase = (line, phrase) => {
  const end = /[.;]$/.test(line) ? "." : "";
  return `${line.replace(/[.;]\s*$/, "")}, ${phrase}${end}`;
};

/** Apply edits to resume text. Replacements compose; inserts are placed after. */
export function applyEdits(text, edits) {
  const lines = text.replace(/\r/g, "").split("\n");
  const r = analyzeResume(text);
  for (const e of edits) if (e.kind === "replace") lines[e.index] = e.apply(lines[e.index]);

  const inserts = edits.filter((e) => e.kind === "insert");
  const plan = [];
  for (const e of inserts) {
    const start = r.headings[e.section];
    if (start !== undefined) {
      let end = start;
      while (end + 1 < lines.length && r.lineSection[end + 1] === e.section) end++;
      plan.push({ at: end + 1, lines: [e.text] });
    } else if (e.section === "summary") {
      const firstHeading = Math.min(...Object.values(r.headings), lines.length);
      plan.push({ at: firstHeading, lines: ["Summary", e.text, ""] });
    } else {
      plan.push({ at: lines.length, lines: ["", e.heading || "Skills", e.text] });
    }
  }
  plan.sort((a, b) => b.at - a.at).forEach((p) => lines.splice(p.at, 0, ...p.lines));
  return lines.join("\n");
}

function makeBulletPicker(r) {
  const used = new Map();
  const bStems = r.bullets.map((b) => new Set(contentTokens(b.text).map(stem)));
  return (context) => {
    if (!r.bullets.length) return null;
    const ctx = contentTokens(context).map(stem);
    let best = null, bestScore = -Infinity;
    r.bullets.forEach((b, i) => {
      const overlap = ctx.filter((c) => bStems[i].has(c)).length;
      const s = overlap - (used.get(i) || 0) * 1.5 - i * 0.01;
      if (s > bestScore) { bestScore = s; best = i; }
    });
    used.set(best, (used.get(best) || 0) + 1);
    return r.bullets[best];
  };
}

function skillsLine(r) {
  let best = null, count = 0;
  r.lines.forEach((line, i) => {
    if (r.lineSection[i] !== "skills" || !line) return;
    const n = (line.match(/,/g) || []).length + 1;
    if (n > count) { count = n; best = i; }
  });
  return best;
}

export function buildSuggestions(jd, r, result) {
  const cards = [];
  const pickBullet = makeBulletPicker(r);
  const sLine = skillsLine(r);
  const { skills, keywords, title } = result.parts;

  // 1. Missing hard skills: add to Skills list, and prove required ones in a bullet.
  const missing = skills.items.filter((s) => !s.found).sort((a, b) => b.weight - a.weight).slice(0, 10);
  if (missing.length && sLine === null) {
    const list = missing.filter((s) => !s.soft).map(jdTerm);
    if (list.length) cards.push({
      type: "skill", priority: 3, title: "Add a Skills section",
      why: `The JD asks for ${list.join(", ")}. ATS keyword search looks for a plain Skills list first.`,
      edits: [{ kind: "insert", section: "skills", heading: "Skills", text: list.join(", "), before: "", after: `Skills\n${list.join(", ")}` }],
      honest: true,
    });
  }
  const optional = missing.filter((s) => !s.required && !s.soft);
  if (sLine !== null && optional.length) {
    const names = optional.map(jdTerm).join(", ");
    const before = r.lines[sLine];
    const add = (l) => `${l.replace(/[,.;\s]+$/, "")}, ${names}`;
    cards.push({
      type: "skill", priority: 2, title: `Add to Skills: ${names}`,
      why: "Also mentioned in the JD. Add only the ones you have actually used.",
      edits: [{ kind: "replace", index: sLine, apply: add, before, after: add(before) }], honest: true,
    });
  }
  for (const s of missing) {
    if (sLine !== null && !s.required && !s.soft) continue; // grouped above
    const edits = [];
    if (sLine !== null && !s.soft) {
      const before = r.lines[sLine];
      edits.push({ kind: "replace", index: sLine, apply: (l) => `${l.replace(/[,.;\s]+$/, "")}, ${jdTerm(s)}`, before, after: `${before.replace(/[,.;\s]+$/, "")}, ${jdTerm(s)}` });
    }
    if (s.required || s.soft || sLine === null) {
      const b = pickBullet(s.context);
      if (b) {
        const phrase = s.soft ? `collaborating cross-functionally (${s.name.toLowerCase()})` : `using ${jdTerm(s)}`;
        edits.push({ kind: "replace", index: b.index, apply: (l) => withPhrase(l, phrase), before: b.text, after: withPhrase(b.text, phrase) });
      }
    }
    if (!edits.length) continue;
    cards.push({
      type: "skill", priority: s.required ? 3 : 2,
      title: `${s.required ? "Required" : "Asked for"}: ${s.name}`,
      why: `JD: “${trim(s.context)}”`,
      edits, honest: true,
    });
  }

  // 2. Same skill, different wording: use the JD's exact term.
  for (const s of skills.items.filter((x) => x.found && !x.exact)) {
    const re = new RegExp(`(?<![A-Za-z0-9+#])${escapeRe(s.resumeForm)}(?![A-Za-z0-9+#])`, "i");
    const idx = r.lines.findIndex((l) => re.test(l));
    if (idx < 0) continue;
    const jdTerm = s.form;
    const fix = (l) => l.replace(re, (m) => `${jdTerm} (${m})`);
    cards.push({
      type: "wording", priority: 2, title: `Use the JD's term: “${jdTerm}”`,
      why: `You wrote “${s.resumeForm}”. Literal keyword search (Greenhouse, Lever) won't match it to “${jdTerm}”.`,
      edits: [{ kind: "replace", index: idx, apply: fix, before: r.lines[idx], after: fix(r.lines[idx]) }],
    });
  }

  // 3. Missing JD keyphrases: weave into the most related bullet.
  for (const k of keywords.items.filter((x) => !x.found).sort((a, b) => b.weight - a.weight).slice(0, 6)) {
    const b = pickBullet(k.context);
    if (!b) break;
    const [first, ...rest] = k.phrase.split(" ");
    const phrase = PHRASE_VERBS.has(first) ? `and ${pastTense(first)} ${rest.join(" ")}` : `including ${k.phrase}`;
    cards.push({
      type: "keyword", priority: k.weight >= 1.5 ? 2 : 1, title: `Work in “${k.phrase}”`,
      why: `JD: “${trim(k.context)}”`,
      edits: [{ kind: "replace", index: b.index, apply: (l) => withPhrase(l, phrase), before: b.text, after: withPhrase(b.text, phrase) }],
      honest: true,
    });
  }

  // 4. Title + tailored summary.
  if (jd.title && title.score != null && title.score < 100) {
    const top = skills.items.filter((s) => s.found && !s.soft).slice(0, 3).map((s) => s.name);
    const yrs = r.years >= 1 ? ` with ${Math.floor(r.years)}+ years of experience` : "";
    const focus = top.length ? ` in ${top.length > 1 ? top.slice(0, -1).join(", ") + " and " + top.at(-1) : top[0]}` : "";
    const sentence = `${jd.title}${yrs}${focus}.`;
    const sumIdx = r.headings.summary !== undefined ? r.lines.findIndex((l, i) => i > r.headings.summary && l) : -1;
    const edit = sumIdx > 0
      ? { kind: "replace", index: sumIdx, apply: (l) => `${sentence} ${l}`, before: r.lines[sumIdx], after: `${sentence} ${r.lines[sumIdx]}` }
      : { kind: "insert", section: "summary", text: sentence, before: "", after: `Summary\n${sentence}` };
    cards.push({
      type: "title", priority: 3, title: "Put the job title in your summary",
      why: `Recruiters search by title first. ${title.note}`,
      edits: [edit],
    });
  }

  // 5. Weak openers.
  r.bullets.filter((b) => WEAK_PHRASES.some(([re]) => re.test(b.text))).slice(0, 4).forEach((b) => {
    const [re, fn] = WEAK_PHRASES.find(([x]) => x.test(b.text));
    const fix = (l) => {
      const body = l.replace(/^[•·▪●◦\-–*>]\s*/, "");
      const m = body.match(re);
      return m ? l.replace(body, body.replace(re, fn(m))) : l;
    };
    cards.push({
      type: "impact", priority: 1, title: "Lead with a strong verb",
      why: "Passive openers read as duties, not results.",
      edits: [{ kind: "replace", index: b.index, apply: fix, before: b.text, after: fix(b.text) }],
    });
  });

  // 6. Unquantified bullets (template: user fills real numbers, so no simulated gain).
  if (r.quantifiedRatio < 0.3) {
    r.bullets.filter((b) => !/\d|%|\$/.test(b.text)).slice(0, 3).forEach((b) => {
      const after = withPhrase(b.text, "[result: e.g. cutting X by N%]");
      cards.push({
        type: "impact", priority: 1, title: "Add a number",
        why: "Only " + Math.round(r.quantifiedRatio * 100) + "% of your bullets have a metric. Replace the bracket with a real figure.",
        edits: [{ kind: "replace", index: b.index, apply: (l) => l, before: b.text, after }],
        template: true,
      });
    });
  }

  // 7. Parse problems that need a layout fix rather than a line edit.
  for (const c of result.parts.format.checks.filter((c) => !c.ok && !["metrics", "verbs", "skills"].includes(c.id))) {
    cards.push({ type: "format", priority: 2, title: c.label, why: c.fix, edits: [] });
  }

  // Measure each card's gain by re-scoring.
  const rescore = (text) => scoreMatch(jd, analyzeResume(text, r.meta)).total;
  for (const c of cards) {
    c.gain = c.edits.length && !c.template ? Math.round((rescore(applyEdits(r.text, c.edits)) - result.total) * 10) / 10 : null;
  }
  const scorable = cards.filter((c) => c.edits.length && !c.template);
  const potential = scorable.length ? rescore(applyEdits(r.text, scorable.flatMap((c) => c.edits))) : result.total;

  cards.sort((a, b) => (b.gain ?? -1) - (a.gain ?? -1) || b.priority - a.priority);
  return { cards, potential: Math.max(potential, result.total) };
}

const trim = (s, n = 140) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
