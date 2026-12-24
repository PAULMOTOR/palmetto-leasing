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

export function clipQaLog(value: string, max = 240): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}
