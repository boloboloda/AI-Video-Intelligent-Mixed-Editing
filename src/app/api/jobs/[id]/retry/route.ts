import { NextRequest, NextResponse } from "next/server";
import { retryJob } from "@/lib/queue";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return retryJob(id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "无法重试" }, { status: 400 });
}
