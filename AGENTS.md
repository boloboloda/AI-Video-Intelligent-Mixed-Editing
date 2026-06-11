# AGENTS.md

本文件是本仓库的项目级协作指南。全局规则仍然生效；这里补充 AI 视频智能混剪 Demo 的架构、边界和验证方式。

默认回复语言：简体中文，除非用户或任务明确要求其他语言。

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 项目定位

这是一个本地可运行的 AI 视频智能混剪 Demo：

上传视频 -> 自动切分片段 -> 选择剪辑模板 -> 生成多条 9:16 MP4 -> 预览/下载。

项目的核心不是通用 Agent 系统，而是一条稳定的视频处理管线。Qwen3.7-Plus 通过 DashScope OpenAI 兼容模式作为可选模型层，直接理解视频并给出分片建议和中文文案。没有 `DASHSCOPE_API_KEY` 时主流程必须通过等长分片和规则文案完整可用。

## 技术栈

- Next.js 16 App Router + React 19 + TypeScript strict。
- Tailwind CSS 4 + shadcn/ui 深色界面。
- `ffmpeg-static` / `ffprobe-static` 提供零系统依赖的视频处理。
- `vitest` 覆盖纯逻辑模块；真实视频链路用 smoke 脚本验证。
- `openai` SDK 通过 DashScope OpenAI 兼容接口调用 Qwen，不应成为主流程硬依赖。

## 架构地图

- `src/app/page.tsx`：单页四步流 UI（上传、片段、模板、结果）。
- `src/components/use-project.ts`：前端轮询项目状态。
- `src/app/api/upload/route.ts`：上传视频，创建 project，入队分析任务。
- `src/app/api/projects/[id]/route.ts`：读取 project 状态和 job 列表。
- `src/app/api/projects/[id]/generate/route.ts`：按模板创建渲染任务。
- `src/app/api/projects/[id]/media/[...file]/route.ts`：本地媒体文件流式返回，支持 Range。
- `src/app/api/jobs/[id]/retry/route.ts`：失败 job 重试。
- `src/lib/types.ts`：全项目领域类型来源。
- `src/lib/paths.ts`：`data/projects/{id}` 文件布局与 project JSON 读写。
- `src/lib/ffmpeg.ts`：ffmpeg / ffprobe 子进程封装。
- `src/lib/parsers.ts`：ffmpeg 进度输出解析纯函数。
- `src/lib/segmenter.ts`：等长兜底片段规划纯逻辑。
- `src/lib/analyze.ts`：分析管线编排，优先使用 Qwen 直接视频理解分片。
- `src/lib/templates/`：三种剪辑模板（导演 skill + 约束 + 代码兜底），输出 `EditPlan`；`director.ts` 编排模型导演，`normalize-plan.ts` 校验钳制草稿。
- `src/lib/render/`：`EditPlan` 到 ffmpeg 参数、MP4 和封面。
- `src/lib/queue.ts`：内存串行 Job 队列。
- `src/lib/ai/qwen.ts`：可选 Qwen 直接视频理解分片和文案层，失败时必须优雅降级。
- `src/lib/ai/video-segmentation-skill.ts`：视频分片 skill 指令。

## 核心数据流

1. 上传接口把源视频写入 `data/projects/{projectId}/source.*`，保存 `project.json`，创建 analyze job。
2. 分析管线执行 `ffprobe` 元数据读取，然后让 Qwen 直接理解视频生成分片建议；无 key 或失败时使用等长分片兜底，最后生成缩略图并把 `segments` 写回 project。
3. 前端展示片段网格，用户可拖拽调整顺序。
4. 生成接口按所选模板和用户顺序构造 `EditPlan`。
5. 渲染器把 `EditPlan` 编译成 ffmpeg filter graph，输出 1080x1920 H.264 MP4 和封面图。
6. 媒体路由提供源视频、缩略图、结果视频和封面，视频播放依赖 Range 支持。

## 核心抽象

`EditPlan` 是本项目最重要的边界：

- 模板层只负责剪辑决策：选哪些片段、怎么排序、标题和 overlay 放哪里。
- 渲染层只消费 `EditPlan`，不关心模板策略来源。
- 如果要新增模板，优先新增 `src/lib/templates/*.ts` 的纯函数，不要把策略塞进 API 或渲染器。
- 如果将来把 ffmpeg 替换为 Remotion，也应尽量保持 `EditPlan` 作为稳定输入。

## 开发约束

- 改 Next.js 代码前，先读 `node_modules/next/dist/docs/` 中相关文档；不要按旧版 Next.js 经验猜 API。
- 保持零配置启动：`npm install && npm run dev` 应能跑；本机系统 ffmpeg 不应成为依赖。
- 保持无 key 可用：AI 层失败、无 key、返回格式异常时必须降级到等长分片和规则逻辑。
- 不要重新引入 ffmpeg scene/loudness 作为分片依据，除非用户明确要求回到技术探测路线。
- `src/lib` 内部优先使用相对导入，保证 `tsx scripts/*.ts` 可直接运行。
- 不要引入数据库、用户系统、云存储、队列服务、LangChain/Agent 框架，除非用户明确要求。
- 不要把 `data/`、`.env*`、生成视频、缩略图或本地运行产物提交进仓库。
- 修改渲染、filter graph、媒体流、路径安全时要格外保守，这些是最容易出现跨平台或运行时问题的地方。
- 保持改动手术式：只改和任务直接相关的文件，避免顺手重构 UI、样式或相邻模块。

## 验证方式

常规验证：

```bash
npm run check
```

视频处理相关变更还应按影响范围运行：

```bash
npm run sample
npm run smoke:analyze
npm run smoke:render
```

API 全链路变更可在 dev server 启动后运行：

```bash
npm run dev
node scripts/smoke-api.mjs
```

期望结果：

- `npm run check`：TypeScript 和 vitest 全部通过。
- `smoke:analyze`：生成至少 4 个片段并输出分数表。
- `smoke:render`：生成真实 9:16 MP4，中文标题正常烧入。
- `smoke-api.mjs`：上传、分析、三模板渲染和媒体 Range 都成功。

## Git 历史脉络

这个仓库是按“设计文档 -> 实现计划 -> 核心管线 -> API -> UI -> AI 增强 -> README”的顺序构建的。理解新需求时，优先沿这个顺序定位影响面：

1. 领域类型和文件存储。
2. 分析管线。
3. 模板到 `EditPlan`。
4. 渲染器。
5. Job 队列和 API。
6. 前端四步流。
7. 可选 AI 增强。

## 已知取舍

- Job 表在内存里，dev server 重启后任务状态会丢失；`data/` 中的结果文件仍在。
- 文件系统存储适合 Demo，不是生产级多实例方案。
- 当前没有 ASR 字幕，采用 drawtext 大字标题满足展示需求。
- 前端使用 1 秒轮询，没有 SSE 或 WebSocket。
- 渲染串行执行是为了避免本地 ffmpeg 并发打满 CPU。
