import { createFileRoute } from "@tanstack/react-router";
import { processLiveRerenderBatch } from "@/lib/imagine/live-rerender";

/**
 * Vercel Cron: every 5 minutes.
 * Advances one live re-render batch only while the job is running.
 * The batch itself no-ops when paused, capped, or already in flight.
 */
export const maxDuration = 300;

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const auth = request.headers.get("authorization") || "";
    const url = new URL(request.url);
    const q = url.searchParams.get("secret");
    if (auth !== `Bearer ${secret}` && q !== secret) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const liveRerender = await processLiveRerenderBatch();
    return Response.json({ ok: true, liveRerender });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/cron/live-rerender")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
