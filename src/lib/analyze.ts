import path from "node:path";
import { runFfmpeg, runFfprobe } from "./ffmpeg";
import { planSpans, type Span } from "./segmenter";
import { projectFile, loadProject, saveProject } from "./paths";
import { aiAvailable, qwenVideoSegments, semanticsFromVideoSegment, type NormalizedVideoSegment } from "./ai/qwen";
import type { Segment, VideoMeta } from "./types";

export async function probeMeta(input: string): Promise<VideoMeta> {
  const { stdout } = await runFfprobe([
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", input,
  ]);
  const info = JSON.parse(stdout);
  const v = info.streams.find((s: { codec_type: string }) => s.codec_type === "video");
  if (!v) throw new Error("无视频流");
  const [num, den] = String(v.r_frame_rate ?? "30/1").split("/").map(Number);
  return {
    duration: parseFloat(info.format.duration),
    width: v.width,
    height: v.height,
    fps: den ? num / den : 30,
    hasAudio: info.streams.some((s: { codec_type: string }) => s.codec_type === "audio"),
  };
}

async function createSegments(
  projectId: string,
  input: string,
  spans: Array<Span | NormalizedVideoSegment>,
  onProgress: (p: number) => void,
): Promise<Segment[]> {
  const segments: Segment[] = [];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    const id = `seg-${String(i + 1).padStart(2, "0")}`;
    const thumbRel = path.join("thumbs", `${id}.jpg`);
    await runFfmpeg([
      "-y", "-ss", ((s.start + s.end) / 2).toFixed(3), "-i", input,
      "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4",
      projectFile(projectId, thumbRel),
    ]);
    const highlight = "highlight" in s ? s.highlight : 0.5;
    segments.push({
      id,
      index: i,
      start: s.start,
      end: s.end,
      duration: s.end - s.start,
      thumbnail: thumbRel,
      energy: highlight,
      motion: highlight,
      semantics: "highlight" in s ? semanticsFromVideoSegment(s) : undefined,
    });
    onProgress(0.5 + 0.5 * ((i + 1) / spans.length));
  }
  return segments;
}

export async function analyzeProject(projectId: string, onProgress: (p: number) => void): Promise<void> {
  const project = loadProject(projectId);
  if (!project) throw new Error(`project ${projectId} 不存在`);
  const input = projectFile(projectId, project.sourceFile);

  const meta = await probeMeta(input);
  onProgress(0.1);

  // 低清静音代理：整片 base64 直传会超 DashScope 请求体上限，压到 480p 后体积缩两个量级，时间轴不变
  let modelSpans: NormalizedVideoSegment[] | null = null;
  if (aiAvailable()) {
    const proxyRel = "proxy.mp4";
    await runFfmpeg([
      "-y", "-i", input,
      "-vf", "scale=-2:480,fps=10", "-an",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "32",
      "-movflags", "+faststart",
      projectFile(projectId, proxyRel),
    ]);
    onProgress(0.25);
    modelSpans = await qwenVideoSegments(projectId, proxyRel, meta.duration);
  }
  onProgress(0.5);
  const spans = modelSpans ?? planSpans([], meta.duration);
  const segments = await createSegments(projectId, input, spans, onProgress);

  project.meta = meta;
  project.segments = segments;
  saveProject(project);
}
