"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Uploader } from "@/components/uploader";
import { SegmentGrid } from "@/components/segment-grid";
import { TemplatePicker } from "@/components/template-picker";
import { Results } from "@/components/results";
import { useProject } from "@/components/use-project";
import type { TemplateId } from "@/lib/types";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function Home() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const project = useProject(projectId);

  const analyzeJob = project?.jobs.find((j) => j.kind === "analyze");
  const renderJobs = project?.jobs.filter((j) => j.kind === "render") ?? [];
  const segments = project?.segments ?? [];

  useEffect(() => {
    // 分析完成后初始化片段顺序
    if (segments.length && order.length === 0) setOrder(segments.map((s) => s.id));
  }, [segments, order.length]);
  useEffect(() => {
    if (analyzeJob?.status === "failed") toast.error(`分析失败：${analyzeJob.error}`);
  }, [analyzeJob?.status, analyzeJob?.error]);

  async function generate(templates: TemplateId[]) {
    const r = await fetch(`/api/projects/${projectId}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templates, order }),
    });
    if (!r.ok) toast.error((await r.json()).error ?? "生成失败");
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 p-6">
      <header>
        <h1 className="text-2xl font-bold">AI 视频智能混剪</h1>
        <p className="text-sm text-muted-foreground">
          上传一段视频，自动切分素材，按剪辑模板生成多条 9:16 短视频
          {project?.aiEnabled && " · AI 增强已启用"}
        </p>
      </header>

      <Step n={1} title="上传视频">
        {projectId && project ? (
          <video
            controls
            playsInline
            className="max-h-72 rounded-md bg-black"
            src={`/api/projects/${projectId}/media/${project.sourceFile}`}
          />
        ) : (
          <Uploader
            onUploaded={(id) => {
              setProjectId(id);
              setOrder([]);
            }}
          />
        )}
      </Step>

      {projectId && (
        <>
          <Separator />
          <Step
            n={2}
            title={`自动切分${segments.length ? `（${segments.length} 个片段，可拖拽调整顺序）` : ""}`}
          >
            {segments.length ? (
              <SegmentGrid
                projectId={projectId}
                sourceFile={project!.sourceFile}
                segments={segments}
                order={order}
                onOrder={setOrder}
              />
            ) : (
              <div className="space-y-2">
                <Progress value={(analyzeJob?.progress ?? 0) * 100} />
                <p className="text-xs text-muted-foreground">正在分析视频（场景检测 / 评分 / 缩略图）…</p>
              </div>
            )}
          </Step>
        </>
      )}

      {segments.length > 0 && (
        <>
          <Separator />
          <Step n={3} title="选择剪辑模板">
            <TemplatePicker
              busy={renderJobs.some((j) => j.status === "processing" || j.status === "queued")}
              onGenerate={generate}
            />
          </Step>
        </>
      )}

      {(renderJobs.length > 0 || (project?.results.length ?? 0) > 0) && (
        <>
          <Separator />
          <Step n={4} title="生成结果">
            <Results projectId={projectId!} results={project?.results ?? []} jobs={renderJobs} />
          </Step>
        </>
      )}
    </main>
  );
}
