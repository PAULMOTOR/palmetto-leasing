/** Parse helpers for studio-tile vision QA. No network, no secrets. */

export type QaContent = string | { type?: string; text?: string }[] | null | undefined;

export function qaMessageText(content: QaContent): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("\n")
    .trim();
}

export function parseQaJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Pass only when the structured flags pass and the reason names no concrete defect. */
export function threeQuarterVerdictFromFlags(parsed: Record<string, unknown>): boolean {
  const flagsPass =
    parsed.noseLowerLeft === true &&
    (parsed.elevatedThreeQuarter === true ||
      (parsed.fasciaReadable === true &&
        parsed.sideVisible === true &&
        parsed.wheelsVisible === true &&
        parsed.noseLowerLeft === true)) &&
    parsed.sideVisible === true &&
    parsed.wheelsVisible === true &&
    parsed.fasciaReadable === true &&
    parsed.wrongBody !== true &&
    parsed.inverted !== true &&
    parsed.horizonLine !== true &&
    parsed.jaggedHalo !== true &&
    parsed.photoMismatch !== true;
  return flagsPass && !reasonNamesConcreteDefect(String(parsed.reason || ""));
}

/** A positive reason does not fail the tile. A named defect does, even if a flag was left unset. */
export function reasonNamesConcreteDefect(reason: string): boolean {
  return /photo mismatch|hard horizon|jagged halo|wrong body|inverted|cut[- ]?off|pure top-down|straight-down|eye-level|collage|invented|wrong generation|not this car/i.test(
    reason,
  );
}

export function clipQaLog(value: string, max = 240): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}
