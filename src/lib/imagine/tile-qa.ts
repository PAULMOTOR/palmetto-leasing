/**
 * Cheap vision gate after Imagine. Reject inverted / 3/4 / wrong-generation
 * tiles so they never land on the catalog. A transport or parse failure is
 * unavailable, not a reject — the caller keeps a pixel-passing tile and retries.
 */
import type { ThumbSubject } from "./thumb-prompt";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import jpeg from "jpeg-js";
import { clipQaLog, parseQaJson, qaMessageText, reasonNamesConcreteDefect, threeQuarterVerdictFromFlags, type QaContent } from "./tile-qa-parse";

export type TileQa = {
  ok: boolean;
  inverted: boolean;
  notOverhead: boolean;
  wrongBody: boolean;
  noseDown: boolean;
  slightFront: boolean;
  rearWing: boolean;
  unavailable: boolean;
  reason: string;
  noseLowerLeft?: boolean;
  elevatedThreeQuarter?: boolean;
  sideVisible?: boolean;
  wheelsVisible?: boolean;
  fasciaReadable?: boolean;
  horizonLine?: boolean;
  jaggedHalo?: boolean;
  photoMismatch?: boolean;
};

export type TilePose = "overhead" | "three-quarter-v2";

const QA_TIMEOUT_MS = 25_000;
const QA_MODELS = ["grok-4.5", "grok-4.7"] as const;

function unavailable(reason: string): TileQa {
  return {
    ok: false,
    inverted: false,
    notOverhead: false,
    wrongBody: false,
    noseDown: false,
    slightFront: false,
    rearWing: false,
    unavailable: true,
    reason,
  };
}

