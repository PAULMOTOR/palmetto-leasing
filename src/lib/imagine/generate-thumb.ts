/**
 * Hero-shot studio tile: front 3/4, rear 3/4, and seats when accepted.
 * No camera plate. Front and rear are required.
 */
import {
  buildThumbEditPrompt,
  buildThreeQuarterPrompt,
  OVERHEAD_PROMPT_REV,
  STUDIO_PROMPT_REV,
  THREE_QUARTER_PROMPT_REV,
  type ThumbSubject,
} from "./thumb-prompt";
import { persistImagineResult } from "./persist-image";
import { qcNewStudioTile, qcThreeQuarterCompositeFallback, type TileQcVerdict } from "./tile-qc";
import { ensureTilePicks } from "./ensure-picks";
import { fetchListingImageDataUri } from "./listing-photo-fetch";
import { galleryImageUrl, xaiImageFetchFailed } from "./photo-candidates";
import { highestRoofPhotoIndex, slotReadyForRender, type TilePicks, type TopSurfaceFacts } from "./photo-pick";
import { studioTemplate34DataUri, studioTemplateDataUri } from "./studio-template";

export { OVERHEAD_PROMPT_REV, THREE_QUARTER_PROMPT_REV };
export { STUDIO_PROMPT_REV } from "./thumb-prompt";

export type ImagineThumbResult = {
  ok: boolean;
  url?: string;
  b64?: string;
  mode: "edit" | "generate" | "skipped" | "error" | "rejected";
  source?: "photographed" | "inferred";
  error?: string;
  qa?: string;
  rev?: string;
  tileQc?: string;
  tileQcReason?: string;
  tileQcAction?: string;
  picks?: TilePicks;
  tileNeeds?: string;
};

type XaiImageResponse = {
  data?: { url?: string; b64_json?: string }[];
  error?: { message?: string } | string;
  message?: string;
};

const EDIT_URL = "https://api.x.ai/v1/images/edits";
const MODEL = "grok-imagine-image-quality";
const RENDER_ATTEMPTS = 2;

export async function generateVehicleThumbnail(opts: {
  car: ThumbSubject;
  referencePhotoUrls?: string[];
  publicOrigin?: string;
  listingPhotosArePlaceholder?: boolean;
  identityDataUris?: { front: string; rear: string; interior?: string };
  storedPicks?: string;
  spoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  forcePicks?: boolean;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
  /** Current live tile. A dark or slightly tight raw replaces it only when the raw cove is lighter or equal. */
  liveTileUrl?: string;
  /** Test hook. Production callers leave this unset. Does not write tiles. */
  onAttempt?: (info: { attempt: number; rawDataUri: string; qc: import("./tile-qc").TileQcVerdict }) => void;
}): Promise<ImagineThumbResult> {
  const key = process.env.XAI_API_KEY?.trim();
  if (!key) return { ok: false, mode: "skipped", error: "XAI_API_KEY not set" };

  try {
    if (opts.identityDataUris?.front && opts.identityDataUris.rear) {
      return paintHero({
        car: opts.car,
        key,
        front: opts.identityDataUris.front,
        rear: opts.identityDataUris.rear,
        seats: opts.identityDataUris.interior,
        spoiler: opts.spoiler || "unclear",
        fromUploads: true,
        vehicle: opts.vehicle,
        onAttempt: opts.onAttempt,
      });
    }

    if (opts.listingPhotosArePlaceholder) {
      return { ok: false, mode: "skipped", error: "No actual dealer photography" };
    }
    const photos = opts.referencePhotoUrls || [];
    if (!photos.length) return { ok: false, mode: "error", error: "No listing photos to render from" };

    const ensured = await ensureTilePicks({
      photos,
      stored: opts.storedPicks,
      apiKey: key,
      force: opts.forcePicks,
      vehicle: opts.vehicle,
    });
    const picks = ensured.picks;
    if (!slotReadyForRender(picks.front, "front")) {
      const needs = picks.needs || "Needs Front 3/4";
      return { ok: false, mode: "rejected", error: needs, qa: needs, picks, tileNeeds: needs, rev: STUDIO_PROMPT_REV };
    }
    const second = slotReadyForRender(picks.rear, "rear") ? picks.rear : picks.side;
    const painted = await paintHero({
      car: opts.car,
      key,
      front: galleryImageUrl(picks.front!.url, "render"),
      rear: second ? galleryImageUrl(second.url, "render") : galleryImageUrl(picks.front!.url, "render"),
      rearKind: picks.rearSource || (second ? "rear_3_4" : "none"),
      seats:
        slotReadyForRender(picks.seats, "seats") && picks.seats
          ? galleryImageUrl(picks.seats.url, "render")
          : undefined,
      spoiler: picks.spoiler || "unclear",
      topSurface: picks.topSurface,
      roofPhoto: roofPhotoUrl(photos, picks),
      liveTileUrl: opts.liveTileUrl,
      fromUploads: false,
      vehicle: opts.vehicle,
      onAttempt: opts.onAttempt,
    });
    return { ...painted, picks, tileNeeds: picks.needs || "" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, mode: "error", error: /aborted|load failed/i.test(msg) ? "Imagine timed out" : msg };
  }
}

