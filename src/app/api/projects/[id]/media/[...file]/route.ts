import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { projectFile } from "@/lib/paths";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".jpg": "image/jpeg",
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; file: string[] }> },
) {
  const { id, file } = await params;
  let abs: string;
  try {
    abs = projectFile(id, file.join("/"));
  } catch {
    return new Response("bad path", { status: 400 });
  }
  if (!fs.existsSync(abs)) return new Response("not found", { status: 404 });

  const size = fs.statSync(abs).size;
  const type = MIME[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0;
    const end = range[2] ? Math.min(parseInt(range[2], 10), size - 1) : size - 1;
    return new Response(Readable.toWeb(fs.createReadStream(abs, { start, end })) as ReadableStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Content-Type": type,
      },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(abs)) as ReadableStream, {
    headers: { "Content-Length": String(size), "Content-Type": type, "Accept-Ranges": "bytes" },
  });
}
