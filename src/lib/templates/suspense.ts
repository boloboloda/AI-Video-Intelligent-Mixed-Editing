import type { EditPlan, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle, totalDuration, hookScore, usable } from "./shared";

/** 悬念引流：钩子适配度最高的片段前 2s 冷开场 + 时间序铺垫，高潮前截断，结尾引导 */
export function buildSuspense(allSegments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const segments = usable(allSegments);
  const peak = [...segments].sort((a, b) => hookScore(b) - hookScore(a))[0];
  const hook = { segmentId: peak.id, start: peak.start, end: Math.min(peak.start + 2, peak.end) };
  const before = segments.filter((s) => s.id !== peak.id && s.start < peak.start);
  const pool = before.length >= 2 ? before : segments.filter((s) => s.id !== peak.id);
  const buildup = [...pool]
    .sort((a, b) => score(b) - score(a))
    .slice(0, 4)
    .sort((a, b) => a.start - b.start)
    .map((s) => clipMiddle(s, 2.2));
  const clips = [hook, ...buildup];
  const total = totalDuration(clips);
  return {
    templateId: "suspense",
    title: copy.title,
    ...CANVAS,
    clips,
    overlays: [
      { text: copy.hook ?? copy.title, style: "caption", tStart: 0.2, tEnd: 2 },
      { text: copy.outro ?? "完整版见主页", style: "caption", tStart: Math.max(0, total - 2), tEnd: total },
    ],
  };
}
