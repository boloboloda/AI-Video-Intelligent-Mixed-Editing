# AI 视频智能混剪 Demo 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 上传视频 → 自动切分片段 → 三个剪辑模板生成 2-3 条真实 9:16 短视频 → 预览/下载的可运行 Demo。

**Architecture:** Next.js 15 单仓库；确定性分析管线（ffmpeg 场景检测 + 能量/运动评分）→ 模板策略函数产出 EditPlan → ffmpeg filter graph 渲染；内存 Job 队列串行执行；可选 Claude 增强层（无 key 优雅降级）。设计文档见 `docs/superpowers/specs/2026-06-11-ai-video-remix-demo-design.md`。

**Tech Stack:** Next.js 15 (App Router) + TypeScript + Node 20 + npm、ffmpeg-static/ffprobe-static、Tailwind + shadcn/ui（深色）、dnd-kit、vitest、@anthropic-ai/sdk（可选）。

**测试策略（1 天工期的取舍）:** 纯逻辑模块（切分规划、输出解析器、filtergraph 构建、模板策略、文案库）用 vitest TDD；ffmpeg 集成用合成样例视频 + smoke 脚本验证；UI 手动验证。**禁止跳过 smoke 步骤**——filter graph 是最大风险点。

---

## 文件结构总览

```
assets/fonts/title.otf              # Noto Sans CJK SC Bold（drawtext 中文标题）
scripts/make-sample.sh              # 生成合成测试视频（5 个场景+音量变化）
scripts/smoke-analyze.ts            # 分析管线端到端 smoke
scripts/smoke-render.ts             # 渲染器端到端 smoke
src/lib/types.ts                    # 全部领域类型（Segment/EditPlan/Job/...）
src/lib/paths.ts                    # data/ 目录布局 + project.json 读写
src/lib/ffmpeg.ts                   # ffmpeg/ffprobe spawn 封装 + 进度解析
src/lib/parsers.ts                  # 场景分/响度输出解析（纯函数）
src/lib/segmenter.ts                # 切点阈值阶梯 + 片段规划（纯函数）
src/lib/analyze.ts                  # 分析管线编排（probe→切分→评分→缩略图）
src/lib/queue.ts                    # 内存 Job 表 + 串行队列 + 重试（globalThis 防热重载丢失）
src/lib/copy.ts                     # 规则文案库（标题/钩子/章节）
src/lib/templates/{highlight,suspense,story,index}.ts  # 三模板策略 → EditPlan
src/lib/render/filtergraph.ts       # EditPlan → ffmpeg args（纯函数）
src/lib/render/render.ts            # 渲染执行 + 进度 + 封面图
src/lib/ai/claude.ts                # 可选 AI 层（语义理解 + 文案），无 key 返回 null
src/app/api/upload/route.ts         # POST 上传 → 建项目 + 入队分析
src/app/api/projects/[id]/route.ts  # GET 项目状态（meta/segments/jobs/results）
src/app/api/projects/[id]/generate/route.ts  # POST 选模板 → 入队渲染
src/app/api/projects/[id]/media/[...file]/route.ts  # 媒体流（Range 支持）
src/app/api/jobs/[id]/retry/route.ts # POST 失败重试
src/app/page.tsx                    # 单页四步流
src/components/{uploader,segment-grid,template-picker,results}.tsx
src/components/use-project.ts       # 轮询 hook
data/                               # 运行时产物（gitignore）
```

**约定：** `src/lib` 内部全部用相对导入（保证 `tsx scripts/*.ts` 可直接运行）；组件可用 `@/` 别名。

---

### Task 1: 项目骨架（Next.js + shadcn + 依赖）（~40min）

**Files:** 整个脚手架；Modify: `next.config.ts`, `src/app/layout.tsx`, `.gitignore`, `package.json`

- [ ] **Step 1: 脚手架（注意目录非空，先建到子目录再搬运）**

```bash
cd /Users/1scream/work/AI-Video-Intelligent-Mixed-Editing
npx create-next-app@latest scaffold --ts --tailwind --eslint --app --src-dir --turbopack --use-npm --yes
bash -c 'shopt -s dotglob && mv scaffold/* . && rmdir scaffold'
```

- [ ] **Step 2: 依赖**

```bash
npm i ffmpeg-static ffprobe-static nanoid @anthropic-ai/sdk @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
npm i -D vitest tsx
```

- [ ] **Step 3: shadcn 初始化 + 组件（深色主题）**

```bash
npx shadcn@latest init --yes -b neutral
npx shadcn@latest add button card badge progress skeleton separator tooltip sonner --yes
```

`src/app/layout.tsx` 的 `<html>` 改为 `<html lang="zh-CN" className="dark">`，并在 body 内末尾加 `<Toaster />`（`import { Toaster } from "@/components/ui/sonner"`）。

- [ ] **Step 4: next.config.ts**

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["ffmpeg-static", "ffprobe-static"],
};

export default nextConfig;
```

- [ ] **Step 5: vitest + npm scripts**

创建 `vitest.config.ts`：

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
```

`package.json` scripts 增加：

```json
"test": "vitest run",
"check": "tsc --noEmit && vitest run",
"sample": "bash scripts/make-sample.sh",
"smoke:analyze": "tsx scripts/smoke-analyze.ts",
"smoke:render": "tsx scripts/smoke-render.ts"
```

- [ ] **Step 6: .gitignore 增加 `data/`**

- [ ] **Step 7: 验证**

```bash
npm run dev &  sleep 8 && curl -s localhost:3000 | head -5 && kill %1
npx tsc --noEmit
```
Expected: HTML 输出、tsc 无错误。

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "chore: Next.js 15 + shadcn/ui 骨架与工具链"
```

---

### Task 2: 字体与合成样例视频（~20min）

**Files:** Create: `assets/fonts/title.otf`, `scripts/make-sample.sh`

- [ ] **Step 1: 下载中文标题字体（OFL 开源协议）**

```bash
mkdir -p assets/fonts
curl -L -o assets/fonts/title.otf \
  "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Bold.otf"
ls -la assets/fonts/   # 期望 ~16MB
```
若 URL 失效：任何 CJK 粗体 otf/ttf 重命名为 `assets/fonts/title.otf` 均可。

- [ ] **Step 2: 写 `scripts/make-sample.sh`**（5 个视觉差异大、音量不同的场景，专供切分/评分管线测试）

```bash
#!/usr/bin/env bash
set -euo pipefail
mkdir -p data/samples tmp_sample

gen() { # $1=序号 $2=视频源 $3=音频频率 $4=音量
  ffmpeg -y -f lavfi -i "$2" -f lavfi -i "sine=frequency=$3:sample_rate=44100" \
    -filter_complex "[1:a]volume=$4[a]" -map 0:v -map "[a]" -t 6 \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac "tmp_sample/c$1.mp4"
}

gen 1 "testsrc2=size=1280x720:rate=30" 440 0.2
gen 2 "smptebars=size=1280x720:rate=30" 880 0.9
gen 3 "mandelbrot=size=1280x720:rate=30" 660 0.5
gen 4 "testsrc=size=1280x720:rate=30" 1320 1.0
gen 5 "color=c=darkred:size=1280x720:rate=30" 220 0.05

for i in 1 2 3 4 5; do echo "file 'c$i.mp4'"; done > tmp_sample/list.txt
ffmpeg -y -f concat -safe 0 -i tmp_sample/list.txt -c copy data/samples/sample.mp4
rm -rf tmp_sample
echo "OK -> data/samples/sample.mp4"
```

- [ ] **Step 3: 运行验证**

```bash
chmod +x scripts/make-sample.sh && npm run sample
npx tsx -e "console.log('ok')"
```
Expected: `OK -> data/samples/sample.mp4`（30s、1280x720、5 个肉眼可辨场景）。

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "chore: 中文标题字体 + 合成样例视频脚本"
```

---

### Task 3: 领域类型与项目存储（~20min）

**Files:** Create: `src/lib/types.ts`, `src/lib/paths.ts`

- [ ] **Step 1: `src/lib/types.ts`（全项目唯一类型来源，后续任务严格引用这里的名字）**

```ts
export interface VideoMeta {
  duration: number; width: number; height: number; fps: number; hasAudio: boolean;
}

export interface SegmentSemantics {
  description: string; tags: string[]; highlight: number; // 0..1
}

export interface Segment {
  id: string;          // "seg-01"
  index: number;
  start: number; end: number; duration: number;
  thumbnail: string;   // 项目目录内相对路径 "thumbs/seg-01.jpg"
  energy: number;      // 0..1 音频能量
  motion: number;      // 0..1 画面运动
  semantics?: SegmentSemantics;
}

export type TemplateId = "highlight" | "suspense" | "story";

export interface Clip { segmentId: string; start: number; end: number; } // 源视频绝对时间
export type OverlayStyle = "hero" | "caption" | "chapter";
export interface Overlay { text: string; style: OverlayStyle; tStart: number; tEnd: number; }

export interface EditPlan {
  templateId: TemplateId;
  title: string;
  clips: Clip[];
  overlays: Overlay[];
  width: number; height: number; fps: number; // 固定 1080/1920/30
}

export interface RenderResult {
  id: string; templateId: TemplateId; title: string;
  file: string;   // 项目目录内相对路径 "out/<id>.mp4"
  cover: string;  // "out/<id>.jpg"
  duration: number; createdAt: number;
}

export type JobStatus = "queued" | "processing" | "done" | "failed";
export interface Job {
  id: string; projectId: string; kind: "analyze" | "render";
  templateId?: TemplateId;
  status: JobStatus; progress: number; // 0..1
  error?: string; resultId?: string;
}

export interface ProjectState {
  id: string; sourceFile: string; createdAt: number;
  meta?: VideoMeta; segments?: Segment[];
  results: RenderResult[];
  aiEnabled: boolean;
}
```

- [ ] **Step 2: `src/lib/paths.ts`**

