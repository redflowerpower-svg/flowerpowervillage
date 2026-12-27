#!/usr/bin/env node
/**
 * Pure unit tests for accounting-slip-webhook pure helpers
 * (Buddhist year conversion, supergroup topic routing, Village/Pizza slip classification).
 * Zero network calls, zero secrets.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Load TS file and transpile pure exports via esbuild (already installed in repo)
const { build } = await import("esbuild");
const entryPath = path.resolve("api/_handlers/accounting-slip-webhook.ts");
const built = await build({
  entryPoints: [entryPath],
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  write: false,
});

const tmpFile = path.resolve("scratch/_slip_test_bundle.mjs");
fs.mkdirSync(path.dirname(tmpFile), { recursive: true });
fs.writeFileSync(tmpFile, built.outputFiles[0].text, "utf8");

try {
  const mod = await import(`file:///${tmpFile.replace(/\\/g, "/")}?t=${Date.now()}`);
  const {
    normalizeSlipDateIso,
    resolveBranchFromThread,
    classifyVillageSlip,
    classifyPizzaSlip,
  } = mod;

  // 1. Thai Buddhist Era date normalization
  assert.equal(normalizeSlipDateIso("2569-12-27"), "2026-12-27");
  assert.equal(normalizeSlipDateIso("27/12/2569"), "2026-12-27");
  assert.equal(normalizeSlipDateIso("27/12/69"), "2026-12-27");
  assert.equal(normalizeSlipDateIso("2026-11-05"), "2026-11-05");
  console.log("PASS: Buddhist year & date normalization");

  // 2. Supergroup topic routing
  assert.equal(resolveBranchFromThread(2, "2", ""), "village");
  assert.equal(resolveBranchFromThread("2", "2", "5"), "village");
  assert.equal(resolveBranchFromThread(5, "2", "5"), "pizza");
  assert.equal(resolveBranchFromThread(9, "2", "5"), null);
  assert.equal(resolveBranchFromThread(9, "2", ""), "pizza");
  console.log("PASS: Supergroup topic routing (Village=2, Pizza=other/configured)");

  // 3. Village classification
  const suppliers = [
    { bankName: "AOUYPORN BOON", label: "Cigarettes Ranong" },
    { bankName: "PHAPIPONG", label: "Mr Gao" },
  ];
  const baseSlip = {
    isPaymentSlip: true,
    dateIso: "2026-12-27",
    amountThb: 1250,
    bankName: "K PLUS",
    senderAccountLast4: "7867",
    senderName: "ONLY PON",
    recipientName: "AOUYPORN BOON",
    referenceId: "0123456789",
    memo: "",
    suggestedDescription: "Transfer",
  };
  assert.deepEqual(classifyVillageSlip(baseSlip, "", suppliers).code, "ORDINARY");
  assert.deepEqual(classifyVillageSlip(baseSlip, "", suppliers).description, "Cigarettes Ranong");
  assert.deepEqual(classifyVillageSlip({ ...baseSlip, recipientName: "P.J. POWER CO., LTD." }, "", suppliers).code, "ENERGY-FP");
  assert.deepEqual(classifyVillageSlip({ ...baseSlip, recipientName: "MR WEE" }, "", suppliers).code, "TRSFR-OUT-WEE");
  assert.deepEqual(classifyVillageSlip({ ...baseSlip, recipientName: "VALERIO" }, "", suppliers).code, "TRSFR-OUT-SPA");
  assert.deepEqual(classifyVillageSlip({ ...baseSlip, recipientName: "SHOP ABC" }, "DEV-FP solar panel", suppliers).code, "DEV-FP");
  console.log("PASS: Village supplier, partner & caption-code classification");

  // 4. Pizza classification
  assert.equal(classifyPizzaSlip({ ...baseSlip, recipientName: "CP AXTRA MAKRO" }, "Makro Invoice").description, "Makro Invoice");
  assert.equal(classifyPizzaSlip({ ...baseSlip, recipientName: "CP AXTRA MAKRO" }, "").description, "Makro");
  assert.equal(classifyPizzaSlip({ ...baseSlip, recipientName: "ZAINO FOOD" }, "").description, "Zaino");
  assert.equal(classifyPizzaSlip({ ...baseSlip, senderAccountLast4: "7820" }, "").method, "PON");
  assert.equal(classifyPizzaSlip({ ...baseSlip, senderName: "KIT" }, "BANK KIT").method, "BANK KIT");
  console.log("PASS: Pizza method & Makro/Makro Invoice/Zaino classification");

  console.log("\nALL 4 SLIP PARSER TESTS PASSED.");
} finally {
  fs.rmSync(tmpFile, { force: true });
}
