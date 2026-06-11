import type { Segment, SegmentRole } from "@/lib/types";

export type SegmentMetricTone = "highlight" | "hook" | "risk" | "neutral";

export interface SegmentMetric {
  label: string;
  value: string;
  tone: SegmentMetricTone;
}

export interface SegmentDisplayModel {
  roleLabel?: string;
  metrics: SegmentMetric[];
  tags: string[];
}

const ROLE_LABELS: Record<SegmentRole, string> = {
  hook: "钩子",
  main_action: "主动作",
  buildup: "铺垫",
  climax: "高光",
  result: "结果",
  transition: "转场",
  filler: "低价值",
  context: "氛围",
};

const NON_CONTENT_TAGS = new Set([
  ...Object.values(ROLE_LABELS),
  "亮点",
  "钩子",
  "风险",
  "能量",
  "运动",
  "开场",
  "开场钩子",
  "结尾",
]);

function pct(value: number | undefined): string {
  const v = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return String(Math.round(Math.max(0, Math.min(1, v)) * 100));
}

export function segmentRoleLabel(role: SegmentRole): string {
  return ROLE_LABELS[role];
}

function uniqueTags(tags: string[], roleLabel?: string): string[] {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const normalized = tag.trim();
    if (!normalized || normalized === roleLabel || NON_CONTENT_TAGS.has(normalized) || seen.has(normalized)) {
      return false;
    }
    seen.add(normalized);
    return true;
  });
}

export function segmentDisplayModel(seg: Segment): SegmentDisplayModel {
  const s = seg.semantics;
  if (!s) {
    return {
      metrics: [
        { label: "能量", value: pct(seg.energy), tone: "neutral" },
        { label: "运动", value: pct(seg.motion), tone: "neutral" },
      ],
      tags: [],
    };
  }

  const roleLabel = s.role ? segmentRoleLabel(s.role) : undefined;
  const metrics: SegmentMetric[] = [{ label: "亮点", value: pct(s.highlight), tone: "highlight" }];
  if (typeof s.hookValue === "number") metrics.push({ label: "钩子", value: pct(s.hookValue), tone: "hook" });
  if (typeof s.pacingRisk === "number") metrics.push({ label: "风险", value: pct(s.pacingRisk), tone: "risk" });

  return {
    roleLabel,
    metrics,
    tags: uniqueTags(s.tags, roleLabel).slice(0, 4),
  };
}

export function segmentMetaBadges(seg: Segment): string[] {
  const s = seg.semantics;
  if (!s) return [`能量 ${pct(seg.energy)}`, `运动 ${pct(seg.motion)}`];

  const display = segmentDisplayModel(seg);
  const badges: string[] = display.roleLabel ? [display.roleLabel] : [];
  badges.push(...display.metrics.map((metric) => `${metric.label} ${metric.value}`));
  badges.push(...display.tags);
  return badges;
}