```ts
import path from "node:path";
import fs from "node:fs";
import type { ProjectState } from "./types";

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const FONT_FILE = path.resolve(process.cwd(), "assets/fonts/title.otf");

export function projectDir(id: string) { return path.join(DATA_DIR, "projects", id); }
export function projectFile(id: string, rel: string) {
  const p = path.resolve(projectDir(id), rel);
  if (!p.startsWith(projectDir(id) + path.sep)) throw new Error("path escape");
  return p;
}
export function ensureProjectDirs(id: string) {
  for (const d of ["", "thumbs", "out", "out/texts"])
    fs.mkdirSync(path.join(projectDir(id), d), { recursive: true });
}
export function saveProject(s: ProjectState) {
  fs.writeFileSync(projectFile(s.id, "project.json"), JSON.stringify(s, null, 2));
}
export function loadProject(id: string): ProjectState | null {
  try { return JSON.parse(fs.readFileSync(projectFile(id, "project.json"), "utf8")); }
  catch { return null; }
}
```

- [ ] **Step 3: 验证 + Commit**

```bash
npx tsc --noEmit
git add -A && git commit -m "feat: 领域类型与项目文件存储"
```

---

### Task 4: ffmpeg 执行封装与输出解析器（TDD）（~45min）

**Files:** Create: `src/lib/ffmpeg.ts`, `src/lib/parsers.ts`, `src/lib/parsers.test.ts`

- [ ] **Step 1: 先写失败测试 `src/lib/parsers.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { parseSceneScores, parseLoudness, parseProgressLine } from "./parsers";

describe("parseSceneScores", () => {
  it("配对 pts_time 与 scene_score 行", () => {
    const out = [
      "frame:42  pts:107520 pts_time:4.480000",
      "lavfi.scene_score=0.532000",
      "frame:43  pts:110080 pts_time:4.586667",
      "lavfi.scene_score=0.001000",
    ].join("\n");
    expect(parseSceneScores(out)).toEqual([
      { t: 4.48, score: 0.532 },
      { t: 4.586667, score: 0.001 },
    ]);
  });
});

describe("parseLoudness", () => {
  it("解析 ebur128 瞬时响度 M，-inf 钳制为 -70", () => {
    const err = [
      "[Parsed_ebur128_0 @ 0x7f] t: 2.10245    TARGET:-23 LUFS    M: -19.1 S: -20.3   I: -21.0 LUFS",
      "[Parsed_ebur128_0 @ 0x7f] t: 2.20245    TARGET:-23 LUFS    M:-120.7 S: -20.3   I: -21.0 LUFS",
    ].join("\n");
    expect(parseLoudness(err)).toEqual([
      { t: 2.10245, m: -19.1 },
      { t: 2.20245, m: -70 },
    ]);
  });
});

describe("parseProgressLine", () => {
  it("解析 out_time_us 为秒", () => {
    expect(parseProgressLine("out_time_us=2500000")).toBe(2.5);
    expect(parseProgressLine("frame=12")).toBeNull();
  });
});
```

- [ ] **Step 2: 运行确认失败**

```bash
npx vitest run src/lib/parsers.test.ts
```
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 `src/lib/parsers.ts`**

```ts
export interface ScenePoint { t: number; score: number; }
export function parseSceneScores(metadataOut: string): ScenePoint[] {
  const points: ScenePoint[] = [];
  let pendingT: number | null = null;
  for (const line of metadataOut.split("\n")) {
    const ft = line.match(/pts_time:([\d.]+)/);
    if (ft) { pendingT = parseFloat(ft[1]); continue; }
    const sc = line.match(/lavfi\.scene_score=([\d.]+)/);
    if (sc && pendingT !== null) {
      points.push({ t: pendingT, score: parseFloat(sc[1]) });
      pendingT = null;
    }
  }
  return points;
}

export interface LoudnessPoint { t: number; m: number; }
export function parseLoudness(stderr: string): LoudnessPoint[] {
  const points: LoudnessPoint[] = [];
  for (const line of stderr.split("\n")) {
    const m = line.match(/t:\s*([\d.]+).*?M:\s*(-?[\d.]+|nan|-inf)/);
    if (!m) continue;
    let val = parseFloat(m[2]);
    if (!Number.isFinite(val) || val < -70) val = -70;
    points.push({ t: parseFloat(m[1]), m: val });
  }
  return points;
}

export function parseProgressLine(line: string): number | null {
  const m = line.match(/^out_time_us=(\d+)/);
  return m ? parseInt(m[1], 10) / 1e6 : null;
}
```

- [ ] **Step 4: 测试转绿**

```bash
npx vitest run src/lib/parsers.test.ts
```
Expected: PASS ×4。

- [ ] **Step 5: 实现 `src/lib/ffmpeg.ts`（spawn 封装，不走 shell，无注入面）**

```ts
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { parseProgressLine } from "./parsers";

const FFMPEG = ffmpegPath as unknown as string;
const FFPROBE = (ffprobeStatic as { path: string }).path;

export interface RunResult { stdout: string; stderr: string; }

function run(bin: string, args: string[], onStdoutLine?: (l: string) => void): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args);
    let stdout = "", stderr = "", buf = "";
    p.stdout.on("data", (d) => {
      stdout += d;
      if (onStdoutLine) {
        buf += d;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        lines.forEach(onStdoutLine);
      }
    });
    p.stderr.on("data", (d) => { stderr += d; });
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve({ stdout, stderr })
        : reject(new Error(`${bin} exit ${code}: ${stderr.slice(-800)}`)));
  });
}

export function runFfmpeg(args: string[], onProgressSec?: (s: number) => void) {
  return run(FFMPEG, args, onProgressSec
    ? (l) => { const s = parseProgressLine(l); if (s !== null) onProgressSec(s); }
    : undefined);
}
export function runFfprobe(args: string[]) { return run(FFPROBE, args); }
```

- [ ] **Step 6: 验证 + Commit**

```bash
npx tsc --noEmit && npx vitest run
git add -A && git commit -m "feat: ffmpeg 封装与输出解析器（TDD）"
```

---

### Task 5: 切分规划纯逻辑（TDD）（~45min）

**Files:** Create: `src/lib/segmenter.ts`, `src/lib/segmenter.test.ts`

- [ ] **Step 1: 失败测试 `src/lib/segmenter.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { chooseCuts, planSpans, normalize01 } from "./segmenter";

const frames = (pairs: [number, number][]) => pairs.map(([t, score]) => ({ t, score }));

describe("chooseCuts 阈值阶梯", () => {
  it("高阈值切点足够时直接采用", () => {
    const f = frames([[1, 0.5], [2, 0.01], [5, 0.6], [9, 0.45], [14, 0.7], [20, 0.5], [26, 0.41]]);
    expect(chooseCuts(f, { ladder: [0.4, 0.2], minCuts: 5, minGap: 1 })).toEqual([1, 5, 9, 14, 20, 26]);
  });
  it("高阈值不足时降级到低阈值", () => {
    const f = frames([[3, 0.25], [8, 0.22], [15, 0.3], [22, 0.21], [27, 0.26]]);
    expect(chooseCuts(f, { ladder: [0.4, 0.2], minCuts: 5, minGap: 1 })).toEqual([3, 8, 15, 22, 27]);
  });
  it("minGap 内的重复切点被抑制", () => {
    const f = frames([[5, 0.9], [5.2, 0.8], [10, 0.9]]);
    expect(chooseCuts(f, { ladder: [0.4], minCuts: 1, minGap: 1 })).toEqual([5, 10]);
  });
});

describe("planSpans", () => {
  it("切点生成片段并合并过短片段", () => {
    // 0..30，切点 5,6,12 → [0,5][5,6][6,12][12,30]，[5,6] 过短并入前段
    expect(planSpans([5, 6, 12], 30, { minLen: 1.5, minCount: 2, maxCount: 24 }))
      .toEqual([{ start: 0, end: 6 }, { start: 6, end: 12 }, { start: 12, end: 30 }]);
  });
  it("切点过少时退化为固定间隔", () => {
    const spans = planSpans([], 48, { minLen: 1.5, minCount: 4, maxCount: 24 });
    expect(spans.length).toBeGreaterThanOrEqual(4);
    expect(spans[0].start).toBe(0);
    expect(spans[spans.length - 1].end).toBeCloseTo(48);
  });
  it("片段数超上限时合并到上限内", () => {
    const cuts = Array.from({ length: 40 }, (_, i) => (i + 1) * 2); // 80s 内 40 个切点
    const spans = planSpans(cuts, 84, { minLen: 1.5, minCount: 4, maxCount: 24 });
    expect(spans.length).toBeLessThanOrEqual(24);
  });
});

describe("normalize01", () => {
  it("min-max 归一化，全相等时返回 0.5", () => {
    expect(normalize01([2, 4, 6])).toEqual([0, 0.5, 1]);
    expect(normalize01([3, 3])).toEqual([0.5, 0.5]);
  });
});
```

- [ ] **Step 2: 确认失败** `npx vitest run src/lib/segmenter.test.ts` → FAIL。

- [ ] **Step 3: 实现 `src/lib/segmenter.ts`**

