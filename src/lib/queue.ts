import { nanoid } from "nanoid";
import type { Job, TemplateId } from "./types";

type Runner = (updateProgress: (p: number) => void) => Promise<void>;

interface QueueState {
  jobs: Map<string, Job>;
  runners: Map<string, Runner>;
  pending: string[];
  running: boolean;
}

// 挂到 globalThis：Next.js dev 热重载会重新求值模块，不能丢任务状态
const g = globalThis as unknown as { __videoQueue?: QueueState };
const state: QueueState = (g.__videoQueue ??= {
  jobs: new Map(),
  runners: new Map(),
  pending: [],
  running: false,
});

function pump() {
  if (state.running) return;
  const id = state.pending.shift();
  if (!id) return;
  const job = state.jobs.get(id)!;
  state.running = true;
  job.status = "processing";
  job.progress = 0;
  job.error = undefined;
  state.runners
    .get(id)!((p) => {
      job.progress = Math.min(1, p);
    })
    .then(() => {
      job.status = "done";
      job.progress = 1;
    })
    .catch((e) => {
      job.status = "failed";
      job.error = String(e instanceof Error ? e.message : e);
    })
    .finally(() => {
      state.running = false;
      pump();
    });
}

export function enqueueJob(
  init: { projectId: string; kind: Job["kind"]; templateId?: TemplateId },
  runner: Runner,
): string {
  const id = nanoid(10);
  state.jobs.set(id, { id, ...init, status: "queued", progress: 0 });
  state.runners.set(id, runner);
  state.pending.push(id);
  queueMicrotask(pump);
  return id;
}

export function retryJob(id: string): boolean {
  const job = state.jobs.get(id);
  if (!job || job.status !== "failed" || !state.runners.has(id)) return false;
  job.status = "queued";
  job.progress = 0;
  state.pending.push(id);
  queueMicrotask(pump);
  return true;
}

export function getJob(id: string) {
  return state.jobs.get(id) ?? null;
}

export function listJobs(projectId: string): Job[] {
  return [...state.jobs.values()].filter((j) => j.projectId === projectId);
}
