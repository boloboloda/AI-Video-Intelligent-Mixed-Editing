# AI 视频智能混剪 Demo — 设计文档

日期：2026-06-11
状态：待评审
背景：Spira AI（AI 网红营销平台，前 CapCut/TikTok/Creatify 团队）应聘 Demo 任务，建议 1 天完成。

## 1. 目标与评分逻辑

**任务**：上传视频 → 自动切分片段 → 应用模板 → 生成 2-3 条真实短视频 → 预览/下载。

**评分逻辑分析**（基于公司背景 + 招聘 JD）：

- 该任务是 Spira 产品核心管线（素材 → 模板化生产 → 多条短视频）的缩影，JD 原文「参与设计和实现可复用的视频模板系统」即本 Demo 的原型。
- 「模板」= **剪辑模板**（选段/排序/节奏/文字包装的策略），不是生成式模板（Kling 特效、ComfyUI 工作流）。文档红线：「体现不同剪辑逻辑，而不是同一个视频换标题」。
- 加分项全部指向 TikTok 风格短视频（9:16、大字标题、MP4），评审者懂剪辑，按"必做"对待。
- 一天时限考察工程取舍：主流程必须稳，评审克隆后必须能直接跑。

## 2. 技术选型

| 决策 | 选择 | 理由 |
|---|---|---|
| 语言/框架 | Next.js 15 (App Router) + TypeScript 单仓库 | 用户最熟 TS；JD 点名 React/Next.js；单仓库启动最简单 |
| 运行时 | Node 20 LTS + npm（不用 Bun） | 评审机必有 Node/npm，零安装摩擦；性能瓶颈在 ffmpeg 子进程，Bun 无收益还引入 Next.js 兼容风险；JD 点名 Node.js |
| 视频处理 | ffmpeg（`ffmpeg-static` + `ffprobe-static` npm 包内置二进制） | 评审 `npm install && npm run dev` 即跑，零系统依赖 |
| 渲染引擎 | ffmpeg filter graph；README 注明渲染器接口可替换为 Remotion | 渲染快（20-60s/条）、一天内风险最低；Remotion 作为生产演进方向展示认知 |
| AI | 规则为主 + 可选 Claude 增强（`@anthropic-ai/sdk` 直调，无 Agent 框架） | 无 key 主流程完整可跑；有 key 展示 AI 集成能力 |
| 存储 | 文件系统 + 内存 Job 表，无数据库 | Demo 场景够用，启动零配置 |
| UI | Tailwind CSS + shadcn/ui（深色主题），单页四步流 | 「非技术用户也能看懂」加分项；组件以源码入仓对评审友好；深色 UI 符合视频工具惯例（剪映/CapCut） |
| 中文字体 | 仓库内置 Noto Sans SC（开源） | drawtext 渲染中文标题，避免系统字体路径坑 |

## 3. 架构

```
浏览器 (React 单页四步流)
   │  上传 / 轮询 Job 进度 / 播放(Range) / 下载
   ▼
Next.js Route Handlers
   │
   ├─ 分析管线（确定性）: ffprobe 元数据 → 场景检测 → 缩略图 → 能量/运动评分
   ├─ AI 增强层（可选，优雅降级）: 片段语义理解 + 标题/钩子文案
   ├─ 模板引擎: (片段+评分+语义) → 策略函数 → EditPlan
   ├─ 渲染器: EditPlan → ffmpeg filter graph → 9:16 MP4 + 封面图
   └─ Job 系统: queued → processing(进度%) → done / failed(可重试)
```

### 3.1 分析管线（核心要求 #2）

1. `ffprobe` 取时长/分辨率/fps/音频流信息。
2. ffmpeg 场景检测（`select='gt(scene,T)'`）找切点，**自适应兜底**：
   - 切点 < 4 个 → 降阈值重试；
   - 仍不足 → 退化为固定间隔切分（保证长镜头视频也可用）；
   - 片段 < 1.5s 自动与相邻合并；片段 > 15s 可在选段时内部截取。
3. 每片段产出：缩略图（中间帧）、start/end/duration、**音频能量分**（ffmpeg astats RMS）、**画面运动分**（场景检测分值）。
4. 输出 `segments.json`，UI 以网格展示（缩略图/起止/时长），支持拖拽排序与勾选（dnd-kit，P2 降级为勾选）。

### 3.2 AI 增强层（可选，一次结构化调用，非 Agent 循环）

- 有 `ANTHROPIC_API_KEY` 时：
  - **语义理解**：批量把片段缩略图发给 Claude（一次多模态调用），返回结构化 JSON：每段内容描述、标签（人物/动作/对话/空镜）、亮点分；
  - **文案生成**：根据片段元数据生成视频标题、钩子文案。
- 无 key 时：能量/运动分选段 + 内置规则文案库，主流程完整。
- 架构决策（写入 README）：切点检测是封闭问题用确定性算法；AI 用在规则做不到的语义理解与创意层；全链路优雅降级。

