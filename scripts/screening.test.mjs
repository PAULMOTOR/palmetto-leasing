/**
 * Inventory screening rules approved by Jeremy Paul on Dec 24, 2026.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = new URL("..", import.meta.url);
function compile(rel) {
  const src = readFileSync(new URL(rel, root), "utf8");
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const dir = mkdtempSync(join(tmpdir(), "screening-"));
writeFileSync(join(dir, "makes.mjs"), compile("src/lib/leasing/makes.ts"));
writeFileSync(
  join(dir, "vehicle-label.mjs"),
  compile("src/lib/leasing/vehicle-label.ts").replaceAll('from "./makes"', 'from "./makes.mjs"'),
);
writeFileSync(
  join(dir, "screening.mjs"),
  compile("src/lib/leasing/screening.ts")
    .replaceAll('from "./makes"', 'from "./makes.mjs"')
    .replaceAll('from "./vehicle-label"', 'from "./vehicle-label.mjs"'),
);
const { classifyVehicle, isShopperEligible, SHOPPER_MIN_PRICE_CENTS, MERCEDES_ALLOW_MIN_CENTS } = await import(
  pathToFileURL(join(dir, "screening.mjs")).href
);

function tier(input) {
  return classifyVehicle(input).tier;
}

test("price floor is over $150,000 CAD", () => {
  assert.equal(SHOPPER_MIN_PRICE_CENTS, 15_000_000);
  assert.equal(
    isShopperEligible({
      year: 2022,
      make: "Ferrari",
      model: "812",
      trim: "Competizione",
      price_cents: 15_000_000,
    }),
    false,
  );
  assert.equal(
    isShopperEligible({
      year: 2022,
      make: "Ferrari",
      model: "812",
      trim: "Competizione",
      price_cents: 15_000_001,
    }),
    true,
  );
});

test("Unspecified Ferrari model is recovered from the dealer title", () => {
  const screened = classifyVehicle({
    year: 2008,
    make: "Ferrari",
    model: "Unspecified",
    trim: "- Rare Interior! US Car! Collector Grade!",
    title: "2008 Ferrari F430 Rare Interior - Rare Interior US Car Collector Grade",
    slug: "ferrari-of-alberta-2008-ferrari-f430-rare-interior-us-car-collector-grade-at-a09d20c7",
    transmission: "Automatic",
    price_cents: 128_800_000,
  });
  assert.equal(screened.tier, "A");
  assert.match(screened.reason, /2009 or earlier|430 Scuderia|F430|Ferrari/i);
});

test("Unspecified later Ferrari uses the title for Speciale vs base 458", () => {
  assert.equal(
    tier({
      year: 2015,
      make: "Ferrari",
      model: "Unspecified",
      trim: "Warranty!",
      title: "2015 Ferrari 458 Speciale",
      transmission: "Automatic",
    }),
    "A",
  );
  assert.equal(
    tier({
      year: 2015,
      make: "Ferrari",
      model: "Unspecified",
      trim: "",
      title: "2015 Ferrari 458 Italia",
      transmission: "Automatic",
    }),
    "B",
  );
});

test("air-cooled 911 is Tier A in 1998 and Tier B in 1999", () => {
  assert.equal(tier({ year: 1998, make: "Porsche", model: "911", trim: "Carrera" }), "A");
  assert.equal(tier({ year: 1999, make: "Porsche", model: "911", trim: "Carrera" }), "B");
  assert.equal(tier({ year: 1994, make: "Porsche", model: "993", trim: "Carrera" }), "A");
});

test("every modern 911 is Tier B unless a Tier A rule applies", () => {
  assert.equal(tier({ year: 2024, make: "Porsche", model: "911", trim: "Turbo S Coupe" }), "B");
  assert.equal(tier({ year: 2023, make: "Porsche", model: "911", trim: "Carrera 4S" }), "B");
  assert.equal(tier({ year: 2022, make: "Porsche", model: "911", trim: "Targa 4 GTS" }), "B");
  assert.equal(
    tier({ year: 2026, make: "Porsche", model: "911", trim: "GT3 Coupe with Touring Package" }),
    "A",
  );
  assert.equal(tier({ year: 2018, make: "Porsche", model: "911", trim: "GT2 RS" }), "A");
  assert.equal(tier({ year: 2023, make: "Porsche", model: "911", trim: "S/T" }), "A");
  assert.equal(tier({ year: 2011, make: "Porsche", model: "911", trim: "GT3 RS" }), "A");
});

test("non-GT 718 is excluded while 718 Spyder and GT4 are Tier A", () => {
  assert.equal(tier({ year: 2022, make: "Porsche", model: "718", trim: "Cayman GTS" }), "excluded");
  assert.equal(tier({ year: 2021, make: "Porsche", model: "718 Cayman", trim: "GT4" }), "A");
  assert.equal(tier({ year: 2020, make: "Porsche", model: "718", trim: "Spyder" }), "A");
  assert.equal(tier({ year: 2024, make: "Porsche", model: "718", trim: "Spyder RS" }), "A");
  assert.equal(tier({ year: 2023, make: "Porsche", model: "718 Cayman", trim: "GT4 RS" }), "A");
});

test("Porsche Cayenne Macan Taycan and Panamera are excluded", () => {
  assert.equal(tier({ year: 2024, make: "Porsche", model: "Cayenne", trim: "Turbo GT" }), "excluded");
  assert.equal(tier({ year: 2023, make: "Porsche", model: "Macan", trim: "GTS" }), "excluded");
  assert.equal(tier({ year: 2024, make: "Porsche", model: "Taycan", trim: "Turbo S" }), "excluded");
  assert.equal(tier({ year: 2022, make: "Porsche", model: "Panamera", trim: "Turbo S" }), "excluded");
});

test("Ferrari year, V12, specials, and manual rules", () => {
  assert.equal(tier({ year: 2009, make: "Ferrari", model: "California", trim: "" }), "A");
  assert.equal(tier({ year: 2010, make: "Ferrari", model: "California", trim: "" }), "B");
  assert.equal(tier({ year: 2022, make: "Ferrari", model: "812", trim: "Competizione" }), "A");
  assert.equal(tier({ year: 2016, make: "Ferrari", model: "F12", trim: "tdf" }), "A");
  assert.equal(tier({ year: 2015, make: "Ferrari", model: "458", trim: "Speciale" }), "A");
  assert.equal(tier({ year: 2014, make: "Ferrari", model: "458", trim: "Italia" }), "B");
  assert.equal(tier({ year: 2019, make: "Ferrari", model: "488", trim: "Pista" }), "A");
  assert.equal(tier({ year: 2024, make: "Ferrari", model: "SF90", trim: "Spider" }), "B");
  assert.equal(tier({ year: 2024, make: "Ferrari", model: "SF90", trim: "XX" }), "A");
  assert.equal(
    classifyVehicle({
      year: 2018,
      make: "Ferrari",
      model: "488",
      trim: "GTB",
      transmission: "Manual",
    }).reason,
    "Tier A: Manual Ferrari",
  );
  assert.equal(
    tier({
      year: 2018,
      make: "Ferrari",
      model: "488",
      trim: "GTB",
      specs_json: JSON.stringify({ transmission: "7-speed manual" }),
    }),
    "A",
  );
  assert.equal(
    tier({
      year: 2018,
      make: "Ferrari",
      model: "488",
      trim: "GTB",
      transmission: "Automatic",
    }),
    "B",
  );
});

test("Lamborghini 2010-or-earlier and specials vs later cars", () => {
  assert.equal(tier({ year: 2010, make: "Lamborghini", model: "Gallardo", trim: "LP560-4" }), "A");
  assert.equal(tier({ year: 2011, make: "Lamborghini", model: "Gallardo", trim: "LP560-4" }), "B");
  assert.equal(tier({ year: 2016, make: "Lamborghini", model: "Aventador", trim: "SV" }), "A");
  assert.equal(tier({ year: 2021, make: "Lamborghini", model: "Aventador", trim: "SVJ" }), "A");
  assert.equal(tier({ year: 2018, make: "Lamborghini", model: "Huracan", trim: "Performante" }), "A");
  assert.equal(tier({ year: 2022, make: "Lamborghini", model: "Huracan", trim: "STO" }), "A");
  assert.equal(tier({ year: 2021, make: "Lamborghini", model: "Huracan", trim: "EVO" }), "B");
  assert.equal(tier({ year: 2021, make: "Lamborghini", model: "Urus", trim: "" }), "B");
  assert.equal(tier({ year: 2025, make: "Lamborghini", model: "Revuelto", trim: "" }), "A");
  assert.equal(tier({ year: 2025, make: "Lamborghini", model: "Temerario", trim: "" }), "B");
});

test("standard G 63 is excluded and G-Class 4x4 squared is Tier A", () => {
  assert.equal(
    tier({ year: 2027, make: "Mercedes-Benz", model: "G-Class", trim: "G 63 AMG" }),
    "excluded",
  );
  assert.equal(
    tier({
      year: 2027,
      make: "Mercedes-Benz",
      model: "G-Class",
      trim: "G 63 AMG",
      price_cents: 24_999_999,
    }),
    "excluded",
  );
  assert.equal(
    tier({ year: 2022, make: "Mercedes-Benz", model: "G-Class", trim: "AMG G 63" }),
    "excluded",
  );
  assert.equal(
    tier({ year: 2022, make: "Mercedes-Benz", model: "G-Class", trim: "G 550 4x4²" }),
    "A",
  );
  assert.equal(
    tier({
      year: 2021,
      make: "Mercedes-Benz",
      model: "Unspecified",
      trim: "",
      title: "2021 Mercedes-Benz G 500 4x4 Squared",
    }),
    "A",
  );
});

test("Maybach is Tier B even when the model field says S-Class", () => {
  const screened = classifyVehicle({
    year: 2023,
    make: "Mercedes-Benz",
    model: "S-Class",
    trim: "Maybach S 580|Executive Rear Seating Package Plus",
    title: "2023 Mercedes-Benz S-Class Maybach S 580 Executive Rear Seating Package Plus",
    price_cents: 19_488_800,
  });
  assert.equal(screened.tier, "B");
  assert.match(screened.reason, /Maybach/);
  assert.equal(tier({ year: 2022, make: "Mercedes-Benz", model: "S-Class", trim: "S 580" }), "excluded");
  assert.equal(
    tier({
      year: 2022,
      make: "Mercedes-Benz",
      model: "S-Class",
      trim: "S 580",
      price_cents: 19_488_800,
    }),
    "excluded",
  );
});

test("Mercedes at $250,000 CAD or more is Tier B unless already Tier A", () => {
  assert.equal(MERCEDES_ALLOW_MIN_CENTS, 25_000_000);
  const g63 = classifyVehicle({
    year: 2027,
    make: "Mercedes-Benz",
    model: "G-Class",
    trim: "G 63 AMG",
    price_cents: 31_880_000,
  });
  assert.equal(g63.tier, "B");
  assert.match(g63.reason, /\$250,000/);
  assert.equal(
    tier({
      year: 2027,
      make: "Mercedes-Benz",
      model: "G-Class",
      trim: "G 63 AMG",
      price_cents: 25_000_000,
    }),
    "B",
  );
  assert.equal(
    tier({
      year: 2024,
      make: "Mercedes-Benz",
      model: "S-Class",
      trim: "S 580",
      price_cents: 25_000_000,
    }),
    "B",
  );
  assert.equal(
    tier({
      year: 2024,
      make: "Mercedes-Benz",
      model: "GLS",
      trim: "Maybach GLS 600",
      price_cents: 22_000_000,
    }),
    "B",
  );
  assert.equal(
    classifyVehicle({
      year: 2024,
      make: "Mercedes-Benz",
      model: "GLS",
      trim: "Maybach GLS 600",
      price_cents: 22_000_000,
    }).reason,
    "Tier B: Mercedes-Maybach",
  );
  assert.equal(
    tier({
      year: 2023,
      make: "Mercedes-AMG",
      model: "G 63",
      trim: "",
      price_cents: 26_000_000,
    }),
    "B",
  );
  assert.equal(
    tier({
      year: 2021,
      make: "Mercedes-Benz",
      model: "AMG GT",
      trim: "Black Series",
      price_cents: 40_000_000,
    }),
    "A",
  );
  assert.equal(
    tier({
      year: 2022,
      make: "Mercedes-Benz",
      model: "G-Class",
      trim: "G 550 4x4²",
      price_cents: 40_000_000,
    }),
    "A",
  );
});

test("AMG GT Black Series is Tier A and AMG GT 4-door is excluded", () => {
  assert.equal(
    tier({ year: 2021, make: "Mercedes-Benz", model: "AMG GT", trim: "Black Series" }),
    "A",
  );
  assert.equal(
    tier({ year: 2022, make: "Mercedes-Benz", model: "AMG GT", trim: "43 4-Door Coupe" }),
    "excluded",
  );
  assert.equal(
    tier({
      year: 2022,
      make: "Mercedes-Benz",
      model: "AMG GT",
      trim: "43 4-Door Coupe",
      price_cents: 18_000_000,
    }),
    "excluded",
  );
  assert.equal(
    tier({
      year: 2022,
      make: "Mercedes-Benz",
      model: "AMG GT",
      trim: "43 4-Door Coupe",
      price_cents: 25_000_000,
    }),
    "B",
  );
});

test("McLaren LT cars are Tier A and other McLarens are Tier B", () => {
  assert.equal(tier({ year: 2016, make: "McLaren", model: "675LT", trim: "" }), "A");
  assert.equal(tier({ year: 2019, make: "McLaren", model: "600LT", trim: "Spider" }), "A");
  assert.equal(tier({ year: 2020, make: "McLaren", model: "765LT", trim: "" }), "A");
  assert.equal(tier({ year: 2020, make: "McLaren", model: "720S", trim: "Spider" }), "B");
  assert.equal(tier({ year: 2012, make: "McLaren", model: "MP4-12C", trim: "" }), "B");
});

test("every Lotus is Tier B and excluded daily drivers stay excluded", () => {
  assert.equal(tier({ year: 2024, make: "Lotus", model: "Emira", trim: "V6" }), "B");
  assert.equal(tier({ year: 2024, make: "Lotus", model: "Eletre", trim: "R" }), "B");
  assert.equal(tier({ year: 2025, make: "Land Rover", model: "Range Rover Sport", trim: "SV" }), "excluded");
  assert.equal(
    tier({
      year: 2025,
      make: "Land Rover",
      model: "Range Rover Sport",
      trim: "SV Edition Two",
      price_cents: 20_999_500,
    }),
    "excluded",
  );
  assert.equal(
    tier({
      year: 2024,
      make: "Mercedes-Benz",
      model: "GLS",
      trim: "580",
      price_cents: 18_000_000,
    }),
    "excluded",
  );
  assert.equal(tier({ year: 2023, make: "BMW", model: "XM", trim: "Label Red" }), "excluded");
  assert.equal(tier({ year: 2024, make: "Audi", model: "R8", trim: "V10" }), "excluded");
  assert.equal(tier({ year: 2022, make: "Lexus", model: "LC", trim: "500" }), "excluded");
  assert.equal(tier({ year: 2012, make: "Lexus", model: "LFA", trim: "" }), "A");
  assert.equal(tier({ year: 2023, make: "Cadillac", model: "Escalade", trim: "V" }), "excluded");
  assert.equal(tier({ year: 2024, make: "Chevrolet", model: "Corvette", trim: "Z06" }), "excluded");
});

test("Ford GT, hypercars, and first-generation NSX are Tier A", () => {
  assert.equal(tier({ year: 2017, make: "Ford", model: "GT", trim: "" }), "A");
  assert.equal(tier({ year: 2019, make: "Ford", model: "GT", trim: "Carbon Series" }), "A");
  assert.equal(tier({ year: 2022, make: "Bugatti", model: "Chiron", trim: "" }), "A");
  assert.equal(tier({ year: 2024, make: "Pininfarina", model: "Battista", trim: "" }), "A");
  assert.equal(tier({ year: 2023, make: "Czinger", model: "21C", trim: "" }), "A");
  assert.equal(tier({ year: 2021, make: "Singer", model: "911", trim: "Classic" }), "A");
  assert.equal(
    tier({
      year: 1991,
      make: "Porsche",
      model: "911",
      trim: "Reimagined by Singer",
      title: "1991 Porsche 911 Reimagined by Singer",
    }),
    "A",
  );
  assert.equal(
    tier({
      year: 2018,
      make: "Porsche",
      model: "911",
      trim: "Singer Dynamics and Lightweighting Study",
      title: "2018 Porsche 911 Singer DLS",
    }),
    "A",
  );
  assert.equal(tier({ year: 2018, make: "Porsche", model: "911", trim: "Carrera" }), "B");
  assert.equal(tier({ year: 1997, make: "Acura", model: "NSX", trim: "T" }), "A");
  assert.equal(tier({ year: 2018, make: "Acura", model: "NSX", trim: "" }), "unknown");
  assert.equal(tier({ year: 2020, make: "Nissan", model: "GT-R", trim: "Nismo" }), "A");
});

test("unknown makes fail closed", () => {
  const screened = classifyVehicle({
    year: 2024,
    make: "Rimac",
    model: "Nevera",
    trim: "",
    price_cents: 250_000_000,
  });
  assert.equal(screened.tier, "unknown");
  assert.equal(screened.shopperEligible, false);
});

test("Battista is Tier A and remains shopper-eligible over $150,000", () => {
  const screened = classifyVehicle({
    year: 2024,
    make: "Pininfarina",
    model: "Battista",
    trim: "",
    price_cents: 352_371_855,
  });
  assert.equal(screened.tier, "A");
  assert.equal(screened.shopperEligible, true);
});

test("Rolls-Royce Bentley and Aston Martin are Tier B", () => {
  assert.equal(tier({ year: 2025, make: "Rolls-Royce", model: "Cullinan", trim: "Black Badge" }), "B");
  assert.equal(tier({ year: 2023, make: "Bentley", model: "Continental", trim: "GT Speed" }), "B");
  assert.equal(tier({ year: 2022, make: "Aston Martin", model: "DBS", trim: "770" }), "B");
});
