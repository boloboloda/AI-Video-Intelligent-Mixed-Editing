import type { EditPlan, Segment, TemplateId, VideoMeta } from "../types";
import type { CopyPack } from "../copy";
import type { TemplateConstraints } from "./normalize-plan";
import { buildHighlight } from "./highlight";
import { buildSuspense } from "./suspense";
import { buildStory } from "./story";
import {
  HIGHLIGHT_DIRECTOR_SKILL,
  SUSPENSE_DIRECTOR_SKILL,
  STORY_DIRECTOR_SKILL,
} from "./director-skills";

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
  /** 代码兜底策略：无 key / 导演失败时使用 */
  build: (segments: Segment[], meta: VideoMeta, copy: CopyPack) => EditPlan;
  /** 模板导演 skill：定义该模板的剪辑逻辑，模型按此产出 EditPlan 草稿 */
  skill?: string;
  /** 导演草稿的硬约束，normalize-plan 据此钳制 */
  constraints?: TemplateConstraints;
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: "highlight",
    name: "高光快剪",
    description: "王炸开场，1.5-2.5s 高分片段快切串烧，慢放收尾制造余韵",
    build: buildHighlight,
    skill: HIGHLIGHT_DIRECTOR_SKILL,
    constraints: {
      minClips: 5, maxClips: 9,
      minClipLen: 1.2, maxClipLen: 3.5,
      minTotal: 14, maxTotal: 32,
      maxUsesPerSegment: 2,
    },
  },
  {
    id: "suspense",
    name: "悬念引流",
    description: "高潮 1.5s 冷开场做钩子，时间序铺垫，结尾完整高潮慢放兑现",
    build: buildSuspense,
    skill: SUSPENSE_DIRECTOR_SKILL,
    constraints: {
      minClips: 4, maxClips: 7,
      minClipLen: 1.2, maxClipLen: 6,
      minTotal: 12, maxTotal: 30,
      maxUsesPerSegment: 2,
    },
  },
  {
    id: "story",
    name: "剧情叙事",
    description: "时间序电影感弧线：氛围建立→推进→hero moment→收束呼应",
    build: buildStory,
    skill: STORY_DIRECTOR_SKILL,
    constraints: {
      minClips: 5, maxClips: 8,
      minClipLen: 2, maxClipLen: 6,
      minTotal: 20, maxTotal: 42,
      maxUsesPerSegment: 2,
    },
  },
];

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
