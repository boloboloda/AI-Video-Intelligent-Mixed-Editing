import { describe, it, expect } from "vitest";
import { planSpans } from "./segmenter";

describe("planSpans", () => {
  it("切点生成片段并合并过短片段", () => {
    // 0..30，切点 5,6,12 → [0,5][5,6][6,12][12,30]，[5,6] 过短并入前段
    expect(planSpans([5, 6, 12], 30, { minLen: 1.5, minCount: 2, maxCount: 24 })).toEqual([
      { start: 0, end: 6 },
      { start: 6, end: 12 },
      { start: 12, end: 30 },
    ]);
  });
  it("无切点时退化为等长分片", () => {
    const spans = planSpans([], 48, { minLen: 1.5, minCount: 4, maxCount: 24 });
    expect(spans.length).toBeGreaterThanOrEqual(4);
    expect(spans[0].start).toBe(0);
    expect(spans[spans.length - 1].end).toBeCloseTo(48);
  });
  it("片段数超上限时合并到上限内", () => {
    const cuts = Array.from({ length: 40 }, (_, i) => (i + 1) * 2); // 84s 内 40 个切点
    const spans = planSpans(cuts, 84, { minLen: 1.5, minCount: 4, maxCount: 24 });
    expect(spans.length).toBeLessThanOrEqual(24);
  });
});
