import type { Segment, TemplateId, VideoMeta } from "./types";
import { aiCopy } from "./ai/qwen";

export interface CopyPack {
  title: string;
  hook?: string;
  outro?: string;
  chapters?: string[];
}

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
    case "highlight":
      return { title: pick(TITLES.highlight) };
    case "suspense":
      return { title: pick(TITLES.suspense), hook: pick(HOOKS), outro: pick(OUTROS) };
    case "story":
      return { title: pick(TITLES.story), chapters: CHAPTERS };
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
