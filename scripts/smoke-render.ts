import { loadProject, projectFile } from "../src/lib/paths";
import { renderPlan } from "../src/lib/render/render";
import type { EditPlan } from "../src/lib/types";

async function main() {
  const project = loadProject("smoke");
  if (!project?.segments || !project.meta) throw new Error("先跑 npm run smoke:analyze");
  const segs = project.segments.slice(0, 3);
  const plan: EditPlan = {
    templateId: "highlight",
    title: "Smoke 测试",
    width: 1080,
    height: 1920,
    fps: 30,
    clips: segs.map((s) => ({
      segmentId: s.id,
      start: s.start,
      end: Math.min(s.start + 2.5, s.end),
    })),
    overlays: [
      { text: "高能预警：中文标题测试", style: "hero", tStart: 0.2, tEnd: 2.5 },
      { text: "看到最后你绝对想不到", style: "caption", tStart: 2.5, tEnd: 5 },
    ],
  };
  const result = await renderPlan("smoke", project.sourceFile, project.meta.hasAudio, plan, (p) =>
    process.stdout.write(`\r渲染进度 ${(p * 100).toFixed(0)}%`),
  );
  console.log(`\n输出: ${projectFile("smoke", result.file)} 时长 ${result.duration.toFixed(1)}s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
