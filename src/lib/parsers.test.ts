import { describe, it, expect } from "vitest";
import { parseProgressLine } from "./parsers";

describe("parseProgressLine", () => {
  it("解析 out_time_us 为秒", () => {
    expect(parseProgressLine("out_time_us=2500000")).toBe(2.5);
    expect(parseProgressLine("frame=12")).toBeNull();
  });
});
