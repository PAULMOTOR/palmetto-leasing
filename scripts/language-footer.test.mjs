import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");

test("language switch lives in the footer and keeps equivalent paths", () => {
  const header = read("src/components/layout/header.tsx");
  const footer = read("src/components/layout/footer.tsx");
  const copy = read("src/lib/i18n/copy.ts");
  const paths = read("src/lib/i18n/paths.ts");
  const head = read("src/lib/i18n/head.ts");
  const sitemap = read("src/routes/sitemap[.]xml.ts");

  assert.doesNotMatch(header, /LanguageSwitch/);
  assert.doesNotMatch(header, /languageFr/);
  assert.doesNotMatch(header, /languageEn/);
  assert.match(header, /whyLease/);
  assert.match(footer, /switchPath\(otherLocale\)/);
  assert.match(footer, /languageFooter/);
  assert.match(copy, /languageFooter: "Français"/);
  assert.match(copy, /languageFooter: "English"/);
  assert.match(paths, /Query strings stay intact/);
  assert.match(head, /hreflang/);
  assert.match(sitemap, /\/fr/);
});
