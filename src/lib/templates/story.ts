import type { Clip, EditPlan, Overlay, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle, usable } from "./shared";

/** 剧情叙事：按传入顺序三幕分桶（排除 filler），每幕取高分段（幕内保持顺序），章节字幕条，~36s */
export function buildStory(allSegments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const segments = usable(allSegments);
  const acts = 3;
  const bucketSize = Math.ceil(segments.length / acts);
  const clips: Clip[] = [];
  const overlays: Overlay[] = [];
  let t = 0;
  for (let act = 0; act < acts; act++) {
    const bucket = segments.slice(act * bucketSize, (act + 1) * bucketSize);
    if (bucket.length === 0) continue;
    const picked = [...bucket]
      .sort((a, b) => score(b) - score(a))
      .slice(0, Math.min(3, bucket.length))
      .sort((a, b) => segments.indexOf(a) - segments.indexOf(b));
    overlays.push({
      text: copy.chapters?.[act] ?? `第${act + 1}幕`,
      style: "chapter",
      tStart: t + 0.1,
      tEnd: t + 2.1,
    });
    for (const s of picked) {
      const c = clipMiddle(s, 4);
      clips.push(c);
      t += c.end - c.start;
    }
  }
  return { templateId: "story", title: copy.title, ...CANVAS, clips, overlays };
}
