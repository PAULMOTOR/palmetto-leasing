/**
 * Reuse stored photo picks until the gallery changes or an admin overrides a slot.
 */
import {
  galleryFingerprint,
  needsLabel,
  parseTilePicks,
  pickSlots,
  type SlotPick,
  type TilePicks,
} from "./photo-pick";
import { loadPhotoCandidates } from "./photo-candidates";
import { classifyGalleryThumbs } from "./photo-classify";

export async function ensureTilePicks(opts: {
  photos: string[];
  stored?: string;
  apiKey?: string;
}): Promise<{ picks: TilePicks; classified: boolean; error?: string; inputTokens?: number }> {
  const candidates = await loadPhotoCandidates(opts.photos);
  const fingerprint = galleryFingerprint(candidates.map((c) => c.url));
  const stored = parseTilePicks(opts.stored);
  if (stored && stored.fingerprint === fingerprint && (stored.front || stored.rear || stored.seats)) {
    return { picks: { ...stored, needs: needsLabel(stored.front, stored.rear) }, classified: false };
  }
  if (!opts.apiKey) {
    return {
      picks: stored || { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: "XAI_API_KEY not set",
    };
  }
  if (!candidates.length) {
    return {
      picks: { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: "No listing photos to identify",
    };
  }
  const classified = await classifyGalleryThumbs({
    thumbs: candidates.map((c) => c.thumb),
    apiKey: opts.apiKey,
  });
  if (!classified.ok) {
    return {
      picks: { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: classified.error,
    };
  }
  const picked = pickSlots(
    candidates.map((c) => ({ url: c.url, bytes: c.bytes, index: c.index })),
    classified.scores,
  );
  const merged = keepAdminSlots(picked, stored, fingerprint);
  return { picks: merged, classified: true, inputTokens: classified.inputTokens };
}

function keepAdminSlots(next: TilePicks, stored: TilePicks | null, fingerprint: string): TilePicks {
  if (!stored || stored.fingerprint !== fingerprint) return next;
  const front = keepSlot(next.front, stored.front);
  const rear = keepSlot(next.rear, stored.rear);
  const seats = keepSlot(next.seats, stored.seats);
  return {
    fingerprint,
    spoiler: rear?.spoiler || next.spoiler,
    front,
    rear,
    seats,
    needs: needsLabel(front, rear),
  };
}

function keepSlot(auto: SlotPick | undefined, prev: SlotPick | undefined): SlotPick | undefined {
  if (prev && (prev.source === "admin" || prev.source === "confirmed")) return prev;
  return auto;
}
