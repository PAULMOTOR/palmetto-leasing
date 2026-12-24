/**
 * Score gallery photos into Front 3/4, Rear 3/4, and Seats.
 * Filename hints are never the winner. Vision scores decide.
 */
import { imageIdentityKey } from "../leasing/gallery.ts";

export type PhotoRole = "front_3_4" | "rear_3_4" | "seats" | "other" | "junk";
export type SpoilerReading = "raised" | "lip" | "none" | "unclear" | "yes" | "no";
export type PickBand = "accept" | "weak" | "missing";
export type PickSource = "auto" | "admin" | "confirmed";

export type RoofView = "high" | "low" | "none";
export type PhotoFacing = "front" | "rear" | "side" | "unknown";

export type PhotoScore = {
  i: number;
  role: PhotoRole;
  roleConfidence: number;
  fullCar: boolean;
  doorsClosed: boolean;
  overlay: "none" | "light" | "heavy";
  light: "good" | "dim" | "harsh" | "night";
  sharp: boolean;
  spoilerVisible: SpoilerReading;
  reject: string;
  /** How much of the roof and rear deck the camera sees. */
  roofView?: RoofView;
  /** Which end of the car the camera sees. Used when no rear 3/4 exists. */
  facing?: PhotoFacing;
};

/** Facts read from the dealer photos. These override the listing title. */
export type TopSurfaceFacts = {
  facts: string;
  stripes: "yes" | "none" | "unclear";
  stripeColour: string;
  rearDeck: "glass" | "louvres" | "unclear";
  variant: string;
};

export type SlotPick = {
  key: string;
  url: string;
  confidence: number;
  quality: number;
  band: PickBand;
  source: PickSource;
  spoiler?: SpoilerReading;
  /** Why an auto pick is not accepted. Shown next to "needs review". */
  reason?: string;
};

/** Bump when the picker or gallery fetch changes, so a Re-identify ignores older saved results. */
export const TILE_PICK_REV = "15";

export type TilePicks = {
  fingerprint: string;
  pickRev?: string;
  spoiler: SpoilerReading;
  front?: SlotPick;
  rear?: SlotPick;
  seats?: SlotPick;
  /** Side photo used when the gallery has no rear-facing shot. */
  side?: SlotPick;
  /** How the second render reference was chosen. */
  rearSource?: "rear_3_4" | "rear_fallback" | "side" | "none";
  needs?: string;
  /** Per-photo vision scores. A cache hit restores these with the picks. */
  scores?: PhotoScore[];
  /** Roof, rear-deck, and variant facts from the same identify call. */
  topSurface?: TopSurfaceFacts;
};

export const PICK_ACCEPT_CONF = 0.8;
export const PICK_WEAK_CONF = 0.6;
export const PICK_ACCEPT_QUALITY = 70;
export const PICK_WEAK_QUALITY = 55;
export const PICK_GAP = 0.08;

export function galleryFingerprint(urls: string[]): string {
  return urls.map((u) => imageIdentityKey(u)).sort().join("|");
}

export function qualityScore(photo: PhotoScore, role: "front_3_4" | "rear_3_4" | "seats"): number {
  let score = Math.round(clamp01(photo.roleConfidence) * 40);
  if (role === "seats" || photo.fullCar) score += 20;
  if (photo.doorsClosed) score += 15;
  if (photo.overlay === "none" || photo.overlay === "light") score += 10;
  if (photo.light === "good") score += 10;
  if (photo.sharp) score += 5;
  return score;
}

export function hardReject(photo: PhotoScore, role: "front_3_4" | "rear_3_4" | "seats"): string | null {
  if (photo.role !== role) return "wrong role";
  if (photo.overlay === "heavy") return "heavy overlay";
  if (photo.light === "night") return "night";
  if (role !== "seats" && !photo.fullCar) return "car cropped";
  if (role !== "seats" && !photo.doorsClosed) return "door open";
  if (role === "seats" && photo.light === "dim") return "cabin too dark";
  return null;
}

export function clearsAccept(confidence: number, quality: number): boolean {
  return confidence >= PICK_ACCEPT_CONF && quality >= PICK_ACCEPT_QUALITY;
}

/**
 * Gap only demotes a pick when the runner-up is a different kind of shot or the two disagree.
 * Two near-identical good shots of the same angle auto-accept the better quality.
 */
export function bandFor(
  confidence: number,
  quality: number,
  gap: number,
  close?: { runnerClearsAccept?: boolean; agree?: boolean; sameKind?: boolean },
): PickBand {
  if (confidence < PICK_WEAK_CONF || quality < PICK_WEAK_QUALITY) return "missing";
  if (!clearsAccept(confidence, quality)) return "weak";
  if (gap >= PICK_GAP) return "accept";
  const sameKind = close?.sameKind !== false;
  const agree = close?.agree !== false;
  if (sameKind && agree) return "accept";
  return "weak";
}