export async function reviewStudioTile(opts: {
  tileDataUri: string;
  car: ThumbSubject;
  apiKey: string;
  pose?: TilePose;
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no";
  /** Dealer photos. The QA call compares the render with these, not with the listing title. */
  sourcePhotos?: { front?: string; rear?: string; roof?: string; rearKind?: "rear_3_4" | "rear_fallback" | "side" | "none" };
  topSurfaceFacts?: string;
  topSurface?: {
    facts?: string;
    stripes?: "yes" | "none" | "unclear";
    stripeColour?: string;
    rearDeck?: "glass" | "louvres" | "unclear";
    variant?: string;
  };
}): Promise<TileQa> {
  const preview = shrinkForQa(opts.tileDataUri);
  if (!preview) {
    console.error("[tile-qa] unavailable", { status: 0, message: "preview-unreadable" });
    return unavailable("qa-unavailable");
  }

  const label = vehicleDisplayTitle(opts.car);
  const listedCabin = (opts.car.interiorColor || "").trim();
  const yellowCabinOk = /yellow|giallo|crema|tan|beige|saddle|cognac/i.test(listedCabin);
  const cabinQa = yellowCabinOk
    ? ""
    : ` Reject a clearly yellow or cream cabin through the windshield (invented interior). `;

  let lastStatus = 0;
  let lastMessage = "no-attempt";

  for (const model of QA_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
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
            max_completion_tokens: 420,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: opts.pose === "three-quarter-v2"
                      ? threeQuarterQaPrompt(label, cabinQa, opts.rearSpoiler, opts.sourcePhotos, opts.topSurfaceFacts, opts.topSurface)
                      : `QA a Palmetto studio tile of this exact ${label}. It MUST be an overhead boom still of ONE car on a seamless light floor. ` +
                      `The car is right-side up (wheels toward the floor of the scene, roof to camera) with its NOSE pointing to the BOTTOM edge of the square. ` +
                      `Reject if: the car is inverted/upside-down, nose points to the top, it is a 3/4 or side hero, a collage, a different generation/body, or the paint is obviously not a real photo of this car (grey plate leak, invented two-tone). ` +
                      `If the listed car is a 911, coupe, spider, or sports car, reject any SUV/crossover including a Lamborghini Urus. ` +
                      `If the listed car is a Mercedes G-Class / G-Wagen, reject a rounded Urus-like rear, fastback wing, or Y headlights — it must stay boxy with a flat roof. ` +
                      cabinQa +
                      `Reject if bumpers or mirrors are clipped off the square. ` +
                      `Also say whether the camera is a slight front angle with the front fascia, headlights, and bumper readable, not a pure top-down. slightFront must be true only when that fascia is readable. ` +
                      raisedWingQaRule(opts.rearSpoiler) +
                      `Return ONLY JSON: {"ok":boolean,"inverted":boolean,"notOverhead":boolean,"wrongBody":boolean,"noseDown":boolean,"slightFront":boolean,"rearWing":boolean,"reason":string}`,
                  },
                  { type: "text", text: "Studio render" },
                  { type: "image_url", image_url: { url: preview, detail: "low" } },
                  ...sourcePhotoParts(opts.sourcePhotos),
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(QA_TIMEOUT_MS),
        });
        lastStatus = res.status;
        const raw = await res.text();
        if (!res.ok) {
          lastMessage = clipQaLog(raw || `HTTP ${res.status}`);
          console.error("[tile-qa] unavailable", {
            status: res.status,
            model,
            attempt: attempt + 1,
            message: lastMessage,
          });
          if (res.status === 404 || /model/i.test(lastMessage)) break;
          continue;
        }
        let json: {
          choices?: { finish_reason?: string; message?: { content?: QaContent } }[];
        } | null = null;
        try {
          json = JSON.parse(raw) as {
            choices?: { finish_reason?: string; message?: { content?: QaContent } }[];
          };
        } catch {
          lastMessage = "response-not-json";
          console.error("[tile-qa] unavailable", {
            status: res.status,
            model,
            attempt: attempt + 1,
            message: lastMessage,
          });
          continue;
        }
        const choice = json?.choices?.[0];
        const text = qaMessageText(choice?.message?.content);
        const parsed = parseQaJson(text);
        if (!parsed) {
          lastMessage = clipQaLog(
            `unparsed finish=${choice?.finish_reason || "unknown"} content=${text || "(empty)"}`,
          );
          console.error("[tile-qa] unavailable", {
            status: res.status,
            model,
            attempt: attempt + 1,
            message: lastMessage,
          });
          continue;
        }
        if (opts.pose === "three-quarter-v2") {
          const noseLowerLeft = parsed.noseLowerLeft === true;
          // A 35–45 degree elevated three-quarter still shows the fascia, flank, and wheels.
          // Do not reject that view just because the model called it overhead.
          const elevatedThreeQuarter =
            parsed.elevatedThreeQuarter === true ||
            (parsed.fasciaReadable === true && parsed.sideVisible === true && parsed.wheelsVisible === true && parsed.noseLowerLeft === true);
          const sideVisible = parsed.sideVisible === true;
          const wheelsVisible = parsed.wheelsVisible === true;
          const fasciaReadable = parsed.fasciaReadable === true;
          const wrongBody = parsed.wrongBody === true;
          const inverted = parsed.inverted === true;
          const horizonLine = parsed.horizonLine === true;
          const jaggedHalo = parsed.jaggedHalo === true;
          const photoMismatch = parsed.photoMismatch === true;
          const reason = String(parsed.reason || "");
          const ok = threeQuarterVerdictFromFlags({
            ...parsed,
            noseLowerLeft,
            elevatedThreeQuarter,
            sideVisible,
            wheelsVisible,
            fasciaReadable,
            wrongBody,
            inverted,
            horizonLine,
            jaggedHalo,
            photoMismatch,
            reason,
          });
          if (ok && parsed.ok === false) {
            console.info("[tile-qa] unexplained ok:false", { reason: clipQaLog(reason) });
          }
          return {
            ok,
            inverted,
            notOverhead: !elevatedThreeQuarter,
            wrongBody,
            noseDown: noseLowerLeft,
            slightFront: fasciaReadable,
            rearWing: parsed.rearWing === true,
            unavailable: false,
            noseLowerLeft,
            elevatedThreeQuarter,
            sideVisible,
            wheelsVisible,
            fasciaReadable,
            horizonLine,
            jaggedHalo,
            photoMismatch,
            reason: String(
              parsed.reason ||
                (ok ? "pass" : photoMismatch ? "photo mismatch" : horizonLine ? "hard horizon" : jaggedHalo ? "jagged halo" : "pose mismatch"),
            ).slice(0, 180),
          };
        }
        const inverted = parsed.inverted === true || parsed.noseDown === false;
        const notOverhead = parsed.notOverhead === true || parsed.slightFront === false;
        const wrongBody = parsed.wrongBody === true;
        const noseDown = parsed.noseDown !== false && !inverted;
        const slightFront = parsed.slightFront === true && !notOverhead;
        const ok = parsed.ok !== false && !inverted && !notOverhead && !wrongBody && noseDown && slightFront;
        return {
          ok,
          inverted,
          notOverhead,
          wrongBody,
          noseDown,
          slightFront,
          rearWing: parsed.rearWing === true,
          unavailable: false,
          reason: String(parsed.reason || (ok ? "pass" : "rejected")).slice(0, 180),
        };
      } catch (err) {
        lastStatus = 0;
        lastMessage = clipQaLog(err instanceof Error ? err.message : String(err));
        console.error("[tile-qa] unavailable", {
          status: lastStatus,
          model,
          attempt: attempt + 1,
          message: lastMessage,
        });
      }
    }
  }

  console.error("[tile-qa] unavailable", {
    status: lastStatus,
    message: lastMessage,
  });
  return unavailable("qa-unavailable");
}