### 3.3 模板引擎（核心差异化）

模板 = 纯函数 `(segments, scores, semantics?, userOrder?) => EditPlan`。

**EditPlan**（剪辑决策清单，渲染器的唯一输入）：
```ts
{
  title: string;            // 视频标题（LLM 或规则生成）
  templateId: string;
  targetAspect: '9:16';
  clips: Array<{ segmentId; trimStart; trimEnd; speed? }>;  // 有序
  overlays: Array<{ text; style: 'hero'|'caption'|'chapter'; tStart; tEnd }>;
  music?: { file; gainDb };  // 内置免版税 BGM，P2
}
```

三个模板的策略差异：

| 模板 | 选段 | 排序 | 节奏/包装 | 目标时长 |
|---|---|---|---|---|
| 高光快剪 | 能量+运动 Top 6-8（有语义时优先动作/人物段） | 能量递增，结尾最炸 | 每段 1.5-3s 硬切，开场大字标题 | ~25s |
| 悬念引流 | 最高能片段 + 时间线铺垫段 | 高潮前 2s 冷开场 → 时间序铺垫 → 高潮前截断 | 钩子文案开场，结尾"完整版"引导文案 | ~18s |
| 剧情叙事 | 开头/发展/结尾分桶均匀采样，偏长片段 | 严格时间序（尊重用户手动排序） | 每段 3-5s，章节式字幕条 | ~40s |

P2 彩蛋：**AI 导演模板**——把片段语义发给 Claude 直接产出 EditPlan（仅有 key 时出现，作为第 4 个模板卡片）。

### 3.4 渲染器

- 每 clip：trim → scale + center-crop 到 1080×1920 → fps 归一 → concat。
- drawtext 文字包装（hero 大字标题/caption 钩子/chapter 章节条），内置 Noto Sans SC。
- 输出 H.264 + AAC + faststart MP4；同时产出封面图（首 clip 中间帧）。
- 解析 `-progress` 输出回传 Job 进度。
- 渲染器只依赖 EditPlan，接口上可替换 Remotion 实现（README 注明）。

### 3.5 Job 系统（JD 命中项）

- 内存 Job 表：`id, type(analyze|render), status(queued|processing|done|failed), progress, error, result`。
- 串行队列防 ffmpeg 并发打满 CPU；失败保留错误信息，UI 提供重试按钮。
- 前端 1s 轮询（不引入 SSE/WebSocket，控制复杂度）。

### 3.6 UI（单页四步流）

1. **上传**：拖拽上传 + 源视频预览（`<video>`，媒体路由支持 Range）。
2. **片段**：自动切分进度 → 片段网格（缩略图/起止/时长/评分角标），拖拽排序 + 勾选。
3. **模板**：3-4 张模板卡片（各自剪辑逻辑说明），「生成全部」一键出 3 条。
4. **结果**：每条卡片含标题、模板名、9:16 播放器、总时长、下载按钮、失败重试。

## 4. 加分项覆盖

9:16 竖屏 ✅ ｜ 自动缩略图/封面 ✅ ｜ 大字标题 ✅（语音字幕不做，文档为"或"关系）｜ 手动排序 ✅（dnd-kit，P2 降级勾选）｜ MP4 导出 ✅ ｜ 非技术用户可懂 UI ✅

## 5. 交付物

1. GitHub 仓库（含本设计文档）；
2. README：启动方式（强调零配置）、技术栈、实现思路（按 JD 词汇表映射：素材管理/分镜/模板系统/脚本生成/字幕/封面/合成/任务队列）、架构决策（AI 分层、Remotion 演进）；
3. Demo 录屏脚本（用户自行录制）。

## 6. 时间预算与风险

| 阶段 | 内容 | 预估 |
|---|---|---|
| 上午 | 骨架 + 上传/预览 + 分析管线 | 4h |
| 下午 | EditPlan + 渲染器（先单模板端到端打通）→ 三模板 | 4h |
| 晚上 | Job/UI 打磨 + AI 增强层 + README + 录屏脚本 | 2-3h |

**风险与对策**：
- ffmpeg filter graph 调试耗时 → 先用样例视频打通单模板端到端，再横向复制；
- 视频预览 Range 请求 → 专用媒体路由处理 Range 头；
- drawtext 中文乱码 → 仓库内置字体文件，启动即验证；
- 评审环境差异 → ffmpeg-static 消除系统依赖；upload 大小限制在 Next.js 配置中放宽并在 README 注明。

## 7. 明确不做（YAGNI）

- 数据库/用户系统/部署（本地 Demo）；
- Whisper 语音字幕（成本高，"或"关系已被大字标题满足）；
- Agent 循环/LangChain 等框架（一次结构化调用足够，决策理由写入 README）;
- 转场特效库、BGM 卡点对齐（P2 之后，时间富余再说）。