```ts
import type { ScenePoint } from "./parsers";

export interface CutOpts { ladder: number[]; minCuts: number; minGap: number; }
export const DEFAULT_CUT_OPTS: CutOpts = { ladder: [0.4, 0.27, 0.15], minCuts: 5, minGap: 1 };

export function chooseCuts(frames: ScenePoint[], opts: CutOpts = DEFAULT_CUT_OPTS): number[] {
  let best: number[] = [];
  for (const th of opts.ladder) {
    const cuts: number[] = [];
    for (const f of frames) {
      if (f.score >= th && (cuts.length === 0 || f.t - cuts[cuts.length - 1] >= opts.minGap))
        cuts.push(f.t);
    }
    if (cuts.length >= opts.minCuts) return cuts;
    if (cuts.length > best.length) best = cuts;
  }
  return best;
}

export interface Span { start: number; end: number; }
export interface SpanOpts { minLen: number; minCount: number; maxCount: number; }
export const DEFAULT_SPAN_OPTS: SpanOpts = { minLen: 1.5, minCount: 4, maxCount: 24 };

export function planSpans(cuts: number[], duration: number, opts: SpanOpts = DEFAULT_SPAN_OPTS): Span[] {
  const inner = [...new Set(cuts)].filter((t) => t > 0.5 && t < duration - 0.5).sort((a, b) => a - b);
  let spans: Span[] = [];
  const bounds = [0, ...inner, duration];
  for (let i = 0; i < bounds.length - 1; i++) spans.push({ start: bounds[i], end: bounds[i + 1] });

  // 合并过短片段（并入前段；首段并入后段）
  const merged: Span[] = [];
  for (const s of spans) {
    if (s.end - s.start < opts.minLen && merged.length > 0) merged[merged.length - 1].end = s.end;
    else merged.push({ ...s });
  }
  if (merged.length >= 2 && merged[0].end - merged[0].start < opts.minLen) {
    merged[1].start = merged[0].start;
    merged.shift();
  }
  spans = merged;

  // 兜底：固定间隔
  if (spans.length < opts.minCount) {
    const n = Math.min(8, Math.max(opts.minCount, Math.round(duration / 6)));
    const step = duration / n;
    spans = Array.from({ length: n }, (_, i) => ({ start: i * step, end: (i + 1) * step }));
  }

  // 超上限：迭代合并最短相邻对
  while (spans.length > opts.maxCount) {
    let idx = 0, minLen = Infinity;
    for (let i = 0; i < spans.length - 1; i++) {
      const len = spans[i + 1].end - spans[i].start;
      if (len < minLen) { minLen = len; idx = i; }
    }
    spans[idx].end = spans[idx + 1].end;
    spans.splice(idx + 1, 1);
  }
  return spans;
}

export function normalize01(values: number[]): number[] {
  const min = Math.min(...values), max = Math.max(...values);
  if (max - min < 1e-9) return values.map(() => 0.5);
  return values.map((v) => (v - min) / (max - min));
}
```

- [ ] **Step 4: 转绿** `npx vitest run src/lib/segmenter.test.ts` → PASS ×7。

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: 切点阈值阶梯与片段规划纯逻辑（TDD）"
```

---

### Task 6: 分析管线编排 + smoke（~60min）

**Files:** Create: `src/lib/analyze.ts`, `scripts/smoke-analyze.ts`

- [ ] **Step 1: 实现 `src/lib/analyze.ts`**

```ts
import path from "node:path";
import { runFfmpeg, runFfprobe } from "./ffmpeg";
import { parseSceneScores, parseLoudness } from "./parsers";
import { chooseCuts, planSpans, normalize01, type Span } from "./segmenter";
import { projectFile, loadProject, saveProject } from "./paths";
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
    width: v.width, height: v.height,
    fps: den ? num / den : 30,
    hasAudio: info.streams.some((s: { codec_type: string }) => s.codec_type === "audio"),
  };
}

function meanInSpan(points: { t: number }[], span: Span, key: "score" | "m"): number {
  const inSpan = points.filter((p) => p.t >= span.start && p.t < span.end) as Array<Record<string, number>>;
  if (inSpan.length === 0) return 0;
  return inSpan.reduce((acc, p) => acc + p[key], 0) / inSpan.length;
}

export async function analyzeProject(projectId: string, onProgress: (p: number) => void): Promise<void> {
  const project = loadProject(projectId);
  if (!project) throw new Error(`project ${projectId} 不存在`);
  const input = projectFile(projectId, project.sourceFile);

  const meta = await probeMeta(input);
  onProgress(0.1);

  // 一次扫描拿到全帧场景分（既做切点，又做运动分）
  const scenePass = await runFfmpeg([
    "-i", input,
    "-vf", "select='gte(scene,0)',metadata=print:file=-",
    "-an", "-f", "null", "-",
  ]);
  const sceneScores = parseSceneScores(scenePass.stdout);
  onProgress(0.4);

  const cuts = chooseCuts(sceneScores);
  const spans = planSpans(cuts, meta.duration);

  // 音频能量（ebur128 瞬时响度），无音频流则全 0.5
  let loudness: { t: number; m: number }[] = [];
  if (meta.hasAudio) {
    const audioPass = await runFfmpeg(["-i", input, "-filter_complex", "ebur128", "-f", "null", "-"]);
    loudness = parseLoudness(audioPass.stderr);
  }
  onProgress(0.6);

  const energyRaw = spans.map((s) => (meta.hasAudio ? meanInSpan(loudness, s, "m") : 0.5));
  const motionRaw = spans.map((s) => meanInSpan(sceneScores, s, "score"));
  const energy = meta.hasAudio ? normalize01(energyRaw) : energyRaw;
  const motion = normalize01(motionRaw);

  // 缩略图（中间帧）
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
    segments.push({
      id, index: i, start: s.start, end: s.end, duration: s.end - s.start,
      thumbnail: thumbRel, energy: energy[i], motion: motion[i],
    });
    onProgress(0.6 + 0.4 * ((i + 1) / spans.length));
  }

  project.meta = meta;
  project.segments = segments;
  saveProject(project);
}
```

- [ ] **Step 2: 写 `scripts/smoke-analyze.ts`**

```ts
import fs from "node:fs";
import { ensureProjectDirs, projectFile, saveProject } from "../src/lib/paths";
import { analyzeProject } from "../src/lib/analyze";

async function main() {
  const id = "smoke";
  ensureProjectDirs(id);
  fs.copyFileSync("data/samples/sample.mp4", projectFile(id, "source.mp4"));
  saveProject({ id, sourceFile: "source.mp4", createdAt: Date.now(), results: [], aiEnabled: false });
  await analyzeProject(id, (p) => process.stdout.write(`\r分析进度 ${(p * 100).toFixed(0)}%`));
  const project = JSON.parse(fs.readFileSync(projectFile(id, "project.json"), "utf8"));
  console.log(`\n片段数: ${project.segments.length}`);
  console.table(project.segments.map((s: { id: string; start: number; end: number; energy: number; motion: number }) =>
    ({ id: s.id, start: s.start.toFixed(1), end: s.end.toFixed(1), energy: s.energy.toFixed(2), motion: s.motion.toFixed(2) })));
  if (project.segments.length < 4) throw new Error("片段数 < 4");
}
main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 3: 运行 smoke**

```bash
npm run smoke:analyze
```
Expected: 片段数 4-6（样例有 5 个场景），高音量场景（c2/c4）energy 高，mandelbrot 场景（c3）motion 高；`data/projects/smoke/thumbs/` 有对应 jpg。**若片段数不对，调 DEFAULT_CUT_OPTS 阈值后重跑，直到稳定。**

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: 分析管线（场景切分+能量/运动评分+缩略图）端到端"
```

---

### Task 7: Job 队列（~30min）

**Files:** Create: `src/lib/queue.ts`, `src/lib/queue.test.ts`

- [ ] **Step 1: 失败测试 `src/lib/queue.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { enqueueJob, getJob, listJobs, retryJob } from "./queue";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("queue", () => {
  it("串行执行并更新状态/进度", async () => {
    const order: string[] = [];
    const a = enqueueJob({ projectId: "p1", kind: "analyze" }, async (update) => {
      order.push("a"); update(0.5); await sleep(20);
    });
    const b = enqueueJob({ projectId: "p1", kind: "render", templateId: "highlight" }, async () => {
      order.push("b");
    });
    await sleep(120);
    expect(order).toEqual(["a", "b"]);
    expect(getJob(a)!.status).toBe("done");
    expect(getJob(b)!.status).toBe("done");
  });

  it("失败记录错误且可重试", async () => {
    let attempts = 0;
    const id = enqueueJob({ projectId: "p2", kind: "render", templateId: "story" }, async () => {
      attempts++; if (attempts === 1) throw new Error("boom");
    });
    await sleep(60);
    expect(getJob(id)!.status).toBe("failed");
    expect(getJob(id)!.error).toContain("boom");
    retryJob(id);
    await sleep(60);
    expect(getJob(id)!.status).toBe("done");
    expect(listJobs("p2").length).toBe(1); // 重试复用同一个 job
  });
});
```

- [ ] **Step 2: 确认失败** `npx vitest run src/lib/queue.test.ts` → FAIL。

- [ ] **Step 3: 实现 `src/lib/queue.ts`（globalThis 持有，防 Next.js dev 热重载清空）**

```ts
import { nanoid } from "nanoid";
import type { Job, JobStatus, TemplateId } from "./types";

type Runner = (updateProgress: (p: number) => void) => Promise<void>;
interface QueueState {
  jobs: Map<string, Job>;
  runners: Map<string, Runner>;
  pending: string[];
  running: boolean;
}
const g = globalThis as unknown as { __videoQueue?: QueueState };
const state: QueueState = (g.__videoQueue ??= {
  jobs: new Map(), runners: new Map(), pending: [], running: false,
});

function pump() {
  if (state.running) return;
  const id = state.pending.shift();
  if (!id) return;
  const job = state.jobs.get(id)!;
  state.running = true;
  job.status = "processing"; job.progress = 0; job.error = undefined;
  state.runners.get(id)!((p) => { job.progress = Math.min(1, p); })
    .then(() => { job.status = "done" satisfies JobStatus; job.progress = 1; })
    .catch((e) => { job.status = "failed"; job.error = String(e?.message ?? e); })
    .finally(() => { state.running = false; pump(); });
}

export function enqueueJob(
  init: { projectId: string; kind: Job["kind"]; templateId?: TemplateId },
  runner: Runner,
): string {
  const id = nanoid(10);
  state.jobs.set(id, { id, ...init, status: "queued", progress: 0 });
  state.runners.set(id, runner);
  state.pending.push(id);
  queueMicrotask(pump);
  return id;
}