function raisedWingQaRule(
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no",
): string {
  const reading =
    rearSpoiler === "lip"
      ? ` The rear photo was classified as a factory lip or ducktail. `
      : rearSpoiler === "none" || rearSpoiler === "no"
        ? ` The rear photo was classified as having no raised wing. `
        : rearSpoiler === "raised" || rearSpoiler === "yes"
          ? ` The rear photo was classified as showing a raised wing on stalks. `
          : ` `;
  return (
    reading +
    `rearWing is true ONLY when a tall wing stands above the deck on visible uprights or stalks, with air between the wing plane and the body. ` +
    `A factory integrated lip, ducktail, raised spoiler deck, or Competizione-style aero lip that sits on the body is NOT a raised wing — set rearWing false for those. ` +
    `If you only see a lip or ducktail, rearWing must be false. `
  );
}

function sourcePhotoParts(photos?: { front?: string; rear?: string; roof?: string }): Record<string, unknown>[] {
  const parts: Record<string, unknown>[] = [];
  if (photos?.front) {
    parts.push({ type: "text", text: "Dealer front photo. This photo is the source of truth." });
    parts.push({ type: "image_url", image_url: { url: photos.front, detail: "low" } });
  }
  if (photos?.rear) {
    parts.push({ type: "text", text: "Dealer rear photo. This photo is the source of truth." });
    parts.push({ type: "image_url", image_url: { url: photos.rear, detail: "low" } });
  }
  if (photos?.roof && photos.roof !== photos.front && photos.roof !== photos.rear) {
    parts.push({ type: "text", text: "Dealer photo with the highest camera angle. Use it for the roof, hood, and stripes." });
    parts.push({ type: "image_url", image_url: { url: photos.roof, detail: "low" } });
  }
  return parts;
}

