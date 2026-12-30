import { createFileRoute } from "@tanstack/react-router";
import {
  GALLERY_MAIN_WIDTH,
  GALLERY_THUMB_WIDTH,
  parseDeliveryFormat,
  parseDeliveryWidth,
} from "@/lib/images/delivery";
import {
  getOrCreateGalleryDerivative,
  matchVehicleGalleryUrl,
} from "@/lib/images/prebuild.server";

const GALLERY_WIDTHS = [GALLERY_THUMB_WIDTH, GALLERY_MAIN_WIDTH] as const;

function cors(headers: Record<string, string> = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    ...headers,
  };
}

function notFound() {
  return new Response(null, {
    status: 404,
    headers: cors({ "Cache-Control": "no-store" }),
  });
}

export const Route = createFileRoute("/api/gallery/$vehicleId")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: cors({ "Access-Control-Max-Age": "86400" }),
        }),
      GET: async ({ params, request }) => {
        const vehicleId = decodeURIComponent(params.vehicleId || "").trim();
        if (!vehicleId || vehicleId.length > 160) return notFound();
        const url = new URL(request.url);
        const requested = url.searchParams.get("u") || "";
        const format = parseDeliveryFormat(url.searchParams.get("fm")) || "jpeg";
        const width =
          parseDeliveryWidth(url.searchParams.get("w"), GALLERY_WIDTHS) || GALLERY_THUMB_WIDTH;
        if (!requested) return notFound();
        try {
          const original = await matchVehicleGalleryUrl(vehicleId, requested);
          if (!original) return notFound();
          const derived = await getOrCreateGalleryDerivative({
            vehicleId,
            originalUrl: original,
            width,
            format,
          });
          if (!derived) return notFound();
          return new Response(new Uint8Array(derived.buffer), {
            status: 200,
            headers: cors({
              "Content-Type": derived.contentType,
              "Content-Length": String(derived.buffer.length),
              "Cache-Control": "public, max-age=31536000, immutable",
              "X-Content-Type-Options": "nosniff",
            }),
          });
        } catch {
          return notFound();
        }
      },
    },
  },
});
