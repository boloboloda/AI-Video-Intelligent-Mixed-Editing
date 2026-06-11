import { describe, it, expect } from "vitest";
import { enqueueJob, getJob, listJobs, retryJob } from "./queue";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("queue", () => {
  it("串行执行并更新状态/进度", async () => {
    const order: string[] = [];
    const a = enqueueJob({ projectId: "p1", kind: "analyze" }, async (update) => {
      order.push("a");
      update(0.5);
      await sleep(20);
    });
    const b = enqueueJob({ projectId: "p1", kind: "render", templateId: "highlight" }, async () => {
      order.push("b");
    });
    await sleep(120);
    expect(order).toEqual(["a", "b"]);
    expect(getJob(a)!.status).toBe("done");
    expect(getJob(b)!.status).toBe("done");
  });

  it("失败记录错误且可重试", async () => {
    let attempts = 0;
    const id = enqueueJob({ projectId: "p2", kind: "render", templateId: "story" }, async () => {
      attempts++;
      if (attempts === 1) throw new Error("boom");
    });
    await sleep(60);
    expect(getJob(id)!.status).toBe("failed");
    expect(getJob(id)!.error).toContain("boom");
    retryJob(id);
    await sleep(60);
    expect(getJob(id)!.status).toBe("done");
    expect(listJobs("p2").length).toBe(1); // 重试复用同一个 job
  });
});