export function retryJob(id: string): boolean {
  const job = state.jobs.get(id);
  if (!job || job.status !== "failed" || !state.runners.has(id)) return false;
  job.status = "queued"; job.progress = 0;
  state.pending.push(id);
  queueMicrotask(pump);
  return true;
}

export function getJob(id: string) { return state.jobs.get(id) ?? null; }
export function listJobs(projectId: string): Job[] {
  return [...state.jobs.values()].filter((j) => j.projectId === projectId);
}
```

- [ ] **Step 4: 转绿 + Commit**

```bash
npx vitest run src/lib/queue.test.ts   # PASS ×2
git add -A && git commit -m "feat: 内存 Job 串行队列（状态/进度/重试，TDD）"
```

---

### Task 8: filtergraph 构建器（TDD）（~60min）

**Files:** Create: `src/lib/render/filtergraph.ts`, `src/lib/render/filtergraph.test.ts`

- [ ] **Step 1: 失败测试 `src/lib/render/filtergraph.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { buildRenderArgs } from "./filtergraph";
import type { EditPlan } from "../types";

const plan: EditPlan = {
  templateId: "highlight", title: "测试",
  width: 1080, height: 1920, fps: 30,
  clips: [
    { segmentId: "seg-01", start: 1, end: 3.5 },
    { segmentId: "seg-03", start: 10, end: 12 },
  ],
  overlays: [{ text: "高能预警", style: "hero", tStart: 0, tEnd: 2.5 }],
};
const ctx = {
  input: "/tmp/in.mp4", output: "/tmp/out.mp4", fontFile: "/repo/assets/fonts/title.otf",
  hasAudio: true, overlayTextFiles: ["/tmp/t0.txt"],
};

describe("buildRenderArgs", () => {
  it("生成 trim/scale/crop/concat/drawtext 完整链", () => {
    const args = buildRenderArgs(plan, ctx);
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("trim=start=1.000:end=3.500");
    expect(fc).toContain("scale=1080:1920:force_original_aspect_ratio=increase");
    expect(fc).toContain("crop=1080:1920");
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
    expect(fc).toContain("[1:a]atrim=0:2.500");
  });

  it("无 overlay 时仍输出 [vout]", () => {
    const args = buildRenderArgs({ ...plan, overlays: [] }, { ...ctx, overlayTextFiles: [] });
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[vout]");
  });
});
```

- [ ] **Step 2: 确认失败** `npx vitest run src/lib/render/filtergraph.test.ts` → FAIL。

- [ ] **Step 3: 实现 `src/lib/render/filtergraph.ts`**

```ts
import type { EditPlan, OverlayStyle } from "../types";

export interface RenderCtx {
  input: string; output: string; fontFile: string;
  hasAudio: boolean;
  overlayTextFiles: string[]; // 与 plan.overlays 一一对应
}

const STYLE: Record<OverlayStyle, string> = {
  hero: "fontsize=92:fontcolor=white:borderw=6:bordercolor=black@0.65:x=(w-text_w)/2:y=h*0.16",
  caption: "fontsize=60:fontcolor=white:borderw=5:bordercolor=black@0.65:x=(w-text_w)/2:y=h*0.74",
  chapter: "fontsize=52:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=22:x=(w-text_w)/2:y=h*0.09",
};

export function buildRenderArgs(plan: EditPlan, ctx: RenderCtx): string[] {
  const parts: string[] = [];
  const n = plan.clips.length;

  plan.clips.forEach((c, i) => {
    parts.push(
      `[0:v]trim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},setpts=PTS-STARTPTS,` +
      `scale=${plan.width}:${plan.height}:force_original_aspect_ratio=increase,` +
      `crop=${plan.width}:${plan.height},fps=${plan.fps},format=yuv420p[v${i}]`,
    );
    if (ctx.hasAudio) {
      parts.push(
        `[0:a]atrim=start=${c.start.toFixed(3)}:end=${c.end.toFixed(3)},asetpts=PTS-STARTPTS,aresample=44100[a${i}]`,
      );
    } else {
      parts.push(`[1:a]atrim=0:${(c.end - c.start).toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
    }
  });

  parts.push(
    plan.clips.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${n}:v=1:a=1[vc][ac]`,
  );

  let cur = "vc";
  plan.overlays.forEach((o, i) => {
    const next = i === plan.overlays.length - 1 ? "vout" : `vt${i}`;
    parts.push(
      `[${cur}]drawtext=fontfile=${ctx.fontFile}:textfile=${ctx.overlayTextFiles[i]}:` +
      `${STYLE[o.style]}:enable='between(t,${o.tStart},${o.tEnd})'[${next}]`,
    );
    cur = next;
  });
  if (plan.overlays.length === 0) parts.push(`[vc]copy[vout]`);

  const maxClip = Math.max(...plan.clips.map((c) => c.end - c.start));
  return [
    "-y", "-i", ctx.input,
    ...(ctx.hasAudio ? [] : ["-f", "lavfi", "-t", (maxClip + 1).toFixed(3), "-i", "anullsrc=r=44100:cl=stereo"]),
    "-filter_complex", parts.join(";"),
    "-map", "[vout]", "-map", "[ac]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    "-progress", "pipe:1", "-nostats",
    ctx.output,
  ];
}
```

- [ ] **Step 4: 转绿 + Commit**

```bash
npx vitest run src/lib/render/filtergraph.test.ts   # PASS ×3
git add -A && git commit -m "feat: EditPlan→ffmpeg filtergraph 构建器（TDD）"
```

---

### Task 9: 渲染执行器 + smoke（核心端到端打通）（~60min）

**Files:** Create: `src/lib/render/render.ts`, `scripts/smoke-render.ts`

- [ ] **Step 1: 实现 `src/lib/render/render.ts`**

```ts
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { runFfmpeg } from "../ffmpeg";
import { buildRenderArgs } from "./filtergraph";
import { projectFile, FONT_FILE } from "../paths";
import { probeMeta } from "../analyze";
import type { EditPlan, RenderResult } from "../types";

export async function renderPlan(
  projectId: string, sourceFile: string, hasAudio: boolean,
  plan: EditPlan, onProgress: (p: number) => void,
): Promise<RenderResult> {
  const rid = `r-${nanoid(6)}`;
  const outRel = path.join("out", `${rid}.mp4`);
  const coverRel = path.join("out", `${rid}.jpg`);

  // drawtext 用 textfile 规避转义问题（中文/冒号/引号都安全）
  const overlayTextFiles = plan.overlays.map((o, i) => {
    const p = projectFile(projectId, path.join("out", "texts", `${rid}-${i}.txt`));
    fs.writeFileSync(p, o.text);
    return p;
  });

  const total = plan.clips.reduce((acc, c) => acc + (c.end - c.start), 0);
  const args = buildRenderArgs(plan, {
    input: projectFile(projectId, sourceFile),
    output: projectFile(projectId, outRel),
    fontFile: FONT_FILE, hasAudio, overlayTextFiles,
  });
  await runFfmpeg(args, (sec) => onProgress(Math.min(0.95, sec / total)));

  await runFfmpeg([
    "-y", "-ss", "0.5", "-i", projectFile(projectId, outRel),
    "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4",
    projectFile(projectId, coverRel),
  ]);

  const outMeta = await probeMeta(projectFile(projectId, outRel));
  return {
    id: rid, templateId: plan.templateId, title: plan.title,
    file: outRel, cover: coverRel, duration: outMeta.duration, createdAt: Date.now(),
  };
}
```

- [ ] **Step 2: 写 `scripts/smoke-render.ts`（硬编码 EditPlan，验证真实出片）**

```ts
import { loadProject, projectFile } from "../src/lib/paths";
import { renderPlan } from "../src/lib/render/render";
import type { EditPlan } from "../src/lib/types";

async function main() {
  const project = loadProject("smoke");
  if (!project?.segments || !project.meta) throw new Error("先跑 npm run smoke:analyze");
  const segs = project.segments.slice(0, 3);
  const plan: EditPlan = {
    templateId: "highlight", title: "Smoke 测试", width: 1080, height: 1920, fps: 30,
    clips: segs.map((s) => ({
      segmentId: s.id, start: s.start, end: Math.min(s.start + 2.5, s.end),
    })),
    overlays: [
      { text: "高能预警：中文标题测试", style: "hero", tStart: 0.2, tEnd: 2.5 },
      { text: "看到最后你绝对想不到", style: "caption", tStart: 2.5, tEnd: 5 },
    ],
  };
  const result = await renderPlan("smoke", project.sourceFile, project.meta.hasAudio, plan,
    (p) => process.stdout.write(`\r渲染进度 ${(p * 100).toFixed(0)}%`));
  console.log(`\n输出: ${projectFile("smoke", result.file)} 时长 ${result.duration.toFixed(1)}s`);
}
main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 3: 运行 smoke 并人工查验**

```bash
npm run smoke:render
open data/projects/smoke/out/r-*.mp4
```
Expected: 1080x1920 竖屏 MP4，约 7.5s，三个场景硬切，**开头中文大字标题清晰无乱码**，封面 jpg 存在。用 `ffprobe` 复核分辨率：

```bash
npx tsx -e "import('./src/lib/analyze.js')" 2>/dev/null; ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 data/projects/smoke/out/r-*.mp4
```
Expected: `1080,1920`。**此步是整个项目的最大风险验证点——中文乱码/filter 报错都在这里暴露，必须看到正确视频才能继续。**

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: 渲染执行器端到端打通（9:16+中文标题+封面）"
```
---

### Task 10: 文案库与三个模板策略（TDD）（~75min）

**Files:** Create: `src/lib/copy.ts`, `src/lib/templates/shared.ts`, `src/lib/templates/highlight.ts`, `src/lib/templates/suspense.ts`, `src/lib/templates/story.ts`, `src/lib/templates/index.ts`, `src/lib/templates/templates.test.ts`

- [ ] **Step 1: 失败测试 `src/lib/templates/templates.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { buildHighlight } from "./highlight";
import { buildSuspense } from "./suspense";
import { buildStory } from "./story";
import { ruleCopy } from "../copy";
import type { Segment, VideoMeta } from "../types";

const seg = (i: number, start: number, dur: number, energy: number, motion: number): Segment => ({
  id: `seg-${String(i).padStart(2, "0")}`, index: i - 1, start, end: start + dur,
  duration: dur, thumbnail: "", energy, motion,
});
// 8 段，能量峰值在 seg-06
const segs: Segment[] = [
  seg(1, 0, 8, 0.1, 0.2), seg(2, 8, 8, 0.3, 0.5), seg(3, 16, 8, 0.5, 0.3),
  seg(4, 24, 8, 0.2, 0.6), seg(5, 32, 8, 0.6, 0.4), seg(6, 40, 8, 1.0, 0.9),
  seg(7, 48, 8, 0.4, 0.1), seg(8, 56, 8, 0.7, 0.7),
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
    expect(plan.width).toBe(1080); expect(plan.height).toBe(1920);
  });
});

