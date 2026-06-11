import { describe, it, expect } from "vitest";
import { normalizeEditPlan, type TemplateConstraints } from "./normalize-plan";
import type { Segment } from "../types";

const seg = (i: number, start: number, dur: number): Segment => ({
  id: `seg-${String(i).padStart(2, "0")}`,
  index: i - 1,
  start,
  end: start + dur,
  duration: dur,
  thumbnail: "",
  energy: 0.5,
  motion: 0.5,
});
const segs = [seg(1, 0, 10), seg(2, 10, 10), seg(3, 20, 10), seg(4, 30, 10)];

const C: TemplateConstraints = {
  minClips: 2,
  maxClips: 5,
  minClipLen: 1,
  maxClipLen: 4,
  minTotal: 4,
  maxTotal: 12,
  maxUsesPerSegment: 2,
};

describe("normalizeEditPlan", () => {
  it("合法草稿通过：裁剪点钳进片段边界、速度钳进 0.5-1.5", () => {
    const plan = normalizeEditPlan(
      {
        title: "火舞之夜",
        clips: [
          { segmentId: "seg-01", start: -2, end: 3, speed: 0.3 }, // start 钳到 0，speed 钳到 0.5
          { segmentId: "seg-03", start: 21, end: 24, speed: 1 },
        ],
        overlays: [
          { text: "看到最后", style: "caption", tStart: -1, tEnd: 2 },
          { text: "非法样式", style: "banner", tStart: 0, tEnd: 1 },
        ],
      },
      segs,
      C,
      "highlight",
      "兜底标题",
    );
    expect(plan).not.toBeNull();
    expect(plan!.title).toBe("火舞之夜");
    expect(plan!.clips[0]).toEqual({ segmentId: "seg-01", start: 0, end: 3, speed: 0.5 });
    expect(plan!.clips[1].speed).toBeUndefined(); // speed=1 时省略字段
    expect(plan!.overlays).toHaveLength(1);
    expect(plan!.overlays[0].tStart).toBe(0);
  });

  it("引用不存在片段的 clip 丢弃；有效 clip 不足 minClips 时返回 null", () => {
    expect(
      normalizeEditPlan(
        { title: "x", clips: [{ segmentId: "seg-99", start: 0, end: 3 }, { segmentId: "seg-01", start: 1, end: 3 }] },
        segs,
        C,
        "highlight",
        "t",
      ),
    ).toBeNull();
  });

  it("超长 clip 收缩到 maxClipLen；总时长超限时砍尾部 clip", () => {
    const plan = normalizeEditPlan(
      {
        title: "x",
        clips: [
          { segmentId: "seg-01", start: 0, end: 9 }, // → 4s
          { segmentId: "seg-02", start: 10, end: 18 }, // → 4s
          { segmentId: "seg-03", start: 20, end: 28 }, // → 4s，累计 12s 达上限
          { segmentId: "seg-04", start: 30, end: 38 }, // 超出 maxTotal，被砍
        ],
      },
      segs,
      C,
      "story",
      "t",
    );
    expect(plan!.clips).toHaveLength(3);
    expect(plan!.clips[0].end - plan!.clips[0].start).toBe(4);
  });

  it("慢放按输出时长计入总时长（2s 素材 0.5x = 4s 输出）", () => {
    const plan = normalizeEditPlan(
      {
        title: "x",
        clips: [
          { segmentId: "seg-01", start: 0, end: 2, speed: 0.5 }, // 输出 4s
          { segmentId: "seg-02", start: 10, end: 14 }, // 输出 4s
          { segmentId: "seg-03", start: 20, end: 24 }, // 输出 4s，累计 12s
          { segmentId: "seg-04", start: 30, end: 34 }, // 被砍
        ],
      },
      segs,
      C,
      "suspense",
      "t",
    );
    expect(plan!.clips).toHaveLength(3);
  });

  it("同一片段最多复用 maxUsesPerSegment 次（tease+payoff 场景）", () => {
    const plan = normalizeEditPlan(
      {
        title: "x",
        clips: [
          { segmentId: "seg-01", start: 0, end: 2 },
          { segmentId: "seg-01", start: 3, end: 6 },
          { segmentId: "seg-01", start: 7, end: 9 }, // 第三次使用，丢弃
          { segmentId: "seg-02", start: 10, end: 12 },
        ],
      },
      segs,
      C,
      "suspense",
      "t",
    );
    expect(plan!.clips.filter((c) => c.segmentId === "seg-01")).toHaveLength(2);
  });

  it("clips 缺失或为空返回 null", () => {
    expect(normalizeEditPlan({ title: "x" }, segs, C, "highlight", "t")).toBeNull();
    expect(normalizeEditPlan(null, segs, C, "highlight", "t")).toBeNull();
  });
});
