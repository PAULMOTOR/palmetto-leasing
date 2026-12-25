/** Drop blank and placeholder spec values such as "—" so detail tables stay useful. */

const EMPTY_SPEC = /^(?:[-–—]|n\/?a|na|none|null|unknown|unspecified|tbd|\.|\/)$/i;

export function specText(value: unknown): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || EMPTY_SPEC.test(text)) return "";
  return text;
}

export function visibleSpecRows(rows: Array<[string, unknown]>): Array<[string, string]> {
  const next: Array<[string, string]> = [];
  for (const [label, value] of rows) {
    const text = specText(value);
    if (text) next.push([label, text]);
  }
  return next;
}

export function specRowsOrListingFallback(
  specRows: Array<[string, string]>,
  fallback: Array<[string, unknown]>,
): Array<[string, string]> {
  if (specRows.length >= 2) return specRows;
  return visibleSpecRows(fallback);
}
