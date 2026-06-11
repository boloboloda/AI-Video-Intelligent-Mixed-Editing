import { describe, it, expect } from "vitest";
import { buildRenderArgs } from "./filtergraph";
import type { EditPlan } from "../types";

const plan: EditPlan = {
  templateId: "highlight",
  title: "测试",
  width: 1080,
  height: 1920,
  fps: 30,
  clips: [
    { segmentId: "seg-01", start: 1, end: 3.5 },
    { segmentId: "seg-03", start: 10, end: 12 },
  ],
  overlays: [{ text: "高能预警", style: "hero", tStart: 0, tEnd: 2.5 }],
};
const ctx = {
  input: "/tmp/in.mp4",
  output: "/tmp/out.mp4",
  fontFile: "/repo/assets/fonts/title.otf",
  hasAudio: true,
  overlayTextFiles: ["/tmp/t0.txt"],
};

describe("buildRenderArgs", () => {
  it("每个 clip 生成独立 -ss/-t 输入（乱序拼接无时间戳间隙）", () => {
    const args = buildRenderArgs(plan, ctx);
    const joined = args.join(" ");
    expect(joined).toContain("-ss 1.000 -t 2.500 -i /tmp/in.mp4");
    expect(joined).toContain("-ss 10.000 -t 2.000 -i /tmp/in.mp4");
  });

  it("生成 scale/crop/concat/drawtext 完整链", () => {
    const args = buildRenderArgs(plan, ctx);
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[0:v]scale=1080:1920:force_original_aspect_ratio=increase");
    expect(fc).toContain("crop=1080:1920");
    expect(fc).toContain("[1:a]aresample=44100");
    expect(fc).toContain("concat=n=2:v=1:a=1");
    expect(fc).toContain("textfile=/tmp/t0.txt");
    expect(fc).toContain("enable='between(t,0,2.5)'");
    expect(args).toContain("[vout]");
    expect(args).toContain("[ac]");
    expect(args[args.length - 1]).toBe("/tmp/out.mp4");
  });

  it("无音频源时引入 anullsrc 静音轨", () => {
    const args = buildRenderArgs(plan, { ...ctx, hasAudio: false });
    expect(args.join(" ")).toContain("anullsrc");
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[2:a]atrim=0:2.500"); // 静音输入在 2 个 clip 输入之后
  });

  it("clip.speed 生成 setpts 慢放与 atempo，静音轨时长按速度放大", () => {
    const slowPlan = { ...plan, clips: [{ segmentId: "seg-01", start: 1, end: 3.5, speed: 0.5 }, plan.clips[1]] };
    const args = buildRenderArgs(slowPlan, ctx);
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("setpts=(PTS-STARTPTS)/0.500");
    expect(fc).toContain("atempo=0.500");
    expect(fc).toContain("trim=0:5.000,setpts=PTS-STARTPTS");
    expect(fc).toContain("atrim=0:5.000,asetpts=PTS-STARTPTS");

    const silent = buildRenderArgs(slowPlan, { ...ctx, hasAudio: false });
    const sfc = silent[silent.indexOf("-filter_complex") + 1];
    expect(sfc).toContain("[2:a]atrim=0:5.000"); // 2.5s 素材 0.5x → 5s 静音
  });

  it("常速 clip 也裁齐最终音视频长度，避免 concat 在切点垫冻结帧", () => {
    const args = buildRenderArgs(plan, ctx);
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("trim=0:2.500,setpts=PTS-STARTPTS");
    expect(fc).toContain("atrim=0:2.500,asetpts=PTS-STARTPTS");
  });

  it("无 overlay 时仍输出 [vout]", () => {
    const args = buildRenderArgs({ ...plan, overlays: [] }, { ...ctx, overlayTextFiles: [] });
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[vout]");
  });
});
