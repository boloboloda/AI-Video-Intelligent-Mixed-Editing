import { NextRequest, NextResponse } from "next/server";
import { loadProject } from "@/lib/paths";
import { listJobs } from "@/lib/queue";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = loadProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ...project, jobs: listJobs(id) });
}
