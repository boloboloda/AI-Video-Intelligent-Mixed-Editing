export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

export type SegmentRole =
  | "hook"
  | "main_action"
  | "buildup"
  | "climax"
  | "result"
  | "transition"
  | "filler"
  | "context";

export interface SegmentSemantics {
  description: string;
  tags: string[];
  highlight: number; // 0..1 混剪素材综合价值
  role?: SegmentRole; // 剪辑功能角色
  hookValue?: number; // 0..1 开场钩子适配度
  pacingRisk?: number; // 0..1 节奏风险
}

export interface Segment {
  id: string; // "seg-01"
  index: number;
  start: number;
  end: number;
  duration: number;
  thumbnail: string; // 项目目录内相对路径 "thumbs/seg-01.jpg"
  energy: number; // 0..1 音频能量
  motion: number; // 0..1 画面运动
  semantics?: SegmentSemantics;
}

export type TemplateId = "highlight" | "suspense" | "story";

export interface Clip {
  segmentId: string;
  start: number; // 源视频绝对时间
  end: number;
  speed?: number; // 播放速度 0.5-1.5，缺省 1；0.75 即慢放至 1.33 倍时长
}

export type OverlayStyle = "hero" | "caption" | "chapter";

export interface Overlay {
  text: string;
  style: OverlayStyle;
  tStart: number;
  tEnd: number;
}

export interface EditPlan {
  templateId: TemplateId;
  title: string;
  clips: Clip[];
  overlays: Overlay[];
  width: number;
  height: number;
  fps: number;
}

export interface RenderResult {
  id: string;
  templateId: TemplateId;
  title: string;
  directedBy?: "ai" | "rules"; // EditPlan 来源：模型导演或代码模板

  file: string; // 项目目录内相对路径 "out/<id>.mp4"
  cover: string; // "out/<id>.jpg"
  duration: number;
  createdAt: number;
}

export type JobStatus = "queued" | "processing" | "done" | "failed";

export interface Job {
  id: string;
  projectId: string;
  kind: "analyze" | "render";
  templateId?: TemplateId;
  status: JobStatus;
  progress: number; // 0..1
  error?: string;
  resultId?: string;
}

export interface ProjectState {
  id: string;
  sourceFile: string;
  createdAt: number;
  meta?: VideoMeta;
  segments?: Segment[];
  results: RenderResult[];
  aiEnabled: boolean;
}