describe("buildSuspense", () => {
  const plan = buildSuspense(segs, meta, ruleCopy("suspense", 64));
  it("冷开场为最高能片段前 2s，铺垫严格时间序", () => {
    expect(plan.clips[0].segmentId).toBe("seg-06");
    expect(plan.clips[0].end - plan.clips[0].start).toBeCloseTo(2, 1);
    const rest = plan.clips.slice(1);
    for (let i = 1; i < rest.length; i++)
      expect(rest[i].start).toBeGreaterThan(rest[i - 1].start);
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

describe("三模板差异化", () => {
  it("同一素材产出不同片段序列", () => {
    const a = buildHighlight(segs, meta, ruleCopy("highlight", 64)).clips.map((c) => c.segmentId).join();
    const b = buildSuspense(segs, meta, ruleCopy("suspense", 64)).clips.map((c) => c.segmentId).join();
    const c = buildStory(segs, meta, ruleCopy("story", 64)).clips.map((c) => c.segmentId).join();
    expect(new Set([a, b, c]).size).toBe(3);
  });
});
```

- [ ] **Step 2: 确认失败** `npx vitest run src/lib/templates/templates.test.ts` → FAIL。

- [ ] **Step 3: 实现 `src/lib/copy.ts`**

```ts
import type { Segment, TemplateId, VideoMeta } from "./types";
import { aiCopy } from "./ai/claude";

export interface CopyPack { title: string; hook?: string; outro?: string; chapters?: string[]; }

const TITLES: Record<TemplateId, string[]> = {
  highlight: ["全程高能，一秒都别快进", "高光时刻大放送", "这节奏谁顶得住"],
  suspense: ["看到最后你绝对想不到", "结局直接反转", "最后一幕看傻了"],
  story: ["三分钟看完整个故事", "一条视频讲清来龙去脉", "完整剧情回顾"],
};
const HOOKS = ["看到最后你绝对想不到", "接下来发生的事改变了一切", "千万别眨眼"];
const OUTROS = ["完整版见主页", "关注看完整版", "下集更精彩"];
const CHAPTERS = ["第一幕 · 开场", "第二幕 · 发展", "第三幕 · 高潮"];

export function ruleCopy(templateId: TemplateId, seed: number): CopyPack {
  const pick = <T,>(arr: T[]) => arr[Math.abs(Math.round(seed)) % arr.length];
  switch (templateId) {
    case "highlight": return { title: pick(TITLES.highlight) };
    case "suspense": return { title: pick(TITLES.suspense), hook: pick(HOOKS), outro: pick(OUTROS) };
    case "story": return { title: pick(TITLES.story), chapters: CHAPTERS };
  }
}

/** AI 可用则用 AI 文案，缺字段用规则库补齐；不可用纯规则。 */
export async function getCopy(templateId: TemplateId, segments: Segment[], meta: VideoMeta): Promise<CopyPack> {
  const base = ruleCopy(templateId, meta.duration);
  const ai = await aiCopy(templateId, segments);
  if (!ai) return base;
  return {
    title: ai.title || base.title,
    hook: ai.hook || base.hook,
    outro: ai.outro || base.outro,
    chapters: ai.chapters?.length === 3 ? ai.chapters : base.chapters,
  };
}
```

> 注意：`./ai/claude` 在 Task 13 才实现。本任务先创建占位 `src/lib/ai/claude.ts`，导出真实签名、直接返回 null：

```ts
import type { Segment, TemplateId } from "../types";
import type { CopyPack } from "../copy";
export function aiAvailable(): boolean { return false; }
export async function aiCopy(_t: TemplateId, _s: Segment[]): Promise<CopyPack | null> { return null; }
```

- [ ] **Step 4: 实现 `src/lib/templates/shared.ts`**

```ts
import type { Clip, Segment } from "../types";

export const CANVAS = { width: 1080, height: 1920, fps: 30 } as const;

/** 综合评分：有 AI 语义时混入亮点分 */
export function score(s: Segment): number {
  const base = 0.6 * s.energy + 0.4 * s.motion;
  return s.semantics ? 0.5 * s.semantics.highlight + 0.5 * base : base;
}

/** 取片段中间 len 秒 */
export function clipMiddle(s: Segment, len: number): Clip {
  const dur = Math.min(len, s.duration);
  const start = s.start + (s.duration - dur) / 2;
  return { segmentId: s.id, start, end: start + dur };
}

export function totalDuration(clips: Clip[]): number {
  return clips.reduce((acc, c) => acc + (c.end - c.start), 0);
}
```

- [ ] **Step 5: 实现三个模板**

`src/lib/templates/highlight.ts`：

```ts
import type { EditPlan, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle } from "./shared";

/** 高光快剪：评分 Top K，能量递增排列，开场大字标题，~25s 快节奏 */
export function buildHighlight(segments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const k = Math.min(segments.length, Math.max(4, Math.min(8, Math.round(segments.length * 0.7))));
  const picked = [...segments].sort((a, b) => score(b) - score(a)).slice(0, k)
    .sort((a, b) => score(a) - score(b));
  const clips = picked.map((s) => clipMiddle(s, 2.5));
  return {
    templateId: "highlight", title: copy.title, ...CANVAS, clips,
    overlays: [{ text: copy.title, style: "hero", tStart: 0.2, tEnd: 2.6 }],
  };
}
```

`src/lib/templates/suspense.ts`：

```ts
import type { EditPlan, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle, totalDuration } from "./shared";

/** 悬念引流：最高能片段前 2s 冷开场 + 时间序铺垫，高潮前截断，结尾引导 */
export function buildSuspense(segments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const peak = [...segments].sort((a, b) => score(b) - score(a))[0];
  const hook = { segmentId: peak.id, start: peak.start, end: Math.min(peak.start + 2, peak.end) };
  const before = segments.filter((s) => s.id !== peak.id && s.start < peak.start);
  const pool = before.length >= 2 ? before : segments.filter((s) => s.id !== peak.id);
  const buildup = [...pool].sort((a, b) => score(b) - score(a)).slice(0, 4)
    .sort((a, b) => a.start - b.start)
    .map((s) => clipMiddle(s, 2.2));
  const clips = [hook, ...buildup];
  const total = totalDuration(clips);
  return {
    templateId: "suspense", title: copy.title, ...CANVAS, clips,
    overlays: [
      { text: copy.hook ?? copy.title, style: "caption", tStart: 0.2, tEnd: 2 },
      { text: copy.outro ?? "完整版见主页", style: "caption", tStart: Math.max(0, total - 2), tEnd: total },
    ],
  };
}
```

`src/lib/templates/story.ts`：

```ts
import type { Clip, EditPlan, Overlay, Segment, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { CANVAS, score, clipMiddle } from "./shared";

/** 剧情叙事：按传入顺序三幕分桶，每幕取高分段（幕内保持顺序），章节字幕条，~36s */
export function buildStory(segments: Segment[], _meta: VideoMeta, copy: CopyPack): EditPlan {
  const acts = 3;
  const bucketSize = Math.ceil(segments.length / acts);
  const clips: Clip[] = [];
  const overlays: Overlay[] = [];
  let t = 0;
  for (let act = 0; act < acts; act++) {
    const bucket = segments.slice(act * bucketSize, (act + 1) * bucketSize);
    if (bucket.length === 0) continue;
    const picked = [...bucket].sort((a, b) => score(b) - score(a))
      .slice(0, Math.min(3, bucket.length))
      .sort((a, b) => segments.indexOf(a) - segments.indexOf(b));
    overlays.push({ text: copy.chapters?.[act] ?? `第${act + 1}幕`, style: "chapter", tStart: t + 0.1, tEnd: t + 2.1 });
    for (const s of picked) {
      const c = clipMiddle(s, 4);
      clips.push(c);
      t += c.end - c.start;
    }
  }
  return { templateId: "story", title: copy.title, ...CANVAS, clips, overlays };
}
```

`src/lib/templates/index.ts`：

```ts
import type { EditPlan, Segment, TemplateId, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import { buildHighlight } from "./highlight";
import { buildSuspense } from "./suspense";
import { buildStory } from "./story";

export interface TemplateDef {
  id: TemplateId; name: string; description: string;
  build: (segments: Segment[], meta: VideoMeta, copy: CopyPack) => EditPlan;
}

export const TEMPLATES: TemplateDef[] = [
  { id: "highlight", name: "高光快剪", description: "音频能量+画面运动评分选段，节奏递增，结尾最炸，开场大字标题", build: buildHighlight },
  { id: "suspense", name: "悬念引流", description: "最高能片段冷开场做钩子，时间序铺垫，高潮前戛然而止", build: buildSuspense },
  { id: "story", name: "剧情叙事", description: "起承合三幕均匀采样，章节字幕条，保留叙事完整性", build: buildStory },
];

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
```

- [ ] **Step 6: 转绿 + Commit**

```bash
npx vitest run   # 全部 PASS
npx tsc --noEmit
git add -A && git commit -m "feat: 文案库与三模板策略（高光/悬念/叙事，TDD）"
```

---

### Task 11: API 路由 + 接口 smoke（~60min）

**Files:** Create: `src/app/api/upload/route.ts`, `src/app/api/projects/[id]/route.ts`, `src/app/api/projects/[id]/generate/route.ts`, `src/app/api/projects/[id]/media/[...file]/route.ts`, `src/app/api/jobs/[id]/retry/route.ts`, `scripts/smoke-api.mjs`

> Next.js 15 注意：动态路由的 `params` 是 Promise，必须 `await`。

- [ ] **Step 1: `src/app/api/upload/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import { nanoid } from "nanoid";
import { ensureProjectDirs, projectFile, saveProject } from "@/lib/paths";
import { enqueueJob } from "@/lib/queue";
import { analyzeProject } from "@/lib/analyze";
import { aiAvailable } from "@/lib/ai/claude";

export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "缺少文件" }, { status: 400 });
  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const id = nanoid(8);
  ensureProjectDirs(id);
  const sourceFile = `source.${ext}`;
  fs.writeFileSync(projectFile(id, sourceFile), Buffer.from(await file.arrayBuffer()));
  saveProject({ id, sourceFile, createdAt: Date.now(), results: [], aiEnabled: aiAvailable() });
  enqueueJob({ projectId: id, kind: "analyze" }, (update) => analyzeProject(id, update));
  return NextResponse.json({ projectId: id });
}
```

- [ ] **Step 2: `src/app/api/projects/[id]/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { loadProject } from "@/lib/paths";
import { listJobs } from "@/lib/queue";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = loadProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ...project, jobs: listJobs(id) });
}
```

- [ ] **Step 3: `src/app/api/projects/[id]/generate/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { loadProject, saveProject } from "@/lib/paths";
import { enqueueJob } from "@/lib/queue";
import { getTemplate } from "@/lib/templates";
import { getCopy } from "@/lib/copy";
import { renderPlan } from "@/lib/render/render";
import type { TemplateId } from "@/lib/types";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = loadProject(id);
  if (!project?.segments?.length || !project.meta)
    return NextResponse.json({ error: "项目未完成分析" }, { status: 400 });
  const body = (await req.json()) as { templates: TemplateId[]; order?: string[] };
  if (!body.templates?.length) return NextResponse.json({ error: "未选择模板" }, { status: 400 });

  const jobs: string[] = [];
  for (const tid of body.templates) {
    const tpl = getTemplate(tid);
    if (!tpl) continue;
    jobs.push(enqueueJob({ projectId: id, kind: "render", templateId: tid }, async (update) => {
      const fresh = loadProject(id)!;
      let segs = fresh.segments!;
      if (body.order?.length) {  // 用户手动排序生效
        const pos = new Map(body.order.map((sid, i) => [sid, i]));
        segs = segs.filter((s) => pos.has(s.id))
          .sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
      }
      const copy = await getCopy(tid, segs, fresh.meta!);
      const plan = tpl.build(segs, fresh.meta!, copy);
      const result = await renderPlan(id, fresh.sourceFile, fresh.meta!.hasAudio, plan, update);
      const current = loadProject(id)!;
      current.results.push(result);
      saveProject(current);
    }));
  }
  return NextResponse.json({ jobs });
}
```

- [ ] **Step 4: `src/app/api/projects/[id]/media/[...file]/route.ts`（Range 支持，视频拖动进度条必需）**

```ts
import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { projectFile } from "@/lib/paths";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
  ".mkv": "video/x-matroska", ".jpg": "image/jpeg",
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; file: string[] }> }) {
  const { id, file } = await params;
  let abs: string;
  try { abs = projectFile(id, file.join("/")); } catch { return new Response("bad path", { status: 400 }); }
  if (!fs.existsSync(abs)) return new Response("not found", { status: 404 });

  const size = fs.statSync(abs).size;
  const type = MIME[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0;
    const end = range[2] ? Math.min(parseInt(range[2], 10), size - 1) : size - 1;
    return new Response(Readable.toWeb(fs.createReadStream(abs, { start, end })) as ReadableStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1), "Content-Type": type,
      },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(abs)) as ReadableStream, {
    headers: { "Content-Length": String(size), "Content-Type": type, "Accept-Ranges": "bytes" },
  });
}
```

- [ ] **Step 5: `src/app/api/jobs/[id]/retry/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { retryJob } from "@/lib/queue";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return retryJob(id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "无法重试" }, { status: 400 });
}
```

- [ ] **Step 6: 写 `scripts/smoke-api.mjs`（全链路接口冒烟，需 dev server 已启动）**

```js
const BASE = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fs = await import("node:fs");
const fd = new FormData();
fd.append("file", new Blob([fs.readFileSync("data/samples/sample.mp4")], { type: "video/mp4" }), "sample.mp4");
const { projectId } = await (await fetch(`${BASE}/api/upload`, { method: "POST", body: fd })).json();
console.log("项目:", projectId);

