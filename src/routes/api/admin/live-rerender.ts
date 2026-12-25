import { createFileRoute } from "@tanstack/react-router";
import {
  getLiveRerenderStatus,
  liveRerenderCallSummary,
  pauseLiveRerender,
  processLiveRerenderBatch,
  resumeLiveRerender,
  startLiveRerender,
  updateLiveRerenderSettings,
} from "@/lib/imagine/live-rerender";

export const maxDuration = 120;

async function handle(request: Request) {
  if (request.method === "GET") {
    const url = new URL(request.url);
    if ((url.searchParams.get("token") || "") !== "admin-ok") {
      return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    const status = await getLiveRerenderStatus();
    return Response.json({ ok: true, ...status, callSummary: liveRerenderCallSummary() });
  }
  if (request.method !== "POST") return Response.json({ ok: false, error: "POST only" }, { status: 405 });
  let body: {
    token?: string;
    action?: string;
    batchSize?: number;
    dailyCap?: number;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (body.token !== "admin-ok") return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const action = String(body.action || "status");
  try {
    if (action === "settings") {
      const status = await updateLiveRerenderSettings({
        batchSize: body.batchSize,
        dailyCap: body.dailyCap,
      });
      return Response.json({ ok: true, ...status, callSummary: liveRerenderCallSummary() });
    }
    if (action === "pause") {
      const status = await pauseLiveRerender();
      return Response.json({ ok: true, ...status, callSummary: liveRerenderCallSummary() });
    }
    if (action === "resume") {
      await resumeLiveRerender();
      const ran = await processLiveRerenderBatch({ budgetMs: 90_000 });
      return Response.json({ ok: true, ...ran, callSummary: liveRerenderCallSummary() });
    }
    if (action === "start") {
      await startLiveRerender({ batchSize: body.batchSize, dailyCap: body.dailyCap });
      const ran = await processLiveRerenderBatch({ budgetMs: 90_000 });
      return Response.json({ ok: true, ...ran, callSummary: liveRerenderCallSummary() });
    }
    if (action === "batch") {
      const ran = await processLiveRerenderBatch({ budgetMs: 90_000 });
      return Response.json({ ok: true, ...ran, callSummary: liveRerenderCallSummary() });
    }
    const status = await getLiveRerenderStatus();
    return Response.json({ ok: true, ...status, callSummary: liveRerenderCallSummary() });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

export const Route = createFileRoute("/api/admin/live-rerender")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
