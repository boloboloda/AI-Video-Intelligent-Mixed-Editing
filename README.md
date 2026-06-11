# AI 视频智能混剪 Demo

上传一段视频 → AI 理解并自动切分素材 → 选择剪辑模板 → 生成多条 9:16 竖屏短视频 → 预览 / 下载。

## Demo

🎬 **完整录屏：[docs/demo.mp4](docs/demo.mp4)**（1 分 47 秒：上传 → AI 切分 → 三模板生成 → 预览/下载）

<!-- 提示：推送 GitHub 后，可在网页端编辑 README 时把 demo.mp4 拖进编辑器，
     会生成可内嵌播放的 user-attachments 链接，替换上面这行观感更佳。 -->

| 上传 → AI 自动切分（8 个语义片段） | 片段卡片：角色 / 评分 / 标签 / 预览 |
|---|---|
| ![四步流总览](docs/images/demo-overview.jpg) | ![语义分片卡片](docs/images/demo-segments.jpg) |
| **三个模板各生成一条 9:16 成片** | **成片播放：竖屏裁切 + 烧入文案** |
| ![三条结果](docs/images/demo-results.jpg) | ![成片播放](docs/images/demo-playback.jpg) |

## 启动方式

零配置启动（ffmpeg / ffprobe 二进制随 npm 依赖自动安装，无需本机安装任何系统依赖）：

```bash
npm install
npm run dev   # 打开 http://localhost:3000
```

可选——启用 AI 能力（视频理解分片、模板导演、文案生成）：

```bash
cp .env.example .env.local   # 填入 DASHSCOPE_API_KEY
```

不配置 key 时主流程完整可用：等长分片 + 代码模板 + 规则文案兜底。

没有测试素材？`npm run sample` 会生成一条 5 场景合成视频（`data/samples/sample.mp4`）。

## 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Next.js 16 (App Router) + React 19 + TypeScript |
| 视频处理 | ffmpeg-static / ffprobe-static（零系统依赖） |
| AI | Qwen3.7-Plus（DashScope OpenAI 兼容模式，`openai` SDK），可选 |
| UI | Tailwind CSS 4 + shadcn/ui 深色主题 + dnd-kit 拖拽排序 |
| 测试 | vitest（40+ 纯逻辑用例）+ smoke 脚本（真实视频链路） |

## 实现思路

整体管线：**素材管理 → 分镜切分 → 模板系统 → 视频合成**，由内存 Job 队列串行驱动，前端轮询进度。

### 1. AI 视频理解分片

Qwen3.7-Plus 直接理解视频内容，按叙事节拍输出结构化分片建议。两个工程要点：

- **代理视频**：分析前先压一条 480p / 10fps / 静音代理（体积缩两个量级），规避整片 base64 直传超请求上限，时间轴不变；
- **理解 skill**：提示词把模型职责限定为"理解 + 分片建议"——9 维边界判定、长镜头按语义阶段划分（不强切连续运镜）、反幻觉约束，输出每片段的起止秒、描述、角色（hook/climax/filler…）、亮点分 / 钩子分 / 节奏风险、标签。

模型输出经本地 schema 清洗：时间钳制、重叠消除、过短丢弃、非法角色降级。每个片段生成缩略图，支持卡片内预览播放与拖拽排序。

### 2. 模板系统：导演 skill + 硬约束 + 代码兜底

每个模板由三部分组成，对应"模型提案、本地裁决"的三明治结构：

```
导演 skill（自然语言定义剪辑逻辑：结构 / 节奏 / 速度坡道 / 循环感）
        ↓ 一次文本调用（语义已在分片时提取，无需重传视频）
EditPlan 草稿（JSON：clip 顺序 + 裁剪点 + 速度 + 文字）
        ↓
normalize-plan 校验钳制（片段引用合法性 / 裁剪边界 / 速度 0.5-1.5 / 总时长 / 复用次数）
        ↓ 任一环节失败或无 key
代码模板兜底（纯函数策略，确定性）
```

三个模板对应三种经爆款手法拆解验证的剪辑逻辑（素材为无声表演类时，节奏全靠剪切频率与速度变化制造）：

