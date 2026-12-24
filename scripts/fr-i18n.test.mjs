import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel, rewrite = (s) => s) {
  const src = rewrite(readFileSync(new URL(rel, root), "utf8"));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "fr-i18n-"));
writeFileSync(join(dir, "locale.mjs"), compile("src/lib/i18n/locale.ts"));
writeFileSync(
  join(dir, "copy.mjs"),
  compile("src/lib/i18n/copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(
  join(dir, "format.mjs"),
  compile("src/lib/i18n/format.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(
  join(dir, "paths.mjs"),
  compile("src/lib/i18n/paths.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(join(dir, "variant.mjs"), compile("src/lib/analytics/variant.ts"));
writeFileSync(
  join(dir, "heritage.mjs"),
  compile("src/lib/i18n/heritage-copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);

const copy = await import(pathToFileURL(join(dir, "copy.mjs")).href);
const format = await import(pathToFileURL(join(dir, "format.mjs")).href);
const paths = await import(pathToFileURL(join(dir, "paths.mjs")).href);
const variant = await import(pathToFileURL(join(dir, "variant.mjs")).href);
const heritage = await import(pathToFileURL(join(dir, "heritage.mjs")).href);

test("French dictionary covers every English key and avoids rental wording", () => {
  for (const key of copy.copyKeys()) {
    assert.equal(typeof copy.COPY.fr[key], "string", key);
    assert.ok(copy.COPY.fr[key].length > 0, key);
  }
  const french = Object.values(copy.COPY.fr).join("\n");
  assert.equal(/\blocation\b/i.test(french), false);
  assert.equal(/\blouer\b/i.test(french), false);
  assert.equal(copy.COPY.fr.leaseCta, "Crédit-bail");
  assert.equal(copy.COPY.fr.applyNow, "Faire une demande");
  assert.equal(copy.COPY.fr.plusApplicableTax, "plus taxes applicables");
  assert.equal(copy.COPY.fr.residual, "Valeur résiduelle");
  assert.equal(copy.COPY.fr.downPayment, "Mise de fonds");
  assert.equal(copy.COPY.fr.perMo, "/mois");
});

test("Quebec number formatting", () => {
  assert.equal(format.formatCadExactLocale(467786, "fr").replace(/\u00a0/g, " "), "4 677,86 $");
  assert.equal(format.formatNumberLocale(1200, "fr").replace(/\u00a0/g, " "), "1 200");
  assert.equal(format.formatCadExactLocale(467786, "en"), "$ 4,677.86");
});

test("French URLs keep English query names and vehicle path", () => {
  assert.equal(paths.homePath("fr"), "/fr");
  assert.equal(paths.vehiclePathFor("fr", "ferrari-296", "?make=Ferrari"), "/fr/vehicle/ferrari-296?make=Ferrari");
  assert.equal(paths.equivalentPath("/?make=Porsche&q=GT", "fr"), "/fr?make=Porsche&q=GT");
  assert.equal(paths.equivalentPath("/vehicle/abc?year=2022", "fr"), "/fr/vehicle/abc?year=2022");
  assert.equal(paths.equivalentPath("/fr/confidentialite", "en"), "/privacy");
  assert.equal(paths.equivalentPath("/fr/pourquoi-le-credit-bail", "en"), "/why-lease");
  assert.equal(paths.equivalentPath("/lp/heritage", "fr"), "/fr/lp/heritage");
  assert.equal(paths.slugFromAnyVehiclePath("/fr/vehicule/abc"), "abc");
});

test("landing variant and language paths", () => {
  assert.equal(variant.variantFromPath("/"), "payment");
  assert.equal(variant.variantFromPath("/fr"), "payment");
  assert.equal(variant.variantFromPath("/lp/heritage"), "heritage");
  assert.equal(variant.variantFromPath("/fr/lp/heritage"), "heritage");
});

test("heritage copy keeps verify markers and avoids rental wording", () => {
  const french = Object.values(heritage.HERITAGE_COPY.fr).join("\n");
  assert.equal(/\blouer\b/i.test(french), false);
  assert.match(heritage.HERITAGE_COPY.en.focusBody, /\[VERIFY:/);
  assert.match(heritage.HERITAGE_COPY.fr.secureBody, /\[VERIFY/);
  const sitemap = readFileSync(new URL("../src/routes/sitemap[.]xml.ts", import.meta.url), "utf8");
  assert.equal(sitemap.includes("/lp/heritage"), false);
  assert.match(sitemap, /\/fr\/vehicle\//);
});