function threeQuarterQaPrompt(
  label: string,
  cabinQa: string,
  rearSpoiler?: "raised" | "lip" | "none" | "unclear" | "yes" | "no",
  sourcePhotos?: { front?: string; rear?: string; roof?: string; rearKind?: "rear_3_4" | "rear_fallback" | "side" | "none" },
  topSurfaceFacts?: string,
  topSurface?: {
    facts?: string;
    stripes?: "yes" | "none" | "unclear";
    stripeColour?: string;
    rearDeck?: "glass" | "louvres" | "unclear";
    variant?: string;
  },
): string {
  const factsLine = topSurfaceFacts || topSurface?.facts || "";
  const stripeRule =
    topSurface?.stripes === "yes"
      ? `Stored facts say stripes: yes${topSurface.stripeColour ? `, colour ${topSurface.stripeColour}` : ""}. If the render shows those stripes, that feature agrees. Do not set photoMismatch because the stripes exist. `
      : topSurface?.stripes === "none"
        ? `Stored facts say stripes: none. Set photoMismatch true only if the render adds stripes and both the facts and the photos show no stripes. `
        : "";
  const deckRule =
    topSurface?.rearDeck === "louvres"
      ? `Stored facts say the rear deck is louvres, not glass. `
      : topSurface?.rearDeck === "glass"
        ? `Stored facts say the rear deck has glass. `
        : "";
  const photoRule = sourcePhotos?.front || sourcePhotos?.rear || sourcePhotos?.roof
    ? `The images after the studio render are the dealer photos of this listed car. The stored top-surface facts are authoritative. They override the listing title "${label}", a partial photo angle, and any idea of what this model usually looks like. ` +
      `Set photoMismatch true only when the render contradicts BOTH the stored facts AND the dealer photos. Name the feature and say what the facts and the photos show versus the render. ` +
      `Features to compare: roof or rear-deck stripes or livery, rear glass versus a louvred rear deck, a hood blade, a wing or lip, wheels, or paint colour. ` +
      `If the stored facts and the render agree on a feature, photoMismatch must stay false for that feature. ` +
      `A photo angle that hides the roof is not a contradiction of the facts. ` +
      `Do not replace the stored stripe description with a thinner stripe seen in one photo. ` +
      `A regular version of the listed model may usually have rear glass or no stripes. Ignore that. ` +
      stripeRule +
      deckRule +
      (factsLine ? `Stored top-surface facts, authoritative: ${factsLine}. ` : "") +
      (sourcePhotos?.rearKind === "side" || sourcePhotos?.rearKind === "none"
        ? `No rear-facing dealer photo was available. Check the wing and rear deck only against what the provided photos actually show. Do not set photoMismatch because a rear detail is hidden. `
        : "")
    : `No dealer photos were attached. Do not invent a mismatch from the listing title. Set photoMismatch false unless the render is obviously not this car. `;
  return (
    `QA a Palmetto studio tile. The listing title is ${label}, but the dealer photos decide identity. It MUST be the locked three-quarter v2 pose of ONE car on a seamless light floor. ` +
    `Camera about 32 to 45 degrees above the floor, turned 38 degrees toward the car's left side, so the front and the car's LEFT flank are visible. The left flank is on the viewer's right. ` +
    `The long axis runs on a diagonal of about 40 degrees from vertical. The nose tip points toward the LOWER-LEFT corner and the tail points toward the UPPER-RIGHT corner. ` +
    `Visible: front fascia, both headlights, front bumper and hood from above; full left-side profile with front-left and rear-left wheels and the left door; roof and part of the rear deck. The right flank is mostly hidden. ` +
    `elevatedThreeQuarter is true when the camera is about 35 to 45 degrees above the floor and the roof, hood, and front fascia are all visible. That view is not a pure top-down and not an overhead. ` +
    `Set elevatedThreeQuarter false only for a straight-down roof view with no readable fascia, or an eye-level view. ` +
    `Reject a pure top-down, straight-down, or eye-level view, a nose pointing straight down or to the bottom edge, a view of the right flank instead of the left, a side view with no fascia, an inverted car, a collage, or a cut-off bumper or mirror. ` +
    `The background MUST be a seamless infinity cove: wall and floor blend in one smooth gradient. Set horizonLine true if you see a hard wall/floor line, horizon, or wall corner. ` +
    `Set jaggedHalo true if the car has a stair-stepped cut-out edge, a hard grey halo band, or a pasted-on shadow. The car must sit on the floor with a soft contact shadow. ` +
    cabinQa +
    raisedWingQaRule(rearSpoiler) +
    photoRule +
    `Return ONLY JSON: {"ok":boolean,"inverted":boolean,"wrongBody":boolean,"noseLowerLeft":boolean,"elevatedThreeQuarter":boolean,"sideVisible":boolean,"wheelsVisible":boolean,"fasciaReadable":boolean,"rearWing":boolean,"horizonLine":boolean,"jaggedHalo":boolean,"photoMismatch":boolean,"reason":string}`
  );
}

/** 384px jpeg so vision stays cheap. */
function shrinkForQa(dataUri: string): string | null {
  if (!dataUri.startsWith("data:image/jpeg") && !dataUri.startsWith("data:image/jpg")) {
    return dataUri.startsWith("data:image/") ? dataUri : null;
  }
  const comma = dataUri.indexOf(",");
  if (comma < 0) return null;
  try {
    const buf = Buffer.from(dataUri.slice(comma + 1), "base64");
    const decoded = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 32 });
    if (!decoded?.data || decoded.width < 32) return dataUri;
    const side = 384;
    const out = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++) {
      const sy = Math.min(decoded.height - 1, Math.floor((y / side) * decoded.height));
      for (let x = 0; x < side; x++) {
        const sx = Math.min(decoded.width - 1, Math.floor((x / side) * decoded.width));
        const si = (sy * decoded.width + sx) * 4;
        const di = (y * side + x) * 4;
        out[di] = decoded.data[si]!;
        out[di + 1] = decoded.data[si + 1]!;
        out[di + 2] = decoded.data[si + 2]!;
        out[di + 3] = 255;
      }
    }
    const encoded = jpeg.encode({ data: out, width: side, height: side }, 70);
    if (!encoded?.data?.length) return dataUri;
    return `data:image/jpeg;base64,${Buffer.from(encoded.data).toString("base64")}`;
  } catch {
    return dataUri;
  }
}