- **高光快剪**：王炸开场（前 2 秒最强画面）→ 1.5-2.5s 高分片段快切串烧 → 慢放收尾制造余韵；
- **悬念引流（wait-for-it）**：高潮 1.5s 冷开场只给一眼 + 钩子文案 → 时间序铺垫 → 结尾完整高潮慢放兑现承诺；
- **剧情叙事**：时间序电影感弧线——剪影氛围建立 → 推进 → hero moment 长保留 → 拉远收束首尾呼应。

结果卡片标注「AI 导演」来源，与代码模板产物可对比。

### 3. 脚本生成 / 字幕处理 / 封面生成

标题、钩子、章节文案由 Qwen 按片段语义生成（无 key 落回规则文案库），以大字标题烧入画面（drawtext + 内置 Noto Sans SC，textfile 方式规避转义）。每条结果自动截取封面图。

### 4. 视频合成

EditPlan → ffmpeg filter graph：每 clip 独立 `-ss/-t` 输入精确定位（乱序拼接无时间戳间隙）→ scale + center-crop 1080×1920 → 速度变换（setpts / atempo，音视频长度对齐防冻结帧）→ concat → drawtext → H.264 MP4（faststart）。渲染进度实时解析回传。

### 5. 任务队列

分析与每条渲染都是独立 Job（`queued → processing → done / failed`），串行执行防 ffmpeg 打满 CPU，状态挂 `globalThis` 防 dev 热重载丢失，失败可一键重试。

## 架构决策

- **AI 放在哪一层**：模型负责理解与创意提案（分片建议、剪辑草稿、文案），所有最终裁决在本地代码（schema 清洗、约束钳制、确定性兜底）——AI 增强体验，但**用户永远能拿到视频**。刻意不引入 Agent 循环 / LangChain：全链路只需两次结构化调用，框架解决的是多步工具循环的状态管理，本场景不存在。
- **EditPlan 是核心边界**：模板层只做剪辑决策，渲染层只消费 EditPlan，互不感知实现。渲染器可平滑替换为 Remotion（模板即 React 组件）而不动管线其他部分。
- **存储**：文件系统 + 内存 Job 表，无数据库——Demo 场景的最小复杂度选择。
- **Skill 工程**：只让模型输出管线会消费的字段。完整版理解 skill 设计（含 edit_plan、多维评分、按目标策略）归档在 [docs/video-understanding-skill-full.md](docs/video-understanding-skill-full.md)，作为生产演进方向。

## 测试与验证

```bash
npm run check          # tsc + vitest：分片清洗 / 模板策略 / 导演草稿钳制 / filtergraph / 队列 / 文案
npm run smoke:analyze  # 分析管线端到端（合成样例 → 片段表）
npm run smoke:render   # 渲染器端到端（→ 真实 9:16 MP4，中文标题烧入）
node scripts/smoke-api.mjs  # API 全链路（需 dev server）：上传 → 分析 → 三模板渲染 → Range 校验
```

## 目录速览

```
src/lib/analyze.ts                      分析管线编排（probe → 代理 → Qwen 分片 / 兜底 → 缩略图）
src/lib/ai/qwen.ts                      Qwen 层：视频理解分片 / 导演草稿 / 文案（全部优雅降级）
src/lib/ai/video-segmentation-skill.ts  视频理解 skill
src/lib/templates/director-skills.ts    三个模板的剪辑逻辑提示词
src/lib/templates/normalize-plan.ts     导演草稿校验钳制（失败即兜底）
src/lib/templates/{highlight,suspense,story}.ts  代码兜底策略
src/lib/render/                         EditPlan → ffmpeg filtergraph → MP4 + 封面
src/lib/queue.ts                        内存 Job 串行队列（进度 / 失败重试）
src/app/api/                            上传 / 项目状态 / 生成 / 媒体流(Range) / 重试
src/app/page.tsx                        单页四步流 UI
```

## 已知限制

- Job 表在内存中，重启 dev server 后任务状态丢失（`data/` 中的结果文件保留）；
- 输出视频无 BGM（源素材无声时输出静音轨），扩展点是内置免版税音轨混入；
- 语音字幕（ASR）未做：任务要求"字幕或大字标题"二选一，选择了零依赖的大字标题方案。
