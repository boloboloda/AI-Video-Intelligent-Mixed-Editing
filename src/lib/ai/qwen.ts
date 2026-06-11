import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { projectFile } from "../paths";
import type { Segment, SegmentRole, SegmentSemantics, TemplateId } from "../types";
import type { CopyPack } from "../copy";
import { VIDEO_SEGMENTATION_SKILL } from "./video-segmentation-skill";

const DEFAULT_MODEL = "qwen3.7-plus";
const DEFAULT_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const DEFAULT_VIDEO_FPS = 1;
const MIN_SEGMENT_SECONDS = 1.5;

export interface NormalizedVideoSegment {
  start: number;
  end: number;
  description: string;
  tags: string[];
  highlight: number;
  role?: SegmentRole;
  hookValue: number;
  pacingRisk: number;
}

const SEGMENT_ROLES: ReadonlySet<string> = new Set([
  "hook", "main_action", "buildup", "climax", "result", "transition", "filler", "context",
]);

function apiKey(): string | undefined {
  return process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY;
}

function model(): string {
  return process.env.QWEN_MODEL || DEFAULT_MODEL;
}

function baseURL(): string {
  return process.env.DASHSCOPE_BASE_URL || process.env.QWEN_BASE_URL || DEFAULT_BASE_URL;
}

function videoFps(): number {
  const n = Number(process.env.QWEN_VIDEO_FPS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_VIDEO_FPS;
}

function client(): OpenAI | null {
  const key = apiKey();
  // 显式超时：默认 10 分钟会卡死串行 Job 队列
  return key ? new OpenAI({ apiKey: key, baseURL: baseURL(), timeout: 120_000, maxRetries: 1 }) : null;
}

export function aiAvailable(): boolean {
  return !!apiKey();
}

export function parseJsonBlock<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as T;
  } catch {
    return null;
  }
}

function clamp01(n: unknown, fallback: number): number {
  const v = typeof n === "number" ? n : fallback;
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function numberOrNull(n: unknown): number | null {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text) : ""))
    .join("");
}

function mimeOf(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mkv") return "video/x-matroska";
  return "video/mp4";
}

function rawSegments(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments))
    return (raw as { segments: unknown[] }).segments;
  return [];
}

export function normalizeVideoSegments(raw: unknown, duration: number): NormalizedVideoSegment[] | null {
  const sorted = rawSegments(raw)
    .map((item): NormalizedVideoSegment | null => {
      if (!item || typeof item !== "object") return null;
      const r = item as Record<string, unknown>;
      const start = numberOrNull(r.start);
      const end = numberOrNull(r.end);
      if (start === null || end === null) return null;
      const s = Math.max(0, Math.min(duration, start));
      const e = Math.max(0, Math.min(duration, end));
      if (e - s < MIN_SEGMENT_SECONDS) return null;
      const tags = Array.isArray(r.tags)
        ? r.tags.filter((t): t is string => typeof t === "string")
        : typeof r.tags === "string"
          ? [r.tags]
          : [];
      const highlight = clamp01(r.highlight, 0.5);
      return {
        start: Number(s.toFixed(3)),
        end: Number(e.toFixed(3)),
        description: typeof r.description === "string" ? r.description : "",
        tags,
        highlight,
        role: typeof r.role === "string" && SEGMENT_ROLES.has(r.role) ? (r.role as SegmentRole) : undefined,
        hookValue: clamp01(r.hook_value, highlight),
        pacingRisk: clamp01(r.pacing_risk, 0.5),
      };
    })
    .filter((s): s is NormalizedVideoSegment => s !== null)
    .sort((a, b) => a.start - b.start);

  // 重叠钳制：后段起点不得早于前段终点；钳制后过短则丢弃
  const segments: NormalizedVideoSegment[] = [];
  for (const s of sorted) {
    const prevEnd = segments.length ? segments[segments.length - 1].end : 0;
    const start = Math.max(s.start, prevEnd);
    if (s.end - start < MIN_SEGMENT_SECONDS) continue;
    segments.push({ ...s, start: Number(start.toFixed(3)) });
  }

  return segments.length ? segments : null;
}

