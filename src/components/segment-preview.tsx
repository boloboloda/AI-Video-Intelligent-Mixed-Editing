"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Segment } from "@/lib/types";
import { fmtTime } from "./use-project";

interface TimeWindow {
  start: number;
  end: number;
}

export function segmentPreviewMediaUrl(projectId: string, sourceFile: string): string {
  return `/api/projects/${projectId}/media/${sourceFile}`;
}

export function segmentPlaybackState(currentTime: number, segment: TimeWindow) {
  const duration = Math.max(0, segment.end - segment.start);
  const elapsed = Math.max(0, Math.min(duration, currentTime - segment.start));
  return {
    elapsed,
    duration,
    percent: duration ? Math.round((elapsed / duration) * 100) : 100,
    shouldStop: duration > 0 && currentTime >= segment.end,
  };
}

export function SegmentPreviewDialog({
  projectId,
  sourceFile,
  segment,
  onClose,
}: {
  projectId: string;
  sourceFile: string;
  segment: Segment | null;
  onClose: () => void;
}) {
  if (!segment) return null;
  return (
    <SegmentPreviewContent
      key={segment.id}
      projectId={projectId}
      sourceFile={sourceFile}
      segment={segment}
      onClose={onClose}
    />
  );
}

function SegmentPreviewContent({
  projectId,
  sourceFile,
  segment: activeSegment,
  onClose,
}: {
  projectId: string;
  sourceFile: string;
  segment: Segment;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [state, setState] = useState(() => segmentPlaybackState(activeSegment.start, activeSegment));

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = activeSegment.start;
    }
  }, [activeSegment.start]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const source = segmentPreviewMediaUrl(projectId, sourceFile);
  const poster = `/api/projects/${projectId}/media/${activeSegment.thumbnail}`;

  function seekToStart() {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = activeSegment.start;
    setState(segmentPlaybackState(activeSegment.start, activeSegment));
  }

  async function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      video.pause();
      setPlaying(false);
      return;
    }
    if (video.currentTime >= activeSegment.end) video.currentTime = activeSegment.start;
    await video.play();
    setPlaying(true);
  }

  function syncTime() {
    const video = videoRef.current;
    if (!video) return;
    const nextState = segmentPlaybackState(video.currentTime, activeSegment);
    setState(nextState);
    if (nextState.shouldStop) {
      video.pause();
      setPlaying(false);
      video.currentTime = activeSegment.end;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${activeSegment.id} 片段预览`}
        className="w-full max-w-3xl overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">片段预览</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge variant="outline" className="font-mono text-[11px]">
                {fmtTime(activeSegment.start)} → {fmtTime(activeSegment.end)}
              </Badge>
              <Badge variant="secondary">{activeSegment.duration.toFixed(1)}s</Badge>
            </div>
          </div>
          <Button size="icon-sm" variant="ghost" aria-label="关闭预览" onClick={onClose}>
            <X />
          </Button>
        </div>

        <div className="bg-black">
          <video
            ref={videoRef}
            playsInline
            preload="metadata"
            poster={poster}
            src={source}
            className="mx-auto aspect-video max-h-[62vh] w-full object-contain"
            onLoadedMetadata={seekToStart}
            onTimeUpdate={syncTime}
            onPause={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
          />
        </div>

        <div className="space-y-3 px-4 py-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${state.percent}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="font-mono text-xs text-muted-foreground">
              {fmtTime(state.elapsed)} / {fmtTime(state.duration)}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={seekToStart}>
                <RotateCcw />
                重播
              </Button>
              <Button size="sm" onClick={togglePlay}>
                {playing ? <Pause /> : <Play />}
                {playing ? "暂停" : "播放片段"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
