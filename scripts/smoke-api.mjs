// 全链路接口冒烟：需 dev server 已启动（npm run dev）
const BASE = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fs = await import("node:fs");
const fd = new FormData();
fd.append("file", new Blob([fs.readFileSync("data/samples/sample.mp4")], { type: "video/mp4" }), "sample.mp4");
const { projectId } = await (await fetch(`${BASE}/api/upload`, { method: "POST", body: fd })).json();
console.log("项目:", projectId);

let project;
for (;;) {
  project = await (await fetch(`${BASE}/api/projects/${projectId}`)).json();
  const analyze = project.jobs.find((j) => j.kind === "analyze");
  if (analyze?.status === "failed") throw new Error("分析失败: " + analyze.error);
  if (project.segments?.length) break;
  await sleep(1000);
}
console.log("片段数:", project.segments.length);

await fetch(`${BASE}/api/projects/${projectId}/generate`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ templates: ["highlight", "suspense", "story"] }),
});
for (;;) {
  project = await (await fetch(`${BASE}/api/projects/${projectId}`)).json();
  const renders = project.jobs.filter((j) => j.kind === "render");
  const failed = renders.find((j) => j.status === "failed");
  if (failed) throw new Error("渲染失败: " + failed.error);
  process.stdout.write(`\r渲染 done=${renders.filter((j) => j.status === "done").length}/3`);
  if (renders.length === 3 && renders.every((j) => j.status === "done")) break;
  await sleep(1000);
}
console.log("\n结果:", project.results.map((r) => `${r.templateId} ${r.duration.toFixed(1)}s ${r.title}`));

const head = await fetch(`${BASE}/api/projects/${projectId}/media/${project.results[0].file}`, {
  headers: { Range: "bytes=0-1023" },
});
if (head.status !== 206) throw new Error("Range 不支持");
console.log("媒体 Range OK");
