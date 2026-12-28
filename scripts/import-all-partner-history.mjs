#!/usr/bin/env node
/**
 * Phase 2 Historical Importer & Google Drive Organizer (Idempotent):
 * - Scans `scratch/Incoice Partners` recursively (skipping DawnCache/GPUCache/non-PDF).
 * - Organizes ALL PDFs onto Google Drive:
 *     <Accounting-Village-Invoices>/<season>/<period>/<cleanFileName>
 *   For 2025-26 ONLY: fixes 2025-01..2025-10 -> 2026-01..2026-10 in folder & filename.
 * - Indexes lightweight JSON summaries (NO PDF bytes!) for all 7 seasons (2019-20..2025-26)
 *   into Supabase `acc_village_partner_invoices` (`PON`, `WEE`, `SPA`, plus legacy closed `GH`).
 * - Preserves existing Phase 1 `adjustments` for 2025-26.
 */
import fs from "node:fs";
import path from "node:path";
import * as mupdf from "mupdf";
import esbuild from "esbuild";

const bundlePath = path.resolve("scratch/partner_pdf_preview/_import_all_bundle.mjs");
fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
await esbuild.build({
  stdin: {
    contents: `
      export * from "./server/accounting/accounting-village/supabaseStore.ts";
      export * from "./server/accounting/accounting-village/partnerPdf.ts";
      export * from "./src/admin/accounting/lib/accounting-village/constants.ts";
      export { round2 } from "./src/admin/accounting/lib/accounting-village/engine.ts";
    `,
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  outfile: bundlePath,
});
const mod = await import(`file://${bundlePath.replace(/\\/g, "/")}`);

const driveRoot = mod.resolveVillageInvoicesBaseFolder();
if (!fs.existsSync(path.dirname(driveRoot))) {
  console.error(`ERROR: Google Drive parent folder not accessible: ${path.dirname(driveRoot)}`);
  process.exit(1);
}
fs.mkdirSync(driveRoot, { recursive: true });
console.log(`Google Drive Target: ${driveRoot}`);

function walkPdfs(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "DawnCache" || entry.name === "GPUCache") continue;
      results.push(...walkPdfs(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".pdf")) {
      results.push(full);
    }
  }
  return results;
}

function pdfRows(filePath) {
  const doc = mupdf.Document.openDocument(fs.readFileSync(filePath), "application/pdf");
  const json = JSON.parse(doc.loadPage(0).toStructuredText("preserve-whitespace").asJSON());
  const lines = [];
  for (const b of json.blocks || []) {
    for (const l of b.lines || []) {
      const text = (l.text || "").trim();
      if (!text) continue;
      lines.push({ x: Math.round(l.bbox.x), y: Math.round(l.bbox.y), text });
    }
  }
  lines.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const l of lines) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(l.y - last.y) <= 12) {
      last.cells.push(l);
      last.cells.sort((a, b) => a.x - b.x);
    } else {
      rows.push({ y: l.y, cells: [l] });
    }
  }
  return rows.map((r) => r.cells.map((c) => c.text).join(" | "));
}

function parseNum(s) {
  if (!s) return null;
  const clean = s.replace(/฿/g, "").replace(/\s+/g, "").trim();
  const normalized = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(clean)
    ? clean.replace(/\./g, "").replace(",", ".")
    : clean.replace(/,/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function findRowAmount(rows, labelRegex) {
  for (const row of rows) {
    if (labelRegex.test(row)) {
      const nums = row.match(/-?฿[\d.,]+/g);
      if (nums && nums.length > 0) return parseNum(nums[nums.length - 1]);
    }
  }
  return null;
}

function detectPartner(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.startsWith("invoicepon")) return "PON";
  if (lower.startsWith("invoicewee")) return "WEE";
  if (lower.startsWith("invoicespa")) return "SPA";
  if (lower.startsWith("invoiceguesthouse") || lower.startsWith("invoicegh")) return "GH";
  return null;
}

function detectSeasonAndPeriod(relPath, fileName) {
  const parts = relPath.split(path.sep);
  const firstFolder = parts[0] || "";
  const ymMatch = fileName.match(/(\d{4})-(\d{2})/);
  const rawYm = ymMatch ? `${ymMatch[1]}-${ymMatch[2]}` : null;

  let season = "";
  let isSeason2526 = false;
  if (/^\d{4}-\d{4}$/.test(firstFolder)) {
    season = `${firstFolder.slice(0, 4)}-${firstFolder.slice(7, 9)}`;
    isSeason2526 = season === "2025-26";
  } else if (["PON", "SPA", "WEE"].includes(firstFolder.toUpperCase())) {
    season = "2025-26";
    isSeason2526 = true;
  } else if (rawYm) {
    season = mod.getSeasonForPeriod(rawYm);
  }

  let period = rawYm || "";
  let cleanFileName = fileName;
  if (isSeason2526 && ymMatch) {
    const mm = Number(ymMatch[2]);
    if (ymMatch[1] === "2025" && mm >= 1 && mm <= 10) {
      period = `2026-${ymMatch[2]}`;
      cleanFileName = fileName.replace("2025-", "2026-");
    }
  }
  return { season, period, cleanFileName, isSeason2526 };
}

function copyIfNeeded(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) {
    const srcSize = fs.statSync(src).size;
    const dstSize = fs.statSync(dest).size;
    if (srcSize === dstSize) return false;
  }
  fs.copyFileSync(src, dest);
  return true;
}