/** Kept for rollback. Not used by Render or the crawler. */
export async function generateOverheadThumbnail(opts: {
  car: ThumbSubject;
  key: string;
  front: string;
  rear: string;
  seats?: string;
  spoiler: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  fromUploads: boolean;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
}): Promise<ImagineThumbResult> {
  return paintOverhead(opts);
}

/** Unused by default. Kept so a stored preview can still be inspected. */
export async function generateThreeQuarterPreview(opts: {
  car: ThumbSubject;
  referencePhotoUrls: string[];
  storedPicks?: string;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
}): Promise<ImagineThumbResult> {
  return generateVehicleThumbnail(opts);
}

const asImg = (url: string) => ({ url, type: "image_url" as const, detail: "high" as const });

async function downloadRenderPhotos(opts: {
  front: string;
  rear: string;
  seats?: string;
}): Promise<{ front: string; rear: string; seats?: string } | null> {
  const front = await fetchListingImageDataUri(opts.front);
  const rear = await fetchListingImageDataUri(opts.rear);
  if (!front || !rear) return null;
  const seats = opts.seats ? (await fetchListingImageDataUri(opts.seats)) || undefined : undefined;
  return { front, rear, seats };
}

async function paintHero(opts: {
  car: ThumbSubject;
  key: string;
  front: string;
  rear: string;
  rearKind?: "rear_3_4" | "rear_fallback" | "side" | "none";
  seats?: string;
  spoiler: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  topSurface?: TopSurfaceFacts;
  roofPhoto?: string;
  liveTileUrl?: string;
  fromUploads: boolean;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
  onAttempt?: (info: { attempt: number; rawDataUri: string; qc: import("./tile-qc").TileQcVerdict }) => void;
}): Promise<ImagineThumbResult> {
  return paintThreeQuarter(opts);
}

function roofPhotoUrl(photos: string[], picks: TilePicks): string | undefined {
  const index = highestRoofPhotoIndex(picks.scores || []);
  if (index == null) return undefined;
  const url = photos[index];
  return url ? galleryImageUrl(url, "render") : undefined;
}

