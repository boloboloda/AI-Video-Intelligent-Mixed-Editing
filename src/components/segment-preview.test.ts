import { describe, expect, it } from "vitest";
import { segmentPlaybackState, segmentPreviewMediaUrl } from "./segment-preview";

describe("segment preview helpers", () => {
  it("构建项目源视频预览地址", () => {
    expect(segmentPreviewMediaUrl("p-123", "source.mp4")).toBe("/api/projects/p-123/media/source.mp4");
  });

  it("把原视频当前时间转换成片段内进度", () => {
    expect(segmentPlaybackState(14, { start: 12, end: 18 })).toEqual({
      elapsed: 2,
      duration: 6,
      percent: 33,
      shouldStop: false,
    });
  });

  it("播放时间超出片段尾部时要求停止", () => {
    expect(segmentPlaybackState(18.1, { start: 12, end: 18 })).toEqual({
      elapsed: 6,
      duration: 6,
      percent: 100,
      shouldStop: true,
    });
  });
});
