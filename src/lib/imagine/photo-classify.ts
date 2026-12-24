/**
 * One batched low-detail vision call that labels gallery thumbs.
 * grok-4.5 first, grok-4.7 if that model is rejected.
 */
import { clipQaLog, parseQaJson, qaMessageText, type QaContent } from "./tile-qa-parse";
import type { PhotoRole, PhotoScore, SpoilerReading } from "./photo-pick";

const MODELS = ["grok-4.5", "grok-4.7"] as const;
const ROLES = new Set<PhotoRole>(["front_3_4", "rear_3_4", "seats", "other", "junk"]);

export type ClassifyResult =
  | { ok: true; scores: PhotoScore[]; model: string; inputTokens: number; outputTokens: number }
  | { ok: false; error: string };

export async function classifyGalleryThumbs(opts: {
  thumbs: string[];
  apiKey: string;
}): Promise<ClassifyResult> {
  if (!opts.thumbs.length) return { ok: false, error: "no photos" };
  let last = "classify failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    const once = await classifyOnce(opts);
    if (once.ok) return once;
    last = once.error;
    if (/model/i.test(once.error) && attempt === 0) continue;
  }
  return { ok: false, error: last };
}

async function classifyOnce(opts: { thumbs: string[]; apiKey: string }): Promise<ClassifyResult> {
  let lastError = "classify failed";
  for (const model of MODELS) {
    try {
      const content: Record<string, unknown>[] = [
        {
          type: "text",
          text:
            `Label each dealer photo of ONE car. Return ONLY JSON: {"photos":[{"i":0,"role":"front_3_4","roleConfidence":0.0,"fullCar":true,"doorsClosed":true,"overlay":"none","light":"good","sharp":true,"spoilerVisible":"no","reject":""}]}. ` +
            `role is front_3_4, rear_3_4, seats, other, or junk. ` +
            `front_3_4: nose and one front corner, both headlights readable, whole car in frame, camera outside the car. ` +
            `rear_3_4: tail and one rear corner, whole car in frame. A straight rear or straight front is other. ` +
            `seats: front seats visible, enough cabin to read seat colour and material. A dash, wheel, or door-card close-up is other. ` +
            `junk: logo, banner, building, another car, collage, document, plate close-up. ` +
            `fullCar is false if a bumper, roof, or mirror is cropped. doorsClosed is false if a door, hood, trunk, or engine cover is open. ` +
            `overlay is none, light, or heavy. heavy means a logo, price, phone, sold mark, or watermark covering the car. ` +
            `light is good, dim, harsh, or night. spoilerVisible is yes, no, or unclear. ` +
            `Score every index from 0 to ${opts.thumbs.length - 1}.`,
        },
      ];
      opts.thumbs.forEach((url, i) => {
        content.push({ type: "text", text: `Photo ${i}` });
        content.push({ type: "image_url", image_url: { url, detail: "low" } });
      });
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          reasoning_effort: "low",
          max_completion_tokens: 2500,
          messages: [{ role: "user", content }],
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const raw = await res.text();
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        console.error("[photo-classify] unavailable", { status: res.status, model, message: clipQaLog(raw) });
        if (res.status === 404 || /model/i.test(raw)) continue;
        return { ok: false, error: lastError };
      }
      const json = JSON.parse(raw) as {
        choices?: { message?: { content?: QaContent } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = qaMessageText(json.choices?.[0]?.message?.content);
      const parsed = parseQaJson(text);
      const scores = readScores(parsed, opts.thumbs.length);
      if (!scores) {
        lastError = "bad parse";
        continue;
      }
      return {
        ok: true,
        scores,
        model,
        inputTokens: Number(json.usage?.prompt_tokens || 0),
        outputTokens: Number(json.usage?.completion_tokens || 0),
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : "classify failed";
      console.error("[photo-classify] unavailable", { model, message: clipQaLog(lastError) });
    }
  }
  return { ok: false, error: lastError };
}

function readScores(parsed: Record<string, unknown> | null, count: number): PhotoScore[] | null {
  const photos = parsed?.photos;
  if (!Array.isArray(photos) || photos.length < count) return null;
  const out: PhotoScore[] = [];
  for (let i = 0; i < count; i++) {
    const row = photos.find((p) => p && typeof p === "object" && Number((p as { i?: unknown }).i) === i) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const role = String(row.role || "");
    if (!ROLES.has(role as PhotoRole)) return null;
    out.push({
      i,
      role: role as PhotoRole,
      roleConfidence: Number(row.roleConfidence),
      fullCar: row.fullCar === true,
      doorsClosed: row.doorsClosed !== false,
      overlay: row.overlay === "heavy" || row.overlay === "light" ? row.overlay : "none",
      light: row.light === "dim" || row.light === "harsh" || row.light === "night" ? row.light : "good",
      sharp: row.sharp !== false,
      spoilerVisible: spoilerOf(row.spoilerVisible),
      reject: String(row.reject || ""),
    });
  }
  return out;
}

function spoilerOf(value: unknown): SpoilerReading {
  return value === "yes" || value === "no" ? value : "unclear";
}
