import { createFileRoute } from "@tanstack/react-router";
import { ingestAdTrack, type IncomingTrackEvent } from "@/lib/ads/track.server";
import type { AdTrackTouch } from "@/lib/ads/session";
import type { TrackConsent } from "@/lib/ads/privacy";

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function handle(request: Request) {
  const raw = (await readBody(request)) as {
    sessionId?: string;
    touch?: AdTrackTouch;
    language?: string;
    consent?: TrackConsent;
    events?: IncomingTrackEvent[];
  } | null;
  if (!raw?.sessionId || !raw.touch || !Array.isArray(raw.events)) {
    return Response.json({ ok: false, error: "Invalid payload" }, { status: 400 });
  }
  try {
    const result = await ingestAdTrack({
      request,
      sessionId: raw.sessionId,
      touch: raw.touch,
      language: raw.language === "fr" ? "fr" : "en",
      consent: {
        analytics: Boolean(raw.consent?.analytics),
        ads: Boolean(raw.consent?.ads),
        decided: Boolean(raw.consent?.decided),
      },
      events: raw.events,
    });
    return Response.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/track")({
  server: {
    handlers: {
      POST: async ({ request }) => handle(request),
    },
  },
});