const sourceRoot = path.resolve("scratch/Incoice Partners");
const allPdfs = walkPdfs(sourceRoot);
console.log(`Found ${allPdfs.length} PDF files in scratch/Incoice Partners.`);

const existingAll = await mod.listAllPartnerInvoices();
const existingMap = new Map(existingAll.map((r) => [`${r.partner}|${r.period}`, r]));

let copiedCount = 0;
let alreadyDriveCount = 0;
const skippedParse = [];
const statsBySeason = new Map();
const bump = (season, key) => {
  if (!statsBySeason.has(season)) {
    statsBySeason.set(season, { drive: 0, PON: 0, WEE: 0, SPA: 0, GH: 0 });
  }
  statsBySeason.get(season)[key]++;
};

// Group b-sheets by partner|season|period for cashBefore lookup
const bSheetMap = new Map();
const primaryEntries = [];

for (const fullPath of allPdfs) {
  const relPath = path.relative(sourceRoot, fullPath);
  const fileName = path.basename(fullPath);
  const partner = detectPartner(fileName);
  const { season, period, cleanFileName, isSeason2526 } = detectSeasonAndPeriod(relPath, fileName);
  if (!season || !period) continue;

  const destRel = path.join(season, period, cleanFileName);
  const destAbs = path.join(driveRoot, destRel);
  const didCopy = copyIfNeeded(fullPath, destAbs);
  if (didCopy) copiedCount++;
  else alreadyDriveCount++;
  bump(season, "drive");

  const lower = fileName.toLowerCase();
  const isTransferPdf = lower.includes("bank money transfer");
  const isWee2 = lower.startsWith("invoicewee2");
  const isSheetB = /b\.pdf$/i.test(fileName);
  const covidNotPaid = relPath.toLowerCase().includes("covid not paid");

  if (!partner || isTransferPdf || isWee2) continue;
  if (isSheetB) {
    bSheetMap.set(`${partner}|${period}`, fullPath);
    continue;
  }

  primaryEntries.push({
    fullPath,
    relPath,
    fileName,
    cleanFileName,
    destRel: destRel.replace(/\\/g, "/"),
    partner,
    season,
    period,
    isSeason2526,
    covidNotPaid,
  });
}

// Sort so `a.pdf` wins over un-suffixed duplicate if any
primaryEntries.sort((a, b) => a.cleanFileName.localeCompare(b.cleanFileName));
const seenKey = new Set();