async function paintThreeQuarter(opts: {
  car: ThumbSubject;
  key: string;
  front: string;
  rear: string;
  rearKind?: "rear_3_4" | "rear_fallback" | "side" | "none";
  seats?: string;
  spoiler: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  topSurface?: TopSurfaceFacts;
  roofPhoto?: string;
  liveTileUrl?: string;
  fromUploads: boolean;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
  onAttempt?: (info: { attempt: number; rawDataUri: string; qc: import("./tile-qc").TileQcVerdict }) => void;
}): Promise<ImagineThumbResult> {
  const studioIndex = opts.seats ? 3 : 2;
  const prompt = buildThreeQuarterPrompt(opts.car, {
    hasSeats: Boolean(opts.seats),
    studioIndex,
    spoiler: opts.spoiler,
    topSurface: opts.topSurface,
    rearKind: opts.rearKind,
  });
  let images = [asImg(opts.front), asImg(opts.rear)];
  if (opts.seats) images.push(asImg(opts.seats));
  images.push(asImg(studioTemplate34DataUri()));
  let imagePath = opts.front.startsWith("data:image/") ? "upload" : "remote-url";
  let rearForQc = opts.rear;
  let lastError = "Imagine failed";
  const attempts: { rawDataUri: string; qc: TileQcVerdict }[] = [];
  const qcOpts = () => ({
    car: opts.car,
    apiKey: opts.key,
    rearDataUri: rearForQc.startsWith("data:image/") ? rearForQc : undefined,
    rearSpoiler: opts.spoiler,
    pose: "three-quarter-v2" as const,
    sourcePhotos: {
      front: opts.front,
      rear: opts.rearKind === "none" ? undefined : rearForQc,
      roof: opts.roofPhoto,
      rearKind: opts.rearKind,
    },
    topSurfaceFacts: opts.topSurface?.facts,
    topSurface: opts.topSurface,
  });
  for (let attempt = 0; attempt < RENDER_ATTEMPTS; attempt++) {
    const dual = await callXai(
      { model: MODEL, prompt, aspect_ratio: "1:1", response_format: "b64_json", images },
      opts.key,
    );
    if (!dual.ok) {
      lastError = dual.error || "Imagine failed";
      if (imagePath === "remote-url" && xaiImageFetchFailed(lastError)) {
        const downloaded = await downloadRenderPhotos({ front: opts.front, rear: opts.rear, seats: opts.seats });
        if (downloaded) {
          imagePath = "download-fallback";
          rearForQc = downloaded.rear;
          images = [asImg(downloaded.front), asImg(downloaded.rear)];
          if (downloaded.seats) images.push(asImg(downloaded.seats));
          images.push(asImg(studioTemplate34DataUri()));
        }
      }
      console.info("[tile-render]", {
        vehicleId: opts.vehicle?.id || "",
        pose: "three-quarter-v2",
        imagePath,
        error: lastError,
      });
      continue;
    }
    const persisted = await persistImagineResult({ b64: dual.b64, url: dual.url });
    if (!("durableUrl" in persisted)) {
      lastError = persisted.error;
      continue;
    }
    const qc = await qcNewStudioTile({
      dataUri: persisted.durableUrl,
      ...qcOpts(),
    });
    attempts.push({ rawDataUri: persisted.durableUrl, qc });
    opts.onAttempt?.({ attempt: attempt + 1, rawDataUri: persisted.durableUrl, qc });
    console.info("[tile-render]", {
      vehicleId: opts.vehicle?.id || "",
      pose: "three-quarter-v2",
      imagePath,
    });
    console.info("[tile-qc]", {
      vehicleId: opts.vehicle?.id || "",
      slug: opts.vehicle?.slug || "",
      dealer: opts.vehicle?.dealer || "",
      pose: "three-quarter-v2",
      imagePath,
      status: qc.status,
      ok: qc.ok,
      reason: qc.reason,
      fill: qc.pixel?.fill ?? null,
      margin: qc.pixel?.minMargin ?? null,
      coveFar: qc.cove?.far ?? null,
      coveNear: qc.cove?.near ?? null,
      coveTint: qc.cove?.tint ?? null,
    });
    if (!qc.ok) {
      lastError = `QA: ${qc.reason}`;
      continue;
    }
    return acceptedTile(qc);
  }
  const salvage = attempts.filter((attempt) => salvageableRaw(attempt.qc));
  if (attempts.length === RENDER_ATTEMPTS && salvage.length === attempts.length) {
    const better = salvage.slice().sort((a, b) => coveLightness(b.qc) - coveLightness(a.qc))[0]!;
    console.info("[tile-cove]", {
      far: better.qc.cove?.far ?? null,
      near: better.qc.cove?.near ?? null,
      margin: better.qc.pixel?.minMargin ?? null,
      accepted: "lighter raw",
    });
    return acceptedTile({
      ...better.qc,
      ok: true,
      status: "pass",
      dataUri: better.rawDataUri,
      reason: `accepted lighter raw; far ${better.qc.cove?.far.toFixed(0)}; near ${better.qc.cove?.near.toFixed(0)}; ${better.qc.reason}`,
    });
  }
  const bothBackground =
    attempts.length === RENDER_ATTEMPTS && attempts.every((attempt) => attempt.qc.backgroundArtefact);
  if (bothBackground) {
    for (const attempt of attempts) {
      const fallback = await qcThreeQuarterCompositeFallback({
        dataUri: attempt.rawDataUri,
        ...qcOpts(),
      });
      if (fallback?.ok) return acceptedTile(fallback);
    }
  }
  return {
    ok: false,
    mode: /QA:/i.test(lastError) ? "rejected" : "error",
    error: lastError,
    qa: lastError.replace(/^QA:\s*/i, ""),
    rev: THREE_QUARTER_PROMPT_REV,
  };
}

/** After the retry, a moderate dark cove or a margin within 1% of target can still be kept. */
function salvageableRaw(qc: TileQcVerdict): boolean {
  if (!qc.vision?.ok || !qc.pixel || !qc.cove) return false;
  if (qc.cove.extreme) return false;
  if (qc.pixel.cutoff || qc.pixel.hardHorizon || qc.pixel.jaggedHalo) return false;
  if (qc.pixel.fill >= 0.97) return false;
  if (Math.abs(qc.pixel.centroidOffset.x) > 0.06 || Math.abs(qc.pixel.centroidOffset.y) > 0.06) return false;
  if (qc.pixel.minMargin < 0.06 - 0.01) return false;
  return qc.cove.dark || qc.pixel.minMargin < 0.06;
}

function coveLightness(qc: TileQcVerdict): number {
  return (qc.cove?.far || 0) + (qc.cove?.near || 0);
}

