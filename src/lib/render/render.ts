import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { runFfmpeg } from "../ffmpeg";
import { buildRenderArgs } from "./filtergraph";
import { projectFile, FONT_FILE } from "../paths";
import { probeMeta } from "../analyze";
import type { EditPlan, RenderResult } from "../types";

export async function renderPlan(
  projectId: string,
  sourceFile: string,
  hasAudio: boolean,
  plan: EditPlan,
  onProgress: (p: number) => void,
): Promise<RenderResult> {
  const rid = `r-${nanoid(6)}`;
  const outRel = path.join("out", `${rid}.mp4`);
  const coverRel = path.join("out", `${rid}.jpg`);

  // drawtext 用 textfile 规避转义问题（中文/冒号/引号都安全）
  const overlayTextFiles = plan.overlays.map((o, i) => {
    const p = projectFile(projectId, path.join("out", "texts", `${rid}-${i}.txt`));
    fs.writeFileSync(p, o.text);
    return p;
  });

  const total = plan.clips.reduce((acc, c) => acc + (c.end - c.start) / (c.speed ?? 1), 0);
  const args = buildRenderArgs(plan, {
    input: projectFile(projectId, sourceFile),
    output: projectFile(projectId, outRel),
    fontFile: FONT_FILE,
    hasAudio,
    overlayTextFiles,
  });
  await runFfmpeg(args, (sec) => onProgress(Math.min(0.95, sec / total)));

  await runFfmpeg([
    "-y", "-ss", "0.5", "-i", projectFile(projectId, outRel),
    "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4",
    projectFile(projectId, coverRel),
  ]);

  const outMeta = await probeMeta(projectFile(projectId, outRel));
  return {
    id: rid,
    templateId: plan.templateId,
    title: plan.title,
    file: outRel,
    cover: coverRel,
    duration: outMeta.duration,
    createdAt: Date.now(),
  };
}
