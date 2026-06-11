import { aiAvailable, aiEditPlan } from "../ai/qwen";
import { normalizeEditPlan } from "./normalize-plan";
import type { TemplateDef } from "./index";
import type { CopyPack } from "../copy";
import type { EditPlan, Segment, VideoMeta } from "../types";

/**
 * 模板导演层：skill 定义剪辑逻辑 → 模型产出草稿 → 本地校验钳制。
 * 任一环节失败返回 null，调用方落回代码模板（无 key 时同样）。
 */
export async function directorPlan(
  tpl: TemplateDef,
  segments: Segment[],
  meta: VideoMeta,
  copy: CopyPack,
): Promise<EditPlan | null> {
  if (!tpl.skill || !tpl.constraints || !aiAvailable()) return null;
  const raw = await aiEditPlan(tpl.skill, segments, meta.duration);
  if (!raw) return null;
  return normalizeEditPlan(raw, segments, tpl.constraints, tpl.id, copy.title);
}