let project;
for (;;) {
  project = await (await fetch(`${BASE}/api/projects/${projectId}`)).json();
  const analyze = project.jobs.find((j) => j.kind === "analyze");
  if (analyze?.status === "failed") throw new Error("分析失败: " + analyze.error);
  if (project.segments?.length) break;
  await sleep(1000);
}
console.log("片段数:", project.segments.length);

await fetch(`${BASE}/api/projects/${projectId}/generate`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ templates: ["highlight", "suspense", "story"] }),
});
for (;;) {
  project = await (await fetch(`${BASE}/api/projects/${projectId}`)).json();
  const renders = project.jobs.filter((j) => j.kind === "render");
  const failed = renders.find((j) => j.status === "failed");
  if (failed) throw new Error("渲染失败: " + failed.error);
  process.stdout.write(`\r渲染 done=${renders.filter((j) => j.status === "done").length}/3`);
  if (renders.length === 3 && renders.every((j) => j.status === "done")) break;
  await sleep(1000);
}
console.log("\n结果:", project.results.map((r) => `${r.templateId} ${r.duration.toFixed(1)}s ${r.title}`));

const head = await fetch(`${BASE}/api/projects/${projectId}/media/${project.results[0].file}`, {
  headers: { Range: "bytes=0-1023" },
});
if (head.status !== 206) throw new Error("Range 不支持");
console.log("媒体 Range OK");
```

- [ ] **Step 7: 运行 smoke**

```bash
npm run dev &
sleep 8
node scripts/smoke-api.mjs
kill %1
```
Expected: 片段数 4-6 → 渲染 3/3 → 三条结果（模板、时长、标题各异）→ `媒体 Range OK`。

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: 上传/项目/生成/媒体/重试 API 全链路"
```

---

### Task 12: UI 单页四步流（~120min）

**Files:** Create: `src/components/use-project.ts`, `src/components/uploader.tsx`, `src/components/segment-grid.tsx`, `src/components/template-picker.tsx`, `src/components/results.tsx`; Modify: `src/app/page.tsx`, `src/app/layout.tsx`

- [ ] **Step 1: `src/components/use-project.ts`（轮询 hook）**

```ts
"use client";
import { useEffect, useState } from "react";
import type { Job, ProjectState } from "@/lib/types";

export type ProjectView = ProjectState & { jobs: Job[] };

export function useProject(projectId: string | null) {
  const [data, setData] = useState<ProjectView | null>(null);
  useEffect(() => {
    if (!projectId) { setData(null); return; }
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/projects/${projectId}`);
        if (r.ok && !stop) setData(await r.json());
      } catch { /* dev 重启间隙忽略 */ }
      if (!stop) setTimeout(tick, 1000);
    };
    tick();
    return () => { stop = true; };
  }, [projectId]);
  return data;
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
```

- [ ] **Step 2: `src/components/uploader.tsx`**

```tsx
"use client";
import { useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

export function Uploader({ onUploaded }: { onUploaded: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "上传失败");
      onUploaded(j.projectId);
    } catch (e) { toast.error(String(e instanceof Error ? e.message : e)); }
    setBusy(false);
  }

  return (
    <Card
      className="flex h-44 cursor-pointer items-center justify-center border-2 border-dashed text-muted-foreground hover:border-primary hover:text-primary"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
    >
      <input ref={inputRef} type="file" accept="video/*" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
      <p className="text-sm">{busy ? "上传中…" : "点击或拖拽上传视频（MP4/MOV/WebM）"}</p>
    </Card>
  );
}
```

- [ ] **Step 3: `src/components/segment-grid.tsx`（缩略图/起止/时长 + 拖拽排序）**

```tsx
"use client";
import { DndContext, closestCenter } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Segment } from "@/lib/types";
import { fmtTime } from "./use-project";

