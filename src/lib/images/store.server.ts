import { getSql } from "@/lib/db";
import type { DeliveryFormat } from "./delivery";

export type StoredDerivative = {
  buffer: Buffer;
  contentType: string;
  byteLength: number;
  sourceFingerprint: string;
};

export function tileCacheKey(
  vehicleId: string,
  rev: number,
  width: number,
  format: DeliveryFormat,
): string {
  return `tile:${vehicleId}:v${rev}:${width}:${format}`;
}

export function galleryCacheKey(
  vehicleId: string,
  photoKey: string,
  width: number,
  format: DeliveryFormat,
): string {
  return `gallery:${vehicleId}:${photoKey}:${width}:${format}`;
}

export async function readDerivative(cacheKey: string): Promise<StoredDerivative | null> {
  try {
    const sql = await getSql();
    const rows = await sql<{
      payload_b64: string;
      content_type: string;
      byte_length: number;
      source_fingerprint: string;
    }>`
      select payload_b64, content_type, byte_length, source_fingerprint
      from image_derivatives
      where cache_key = ${cacheKey}
      limit 1
    `;
    const row = rows[0];
    if (!row?.payload_b64) return null;
    const buffer = Buffer.from(row.payload_b64, "base64");
    if (buffer.length < 32) return null;
    return {
      buffer,
      contentType: row.content_type || "application/octet-stream",
      byteLength: Number(row.byte_length) || buffer.length,
      sourceFingerprint: row.source_fingerprint || "",
    };
  } catch {
    return null;
  }
}

export async function writeDerivative(opts: {
  cacheKey: string;
  kind: "tile" | "gallery";
  vehicleId: string;
  variant: string;
  width: number;
  format: DeliveryFormat;
  contentType: string;
  buffer: Buffer;
  sourceFingerprint: string;
}): Promise<void> {
  try {
    const sql = await getSql();
    const payload = opts.buffer.toString("base64");
    await sql`
      insert into image_derivatives (
        cache_key, kind, vehicle_id, variant, width, format,
        content_type, payload_b64, byte_length, source_fingerprint
      ) values (
        ${opts.cacheKey}, ${opts.kind}, ${opts.vehicleId}, ${opts.variant},
        ${opts.width}, ${opts.format}, ${opts.contentType}, ${payload},
        ${opts.buffer.length}, ${opts.sourceFingerprint}
      )
      on conflict (cache_key) do update set
        variant = excluded.variant,
        width = excluded.width,
        format = excluded.format,
        content_type = excluded.content_type,
        payload_b64 = excluded.payload_b64,
        byte_length = excluded.byte_length,
        source_fingerprint = excluded.source_fingerprint,
        created_at = now()
    `;
  } catch {
    /* serving the bytes still succeeds if persistence fails */
  }
}

export async function deleteVehicleDerivatives(vehicleId: string, kind?: "tile" | "gallery"): Promise<void> {
  try {
    const sql = await getSql();
    if (kind) {
      await sql`delete from image_derivatives where vehicle_id = ${vehicleId} and kind = ${kind}`;
    } else {
      await sql`delete from image_derivatives where vehicle_id = ${vehicleId}`;
    }
  } catch {
    /* ignore */
  }
}
