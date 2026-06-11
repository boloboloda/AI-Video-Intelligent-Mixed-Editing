import type { EditPlan, OverlayStyle } from "../types";

export interface RenderCtx {
  input: string;
  output: string;
  fontFile: string;
  hasAudio: boolean;
  overlayTextFiles: string[]; // 与 plan.overlays 一一对应（drawtext 用 textfile 规避转义）
}

const STYLE: Record<OverlayStyle, string> = {
  hero: "fontsize=92:fontcolor=white:borderw=6:bordercolor=black@0.65:x=(w-text_w)/2:y=h*0.16",
  caption: "fontsize=60:fontcolor=white:borderw=5:bordercolor=black@0.65:x=(w-text_w)/2:y=h*0.74",
  chapter: "fontsize=52:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=22:x=(w-text_w)/2:y=h*0.09",
};

/**
 * 每个 clip 用独立的 -ss/-t 输入做精确定位：时间戳天然归零，
 * 乱序拼接不会产生时间戳间隙（trim 分支方案会被 fps 填充成重复帧）。
 */
export function buildRenderArgs(plan: EditPlan, ctx: RenderCtx): string[] {
  const n = plan.clips.length;
  const outLen = (c: { start: number; end: number; speed?: number }) => (c.end - c.start) / (c.speed ?? 1);
  const maxClip = Math.max(...plan.clips.map(outLen));

  const inputs: string[] = [];
  plan.clips.forEach((c) => {
    inputs.push("-ss", c.start.toFixed(3), "-t", (c.end - c.start).toFixed(3), "-i", ctx.input);
  });
  const silentIdx = n; // 无音频源时追加的静音输入序号
  if (!ctx.hasAudio) {
    inputs.push("-f", "lavfi", "-t", (maxClip + 1).toFixed(3), "-i", "anullsrc=r=44100:cl=stereo");
  }

  const parts: string[] = [];
  plan.clips.forEach((c, i) => {
    const speed = c.speed ?? 1;
    const len = outLen(c).toFixed(3);
    const setpts = speed === 1 ? "setpts=PTS-STARTPTS" : `setpts=(PTS-STARTPTS)/${speed.toFixed(3)}`;
    parts.push(
      `[${i}:v]scale=${plan.width}:${plan.height}:force_original_aspect_ratio=increase,` +
        `crop=${plan.width}:${plan.height},${setpts},fps=${plan.fps},trim=0:${len},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`,
    );
    if (ctx.hasAudio) {
      const atempo = speed === 1 ? "" : `atempo=${speed.toFixed(3)},`;
      parts.push(`[${i}:a]${atempo}aresample=44100,atrim=0:${len},asetpts=PTS-STARTPTS[a${i}]`);
    } else {
      parts.push(`[${silentIdx}:a]atrim=0:${len},asetpts=PTS-STARTPTS[a${i}]`);
    }
  });

  parts.push(plan.clips.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${n}:v=1:a=1[vc][ac]`);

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

  return [
    "-y",
    ...inputs,
    "-filter_complex", parts.join(";"),
    "-map", "[vout]",
    "-map", "[ac]",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-c:a", "aac",
    "-b:a", "128k",
    "-movflags", "+faststart",
    "-progress", "pipe:1",
    "-nostats",
    ctx.output,
  ];
}