function SegmentCard({ seg, projectId }: { seg: Segment; projectId: string }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: seg.id });
  return (
    <Card ref={setNodeRef} {...attributes} {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="cursor-grab gap-2 overflow-hidden p-0 active:cursor-grabbing">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/projects/${projectId}/media/${seg.thumbnail}`} alt={seg.id}
        className="aspect-video w-full object-cover" draggable={false} />
      <div className="flex flex-wrap items-center gap-1 p-2 pt-0 text-xs">
        <Badge variant="outline">{fmtTime(seg.start)} → {fmtTime(seg.end)}</Badge>
        <Badge variant="secondary">{seg.duration.toFixed(1)}s</Badge>
        <Badge variant="secondary">能量 {(seg.energy * 100).toFixed(0)}</Badge>
        <Badge variant="secondary">运动 {(seg.motion * 100).toFixed(0)}</Badge>
      </div>
    </Card>
  );
}

export function SegmentGrid({ projectId, segments, order, onOrder }: {
  projectId: string; segments: Segment[]; order: string[]; onOrder: (o: string[]) => void;
}) {
  const ordered = order.map((id) => segments.find((s) => s.id === id)).filter(Boolean) as Segment[];
  return (
    <DndContext collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          onOrder(arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id))));
      }}>
      <SortableContext items={order} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {ordered.map((s) => <SegmentCard key={s.id} seg={s} projectId={projectId} />)}
        </div>
      </SortableContext>
    </DndContext>
  );
}
```

- [ ] **Step 4: `src/components/template-picker.tsx`**

```tsx
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TEMPLATES } from "@/lib/templates";
import type { TemplateId } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TemplatePicker({ onGenerate, busy }: {
  onGenerate: (templates: TemplateId[]) => void; busy: boolean;
}) {
  const [selected, setSelected] = useState<TemplateId[]>(TEMPLATES.map((t) => t.id));
  const toggle = (id: TemplateId) =>
    setSelected((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {TEMPLATES.map((t) => (
          <Card key={t.id} onClick={() => toggle(t.id)}
            className={cn("cursor-pointer transition-colors",
              selected.includes(t.id) ? "border-primary" : "opacity-60")}>
            <CardHeader>
              <CardTitle className="text-base">{t.name}</CardTitle>
              <CardDescription className="text-xs leading-relaxed">{t.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Button disabled={busy || selected.length === 0} onClick={() => onGenerate(selected)}>
        {busy ? "生成中…" : `生成 ${selected.length} 条短视频`}
      </Button>
    </div>
  );
}
```

- [ ] **Step 5: `src/components/results.tsx`（预览/时长/下载/失败重试）**

```tsx
"use client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { TEMPLATES } from "@/lib/templates";
import type { Job, RenderResult } from "@/lib/types";

const tplName = (id?: string) => TEMPLATES.find((t) => t.id === id)?.name ?? id;

export function Results({ projectId, results, jobs }: {
  projectId: string; results: RenderResult[]; jobs: Job[];
}) {
  const media = (rel: string) => `/api/projects/${projectId}/media/${rel}`;
  const active = jobs.filter((j) => j.kind === "render" && j.status !== "done");
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {active.map((j) => (
        <Card key={j.id}>
          <CardHeader><CardTitle className="text-sm">{tplName(j.templateId)}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {j.status === "failed" ? (
              <>
                <p className="break-all text-xs text-destructive">{j.error}</p>
                <Button size="sm" variant="outline"
                  onClick={() => fetch(`/api/jobs/${j.id}/retry`, { method: "POST" })}>重试</Button>
              </>
            ) : (
              <>
                <Progress value={j.progress * 100} />
                <p className="text-xs text-muted-foreground">
                  {j.status === "queued" ? "排队中…" : `渲染中 ${(j.progress * 100).toFixed(0)}%`}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
      {[...results].reverse().map((r) => (
        <Card key={r.id} className="overflow-hidden">
          <CardHeader>
            <CardTitle className="text-sm">{r.title}</CardTitle>
            <div className="flex gap-1">
              <Badge>{tplName(r.templateId)}</Badge>
              <Badge variant="secondary">{r.duration.toFixed(1)}s</Badge>
              <Badge variant="secondary">9:16</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <video controls playsInline poster={media(r.cover)} src={media(r.file)}
              className="mx-auto aspect-[9/16] max-h-96 rounded-md bg-black" />
          </CardContent>
          <CardFooter>
            <Button asChild size="sm">
              <a href={media(r.file)} download={`${r.title}.mp4`}>下载 MP4</a>
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
```

- [ ] **Step 6: `src/app/page.tsx`（四步流编排）**

```tsx
"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Uploader } from "@/components/uploader";
import { SegmentGrid } from "@/components/segment-grid";
import { TemplatePicker } from "@/components/template-picker";
import { Results } from "@/components/results";
import { useProject } from "@/components/use-project";
import type { TemplateId } from "@/lib/types";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function Home() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const project = useProject(projectId);

  const analyzeJob = project?.jobs.find((j) => j.kind === "analyze");
  const renderJobs = project?.jobs.filter((j) => j.kind === "render") ?? [];
  const segments = project?.segments ?? [];

  useEffect(() => { // 分析完成后初始化排序
    if (segments.length && order.length === 0) setOrder(segments.map((s) => s.id));
  }, [segments, order.length]);
  useEffect(() => {
    if (analyzeJob?.status === "failed") toast.error(`分析失败：${analyzeJob.error}`);
  }, [analyzeJob?.status]);

  async function generate(templates: TemplateId[]) {
    const r = await fetch(`/api/projects/${projectId}/generate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templates, order }),
    });
    if (!r.ok) toast.error((await r.json()).error ?? "生成失败");
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-6">
      <header>
        <h1 className="text-2xl font-bold">AI 视频智能混剪</h1>
        <p className="text-sm text-muted-foreground">
          上传一段视频，自动切分素材，按剪辑模板生成多条 9:16 短视频
          {project?.aiEnabled && " · AI 增强已启用"}
        </p>
      </header>

      <Step n={1} title="上传视频">
        {projectId && project ? (
          <video controls playsInline className="max-h-72 rounded-md bg-black"
            src={`/api/projects/${projectId}/media/${project.sourceFile}`} />
        ) : (
          <Uploader onUploaded={(id) => { setProjectId(id); setOrder([]); }} />
        )}
      </Step>

      {projectId && (
        <>
          <Separator />
          <Step n={2} title={`自动切分${segments.length ? `（${segments.length} 个片段，可拖拽调整顺序）` : ""}`}>
            {segments.length ? (
              <SegmentGrid projectId={projectId} segments={segments} order={order} onOrder={setOrder} />
            ) : (
              <div className="space-y-2">
                <Progress value={(analyzeJob?.progress ?? 0) * 100} />
                <p className="text-xs text-muted-foreground">正在分析视频（场景检测 / 评分 / 缩略图）…</p>
              </div>
            )}
          </Step>
        </>
      )}

      {segments.length > 0 && (
        <>
          <Separator />
          <Step n={3} title="选择剪辑模板">
            <TemplatePicker busy={renderJobs.some((j) => j.status === "processing" || j.status === "queued")}
              onGenerate={generate} />
          </Step>
        </>
      )}

      {(renderJobs.length > 0 || (project?.results.length ?? 0) > 0) && (
        <>
          <Separator />
          <Step n={4} title="生成结果">
            <Results projectId={projectId!} results={project?.results ?? []} jobs={renderJobs} />
          </Step>
        </>
      )}
    </main>
  );
}
```

- [ ] **Step 7: 手动端到端验证（必做清单）**

```bash
npm run dev
```
浏览器 `localhost:3000` 逐项核对：
1. 拖拽上传 `data/samples/sample.mp4` → 源视频可播放；
2. 切分进度条走完 → 片段网格出现（缩略图/起止/时长/评分齐全）；
3. 拖动一个片段换位 → 顺序变化；
4. 三模板全选 → 生成 → 三张进度卡片依次完成；
5. 每条结果：标题、模板名、9:16 播放器可播可拖动进度条、时长、下载按钮可下载；
6. 中文标题在视频内渲染正常（无方块乱码）。

- [ ] **Step 8: Commit**

```bash
npx tsc --noEmit && npx vitest run
git add -A && git commit -m "feat: 单页四步流 UI（上传/片段/模板/结果，dnd 排序）"
```
---

### Task 13: AI 增强层（语义理解 + 文案，优雅降级）（~60min）

**Files:** Modify: `src/lib/ai/claude.ts`（替换 Task 10 的占位实现）, `src/lib/analyze.ts`; Create: `src/lib/ai/claude.test.ts`, `.env.example`

- [ ] **Step 1: 失败测试 `src/lib/ai/claude.test.ts`（只测纯逻辑：JSON 提取）**

```ts
import { describe, it, expect } from "vitest";
import { parseJsonBlock } from "./claude";

describe("parseJsonBlock", () => {
  it("从带说明文字的回复中提取 JSON 对象", () => {
    expect(parseJsonBlock<{ title: string }>('好的，文案如下：\n{"title":"全程高能"}\n希望有帮助'))
      .toEqual({ title: "全程高能" });
  });
  it("提取 JSON 数组", () => {
    expect(parseJsonBlock('[{"id":"seg-01","highlight":0.9}]')).toEqual([{ id: "seg-01", highlight: 0.9 }]);
  });
  it("无 JSON 或不合法时返回 null", () => {
    expect(parseJsonBlock("抱歉我做不到")).toBeNull();
    expect(parseJsonBlock("{broken")).toBeNull();
  });
});
```

- [ ] **Step 2: 确认失败** `npx vitest run src/lib/ai/claude.test.ts` → FAIL（parseJsonBlock 未导出）。

- [ ] **Step 3: 完整实现 `src/lib/ai/claude.ts`（覆盖占位）**

```ts
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { projectFile } from "../paths";
import type { Segment, SegmentSemantics, TemplateId } from "../types";
import type { CopyPack } from "../copy";

const MODEL = "claude-sonnet-4-6";

export function aiAvailable(): boolean { return !!process.env.ANTHROPIC_API_KEY; }

export function parseJsonBlock<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

