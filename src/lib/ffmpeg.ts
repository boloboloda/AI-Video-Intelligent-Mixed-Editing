import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { parseProgressLine } from "./parsers";

const FFMPEG = ffmpegPath as unknown as string;
const FFPROBE = (ffprobeStatic as { path: string }).path;

export interface RunResult {
  stdout: string;
  stderr: string;
}

function run(bin: string, args: string[], onStdoutLine?: (l: string) => void): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args);
    let stdout = "";
    let stderr = "";
    let buf = "";
    p.stdout.on("data", (d) => {
      stdout += d;
      if (onStdoutLine) {
        buf += d;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        lines.forEach(onStdoutLine);
      }
    });
    p.stderr.on("data", (d) => {
      stderr += d;
    });
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0
        ? resolve({ stdout, stderr })
        : reject(new Error(`${bin} exit ${code}: ${stderr.slice(-800)}`)),
    );
  });
}

export function runFfmpeg(args: string[], onProgressSec?: (s: number) => void) {
  return run(
    FFMPEG,
    args,
    onProgressSec
      ? (l) => {
          const s = parseProgressLine(l);
          if (s !== null) onProgressSec(s);
        }
      : undefined,
  );
}

export function runFfprobe(args: string[]) {
  return run(FFPROBE, args);
}
