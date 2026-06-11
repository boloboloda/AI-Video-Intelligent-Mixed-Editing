/** 解析 `-progress pipe:1` 的 out_time_us 行，返回秒 */
export function parseProgressLine(line: string): number | null {
  const m = line.match(/^out_time_us=(\d+)/);
  return m ? parseInt(m[1], 10) / 1e6 : null;
}