function textOf(res: Anthropic.Message): string {
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

/** 批量片段语义理解：一次多模态调用。失败/无 key 一律返回 null，主流程不受影响。 */
export async function aiSemantics(projectId: string, segments: Segment[]): Promise<Map<string, SegmentSemantics> | null> {
  if (!aiAvailable()) return null;
  try {
    const client = new Anthropic();
    const subset = segments.slice(0, 20);
    const content: Anthropic.Messages.ContentBlockParam[] = [];
    for (const s of subset) {
      content.push({ type: "text", text: `片段 ${s.id}（${s.start.toFixed(1)}s-${s.end.toFixed(1)}s）：` });
      content.push({
        type: "image",
        source: {
          type: "base64", media_type: "image/jpeg",
          data: fs.readFileSync(projectFile(projectId, s.thumbnail)).toString("base64"),
        },
      });
    }
    content.push({
      type: "text",
      text: '以上是一条视频各片段的缩略图。对每个片段输出 JSON 数组：' +
        '[{"id":"seg-01","description":"一句话内容描述","tags":["人物"或"动作"或"对话"或"空镜"],"highlight":0到1的亮点分}]。只输出 JSON。',
    });
    const res = await client.messages.create({ model: MODEL, max_tokens: 2000, messages: [{ role: "user", content }] });
    const arr = parseJsonBlock<Array<{ id: string } & SegmentSemantics>>(textOf(res));
    if (!arr) return null;
    return new Map(arr.map((x) => [x.id, {
      description: x.description ?? "",
      tags: x.tags ?? [],
      highlight: Math.max(0, Math.min(1, x.highlight ?? 0.5)),
    }]));
  } catch { return null; }
}

/** 模板文案生成。失败/无 key 返回 null，由 getCopy 落回规则库。 */
export async function aiCopy(templateId: TemplateId, segments: Segment[]): Promise<CopyPack | null> {
  if (!aiAvailable()) return null;
  try {
    const client = new Anthropic();
    const desc = segments.map((s) =>
      `${s.id}: ${s.semantics?.description ?? `能量${s.energy.toFixed(2)} 运动${s.motion.toFixed(2)}`}`).join("\n");
    const style: Record<TemplateId, string> = {
      highlight: "高光混剪（标题要有冲击力）",
      suspense: "悬念引流（需要开场 hook 和结尾 outro 引导语）",
      story: "剧情叙事（需要恰好 3 个章节名 chapters）",
    };
    const res = await client.messages.create({
      model: MODEL, max_tokens: 300,
      messages: [{
        role: "user",
        content: `为「${style[templateId]}」风格的竖屏短视频生成中文文案。素材片段：\n${desc}\n` +
          '输出 JSON：{"title":"...","hook":"...","outro":"...","chapters":["...","...","..."]}。只输出 JSON。',
      }],
    });
    return parseJsonBlock<CopyPack>(textOf(res));
  } catch { return null; }
}
```

- [ ] **Step 4: 接入分析管线。`src/lib/analyze.ts` 在 `project.meta = meta;` 之前加：**

```ts
  // 可选 AI 语义层：有 key 时为片段标注内容描述/标签/亮点分
  const semantics = await aiSemantics(projectId, segments);
  if (semantics) {
    for (const s of segments) {
      const m = semantics.get(s.id);
      if (m) s.semantics = m;
    }
  }
```
顶部加 `import { aiSemantics } from "./ai/claude";`。

- [ ] **Step 5: `.env.example`**

```bash
# 可选：配置后启用 AI 语义理解与文案生成（不配置主流程完全可用）
ANTHROPIC_API_KEY=
```

- [ ] **Step 6: 验证两种模式**

```bash
npx vitest run            # parseJsonBlock 3 个用例 PASS，其余不回归
npx tsc --noEmit
# 无 key 模式（必须完整可用）：
npm run smoke:analyze && npm run smoke:render
# 有 key 模式（若用户提供了 key）：
# ANTHROPIC_API_KEY=sk-... npm run dev → 上传后片段应带 semantics，标题为 AI 生成
```

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: 可选 Claude 增强层（片段语义+文案，无 key 优雅降级）"
```

---

### Task 14: README + 最终验证 + 录屏脚本（~60min）

**Files:** Create: `README.md`, `docs/demo-script.md`; Modify: 清理 `src/app` 中脚手架残留（favicon 保留，删除无用样式）

- [ ] **Step 1: 写 `README.md`（结构与要点如下，用 JD 词汇表组织"实现思路"）**

````markdown
# AI 视频智能混剪 Demo

上传一段视频 → 自动切分素材 → 选择剪辑模板 → 生成多条 9:16 竖屏短视频 → 预览/下载。

## 快速开始（零配置）

```bash
npm install   # ffmpeg 二进制随依赖自动安装，无需本机安装 ffmpeg
npm run dev   # http://localhost:3000
```

> 可选：复制 `.env.example` 为 `.env.local` 并填入 `ANTHROPIC_API_KEY`，
> 启用 AI 片段语义理解与文案生成。不配置时主流程完全可用（规则引擎兜底）。

没有测试素材？运行 `npm run sample` 生成一条 5 场景合成视频（data/samples/sample.mp4）。

## 技术栈

Next.js 15 (App Router) + TypeScript · ffmpeg-static · Tailwind + shadcn/ui · dnd-kit · vitest · @anthropic-ai/sdk（可选）

## 实现思路

整体管线：**素材管理 → 分镜切分 → 模板系统 → 视频合成**，由任务队列驱动。

1. **分镜切分（自动切分片段）**：ffmpeg 场景检测全帧打分 → 阈值阶梯选切点（场景少自动降阈值，仍不足退化固定间隔）→ 过短片段合并。每片段产出缩略图、起止时间、时长，以及两个量化指标：音频能量分（ebur128 瞬时响度）与画面运动分（场景分均值）——这是模板选段的依据。
2. **视频模板系统**：模板 = 纯函数 `(片段+评分+语义) → EditPlan（剪辑决策清单）`。三个模板体现三种剪辑逻辑：
   - 高光快剪：评分 Top K，能量递增排列，快节奏硬切；
   - 悬念引流：最高能片段冷开场做钩子，时间序铺垫，高潮前截断；
   - 剧情叙事：三幕分桶采样，章节字幕条，保叙事完整。
3. **脚本生成 / 字幕处理**：标题、钩子、章节文案由规则库生成；配置 API key 后由 Claude 根据片段语义生成。文字以大字标题（drawtext + 内置 Noto Sans SC）烧入画面。
4. **封面生成**：每条结果自动截取封面图。
5. **视频合成**：EditPlan → ffmpeg filter graph（trim/scale/crop 9:16/concat/drawtext）→ H.264 MP4（faststart）。
6. **任务队列**：上传后的分析与每条渲染都是独立 Job（queued/processing/done/failed），串行执行、实时进度、失败可重试。

## 架构决策

- **AI 放在哪一层**：切点检测是封闭问题，确定性算法（快/稳/零成本）是最优解；AI 用在规则做不到的语义理解与创意文案层，且全链路优雅降级——无 key 时主流程完整可跑。刻意不引入 Agent 循环/LangChain：这里只需要一次结构化调用。
- **渲染引擎**：Demo 用 ffmpeg（渲染快、依赖零）。渲染器唯一输入是 EditPlan 数据结构，生产环境可平滑替换为 Remotion（模板即 React 组件，文字动画表现力更强）。
- **存储**：文件系统 + 内存 Job 表，无数据库——Demo 场景的最小复杂度选择。

## 测试

```bash
npm run check          # tsc + vitest（切分规划/解析器/filtergraph/模板策略/文案）
npm run smoke:analyze  # 分析管线端到端（合成样例视频）
npm run smoke:render   # 渲染器端到端
```

## 已知限制

- Job 表在内存中，重启 dev server 后历史任务状态丢失（结果文件仍在 data/ 中）；
- 语音字幕（ASR）未做：任务为"字幕或大字标题"二选一，选择了零依赖的大字标题；扩展点是接入 Whisper 后用 caption 样式逐句烧字幕。
````

- [ ] **Step 2: 写 `docs/demo-script.md`（录屏脚本，30-60 秒）**

```markdown
# Demo 录屏脚本（~60s）

准备：npm run dev 已启动；准备一条 1-3 分钟、场景丰富的真实视频（比如 vlog/游戏/剧集片段）。

1. (0-10s) 打开 localhost:3000，拖拽上传视频，源视频出现并点播放 2 秒。
2. (10-20s) 分析进度条走完，片段网格出现 → 鼠标扫过缩略图/起止时间/能量运动分。
3. (20-25s) 拖拽两个片段交换顺序（展示手动排序）。
4. (25-35s) 三个模板卡片逐个停留 1 秒（让评审读到剪辑逻辑描述）→ 点「生成 3 条短视频」。
5. (35-50s) 三张进度卡片推进 → 第一条完成后立即点开播放（竖屏 + 大字标题入镜）。
6. (50-60s) 三条结果并排：分别播 2 秒，展示不同模板的不同结构 → 点一次「下载 MP4」。

要点：全程不打开 DevTools、不解释技术——画面自己说话。
```

- [ ] **Step 3: 最终全量验证**

```bash
npm run check                 # tsc + 全部单测 PASS
rm -rf data/projects          # 清空后从零再来一遍
npm run sample
npm run dev &
sleep 8 && node scripts/smoke-api.mjs && kill %1
```
然后浏览器完整走一遍 Task 12 Step 7 清单（用真实视频，不止合成样例）。

- [ ] **Step 4: 最终 Commit**

```bash
git add -A && git commit -m "docs: README（启动/技术栈/实现思路/架构决策）与录屏脚本"
```

- [ ] **Step 5: 推送 GitHub（用户操作）**

```bash
# 用户在 GitHub 建仓后：
git remote add origin git@github.com:<user>/<repo>.git
git push -u origin main
```

---

## 计划自查记录

- **Spec 覆盖**：核心要求 1-6（上传预览/自动切分/≥2 模板/2-3 条真实视频/预览/下载）→ Task 1-12；片段展示四要素 → Task 6+12；加分项 9:16+缩略图+大字标题+手动排序+MP4+简洁 UI → Task 8/9/10/12；AI 分层 → Task 13；交付物 README/录屏 → Task 14。设计文档第 7 节"明确不做"清单在本计划中无对应任务（正确）。
- **类型一致性**：模板签名 `(segments, meta, copy) => EditPlan` 在 Task 10 定义、Task 11 generate 路由调用一致；`renderPlan(projectId, sourceFile, hasAudio, plan, onProgress)` 在 Task 9 定义、Task 9 smoke 与 Task 11 调用一致；`Job.kind` 取值与 queue/route/UI 一致。
- **依赖顺序**：Task 10 的 copy.ts 依赖 ai/claude.ts → 以占位实现解耦，Task 13 替换为真实实现，签名不变。
