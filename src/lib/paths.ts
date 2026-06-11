import path from "node:path";
import fs from "node:fs";
import type { ProjectState } from "./types";

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const FONT_FILE = path.resolve(process.cwd(), "assets/fonts/title.otf");

export function projectDir(id: string) {
  return path.join(DATA_DIR, "projects", id);
}

export function projectFile(id: string, rel: string) {
  const p = path.resolve(projectDir(id), rel);
  if (!p.startsWith(projectDir(id) + path.sep)) throw new Error("path escape");
  return p;
}

export function ensureProjectDirs(id: string) {
  for (const d of ["", "thumbs", "out", "out/texts"])
    fs.mkdirSync(path.join(projectDir(id), d), { recursive: true });
}

export function saveProject(s: ProjectState) {
  fs.writeFileSync(projectFile(s.id, "project.json"), JSON.stringify(s, null, 2));
}

export function loadProject(id: string): ProjectState | null {
  try {
    return JSON.parse(fs.readFileSync(projectFile(id, "project.json"), "utf8"));
  } catch {
    return null;
  }
}
