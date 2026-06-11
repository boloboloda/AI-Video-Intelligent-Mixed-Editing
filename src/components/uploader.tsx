"use client";
import { useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

export function Uploader({ onUploaded }: { onUploaded: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "上传失败");
      onUploaded(j.projectId);
    } catch (e) {
      toast.error(String(e instanceof Error ? e.message : e));
    }
    setBusy(false);
  }

  return (
    <Card
      className="flex h-44 cursor-pointer items-center justify-center border-2 border-dashed text-muted-foreground hover:border-primary hover:text-primary"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) upload(f);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
        }}
      />
      <p className="text-sm">{busy ? "上传中…" : "点击或拖拽上传视频（MP4 / MOV / WebM）"}</p>
    </Card>
  );
}
