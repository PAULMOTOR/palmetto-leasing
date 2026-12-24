import assert from "node:assert/strict";
import test from "node:test";

function tileQueueTierHint(row) {
  const TIER_A_HINT =
    /\b(carrera gt|918|959|gt2 rs|gt3 rs|gt3 touring|gt3|gt4 rs|gt4|spyder rs|718 spyder|911 s\/t|sport classic|speedster|dakar|12cilindri|laferrari|daytona sp3|812|f12|tdf|599|575|458 speciale|430 scuderia|scuderia|488 pista|sf90 xx|enzo|f40|f50|monza|aventador svj|aventador ultimae|huracan sto|huracan tecnica|huracan performante|revuelto|countach|senna|speedtail|elva|mclaren p1|600lt|675lt|765lt|ford gt|gt40|lexus lfa|gt-r nismo|bugatti|pagani|koenigsegg|black series|4x4)\b/i;
  const hay = [row.year, row.make, row.model, row.trim].filter(Boolean).join(" ");
  if (TIER_A_HINT.test(hay)) return "A";
  const year = Number(row.year);
  const make = String(row.make || "").toLowerCase();
  if (make.includes("ferrari") && Number.isFinite(year) && year <= 2009) return "A";
  if (make.includes("lamborghini") && Number.isFinite(year) && year <= 2010) return "A";
  if (make.includes("porsche") && /\b911\b/.test(hay.toLowerCase()) && year <= 1998) return "A";
  return "other";
}

test("tile queue prefers Tier A hints over cheaper cars", () => {
  assert.equal(tileQueueTierHint({ year: 2017, make: "Ford", model: "GT", trim: "" }), "A");
  assert.equal(tileQueueTierHint({ year: 2024, make: "Ferrari", model: "Roma", trim: "" }), "other");
  const rows = [
    { year: 2024, make: "Ferrari", model: "Roma", trim: "", price_cents: 400_000_00 },
    { year: 2017, make: "Ford", model: "GT", trim: "", price_cents: 200_000_00 },
  ].sort((a, b) => {
    const ta = tileQueueTierHint(a) === "A" ? 0 : 1;
    const tb = tileQueueTierHint(b) === "A" ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return b.price_cents - a.price_cents;
  });
  assert.equal(rows[0].model, "GT");
});
