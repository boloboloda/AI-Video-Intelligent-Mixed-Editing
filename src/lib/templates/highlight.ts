import type { EditPlan, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle, usable } from "./shared";

/** 高光快剪：评分 Top K（排除 filler），能量递增排列，开场大字标题，~25s 快节奏 */
export function buildHighlight(allSegments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const segments = usable(allSegments);
  const k = Math.min(segments.length, Math.max(4, Math.min(8, Math.round(segments.length * 0.7))));
  const picked = [...segments]
    .sort((a, b) => score(b) - score(a))
    .slice(0, k)
    .sort((a, b) => score(a) - score(b));
  const clips = picked.map((s) => clipMiddle(s, 2.5));
  return {
    templateId: "highlight",
    title: copy.title,
    ...CANVAS,
    clips,
    overlays: [{ text: copy.title, style: "hero", tStart: 0.2, tEnd: 2.6 }],
  };
}