export function qualityReason(photo: PhotoScore, quality: number): string {
  const bits: string[] = [];
  if (photo.light === "dim") bits.push("dim light");
  if (photo.light === "harsh") bits.push("harsh light");
  if (photo.overlay === "light") bits.push("dealer overlay");
  if (photo.overlay === "heavy") bits.push("heavy overlay");
  if (!photo.sharp) bits.push("soft focus");
  if (photo.light === "night") bits.push("night");
  const detail = bits.length ? bits.join(", ") : "below accept";
  return `quality ${quality}: ${detail}`;
}

export function reviewReason(slot: SlotPick | undefined): string {
  if (!slot || slot.source !== "auto" || slot.band === "accept") return "";
  if (slot.reason) return slot.reason;
  if (slot.quality < PICK_ACCEPT_QUALITY) return `quality ${slot.quality}: below accept`;
  if (slot.confidence < PICK_ACCEPT_CONF) return `confidence ${Math.round(slot.confidence * 100)}`;
  return "close second";
}

/** Old saved picks that failed only the gap rule stay usable until Re-identify. */
export function gapOnlyWeak(slot: SlotPick | undefined): boolean {
  if (!slot || slot.source !== "auto" || slot.band !== "weak") return false;
  if (slot.reason && slot.reason !== "close second") return false;
  return clearsAccept(slot.confidence, slot.quality);
}

export function raisedWing(reading: SpoilerReading | undefined): boolean {
  return reading === "raised" || reading === "yes";
}

export function spoilerLabel(reading: SpoilerReading | undefined): string {
  if (raisedWing(reading)) return "Wing seen";
  if (reading === "lip") return "Lip seen";
  if (reading === "none" || reading === "no") return "No wing";
  return "Wing unclear";
}

type Candidate = { url: string; key: string; bytes: number; index: number; score: PhotoScore };

export function pickSlots(
  candidates: { url: string; bytes: number; index: number }[],
  scores: PhotoScore[],
): TilePicks {
  const byIndex = new Map(scores.map((s) => [s.i, s]));
  const rows: Candidate[] = candidates.map((c) => ({
    ...c,
    key: imageIdentityKey(c.url),
    score: byIndex.get(c.index) || emptyScore(c.index),
  }));
  const used = new Set<string>();
  const front = choose(rows, "front_3_4", used);
  const rearThreeQuarter = choose(rows, "rear_3_4", used);
  const rearFallback = rearThreeQuarter ? undefined : chooseFacing(rows, "rear", used);
  const rear = rearThreeQuarter || rearFallback;
  const side = rear ? undefined : chooseFacing(rows, "side", used);
  const seats = choose(rows, "seats", used);
  const needs = needsLabel(front, rear);
  return {
    fingerprint: galleryFingerprint(candidates.map((c) => c.url)),
    pickRev: TILE_PICK_REV,
    spoiler: rear?.spoiler || "unclear",
    front,
    rear,
    side,
    seats,
    rearSource: rearThreeQuarter ? "rear_3_4" : rearFallback ? "rear_fallback" : side ? "side" : "none",
    needs,
  };
}

function chooseFacing(rows: Candidate[], facing: PhotoFacing, used: Set<string>): SlotPick | undefined {
  const ranked = rows
    .filter((row) => !used.has(row.key) && row.score.facing === facing && row.score.role !== "junk" && row.score.role !== "seats")
    .filter((row) => row.score.overlay !== "heavy" && row.score.light !== "night" && row.score.fullCar)
    .sort((a, b) => b.score.roleConfidence - a.score.roleConfidence || b.bytes - a.bytes);
  const winner = ranked[0];
  if (!winner || winner.score.roleConfidence < PICK_WEAK_CONF) return undefined;
  used.add(winner.key);
  return {
    key: winner.key,
    url: winner.url,
    confidence: clamp01(winner.score.roleConfidence),
    quality: qualityScore({ ...winner.score, role: "rear_3_4" }, "rear_3_4"),
    band: "accept",
    source: "auto",
    spoiler: winner.score.spoilerVisible,
    reason: facing === "rear" ? "rear fallback" : "side fallback",
  };
}

/** Gallery photo whose camera looks down the most on the roof or hood. */
export function highestRoofPhotoIndex(scores: PhotoScore[]): number | null {
  let best: PhotoScore | null = null;
  for (const score of scores) {
    if (score.reject || score.role === "junk" || score.role === "seats") continue;
    if (!best) {
      best = score;
      continue;
    }
    const angle = roofViewRank(score.roofView) - roofViewRank(best.roofView);
    if (angle > 0 || (angle === 0 && score.roleConfidence > best.roleConfidence)) best = score;
  }
  return best ? best.i : null;
}

export function bestRoleScores(scores: PhotoScore[]): {
  front: number;
  rear: number;
  seats: number;
} {
  const best = (role: PhotoRole) =>
    scores.filter((s) => s.role === role).reduce((m, s) => Math.max(m, clamp01(s.roleConfidence)), 0);
  return { front: best("front_3_4"), rear: best("rear_3_4"), seats: best("seats") };
}

