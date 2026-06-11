import { afterEach, describe, expect, it } from "vitest";
import { aiAvailable, normalizeVideoSegments, parseJsonBlock } from "./qwen";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("parseJsonBlock", () => {
  it("从带说明文字的回复中提取 JSON 对象", () => {
    expect(parseJsonBlock<{ title: string }>('好的，文案如下：\n{"title":"全程高能"}\n希望有帮助')).toEqual({
      title: "全程高能",
    });
  });

  it("提取 JSON 数组", () => {
    expect(parseJsonBlock('[{"id":"seg-01","highlight":0.9}]')).toEqual([{ id: "seg-01", highlight: 0.9 }]);
  });

  it("无 JSON 或不合法时返回 null", () => {
    expect(parseJsonBlock("抱歉我做不到")).toBeNull();
    expect(parseJsonBlock("{broken")).toBeNull();
  });
});

describe("aiAvailable", () => {
  it("支持 DashScope 与 Qwen 两种环境变量命名", () => {
    delete process.env.DASHSCOPE_API_KEY;
    delete process.env.QWEN_API_KEY;
    expect(aiAvailable()).toBe(false);

    process.env.QWEN_API_KEY = "qwen-key";
    expect(aiAvailable()).toBe(true);

    delete process.env.QWEN_API_KEY;
    process.env.DASHSCOPE_API_KEY = "dashscope-key";
    expect(aiAvailable()).toBe(true);
  });
});

describe("normalizeVideoSegments", () => {
  it("清洗模型分片建议：排序、钳制时间、丢弃无效片段、归一化字段", () => {
    expect(
      normalizeVideoSegments(
        [
          { start: 8, end: 3, description: "反向时间" },
          { start: -1, end: 2, description: "开场", tags: ["人物"], highlight: 2, role: "hook", hook_value: 0.9, pacing_risk: 0.1 },
          { start: 2, end: 6, description: "发展", tags: "动作", highlight: 0.4, role: "不存在的角色" },
          { start: 5, end: 5.2, description: "过短" },
          { start: 7, end: 20, description: "结尾", highlight: -1, role: "result" },
        ],
        10,
      ),
    ).toEqual([
      { start: 0, end: 2, description: "开场", tags: ["人物"], highlight: 1, role: "hook", hookValue: 0.9, pacingRisk: 0.1 },
      { start: 2, end: 6, description: "发展", tags: ["动作"], highlight: 0.4, role: undefined, hookValue: 0.4, pacingRisk: 0.5 },
      { start: 7, end: 10, description: "结尾", tags: [], highlight: 0, role: "result", hookValue: 0, pacingRisk: 0.5 },
    ]);
  });

  it("重叠片段钳制起点，钳制后过短则丢弃", () => {
    const out = normalizeVideoSegments(
      [
        { start: 0, end: 5, description: "A" },
        { start: 3, end: 9, description: "B 与 A 重叠" },
        { start: 8.8, end: 10, description: "C 钳制后过短" },
      ],
      10,
    );
    expect(out?.map((s) => [s.start, s.end])).toEqual([
      [0, 5],
      [5, 9],
    ]);
  });

  it("没有可用片段时返回 null", () => {
    expect(normalizeVideoSegments([{ start: 1, end: 1.2 }], 10)).toBeNull();
  });
});
