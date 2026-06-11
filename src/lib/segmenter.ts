export interface Span {
  start: number;
  end: number;
}

export interface SpanOpts {
  minLen: number;
  minCount: number;
  maxCount: number;
}

export const DEFAULT_SPAN_OPTS: SpanOpts = { minLen: 1.5, minCount: 4, maxCount: 24 };

/**
 * 等长兜底片段规划：模型分片不可用时，把视频切成 N 等份。
 * 也支持传入切点（保留通用性），过短片段自动合并、超上限合并最短相邻对。
 */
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

  // 兜底：无切点/切点过少时退化为固定间隔
  if (spans.length < opts.minCount) {
    const n = Math.min(8, Math.max(opts.minCount, Math.round(duration / 6)));
    const step = duration / n;
    spans = Array.from({ length: n }, (_, i) => ({ start: i * step, end: (i + 1) * step }));
  }

  // 超上限：迭代合并最短相邻对
  while (spans.length > opts.maxCount) {
    let idx = 0;
    let minLen = Infinity;
    for (let i = 0; i < spans.length - 1; i++) {
      const len = spans[i + 1].end - spans[i].start;
      if (len < minLen) {
        minLen = len;
        idx = i;
      }
    }
    spans[idx].end = spans[idx + 1].end;
    spans.splice(idx + 1, 1);
  }
  return spans;
}
