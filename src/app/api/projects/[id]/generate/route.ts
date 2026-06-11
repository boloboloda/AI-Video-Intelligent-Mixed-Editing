import { NextRequest, NextResponse } from "next/server";
import { loadProject, saveProject } from "@/lib/paths";
import { enqueueJob } from "@/lib/queue";
import { getTemplate } from "@/lib/templates";
import { directorPlan } from "@/lib/templates/director";
import { getCopy } from "@/lib/copy";
import { renderPlan } from "@/lib/render/render";
import type { TemplateId } from "@/lib/types";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = loadProject(id);
  if (!project?.segments?.length || !project.meta)
    return NextResponse.json({ error: "项目未完成分析" }, { status: 400 });
  const body = (await req.json()) as { templates: TemplateId[]; order?: string[] };
  if (!body.templates?.length) return NextResponse.json({ error: "未选择模板" }, { status: 400 });

  const jobs: string[] = [];
  for (const tid of body.templates) {
    const tpl = getTemplate(tid);
    if (!tpl) continue;
    jobs.push(
      enqueueJob({ projectId: id, kind: "render", templateId: tid }, async (update) => {
        const fresh = loadProject(id)!;
        let segs = fresh.segments!;
        if (body.order?.length) {
          // 用户手动排序生效
          const pos = new Map(body.order.map((sid, i) => [sid, i]));
          segs = segs.filter((s) => pos.has(s.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
        }
        const copy = await getCopy(tid, segs, fresh.meta!);
        // 模板导演（skill）优先，失败/无 key 落回代码模板
        const directed = await directorPlan(tpl, segs, fresh.meta!, copy);
        const plan = directed ?? tpl.build(segs, fresh.meta!, copy);
        const result = await renderPlan(id, fresh.sourceFile, fresh.meta!.hasAudio, plan, update);
        result.directedBy = directed ? "ai" : "rules";
        const current = loadProject(id)!;
        current.results.push(result);
        saveProject(current);
      }),
    );
  }
  return NextResponse.json({ jobs });
}
