/**
 * Score gallery photos into Front 3/4, Rear 3/4, and Seats.
 * Filename hints are never the winner. Vision scores decide.
 */
import { imageIdentityKey } from "../leasing/gallery.ts";

export type PhotoRole = "front_3_4" | "rear_3_4" | "seats" | "other" | "junk";
export type SpoilerReading = "raised" | "lip" | "none" | "unclear" | "yes" | "no";
export type PickBand = "accept" | "weak" | "missing";
export type PickSource = "auto" | "admin" | "confirmed";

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
};

export type SlotPick = {
  key: string;
  url: string;
  confidence: number;
  quality: number;
  band: PickBand;
  source: PickSource;
  spoiler?: SpoilerReading;
};

export type TilePicks = {
  fingerprint: string;
  spoiler: SpoilerReading;
  front?: SlotPick;
  rear?: SlotPick;
  seats?: SlotPick;
  needs?: string;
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

export function bandFor(confidence: number, quality: number, gap: number): PickBand {
  if (confidence < PICK_WEAK_CONF || quality < PICK_WEAK_QUALITY) return "missing";
  if (confidence >= PICK_ACCEPT_CONF && quality >= PICK_ACCEPT_QUALITY && gap >= PICK_GAP) return "accept";
  return "weak";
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
  const rear = choose(rows, "rear_3_4", used);
  const seats = choose(rows, "seats", used);
  const needs = needsLabel(front, rear);
  return {
    fingerprint: galleryFingerprint(candidates.map((c) => c.url)),
    spoiler: rear?.spoiler || "unclear",
    front,
    rear,
    seats,
    needs,
  };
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

export function needsLabel(front?: SlotPick, rear?: SlotPick): string {
  const missingFront = !slotAccepted(front);
  const missingRear = !slotAccepted(rear);
  if (missingFront && missingRear) return "Needs Front 3/4 and Rear 3/4";
  if (missingFront) return "Needs Front 3/4";
  if (missingRear) return "Needs Rear 3/4";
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
  return picks.fingerprint === galleryFingerprint(urls);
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
  const band = winner.rejected ? "missing" : bandFor(winner.confidence, winner.quality, gap);
  return {
    key: winner.row.key,
    url: winner.row.url,
    confidence: winner.confidence,
    quality: winner.quality,
    band,
    source: "auto",
    spoiler: role === "rear_3_4" ? winner.row.score.spoilerVisible : undefined,
  };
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

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}
