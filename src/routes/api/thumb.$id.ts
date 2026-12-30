import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { parseStudioTileParam, studioTilePath } from "@/lib/leasing/thumb-url";
import {
  TILE_WIDTHS,
  parseDeliveryFormat,
  parseDeliveryWidth,
} from "@/lib/images/delivery";
import { decodeDataUri, fingerprintBytes } from "@/lib/images/encode.server";
import { getOrCreateTileDerivative } from "@/lib/images/prebuild.server";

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

function imageResponse(buf: Buffer, contentType: string, versioned: boolean): Response {
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buf.length),
      "Cache-Control": versioned
        ? "public, max-age=31536000, immutable"
        : "public, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function dataUriToResponse(uri: string, versioned: boolean): Response | null {
  const raw = (uri || "").trim();
  if (!raw.startsWith("data:image/")) return null;
  const comma = raw.indexOf(",");
  if (comma < 12) return null;
  const meta = raw.slice("data:".length, comma);
  const b64 = raw.slice(comma + 1).replace(/\s/g, "");
  if (b64.length < 400) return null;
  const ctype = (meta.split(";")[0] || "image/jpeg").trim() || "image/jpeg";
  try {
    const buf = Buffer.from(b64, "base64");
    if (buf.length < 400) return null;
    return imageResponse(buf, ctype, versioned);
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/thumb/$id")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: cors({ "Access-Control-Max-Age": "86400" }),
        }),
      GET: async ({ params, request }) => {
        const parsed = parseStudioTileParam(params.id || "");
        const id = parsed.vehicleId;
        if (!id || id.length > 160) return notFound();
        try {
          const sql = await getSql();
          const rows = await sql<{ thumbnail_url: string; tile_rev: number | null }>`
            select thumbnail_url, coalesce(tile_rev, 1) as tile_rev
            from vehicles
            where id = ${id} and status = 'active'
            limit 1
          `;
          const row = rows[0];
          if (!row) return notFound();
          const currentRev = Math.max(1, Number(row.tile_rev) || 1);
          if (parsed.rev != null && parsed.rev !== currentRev) {
            return new Response(null, {
              status: 302,
              headers: cors({
                Location: studioTilePath(id, currentRev),
                "Cache-Control": "no-store",
              }),
            });
          }
          const versioned = parsed.rev === currentRev;
          const thumb = row.thumbnail_url || "";
          const reqUrl = new URL(request.url);
          const format = parseDeliveryFormat(reqUrl.searchParams.get("fm"));
          const width = parseDeliveryWidth(reqUrl.searchParams.get("w"), TILE_WIDTHS);
          if (format && width && thumb.startsWith("data:image/")) {
            const source = decodeDataUri(thumb);
            if (source) {
              const derived = await getOrCreateTileDerivative({
                vehicleId: id,
                rev: currentRev,
                width,
                format,
                source,
                fingerprint: fingerprintBytes(source),
              });
              if (derived) return imageResponse(derived.buffer, derived.contentType, versioned);
            }
          }
          if (thumb.startsWith("data:image/")) {
            return dataUriToResponse(thumb, versioned) ?? notFound();
          }
        } catch {
          /* fall through */
        }
        return notFound();
      },
    },
  },
});
