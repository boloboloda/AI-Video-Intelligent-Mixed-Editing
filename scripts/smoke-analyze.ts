import fs from "node:fs";
import { ensureProjectDirs, projectFile, saveProject } from "../src/lib/paths";
import { analyzeProject } from "../src/lib/analyze";

async function main() {
  const id = "smoke";
  ensureProjectDirs(id);
  fs.copyFileSync("data/samples/sample.mp4", projectFile(id, "source.mp4"));
  saveProject({ id, sourceFile: "source.mp4", createdAt: Date.now(), results: [], aiEnabled: false });
  await analyzeProject(id, (p) => process.stdout.write(`\r分析进度 ${(p * 100).toFixed(0)}%`));
  const project = JSON.parse(fs.readFileSync(projectFile(id, "project.json"), "utf8"));
  console.log(`\n片段数: ${project.segments.length}`);
  console.table(
    project.segments.map((s: { id: string; start: number; end: number; energy: number; motion: number }) => ({
      id: s.id,
      start: s.start.toFixed(1),
      end: s.end.toFixed(1),
      energy: s.energy.toFixed(2),
      motion: s.motion.toFixed(2),
    })),
  );
  if (project.segments.length < 4) throw new Error("片段数 < 4");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
