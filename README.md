# ATS Resume Scorer

Score a resume against a job description the way an ATS (Greenhouse, Lever, Ashby) ranks candidates, and get line-by-line edits that raise the score. 100% static: everything runs in the browser, so it hosts free on GitHub Pages and no resume ever leaves the user's machine.

## Features

- **One job:** score + breakdown + "change this line to this" edits, each with its measured score gain. "Apply to resume" edits the text and re-scores live.
- **Several jobs:** one resume against any number of JDs, ranked, with "Tailor →" to jump into edits for any of them.
- **JD-only matching:** company intro, mission, perks, salary and EEO text are filtered out. "What was scored from the JD" shows exactly which lines counted.
- **Reads PDF, DOCX, TXT, LaTeX** (or pasted text). PDF layout checks: two columns, images, page count.
- **PDF / Word ↔ LaTeX toggle** on the resume card. Each keeps its own resume.
- **Saved resumes (`resumes/` folder):** every `.tex` there shows up under LaTeX → Saved resumes, on any device. Edit it on GitHub ("Edit on GitHub" link works on mobile) or press **Save to GitHub** in the app.
- **Download PDF** compiles your LaTeX with the free [YtoTech LaTeX-on-HTTP](https://github.com/YtoTech/latex-on-http) service (pdflatex, full TeX Live). The .tex is sent there only when you click it. Backup: "Open in Overleaf".
- **Overleaf / LaTeX mode:** upload your `.tex` and edits are written into the LaTeX source itself (commands, `\textbf{}`, `\resumeItem{}` and escapes are kept). Copy it, download the `.tex`, or open it in Overleaf, then Recompile for a PDF with your original design.

## How the score works

| Part | Weight | What it checks |
|---|---|---|
| Hard skills | 38% | JD skills (200+ with aliases, e.g. k8s = Kubernetes). Required skills weigh more than "nice to have". Full credit when shown in experience, 80% if only in the Skills list, 85% if worded differently from the JD. |
| Keywords | 22% | Key phrases from the JD's duties/requirements (stem-matched). |
| Job title | 10% | Does the JD's title appear on the resume? |
| Experience | 13% | Years from date ranges (overlaps merged) vs "5+ years". |
| Education | 7% | Degree level vs requirement. |
| Parse quality | 10% | Standard headings, contact info, readable text, metrics, verbs, layout. |

Parts the JD doesn't mention (e.g. no years requirement) are left out and the rest re-weighted. "Screen-out flags" mimic ATS knockout rules: missing required skills, too few years, required degree.

## Project layout

```
index.html
assets/css/style.css
assets/js/
  app.js       UI
  jd.js        JD cleaning + skills/keyphrases/title/years/degree
  resume.js    PDF/DOCX/TXT/TeX reading + resume sections, dates
  latex.js     LaTeX → text with position map, writes edits back into .tex
  github.js    list / load / save resumes/ via the GitHub API
  compile.js   LaTeX → PDF (YtoTech service)
  config.js    repo owner/name, resumes folder, compile URL
resumes/
  main.tex     your saved resume (replace the sample)
  scorer.js    weighted score, knockouts, format checks
  suggest.js   edits + per-edit score gain
  lexicon.js   skill dictionary, stopwords, heading rules
  text.js      tokenizing, stemming, skill matching
```

Extend skills in `assets/js/lexicon.js`; change weights in `WEIGHTS` in `assets/js/scorer.js`.

## Run locally

ES modules don't load from `file://`, so serve the folder:

```
python -m http.server 8080
```

Open http://localhost:8080.

## Deploy free on GitHub Pages

1. Create a public repo on GitHub (e.g. `ats-scorer`). Don't add a README there.
2. In this folder:
   ```
   git init
   git add .
   git commit -m "ATS resume scorer"
   git branch -M main
   git remote add origin https://github.com/<your-username>/ats-scorer.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**.
4. After about a minute the site is live at `https://<your-username>.github.io/ats-scorer/`.

Every later `git push` to `main` redeploys automatically.

## Saving from the app (optional, for phone + web)

"Save to GitHub" writes `resumes/<file>.tex` through the GitHub API. It needs a token, created once per device:

1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories → ats-scorer**. Permissions: **Contents → Read and write**. Nothing else.
3. Paste it in the app when asked. It's kept in that browser's local storage only.

Without a token you can still load saved resumes and edit them via the "Edit on GitHub" link. The repo owner/name are set in `assets/js/config.js`. `.nojekyll` is included so GitHub serves the files as-is.
