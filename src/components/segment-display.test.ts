import { describe, expect, it } from "vitest";
import { segmentDisplayModel, segmentMetaBadges, segmentRoleLabel } from "./segment-display";
import type { Segment } from "@/lib/types";

const baseSegment: Segment = {
  id: "seg-01",
  index: 0,
  start: 0,
  end: 10,
  duration: 10,
  thumbnail: "thumbs/seg-01.jpg",
  energy: 0.5,
  motion: 0.4,
};

describe("segment display helpers", () => {
  it("把模型 role 映射成剪辑语义标签", () => {
    expect(segmentRoleLabel("hook")).toBe("钩子");
    expect(segmentRoleLabel("main_action")).toBe("主动作");
    expect(segmentRoleLabel("climax")).toBe("高光");
  });

  it("优先展示 skill 输出的语义指标和标签", () => {
    expect(
      segmentMetaBadges({
        ...baseSegment,
        semantics: {
          description: "双人配合造型形成火焰翅膀。",
          tags: ["人物", "动作", "高光", "情绪"],
          highlight: 0.95,
          role: "climax",
          hookValue: 0.8,
          pacingRisk: 0.1,
        },
      }),
    ).toEqual(["高光", "亮点 95", "钩子 80", "风险 10", "人物", "动作", "情绪"]);
  });

  it("没有语义信息时回退到旧的能量/运动指标", () => {
    expect(segmentMetaBadges(baseSegment)).toEqual(["能量 50", "运动 40"]);
  });

  it("把语义信息拆成角色、指标和去重后的标签", () => {
    expect(
      segmentDisplayModel({
        ...baseSegment,
        semantics: {
          description: "双人配合造型形成火焰翅膀。",
          tags: ["人物", "动作", "高光", "情绪", "动作"],
          highlight: 0.95,
          role: "climax",
          hookValue: 0.8,
          pacingRisk: 0.1,
        },
      }),
    ).toEqual({
      roleLabel: "高光",
      metrics: [
        { label: "亮点", value: "95", tone: "highlight" },
        { label: "钩子", value: "80", tone: "hook" },
        { label: "风险", value: "10", tone: "risk" },
      ],
      tags: ["人物", "动作", "情绪"],
    });
  });

  it("底部标签只保留内容标签，过滤角色和评分语义", () => {
    expect(
      segmentDisplayModel({
        ...baseSegment,
        semantics: {
          description: "镜头拉远，两人继续火舞。",
          tags: ["转场", "亮点", "人物", "动作", "转场", "风险"],
          highlight: 0.6,
          role: "transition",
          hookValue: 0.4,
          pacingRisk: 0.3,
        },
      }).tags,
    ).toEqual(["人物", "动作"]);
  });
});
