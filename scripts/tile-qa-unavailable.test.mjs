/**
 * Vision QA unavailable must not discard a pixel-passing render.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseQaJson, qaMessageText } from "../src/lib/imagine/tile-qa-parse.ts";
import { visionUnavailableKeepsTile } from "../src/lib/imagine/tile-qc-policy.ts";
import {
  autoFixDataUri,
  encodeJpegDataUri,
  makeTestTile,
  scoreTileDataUri,
} from "../src/lib/imagine/tile-pixels.ts";
import { TILE_QC } from "../src/lib/imagine/tile-qc-config.ts";

test("unavailable vision keeps a pixel-passing tile as pending", () => {
  const decision = visionUnavailableKeepsTile({
    unavailable: true,
    pixelCutoff: false,
    pixelPass: true,
  });
  assert.equal(decision.keep, true);
  assert.equal(decision.status, "pending");
});

test("unavailable vision still blocks a cut-off tile", () => {
  const decision = visionUnavailableKeepsTile({
    unavailable: true,
    pixelCutoff: true,
    pixelPass: false,
  });
  assert.equal(decision.keep, false);
  assert.equal(decision.status, "fail");
});

test("a real vision reject is not treated as unavailable", () => {
  const decision = visionUnavailableKeepsTile({
    unavailable: false,
    pixelCutoff: false,
    pixelPass: true,
  });
  assert.equal(decision.status, "pass");
});

test("chat content may be a string or a list of text parts", () => {
  assert.equal(qaMessageText('{"ok":true}'), '{"ok":true}');
  assert.equal(
    qaMessageText([
      { type: "text", text: '{"ok":true,' },
      { type: "text", text: '"reason":"pass"}' },
    ]),
    '{"ok":true,\n"reason":"pass"}',
  );
  assert.deepEqual(parseQaJson('noise {"ok":false,"reason":"nose"}'), {
    ok: false,
    reason: "nose",
  });
  assert.equal(parseQaJson("not json"), null);
});

test("pixel pass after auto-fix is enough to keep a tile when vision is down", () => {
  const side = 200;
  const tile = makeTestTile({
    side,
    box: { minX: 70, minY: 60, maxX: 130, maxY: 140 },
  });
  const uri = encodeJpegDataUri(tile, 90);
  assert.ok(uri);
  const before = scoreTileDataUri(uri);
  assert.equal(before?.action, "autofix");
  const fixed = autoFixDataUri(uri);
  assert.ok(fixed);
  const after = scoreTileDataUri(fixed);
  assert.ok(after);
  assert.equal(after.cutoff, false);
  assert.ok(Math.abs(after.fill - TILE_QC.targetFill) <= TILE_QC.fillTolerance);
  const decision = visionUnavailableKeepsTile({
    unavailable: true,
    pixelCutoff: after.cutoff,
    pixelPass: after.ok || after.action === "pass",
  });
  assert.equal(decision.keep, true);
  assert.equal(decision.status, "pending");
});

test("QA failures are logged without secrets and pending tiles stay on the grid", () => {
  const qa = readFileSync(new URL("../src/lib/imagine/tile-qa.ts", import.meta.url), "utf8");
  const qc = readFileSync(new URL("../src/lib/imagine/tile-qc.ts", import.meta.url), "utf8");
  const sweep = readFileSync(new URL("../src/lib/imagine/tile-qc-sweep.ts", import.meta.url), "utf8");
  assert.match(qa, /\[tile-qa\] unavailable/);
  assert.match(qa, /reasoning_effort: "low"/);
  assert.match(qa, /max_completion_tokens/);
  assert.doesNotMatch(qa, /console\.(error|log)\([^\)]*apiKey/);
  assert.match(qc, /status: decision.status === "pending"/);
  assert.match(qc, /qa-pending/);
  assert.match(qc, /visionFailureReason/);
  assert.match(qc, /A vision pass cannot skip this/);
  assert.doesNotMatch(qc, /reason: vision.reason \|\| "vision-fail"/);
  assert.match(sweep, /tileQc === "pending"/);
});
