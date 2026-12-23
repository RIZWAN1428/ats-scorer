// LaTeX → PDF via the free YtoTech LaTeX-on-HTTP service (open source, pdflatex / TeX Live).
import { CONFIG } from "./config.js";

export async function compileLatex(source) {
  const res = await fetch(CONFIG.compileUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ compiler: "pdflatex", resources: [{ main: true, content: source }] }),
  });
  const type = res.headers.get("Content-Type") || "";
  if (res.ok && type.includes("pdf")) return res.blob();
  let detail = "";
  try {
    const body = await res.json();
    const log = body.logs || body.error || "";
    detail = (String(log).match(/^!.*$/m) || [String(log).slice(0, 200)])[0];
  } catch { /* not JSON */ }
  throw new Error(detail ? `LaTeX error: ${detail}` : `Compile service failed (${res.status}).`);
}
