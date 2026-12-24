/**
 * One batched low-detail vision call that labels gallery thumbs.
 * grok-4.5 first, grok-4.7 if that model is rejected.
 */
import { clipQaLog, parseQaJson, qaMessageText, type QaContent } from "./tile-qa-parse.ts";
import type { PhotoRole, PhotoScore, RoofView, SpoilerReading, TopSurfaceFacts } from "./photo-pick.ts";

const MODELS = ["grok-4.5", "grok-4.7"] as const;
const ROLES = new Set<PhotoRole>(["front_3_4", "rear_3_4", "seats", "other", "junk"]);

export type ClassifyResult =
  | { ok: true; scores: PhotoScore[]; topSurface: TopSurfaceFacts; model: string; inputTokens: number; outputTokens: number }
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
            `Label each dealer photo of ONE car. The photos are the source of truth. Do not infer stripes, a rear window, or a variant from the model name. Return ONLY JSON: {"photos":[{"i":0,"role":"front_3_4","roleConfidence":0.0,"fullCar":true,"doorsClosed":true,"overlay":"none","light":"good","sharp":true,"spoilerVisible":"none","roofView":"low","facing":"front","reject":""}],"topSurface":{"facts":"","stripes":"unclear","stripeColour":"","rearDeck":"unclear","variant":""}}. ` +
            `role is front_3_4, rear_3_4, seats, other, or junk. ` +
            `facing is front, rear, side, or unknown. rear means the tail is visible: a rear three-quarter, a straight rear, a rear-side, or a high rear shot. side means the flank is the main view and the tail is not. ` +
            `front_3_4: nose and one front corner, both headlights readable, whole car in frame, camera outside the car. ` +
            `rear_3_4: tail and one rear corner, whole car in frame. A straight rear or straight front is other, but facing is still rear or front. ` +
            `seats: front seats visible enough to read seat colour and material. A cabin shot still counts as seats when the seats are visible, even if the wheel or dash is also in frame. A wheel-only, dash-only, or door-card close-up with no readable seat is other. ` +
            `junk: logo, banner, building, another car, collage, document, plate close-up. ` +
            `fullCar is false if a bumper, roof, or mirror is cropped. For seats, fullCar is true when the seat cushions and backrests are readable. ` +
            `doorsClosed is false if a door, hood, trunk, or engine cover is open. ` +
            `overlay is none, light, or heavy. heavy means a logo, price, phone, sold mark, or watermark covering the car. ` +
            `light is good, dim, harsh, or night. ` +
            `spoilerVisible is raised, lip, none, or unclear. raised means a wing standing above the deck on stalks or with a visible gap. lip means a small integrated ducktail or lip that follows the body and does not stand up. A lip is not a raised wing. ` +
            `roofView is high when the camera looks down enough to read the roof and rear deck, low when those surfaces are barely visible, none when they are hidden. ` +
            `topSurface.facts is one short line from THESE photos only: roof and rear-deck livery, whether stripes are present and their colour, whether the rear deck is glass or a louvred body-colour panel, the hood blade if visible, and the exact variant only when the photos show it. ` +
            `topSurface.stripes is yes, none, or unclear. stripeColour is the stripe colour or empty. rearDeck is glass, louvres, or unclear. variant is the photo-visible variant or empty. ` +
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
          max_completion_tokens: 4000,
          messages: [{ role: "user", content }],
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const raw = await res.text();
      if (!res.ok) {
        lastError = `HTTP ${res.status}: ${clipQaLog(raw)}`;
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
        topSurface: readTopSurface(parsed),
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

export function readScores(parsed: Record<string, unknown> | null, count: number): PhotoScore[] | null {
  const photos = parsed?.photos;
  if (!Array.isArray(photos) || !photos.length) return null;
  const out: PhotoScore[] = [];
  let found = 0;
  for (let i = 0; i < count; i++) {
    const row = photos.find((p) => p && typeof p === "object" && Number((p as { i?: unknown }).i) === i) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      out.push(unscored(i));
      continue;
    }
    const role = String(row.role || "");
    if (!ROLES.has(role as PhotoRole)) {
      out.push(unscored(i));
      continue;
    }
    found += 1;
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
      roofView: roofViewOf(row.roofView),
      facing: facingOf(row.facing),
    });
  }
  return found ? out : null;
}

function unscored(i: number): PhotoScore {
  return {
    i,
    role: "other",
    roleConfidence: 0,
    fullCar: false,
    doorsClosed: false,
    overlay: "heavy",
    light: "night",
    sharp: false,
    spoilerVisible: "unclear",
    reject: "unscored",
  };
}

export function facingOf(value: unknown): "front" | "rear" | "side" | "unknown" {
  if (value === "front" || value === "rear" || value === "side") return value;
  return "unknown";
}

export function roofViewOf(value: unknown): RoofView {
  if (value === "high" || value === "low" || value === "none") return value;
  return "none";
}

export function readTopSurface(parsed: Record<string, unknown> | null): TopSurfaceFacts {
  const row = parsed?.topSurface && typeof parsed.topSurface === "object" ? (parsed.topSurface as Record<string, unknown>) : {};
  const stripes = row.stripes === "yes" || row.stripes === "none" ? row.stripes : "unclear";
  const rearDeck = row.rearDeck === "glass" || row.rearDeck === "louvres" ? row.rearDeck : "unclear";
  const facts = String(row.facts || "").replace(/\s+/g, " ").trim().slice(0, 240);
  return {
    facts,
    stripes,
    stripeColour: String(row.stripeColour || "").replace(/\s+/g, " ").trim().slice(0, 40),
    rearDeck,
    variant: String(row.variant || "").replace(/\s+/g, " ").trim().slice(0, 80),
  };
}

export function spoilerOf(value: unknown): SpoilerReading {
  if (value === "raised" || value === "yes") return "raised";
  if (value === "lip") return "lip";
  if (value === "none" || value === "no") return "none";
  return "unclear";
}