for (const item of primaryEntries) {
  const key = `${item.partner}|${item.period}`;
  if (seenKey.has(key)) continue;
  seenKey.add(key);

  const existing = existingMap.get(key);

  // For 2025-26, preserve Phase 1 adjustments & parsed snapshot, just attach Drive path
  if (item.isSeason2526 && existing) {
    const prevSnap = existing.snapshot || {};
    await mod.upsertPartnerInvoice({
      ...existing,
      snapshot: {
        ...prevSnap,
        driveFileName: item.cleanFileName,
        driveRelativePath: item.destRel,
      },
    });
    bump(item.season, item.partner);
    continue;
  }

  // Parse PDF rows via mupdf
  let rows = [];
  let bRows = [];
  try {
    rows = pdfRows(item.fullPath);
    const bPath = bSheetMap.get(key);
    if (bPath) {
      bRows = pdfRows(bPath);
    }
  } catch (err) {
    skippedParse.push(`${item.relPath}: ${err.message}`);
    continue;
  }

  const hasText = rows.length > 0;
  let pdfValues = {};
  let opening = 0;
  let netGain = 0;
  let transfersNet = 0;
  let closing = 0;

  if (item.partner === "PON") {
    pdfValues = {
      bungalows: findRowAmount(rows, /Gross Income Bungalows/i) ?? 0,
      restaurant: findRowAmount(rows, /Income Restaurant/i) ?? 0,
      market: findRowAmount(rows, /Income Market/i) ?? 0,
      spa: findRowAmount(rows, /Income SPA/i) ?? 0,
      totIncomes: findRowAmount(rows, /Total incomes/i) ?? 0,
      salary: findRowAmount(rows, /^Salary/i) ?? 0,
      elec: findRowAmount(rows, /Electricity/i) ?? 0,
      ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
      maint: findRowAmount(rows, /Maintenance/i) ?? 0,
      accounting: findRowAmount(rows, /Accounting Costs/i) ?? 0,
      totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
      netIncome: findRowAmount(rows, /Total Flower Power Village income|Total Village income/i) ?? 0,
      commission: findRowAmount(rows, /Total Commission/i) ?? 0,
    };
    netGain = pdfValues.netIncome;
    closing = pdfValues.commission;
  } else if (item.partner === "WEE") {
    pdfValues = {
      rooms50: findRowAmount(rows, /Rooms Rental/i) ?? 0,
      salary: findRowAmount(rows, /^Salary/i) ?? 0,
      elec: findRowAmount(rows, /Electricity/i) ?? 0,
      water: findRowAmount(rows, /Water/i) ?? 0,
      ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
      construction: findRowAmount(rows, /Construction Costs/i) ?? 0,
      totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
      cashAvail: findRowAmount(rows, /Total Cash Available/i) ?? 0,
      gainNoConst: findRowAmount(rows, /Total Gain without Constructions/i) ?? 0,
      netGain: findRowAmount(rows, /Total Net Gain/i) ?? 0,
      cashBeforeB: findRowAmount(bRows, /TOTAL CASH AVAILABLE BEFORE/i) ?? 0,
    };
    netGain = pdfValues.netGain;
    closing = pdfValues.cashAvail;
    opening = pdfValues.cashBeforeB || mod.round2(closing - netGain);
    transfersNet = mod.round2(closing - opening - netGain);
  } else if (item.partner === "SPA") {
    pdfValues = {
      act: findRowAmount(rows, /Income Activities/i) ?? 0,
      retreats: findRowAmount(rows, /Income Retreats/i) ?? 0,
      tukTuk50: findRowAmount(rows, /Income Tuk Tuk/i) ?? 0,
      salary: findRowAmount(rows, /^Salary/i) ?? 0,
      water: findRowAmount(rows, /Water/i) ?? 0,
      yogaSauna: findRowAmount(rows, /Yoga and Sauna/i) ?? 0,
      ice: findRowAmount(rows, /Ice Machine/i) ?? 0,
      shop: findRowAmount(rows, /Electricity Shop/i) ?? 0,
      fridge: findRowAmount(rows, /Fridge Shop/i) ?? 0,
      ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
      construction: findRowAmount(rows, /Construction Costs/i) ?? 0,
      food: findRowAmount(rows, /Food/i) ?? 0,
      totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
      cashAvail: findRowAmount(rows, /Total Cash Available/i) ?? 0,
      gainNoConst: findRowAmount(rows, /Total Gain without Constructions/i) ?? 0,
      netGain: findRowAmount(rows, /Total Net Gain/i) ?? 0,
      cashBeforeB: findRowAmount(bRows, /TOTAL CASH AVAILABLE BEFORE/i) ?? 0,
    };
    netGain = pdfValues.netGain;
    closing = pdfValues.cashAvail;
    opening = pdfValues.cashBeforeB || mod.round2(closing - netGain);
    transfersNet = mod.round2(closing - opening - netGain);
  } else if (item.partner === "GH") {
    const totInc = findRowAmount(rows, /Total incomes|Gross Income/i) ?? 0;
    const totCosts = findRowAmount(rows, /Total Costs/i) ?? 0;
    const net = findRowAmount(rows, /Total Net Gain|Total Commission|Net Income|TOTAL TO PAY|Total Guesthouse/i) ?? 0;
    pdfValues = {
      totIncomes: totInc,
      totCosts,
      netGain: net,
    };
    netGain = net;
    closing = item.covidNotPaid ? 0 : net;
  }

  await mod.upsertPartnerInvoice({
    partner: item.partner,
    period: item.period,
    season: item.season,
    invoiceNumber: mod.formatInvoiceNumber(item.period),
    status: "finalized",
    openingCashBalance: opening,
    monthlyNetGain: netGain,
    monthlyTransfersNet: transfersNet,
    closingCashBalance: closing,
    snapshot: {
      source: "legacy_pdf_archive",
      legacySeason: item.season,
      fileName: item.cleanFileName,
      driveFileName: item.cleanFileName,
      driveRelativePath: item.destRel,
      covidNotPaid: item.covidNotPaid,
      hasText,
      pdfValues,
    },
    finalizedAt: new Date().toISOString(),
  });
  bump(item.season, item.partner);
}

console.log(`\n=== GOOGLE DRIVE SYNC ===`);
console.log(`Copied: ${copiedCount} | Already up-to-date: ${alreadyDriveCount}`);
console.log(`\n=== SUPABASE INDEX SUMMARY (BY SEASON) ===`);
for (const season of Array.from(statsBySeason.keys()).sort()) {
  const s = statsBySeason.get(season);
  console.log(`  ${season}: Drive PDFs=${s.drive} | PON=${s.PON} WEE=${s.WEE} SPA=${s.SPA} GH=${s.GH}`);
}
if (skippedParse.length > 0) {
  console.log(`\nSKIPPED / UNREADABLE (${skippedParse.length}):`);
  for (const e of skippedParse) console.log("  ", e);
}
console.log("\nDONE.");