function acceptedTile(qc: TileQcVerdict): ImagineThumbResult {
  return {
    ok: true,
    url: qc.dataUri,
    mode: "edit",
    source: "photographed",
    qa: qc.reason,
    rev: THREE_QUARTER_PROMPT_REV,
    tileQc: qc.status,
    tileQcReason: qc.reason,
    tileQcAction: qc.action,
  };
}

async function paintOverhead(opts: {
  car: ThumbSubject;
  key: string;
  front: string;
  rear: string;
  seats?: string;
  spoiler: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  fromUploads: boolean;
  vehicle?: { id?: string; slug?: string; dealer?: string; listingUrl?: string };
}): Promise<ImagineThumbResult> {
  const studioIndex = opts.seats ? 3 : 2;
  const prompt = buildThumbEditPrompt(opts.car, {
    fromUploads: opts.fromUploads,
    hasRear: true,
    hasSeats: Boolean(opts.seats),
    studioIndex,
    spoiler: opts.spoiler,
  });
  let images = [asImg(opts.front), asImg(opts.rear)];
  if (opts.seats) images.push(asImg(opts.seats));
  images.push(asImg(studioTemplateDataUri()));
  let imagePath = opts.front.startsWith("data:image/") ? "upload" : "remote-url";
  let rearForQc = opts.rear;
  let lastError = "Imagine failed";
  for (let attempt = 0; attempt < RENDER_ATTEMPTS; attempt++) {
    const dual = await callXai(
      {
        model: MODEL,
        prompt,
        aspect_ratio: "1:1",
        response_format: "b64_json",
        images,
      },
      opts.key,
    );
    if (!dual.ok) {
      lastError = dual.error || "Imagine failed";
      if (imagePath === "remote-url" && xaiImageFetchFailed(lastError)) {
        const downloaded = await downloadRenderPhotos({ front: opts.front, rear: opts.rear, seats: opts.seats });
        if (downloaded) {
          imagePath = "download-fallback";
          rearForQc = downloaded.rear;
          images = [asImg(downloaded.front), asImg(downloaded.rear)];
          if (downloaded.seats) images.push(asImg(downloaded.seats));
          images.push(asImg(studioTemplateDataUri()));
        }
      }
      console.info("[tile-render]", {
        vehicleId: opts.vehicle?.id || "",
        pose: "overhead",
        imagePath,
        error: lastError,
      });
      continue;
    }
    const persisted = await persistImagineResult({ b64: dual.b64, url: dual.url });
    if (!("durableUrl" in persisted)) {
      lastError = persisted.error;
      continue;
    }
    const qc = await qcNewStudioTile({
      dataUri: persisted.durableUrl,
      car: opts.car,
      apiKey: opts.key,
      rearDataUri: rearForQc.startsWith("data:image/") ? rearForQc : undefined,
      rearSpoiler: opts.spoiler,
    });
    console.info("[tile-render]", {
      vehicleId: opts.vehicle?.id || "",
      pose: "overhead",
      imagePath,
    });
    console.info("[tile-qc]", {
      vehicleId: opts.vehicle?.id || "",
      slug: opts.vehicle?.slug || "",
      dealer: opts.vehicle?.dealer || "",
      imagePath,
      status: qc.status,
      ok: qc.ok,
      reason: qc.reason,
      fill: qc.pixel?.fill ?? null,
    });
    if (!qc.ok) {
      lastError = `QA: ${qc.reason}`;
      continue;
    }
    return {
      ok: true,
      url: qc.dataUri,
      mode: "edit",
      source: "photographed",
      qa: qc.reason,
      rev: OVERHEAD_PROMPT_REV,
      tileQc: qc.status,
      tileQcReason: qc.reason,
      tileQcAction: qc.action,
    };
  }
  return {
    ok: false,
    mode: /QA:/i.test(lastError) ? "rejected" : "error",
    error: lastError,
    qa: lastError.replace(/^QA:\s*/i, ""),
    rev: OVERHEAD_PROMPT_REV,
  };
}

async function callXai(
  body: Record<string, unknown>,
  key: string,
): Promise<{ ok: boolean; url?: string; b64?: string; error?: string }> {
  const res = await fetch(EDIT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40_000),
  });
  const text = await res.text();
  let json: XaiImageResponse | null = null;
  try {
    if (text) json = JSON.parse(text) as XaiImageResponse;
  } catch {
    return { ok: false, error: `HTTP ${res.status}` };
  }
  if (!res.ok) {
    const err = json?.error;
    return {
      ok: false,
      error:
        (typeof err === "object" && err?.message) ||
        (typeof err === "string" ? err : "") ||
        `HTTP ${res.status}`,
    };
  }
  const url = json?.data?.[0]?.url;
  const b64 = json?.data?.[0]?.b64_json;
  if (url || b64) return { ok: true, url, b64 };
  return { ok: false, error: "Empty Imagine response" };
}