export function slotAccepted(slot: SlotPick | undefined): boolean {
  if (!slot) return false;
  if (slot.source === "admin" || slot.source === "confirmed") return true;
  return slot.band === "accept";
}

/** Gap-only weakness on seats or rear must not block a render. A missing rear does not block a render. */
export function slotReadyForRender(slot: SlotPick | undefined, role: "front" | "rear" | "seats"): boolean {
  if (slotAccepted(slot)) return true;
  if ((role === "rear" || role === "seats") && gapOnlyWeak(slot)) return true;
  if (role === "rear" && slot?.source === "auto" && (slot.reason === "rear fallback" || slot.reason === "side fallback")) return true;
  return false;
}

export function needsLabel(front?: SlotPick, _rear?: SlotPick): string {
  if (!slotReadyForRender(front, "front")) return "Needs Front 3/4";
  return "";
}

export function parseTilePicks(raw: string | undefined): TilePicks | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TilePicks;
    if (!parsed || typeof parsed !== "object" || typeof parsed.fingerprint !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function picksStillCurrent(picks: TilePicks | null, urls: string[]): boolean {
  if (!picks) return false;
  if (picks.pickRev !== TILE_PICK_REV) return false;
  return picks.fingerprint === galleryFingerprint(urls);
}

/** Saved auto picks from before the current picker, or a failed empty result, must be classified again. */
export function storedPicksReusable(picks: TilePicks | null, fingerprint: string): boolean {
  if (!picks || picks.pickRev !== TILE_PICK_REV) return false;
  if (picks.fingerprint !== fingerprint) return false;
  if (picks.needs) return false;
  if (!picks.scores?.length) return false;
  return Boolean(picks.front);
}

function choose(
  rows: Candidate[],
  role: "front_3_4" | "rear_3_4" | "seats",
  used: Set<string>,
): SlotPick | undefined {
  const ranked = rows
    .filter((row) => !used.has(row.key) && row.score.role === role)
    .map((row) => ({
      row,
      quality: qualityScore(row.score, role),
      confidence: clamp01(row.score.roleConfidence),
      rejected: hardReject(row.score, role),
    }))
    .sort((a, b) => {
      if (Boolean(a.rejected) !== Boolean(b.rejected)) return a.rejected ? 1 : -1;
      if (role === "rear_3_4") {
        const angle = roofViewRank(b.row.score.roofView) - roofViewRank(a.row.score.roofView);
        if (angle) return angle;
      }
      if (b.quality !== a.quality) return b.quality - a.quality;
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      if (b.row.bytes !== a.row.bytes) return b.row.bytes - a.row.bytes;
      return a.row.index - b.row.index;
    });
  const winner = ranked[0];
  if (!winner) return undefined;
  const runner = ranked.find((row) => row.row.key !== winner.row.key && !row.rejected);
  const gap = runner ? winner.confidence - runner.confidence : 1;
  used.add(winner.row.key);
  const agree = !runner || shotsAgree(winner.row.score, runner.row.score, role);
  const sameKind = !runner || runner.row.score.role === winner.row.score.role;
  const band = winner.rejected
    ? "missing"
    : bandFor(winner.confidence, winner.quality, gap, {
        runnerClearsAccept: runner ? clearsAccept(runner.confidence, runner.quality) : false,
        agree,
        sameKind,
      });
  const reason = winner.rejected
    ? winner.rejected
    : band === "accept"
      ? undefined
      : winner.quality < PICK_ACCEPT_QUALITY
        ? qualityReason(winner.row.score, winner.quality)
        : winner.confidence < PICK_ACCEPT_CONF
          ? `confidence ${Math.round(winner.confidence * 100)}`
          : "close second";
  return {
    key: winner.row.key,
    url: winner.row.url,
    confidence: winner.confidence,
    quality: winner.quality,
    band,
    source: "auto",
    spoiler: role === "rear_3_4" ? winner.row.score.spoilerVisible : undefined,
    reason,
  };
}

function shotsAgree(a: PhotoScore, b: PhotoScore, role: "front_3_4" | "rear_3_4" | "seats"): boolean {
  if (a.role !== b.role) return false;
  if (a.overlay !== b.overlay && (a.overlay === "heavy" || b.overlay === "heavy")) return false;
  if (role === "rear_3_4") {
    const left = normalizeSpoiler(a.spoilerVisible);
    const right = normalizeSpoiler(b.spoilerVisible);
    if (left !== "unclear" && right !== "unclear" && left !== right) return false;
  }
  return true;
}

function normalizeSpoiler(reading: SpoilerReading): SpoilerReading {
  if (reading === "yes") return "raised";
  if (reading === "no") return "none";
  return reading;
}

function emptyScore(i: number): PhotoScore {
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

function roofViewRank(view: RoofView | undefined): number {
  if (view === "high") return 2;
  if (view === "low") return 1;
  return 0;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}
