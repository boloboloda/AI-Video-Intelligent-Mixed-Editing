"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TEMPLATES } from "@/lib/templates";
import type { TemplateId } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TemplatePicker({
  onGenerate,
  busy,
}: {
  onGenerate: (templates: TemplateId[]) => void;
  busy: boolean;
}) {
  const [selected, setSelected] = useState<TemplateId[]>(TEMPLATES.map((t) => t.id));
  const toggle = (id: TemplateId) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {TEMPLATES.map((t) => (
          <Card
            key={t.id}
            onClick={() => toggle(t.id)}
            className={cn(
              "cursor-pointer transition-colors",
              selected.includes(t.id) ? "border-primary" : "opacity-60",
            )}
          >
            <CardHeader>
              <CardTitle className="text-base">{t.name}</CardTitle>
              <CardDescription className="text-xs leading-relaxed">{t.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Button disabled={busy || selected.length === 0} onClick={() => onGenerate(selected)}>
        {busy ? "生成中…" : `生成 ${selected.length} 条短视频`}
      </Button>
    </div>
  );
}