/** Qwen3.7-Plus 直接理解视频，返回内容语义驱动的分片建议。失败/无 key 返回 null。 */
export async function qwenVideoSegments(
  projectId: string,
  sourceFile: string,
  duration: number,
): Promise<NormalizedVideoSegment[] | null> {
  const c = client();
  if (!c) return null;
  try {
    const abs = projectFile(projectId, sourceFile);
    // base64 膨胀约 37%，超过此阈值的请求大概率被 DashScope 拒绝，直接降级省一次失败往返
    if (fs.statSync(abs).size > 60 * 1024 * 1024) return null;
    const videoUrl = `data:${mimeOf(abs)};base64,${fs.readFileSync(abs).toString("base64")}`;
    const res = await c.chat.completions.create({
      model: model(),
      messages: [
        { role: "system", content: VIDEO_SEGMENTATION_SKILL },
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                `请直接理解这个视频并给出分片建议。已知视频总时长约 ${duration.toFixed(1)} 秒。` +
                "所有 start/end 必须使用源视频绝对秒数，且位于 0 到总时长之间。",
            },
            {
              type: "video_url",
              video_url: { url: videoUrl, fps: videoFps() },
            },
          ],
        },
      ],
      temperature: 0.2,
      max_tokens: 4000,
    } as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming);
    const raw = parseJsonBlock<unknown>(textOf(res.choices[0]?.message?.content));
    return normalizeVideoSegments(raw, duration);
  } catch {
    return null;
  }
}

export function semanticsFromVideoSegment(s: NormalizedVideoSegment): SegmentSemantics {
  return {
    description: s.description,
    tags: s.tags,
    highlight: s.highlight,
    role: s.role,
    hookValue: s.hookValue,
    pacingRisk: s.pacingRisk,
  };
}

/** 模板导演：按 skill 定义的剪辑逻辑产出 EditPlan 草稿（文本调用，语义已在分片时提取）。失败/无 key 返回 null。 */
export async function aiEditPlan(skill: string, segments: Segment[], duration: number): Promise<unknown | null> {
  const c = client();
  if (!c) return null;
  try {
    const table = segments
      .map((s) =>
        JSON.stringify({
          id: s.id,
          start: Number(s.start.toFixed(1)),
          end: Number(s.end.toFixed(1)),
          duration: Number(s.duration.toFixed(1)),
          role: s.semantics?.role,
          highlight: s.semantics?.highlight ?? s.energy,
          hook_value: s.semantics?.hookValue,
          pacing_risk: s.semantics?.pacingRisk,
          tags: s.semantics?.tags,
          description: s.semantics?.description,
        }),
      )
      .join("\n");
    const res = await c.chat.completions.create({
      model: model(),
      messages: [
        { role: "system", content: skill },
        {
          role: "user",
          content: `源视频总时长 ${duration.toFixed(1)} 秒。片段清单（每行一个 JSON）：\n${table}\n请输出剪辑方案 JSON。`,
        },
      ],
      temperature: 0.2,
      max_tokens: 1500,
    });
    return parseJsonBlock<unknown>(textOf(res.choices[0]?.message?.content));
  } catch {
    return null;
  }
}

/** 模板文案生成。失败/无 key 返回 null，由 getCopy 落回规则库。 */
export async function aiCopy(templateId: TemplateId, segments: Segment[]): Promise<CopyPack | null> {
  const c = client();
  if (!c) return null;
  try {
    const desc = segments
      .map((s) => `${s.id}: ${s.semantics?.description ?? `亮点${((s.energy + s.motion) / 2).toFixed(2)}`}`)
      .join("\n");
    const style: Record<TemplateId, string> = {
      highlight: "高光混剪（标题要有冲击力）",
      suspense: "悬念引流（需要开场 hook 和结尾 outro 引导语）",
      story: "剧情叙事（需要恰好 3 个章节名 chapters）",
    };
    const res = await c.chat.completions.create({
      model: model(),
      messages: [
        {
          role: "user",
          content:
            `为「${style[templateId]}」风格的竖屏短视频生成中文文案。素材片段：\n${desc}\n` +
            '输出 JSON：{"title":"...","hook":"...","outro":"...","chapters":["...","...","..."]}。只输出 JSON。',
        },
      ],
      temperature: 0.4,
      max_tokens: 300,
    });
    return parseJsonBlock<CopyPack>(textOf(res.choices[0]?.message?.content));
  } catch {
    return null;
  }
}
