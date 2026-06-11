import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import { nanoid } from "nanoid";
import { ensureProjectDirs, projectFile, saveProject } from "@/lib/paths";
import { enqueueJob } from "@/lib/queue";
import { analyzeProject } from "@/lib/analyze";
import { aiAvailable } from "@/lib/ai/qwen";

export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "缺少文件" }, { status: 400 });
  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const id = nanoid(8);
  ensureProjectDirs(id);
  const sourceFile = `source.${ext}`;
  fs.writeFileSync(projectFile(id, sourceFile), Buffer.from(await file.arrayBuffer()));
  saveProject({ id, sourceFile, createdAt: Date.now(), results: [], aiEnabled: aiAvailable() });
  enqueueJob({ projectId: id, kind: "analyze" }, (update) => analyzeProject(id, update));
  return NextResponse.json({ projectId: id });
}
