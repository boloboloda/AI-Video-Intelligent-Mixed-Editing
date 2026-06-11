"use client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { TEMPLATES } from "@/lib/templates";
import type { Job, RenderResult } from "@/lib/types";

const tplName = (id?: string) => TEMPLATES.find((t) => t.id === id)?.name ?? id;

export function Results({
  projectId,
  results,
  jobs,
}: {
  projectId: string;
  results: RenderResult[];
  jobs: Job[];
}) {
  const media = (rel: string) => `/api/projects/${projectId}/media/${rel}`;
  const active = jobs.filter((j) => j.kind === "render" && j.status !== "done");
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {active.map((j) => (
        <Card key={j.id}>
          <CardHeader>
            <CardTitle className="text-sm">{tplName(j.templateId)}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {j.status === "failed" ? (
              <>
                <p className="break-all text-xs text-destructive">{j.error}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fetch(`/api/jobs/${j.id}/retry`, { method: "POST" })}
                >
                  重试
                </Button>
              </>
            ) : (
              <>
                <Progress value={j.progress * 100} />
                <p className="text-xs text-muted-foreground">
                  {j.status === "queued" ? "排队中…" : `渲染中 ${(j.progress * 100).toFixed(0)}%`}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
      {[...results].reverse().map((r) => (
        <Card key={r.id} className="overflow-hidden">
          <CardHeader>
            <CardTitle className="text-sm">{r.title}</CardTitle>
            <div className="flex gap-1">
              <Badge>{tplName(r.templateId)}</Badge>
              <Badge variant="secondary">{r.duration.toFixed(1)}s</Badge>
              <Badge variant="secondary">9:16</Badge>
              {r.directedBy === "ai" && <Badge variant="outline">AI 导演</Badge>}
            </div>
          </CardHeader>
          <CardContent>
            <video
              controls
              playsInline
              poster={media(r.cover)}
              src={media(r.file)}
              className="mx-auto aspect-[9/16] max-h-96 rounded-md bg-black"
            />
          </CardContent>
          <CardFooter>
            <Button asChild size="sm">
              <a href={media(r.file)} download={`${r.title}.mp4`}>
                下载 MP4
              </a>
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
