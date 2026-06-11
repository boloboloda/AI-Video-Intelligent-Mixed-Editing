"use client";
import { useEffect, useState } from "react";
import type { Job, ProjectState } from "@/lib/types";

export type ProjectView = ProjectState & { jobs: Job[] };

export function useProject(projectId: string | null) {
  const [data, setData] = useState<ProjectView | null>(null);
  useEffect(() => {
    if (!projectId) {
      setData(null);
      return;
    }
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/projects/${projectId}`);
        if (r.ok && !stop) setData(await r.json());
      } catch {
        /* dev 重启间隙忽略 */
      }
      if (!stop) setTimeout(tick, 1000);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [projectId]);
  return data;
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
