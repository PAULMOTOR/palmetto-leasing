/**
 * Writes the owner proofreading tables from the i18n dictionaries.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel, rewrite = (s) => s) {
  const src = rewrite(readFileSync(new URL(rel, root), "utf8"));
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "fr-copy-"));
writeFileSync(join(dir, "locale.mjs"), compile("src/lib/i18n/locale.ts"));
writeFileSync(
  join(dir, "copy.mjs"),
  compile("src/lib/i18n/copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);
writeFileSync(
  join(dir, "heritage.mjs"),
  compile("src/lib/i18n/heritage-copy.ts", (s) => s.replaceAll('from "./locale"', 'from "./locale.mjs"')),
);

const copy = await import(pathToFileURL(join(dir, "copy.mjs")).href);
const heritage = await import(pathToFileURL(join(dir, "heritage.mjs")).href);

function cell(value) {
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}

const lines = [
  "# French copy review",
  "",
  "Owner proofreading table for the Quebec Google Ads pages. English stays the live default.",
  "",
  "Terminology: lease/leasing is always **crédit-bail**. The Lease button is **Crédit-bail**. Apply now is **Faire une demande**. Residual is **valeur résiduelle**. Down payment is **mise de fonds**. The payment tax line is **plus taxes applicables**.",
  "",
];

for (const group of copy.COPY_GROUPS) {
  lines.push(`## ${group.page}`, "", "| Key | English | French |", "| --- | --- | --- |");
  for (const key of group.keys) {
    lines.push(`| \`${key}\` | ${cell(copy.COPY.en[key])} | ${cell(copy.COPY.fr[key])} |`);
  }
  lines.push("");
}

writeFileSync(new URL("../docs/fr-copy-review.md", import.meta.url), `${lines.join("\n")}\n`);

const heritageLines = [
  "# Heritage landing copy review",
  "",
  "Ad-only pages: `/lp/heritage` and `/fr/lp/heritage`. Not linked from nav, header, footer, or sitemap.",
  "",
  "Owner-confirmed heritage copy. The compact landing shows a landscape crop of `/brand/pmc-charter-1919.jpg` (sourced from https://paulmotorcompany.com/images/brand/pmc-charter-crop.jpg). The family photo `/brand/pmc-family.jpg` appears in the hero with the caption Five generations of the Paul family / Cinq générations de la famille Paul.",
  "",
  "| Key | English | French |",
  "| --- | --- | --- |",
];
for (const key of heritage.heritageKeys()) {
  heritageLines.push(
    `| \`${key}\` | ${cell(heritage.HERITAGE_COPY.en[key])} | ${cell(heritage.HERITAGE_COPY.fr[key])} |`,
  );
}
heritageLines.push("");
writeFileSync(new URL("../docs/heritage-copy-review.md", import.meta.url), `${heritageLines.join("\n")}\n`);
console.log("wrote docs/fr-copy-review.md and docs/heritage-copy-review.md");
