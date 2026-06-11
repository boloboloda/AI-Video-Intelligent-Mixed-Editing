import type { Clip, EditPlan, Overlay, OverlayStyle, Segment, TemplateId } from "../types";
import { CANVAS } from "./shared";

export interface TemplateConstraints {
  minClips: number;
  maxClips: number;
  minClipLen: number; // 秒（素材时长，未计速度）
  maxClipLen: number;
  minTotal: number; // 秒（输出时长，已计速度）
  maxTotal: number;
  maxUsesPerSegment: number; // tease+payoff 允许同片段复用
}

const SPEED_MIN = 0.5;
const SPEED_MAX = 1.5;
const VALID_STYLES: ReadonlySet<string> = new Set(["hero", "caption", "chapter"]);
const MAX_OVERLAYS = 6;
const MAX_TEXT_LEN = 24;

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function outputLen(c: Clip): number {
  return (c.end - c.start) / (c.speed ?? 1);
}

/**
 * 模型产出的 EditPlan 草稿 → 合法 EditPlan。
 * 钳不住的修正（边界/速度/时长），修不动的丢弃（非法 id/样式），整体不达标返回 null 由代码模板兜底。
 */
export function normalizeEditPlan(
  raw: unknown,
  segments: Segment[],
  constraints: TemplateConstraints,
  templateId: TemplateId,
  fallbackTitle: string,
): EditPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { title?: unknown; clips?: unknown; overlays?: unknown };
  if (!Array.isArray(r.clips)) return null;
  const segMap = new Map(segments.map((s) => [s.id, s]));

  const clips: Clip[] = [];
  const uses = new Map<string, number>();
  for (const item of r.clips) {
    if (clips.length >= constraints.maxClips) break;
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const seg = typeof c.segmentId === "string" ? segMap.get(c.segmentId) : undefined;
    const rawStart = num(c.start);
    const rawEnd = num(c.end);
    if (!seg || rawStart === null || rawEnd === null) continue;
    if ((uses.get(seg.id) ?? 0) >= constraints.maxUsesPerSegment) continue;

    const start = Math.max(seg.start, Math.min(seg.end, rawStart));
    let end = Math.max(seg.start, Math.min(seg.end, rawEnd));
    if (end - start > constraints.maxClipLen) end = start + constraints.maxClipLen;
    if (end - start < constraints.minClipLen) continue;

    const rawSpeed = num(c.speed) ?? 1;
    const speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, rawSpeed));
    clips.push({
      segmentId: seg.id,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      ...(speed !== 1 ? { speed: Number(speed.toFixed(3)) } : {}),
    });
    uses.set(seg.id, (uses.get(seg.id) ?? 0) + 1);
  }

  // 总输出时长超限：从尾部砍 clip（保住 minClips）
  let total = clips.reduce((acc, c) => acc + outputLen(c), 0);
  while (total > constraints.maxTotal && clips.length > constraints.minClips) {
    total -= outputLen(clips[clips.length - 1]);
    clips.pop();
  }
  if (clips.length < constraints.minClips || total < constraints.minTotal || total > constraints.maxTotal + 0.5)
    return null;

  const overlays: Overlay[] = [];
  if (Array.isArray(r.overlays)) {
    for (const item of r.overlays) {
      if (overlays.length >= MAX_OVERLAYS) break;
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const text = typeof o.text === "string" ? o.text.trim().slice(0, MAX_TEXT_LEN) : "";
      const style = typeof o.style === "string" && VALID_STYLES.has(o.style) ? (o.style as OverlayStyle) : null;
      const tStartRaw = num(o.tStart);
      const tEndRaw = num(o.tEnd);
      if (!text || !style || tStartRaw === null || tEndRaw === null) continue;
      const tStart = Math.max(0, Math.min(total, tStartRaw));
      const tEnd = Math.max(0, Math.min(total, tEndRaw));
      if (tEnd - tStart < 0.3) continue;
      overlays.push({ text, style, tStart: Number(tStart.toFixed(2)), tEnd: Number(tEnd.toFixed(2)) });
    }
  }

  const title =
    typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 20) : fallbackTitle;

  return { templateId, title, ...CANVAS, clips, overlays };
}
