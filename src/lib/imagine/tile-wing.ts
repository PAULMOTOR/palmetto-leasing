/**
 * Wing check for a newly rendered studio tile.
 * A factory lip or ducktail is not a raised wing on stalks.
 */
import { decodeJpegDataUri, findCarBox, rearWingLikely } from "./tile-pixels.ts";
import { raisedWing } from "./photo-pick.ts";

export function inventedRearWing(
  tileDataUri: string,
  rearDataUri: string | undefined,
  visionWing: boolean,
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no",
): string | null {
  const tile = decodeJpegDataUri(tileDataUri);
  const pixelWing = Boolean(tile && rearWingLikely(tile));
  // A factory lip or ducktail often fools vision. Fail a lip car only when the
  // pixel check sees a tall dark slab standing above the deck.
  if (rearSpoiler === "lip") {
    return pixelWing ? "invented rear wing; rear photo shows a lip, not a raised wing" : null;
  }
  const tileWing = pixelWing || visionWing;
  if (!tileWing) return null;
  if (rearSpoiler === "none" || rearSpoiler === "no") return "invented rear wing; rear photo shows none";
  if (raisedWing(rearSpoiler)) return null;
  if (!rearDataUri) return null;
  const rear = decodeJpegDataUri(rearDataUri);
  if (!rear || !findCarBox(rear)) return null;
  if (rearWingLikely(rear)) return null;
  return "invented rear wing; source rear photo shows none";
}
