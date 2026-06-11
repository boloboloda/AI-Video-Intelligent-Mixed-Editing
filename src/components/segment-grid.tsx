"use client";
import { useState } from "react";
import { DndContext, closestCenter } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Segment } from "@/lib/types";
import { segmentDisplayModel, type SegmentMetricTone } from "./segment-display";
import { SegmentPreviewDialog } from "./segment-preview";
import { fmtTime } from "./use-project";

function metricToneClass(tone: SegmentMetricTone): string {
  switch (tone) {
    case "highlight":
      return "border-primary/30 bg-primary/10 text-foreground";
    case "hook":
      return "border-sky-500/25 bg-sky-500/10 text-foreground";
    case "risk":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    default:
      return "border-border bg-muted/50 text-foreground";
  }
}

function SegmentCard({
  seg,
  projectId,
  onPreview,
}: {
  seg: Segment;
  projectId: string;
  onPreview: (seg: Segment) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: seg.id });
  const display = segmentDisplayModel(seg);

  return (
    <Card
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="cursor-grab gap-0 overflow-hidden p-0 transition-colors hover:ring-foreground/20 active:cursor-grabbing"
    >
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/projects/${projectId}/media/${seg.thumbnail}`}
          alt={seg.id}
          className="aspect-video w-full object-cover"
          draggable={false}
        />
        {display.roleLabel && (
          <Badge className="absolute left-2 top-2 bg-background/80 text-foreground shadow-sm backdrop-blur">
            {display.roleLabel}
          </Badge>
        )}
        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label={`预览 ${seg.id}`}
          className="absolute bottom-2 right-2 rounded-full bg-background/80 text-foreground shadow-sm backdrop-blur hover:bg-background"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onPreview(seg);
          }}
        >
          <Play />
        </Button>
      </div>

      <div className="flex min-h-[168px] flex-col gap-3 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="outline" className="bg-background/40 font-mono text-[11px]">
            {fmtTime(seg.start)} → {fmtTime(seg.end)}
          </Badge>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
            {seg.duration.toFixed(1)}s
          </span>
        </div>

        {seg.semantics?.description && (
          <p className="min-h-[44px] overflow-hidden text-pretty text-[13px] leading-relaxed text-muted-foreground [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
            {seg.semantics.description}
          </p>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          {display.metrics.map((metric) => (
            <div
              key={`${metric.label}-${metric.value}`}
              className={`rounded-md border px-2 py-1.5 ${metricToneClass(metric.tone)}`}
            >
              <span className="block text-[10px] leading-none text-muted-foreground">{metric.label}</span>
              <span className="mt-1 block font-semibold leading-none">{metric.value}</span>
            </div>
          ))}
        </div>

        <div className="mt-auto h-11 overflow-hidden rounded-md border border-border/60 bg-muted/30 p-2">
          <div className="flex flex-wrap gap-1.5">
            {display.tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="h-5 bg-muted/70 px-1.5 text-[11px] text-muted-foreground">
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function SegmentGrid({
  projectId,
  sourceFile,
  segments,
  order,
  onOrder,
}: {
  projectId: string;
  sourceFile: string;
  segments: Segment[];
  order: string[];
  onOrder: (o: string[]) => void;
}) {
  const [preview, setPreview] = useState<Segment | null>(null);
  const ordered = order.map((id) => segments.find((s) => s.id === id)).filter(Boolean) as Segment[];
  return (
    <>
      <DndContext
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id)
            onOrder(arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id))));
        }}
      >
        <SortableContext items={order} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ordered.map((s) => (
              <SegmentCard key={s.id} seg={s} projectId={projectId} onPreview={setPreview} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <SegmentPreviewDialog
        projectId={projectId}
        sourceFile={sourceFile}
        segment={preview}
        onClose={() => setPreview(null)}
      />
    </>
  );
}
