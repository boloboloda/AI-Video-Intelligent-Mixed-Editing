import type { Clip, Segment } from "../types";

export const CANVAS = { width: 1080, height: 1920, fps: 30 } as const;

/** 综合评分：有 AI 语义时混入亮点分 */
export function score(s: Segment): number {
  const base = 0.6 * s.energy + 0.4 * s.motion;
  return s.semantics ? 0.5 * s.semantics.highlight + 0.5 * base : base;
}

/** 取片段中间 len 秒 */
export function clipMiddle(s: Segment, len: number): Clip {
  const dur = Math.min(len, s.duration);
  const start = s.start + (s.duration - dur) / 2;
  return { segmentId: s.id, start, end: start + dur };
}

export function totalDuration(clips: Clip[]): number {
  return clips.reduce((acc, c) => acc + (c.end - c.start), 0);
}

/** 开场钩子适配度：优先模型给的 hookValue，无语义时退回综合评分 */
export function hookScore(s: Segment): number {
  return s.semantics?.hookValue ?? score(s);
}

/** 过滤模型标记的 filler 片段；若过滤后不足 2 段则不过滤（兜底） */
export function usable(segments: Segment[]): Segment[] {
  const kept = segments.filter((s) => s.semantics?.role !== "filler");
  return kept.length >= 2 ? kept : segments;
}
