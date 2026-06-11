import { describe, it, expect } from "vitest";
import { buildHighlight } from "./highlight";
import { buildSuspense } from "./suspense";
import { buildStory } from "./story";
import { ruleCopy } from "../copy";
import type { Segment, VideoMeta } from "../types";

const seg = (i: number, start: number, dur: number, energy: number, motion: number): Segment => ({
  id: `seg-${String(i).padStart(2, "0")}`,
  index: i - 1,
  start,
  end: start + dur,
  duration: dur,
  thumbnail: "",
  energy,
  motion,
});
// 8 段，能量峰值在 seg-06
const segs: Segment[] = [
  seg(1, 0, 8, 0.1, 0.2),
  seg(2, 8, 8, 0.3, 0.5),
  seg(3, 16, 8, 0.5, 0.3),
  seg(4, 24, 8, 0.2, 0.6),
  seg(5, 32, 8, 0.6, 0.4),
  seg(6, 40, 8, 1.0, 0.9),
  seg(7, 48, 8, 0.4, 0.1),
  seg(8, 56, 8, 0.7, 0.7),
];
const meta: VideoMeta = { duration: 64, width: 1280, height: 720, fps: 30, hasAudio: true };

describe("buildHighlight", () => {
  const plan = buildHighlight(segs, meta, ruleCopy("highlight", 64));
  it("选 4-8 段，能量递增，结尾最炸", () => {
    expect(plan.clips.length).toBeGreaterThanOrEqual(4);
    expect(plan.clips.length).toBeLessThanOrEqual(8);
    expect(plan.clips[plan.clips.length - 1].segmentId).toBe("seg-06");
  });
  it("有开场 hero 标题，画布 9:16", () => {
    expect(plan.overlays[0].style).toBe("hero");
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
  });
});

describe("buildSuspense", () => {
  const plan = buildSuspense(segs, meta, ruleCopy("suspense", 64));
  it("冷开场为最高能片段前 2s，铺垫严格时间序", () => {
    expect(plan.clips[0].segmentId).toBe("seg-06");
    expect(plan.clips[0].end - plan.clips[0].start).toBeCloseTo(2, 1);
    const rest = plan.clips.slice(1);
    for (let i = 1; i < rest.length; i++) expect(rest[i].start).toBeGreaterThan(rest[i - 1].start);
  });
  it("有 hook 与 outro 文案", () => {
    const styles = plan.overlays.map((o) => o.style);
    expect(styles.filter((s) => s === "caption").length).toBeGreaterThanOrEqual(2);
  });
});

describe("buildStory", () => {
  const plan = buildStory(segs, meta, ruleCopy("story", 64));
  it("时间序 + 三章节字幕条", () => {
    for (let i = 1; i < plan.clips.length; i++)
      expect(plan.clips[i].start).toBeGreaterThan(plan.clips[i - 1].start);
    expect(plan.overlays.filter((o) => o.style === "chapter").length).toBe(3);
  });
});

describe("语义角色消费（Qwen 分片建议接入）", () => {
  const withSem = (s: Segment, sem: Partial<NonNullable<Segment["semantics"]>>): Segment => ({
    ...s,
    semantics: { description: "", tags: [], highlight: s.energy, ...sem },
  });

  it("悬念模板冷开场优先 hookValue 最高的片段，而非能量峰值", () => {
    const semSegs = segs.map((s) =>
      s.id === "seg-03" ? withSem(s, { role: "hook", hookValue: 0.95 }) : withSem(s, { hookValue: 0.1 }),
    );
    const plan = buildSuspense(semSegs, meta, ruleCopy("suspense", 64));
    expect(plan.clips[0].segmentId).toBe("seg-03");
  });

  it("高光与叙事模板排除 role=filler 的片段", () => {
    const semSegs = segs.map((s) => (s.id === "seg-07" ? withSem(s, { role: "filler", highlight: 1 }) : s));
    expect(buildHighlight(semSegs, meta, ruleCopy("highlight", 64)).clips.map((c) => c.segmentId)).not.toContain(
      "seg-07",
    );
    expect(buildStory(semSegs, meta, ruleCopy("story", 64)).clips.map((c) => c.segmentId)).not.toContain("seg-07");
  });
});

describe("三模板差异化", () => {
  it("同一素材产出不同片段序列", () => {
    const a = buildHighlight(segs, meta, ruleCopy("highlight", 64)).clips.map((c) => c.segmentId).join();
    const b = buildSuspense(segs, meta, ruleCopy("suspense", 64)).clips.map((c) => c.segmentId).join();
    const c = buildStory(segs, meta, ruleCopy("story", 64)).clips.map((c) => c.segmentId).join();
    expect(new Set([a, b, c]).size).toBe(3);
  });
});
