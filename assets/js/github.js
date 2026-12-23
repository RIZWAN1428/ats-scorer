// Saved resumes in the repo's resumes/ folder: list, load, and save back via the GitHub API.
import { CONFIG } from "./config.js";

const { owner, repo, branch, resumeDir } = CONFIG;
const API = `https://api.github.com/repos/${owner}/${repo}/contents`;
const TOKEN_KEY = "ats-scorer:gh-token";

export const getToken = () => localStorage.getItem(TOKEN_KEY) || "";
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t.trim()) : localStorage.removeItem(TOKEN_KEY));
export const editUrl = (path) => `https://github.com/${owner}/${repo}/edit/${branch}/${path}`;

const headers = (extra = {}) => {
  const h = { Accept: "application/vnd.github+json", ...extra };
  if (getToken()) h.Authorization = `Bearer ${getToken()}`;
  return h;
};

/** .tex files in resumes/. Uses the GitHub API (always fresh), falls back to resumes/main.tex next to the page. */
export async function listResumes() {
  try {
    const res = await fetch(`${API}/${resumeDir}?ref=${branch}`, { headers: headers(), cache: "no-store" });
    if (res.ok) {
      const files = (await res.json()).filter((f) => f.type === "file" && f.name.endsWith(".tex")).map((f) => f.path);
      if (files.length) return files;
    }
  } catch { /* offline or not pushed yet */ }
  return [`${resumeDir}/main.tex`];
}

export async function loadResume(path) {
  try {
    const res = await fetch(`${API}/${path}?ref=${branch}`, { headers: headers({ Accept: "application/vnd.github.raw+json" }), cache: "no-store" });
    if (res.ok) return await res.text();
  } catch { /* fall back to the copy served with the page */ }
  const res = await fetch(`${path}?t=${Date.now()}`);
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return res.text();
}

const toBase64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** Create or update a file in the repo. Needs a token with Contents: read & write on this repo. */
export async function saveResume(path, content, message) {
  if (!getToken()) throw new Error("NO_TOKEN");
  let sha;
  const cur = await fetch(`${API}/${path}?ref=${branch}`, { headers: headers(), cache: "no-store" });
  if (cur.ok) sha = (await cur.json()).sha;
  const res = await fetch(`${API}/${path}`, {
    method: "PUT",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: message || `Update ${path}`, content: toBase64(content), branch, ...(sha && { sha }) }),
  });
  if (res.status === 401 || res.status === 403) throw new Error("GitHub rejected the token. Check it has Contents: Read and write on this repo.");
  if (!res.ok) throw new Error(`GitHub save failed (${res.status}).`);
  return res.json();
}
