#!/usr/bin/env node
/**
 * Phase 1 Historical Sync Script (Idempotent):
 * 1. Inspects shopFridge meter jump in May 2026 (only fixes -1000 if safe vs 2026-11).
 * 2. Parses all 2025-26 partner PDFs (scratch/Incoice Partners + Dropbox SPA Nov-Mar if local).
 * 3. Computes implied monthly adjustments ("Red Cells") for PON & WEE and archives all snapshots
 *    into Supabase `acc_village_partner_invoices`.
 * 4. Sets certified 2026-27 opening cash balances for WEE (-100,831) & SPA (-24,914)
 *    in `acc_village_history`.
 */
import fs from "node:fs";
import path from "node:path";
import * as mupdf from "mupdf";
import esbuild from "esbuild";

const bundlePath = path.resolve("scratch/partner_pdf_preview/_sync_bundle.mjs");
fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
await esbuild.build({
  stdin: {
    contents: `
      export * from "./server/accounting/accounting-village/supabaseStore.ts";
      export * from "./src/admin/accounting/lib/accounting-village/engine.ts";
      export * from "./src/admin/accounting/lib/accounting-village/constants.ts";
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

function mapPeriod(fileName) {
  const m = fileName.match(/(\d{4})-(\d{2})/);
  if (!m) return null;
  const mm = Number(m[2]);
  return mm >= 11 ? `2025-${m[2]}` : `2026-${m[2]}`;
}

const season = "2025-26";
const [config, bookings, dailyRecords, costs, energy25, energy26, salaries] = await Promise.all([
  mod.getOrCreateSeasonConfig(season),
  mod.listBookings(season),
  mod.listDailyRecords(season),
  mod.listCosts(season),
  mod.listEnergyReadings(season),
  mod.listEnergyReadings("2026-27").catch(() => []),
  mod.listSalaries(season),
]);

// 1. Check shopFridge May 2026 jump safely
console.log("=== 1. SHOP FRIDGE METER CHECK ===");
const apr = energy25.find((e) => e.period === "2026-04");
const may = energy25.find((e) => e.period === "2026-05");
const nov26 = energy26.find((e) => e.period === "2026-11");
console.log({
  apr26: apr?.meters?.shopFridge ?? null,
  may26: may?.meters?.shopFridge ?? null,
  oct26: energy25.find((e) => e.period === "2026-10")?.meters?.shopFridge ?? null,
  nov26: nov26?.meters?.shopFridge ?? null,
});

if (may && apr && may.meters.shopFridge - apr.meters.shopFridge >= 1000) {
  if (nov26 && nov26.meters.shopFridge >= 12200) {
    console.log("SKIPPED shopFridge fix: 2026-11 reading is already >= 12200 (physical meter confirmed high).");
  } else {
    const affected = energy25.filter((e) => e.period >= "2026-05" && e.period <= "2026-10");
    for (const r of affected) {
      const before = r.meters.shopFridge;
      const after = before - 1000;
      await mod.upsertEnergyReading({
        ...r,
        meters: { ...r.meters, shopFridge: after },
        notes: `${r.notes ? r.notes + " | " : ""}Auto-fixed shopFridge +1000 typo (${before} -> ${after})`,
      });
      console.log(`FIXED shopFridge ${r.period}: ${before} -> ${after}`);
    }
  }
} else {
  console.log("shopFridge May 2026 jump already clean or not >= 1000.");
}

// 2. Parse PDFs
const baseDir = path.resolve("scratch/Incoice Partners");
const dropboxSpaDir = "D:\\00 - CLOUDS\\Dropbox\\00 - FLOWER POWER ACCOUNTING\\01 - FLOWER POWER VILLAGE\\00 - INVOICES PARTNERS\\2025-2026\\VALE";
const roomKpis = mod.computeRoomMonthlyKpis(bookings, season);

const archived = [];

// PON
for (const f of fs.readdirSync(path.join(baseDir, "PON")).filter((x) => x.endsWith(".pdf")).sort()) {
  const period = mapPeriod(f);
  if (!period) continue;
  const rows = pdfRows(path.join(baseDir, "PON", f));
  const pdfValues = {
    bungalows: findRowAmount(rows, /Gross Income Bungalows/i) ?? 0,
    restaurant: findRowAmount(rows, /Income Restaurant/i) ?? 0,
    market: findRowAmount(rows, /Income Market/i) ?? 0,
    spa: findRowAmount(rows, /Income SPA/i) ?? 0,
    totIncomes: findRowAmount(rows, /Total incomes/i) ?? 0,
    salary: findRowAmount(rows, /^Salary/i) ?? 0,
    elec: findRowAmount(rows, /Electricity Units/i) ?? 0,
    ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
    maint: findRowAmount(rows, /Maintenance/i) ?? 0,
    accounting: findRowAmount(rows, /Accounting Costs/i) ?? 0,
    totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
    netIncome: findRowAmount(rows, /Total Flower Power Village income/i) ?? 0,
    commission: findRowAmount(rows, /Total Commission/i) ?? 0,
  };

  // Compute implied Red Cell cuts vs real DB incomes
  const t = mod.computeMonthlySectionTotals(period, dailyRecords, costs, salaries, config);
  const fpKpi = roomKpis.find((k) => k.period === period && k.structure === "FP" && k.roomCode === "TOTAL");
  const dbBung = fpKpi ? fpKpi.netGain : 0;
  const dbRest = t.restaurant.incomeForPon;
  const cutPct = (pdfVal, dbVal) => {
    if (!dbVal || dbVal <= 0 || pdfVal < 0) return 0;
    const c = (1 - pdfVal / dbVal) * 100;
    return c > 0.5 && c < 99 ? mod.round2(c) : 0;
  };
  const adjustments = {
    bungalowsCutPct: cutPct(pdfValues.bungalows, dbBung),
    restaurantCutPct: cutPct(pdfValues.restaurant, dbRest),
    marketCutPct: 0,
    extraCutPct: 0,
    extraCostAmount: 0,
  };

  await mod.upsertPartnerInvoice({
    partner: "PON",
    period,
    season,
    invoiceNumber: mod.formatInvoiceNumber(period),
    status: "finalized",
    openingCashBalance: 0,
    monthlyNetGain: pdfValues.netIncome,
    monthlyTransfersNet: 0,
    closingCashBalance: pdfValues.commission,
    snapshot: {
      source: "legacy_pdf_2025_26",
      fileName: f,
      pdfValues,
      adjustments,
    },
    finalizedAt: new Date().toISOString(),
  });
  archived.push(`PON ${period} (cut bung=${adjustments.bungalowsCutPct}%, rest=${adjustments.restaurantCutPct}%)`);
}

// WEE
for (const f of fs.readdirSync(path.join(baseDir, "WEE")).filter((x) => x.endsWith("a.pdf")).sort()) {
  const period = mapPeriod(f);
  if (!period) continue;
  const rows = pdfRows(path.join(baseDir, "WEE", f));
  const bFile = f.replace(/a\.pdf$/, "b.pdf");
  const bPath = path.join(baseDir, "WEE", bFile);
  const bRows = fs.existsSync(bPath) ? pdfRows(bPath) : [];
  const pdfValues = {
    rooms50: findRowAmount(rows, /Rooms Rental/i) ?? 0,
    salary: findRowAmount(rows, /^Salary/i) ?? 0,
    elec: findRowAmount(rows, /Electricity 50%/i) ?? 0,
    water: findRowAmount(rows, /Water 20%/i) ?? 0,
    ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
    construction: findRowAmount(rows, /Construction Costs/i) ?? 0,
    totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
    cashAvail: findRowAmount(rows, /Total Cash Available/i) ?? 0,
    gainNoConst: findRowAmount(rows, /Total Gain without Constructions/i) ?? 0,
    netGain: findRowAmount(rows, /Total Net Gain/i) ?? 0,
    cashBeforeB: findRowAmount(bRows, /TOTAL CASH AVAILABLE BEFORE/i) ?? 0,
    cashNowB: findRowAmount(bRows, /TOTAL CASH AVAILABLE NOW/i) ?? 0,
  };

  const t = mod.computeMonthlySectionTotals(period, dailyRecords, costs, salaries, config);
  const zeroE = mod.computeEnergyMonth(
    { period, season, readingDate: null, meters: mod.createEmptyEnergyMeters(), isBaseline: false },
    null,
    config
  );
  const dbWee = mod.computeWeeInvoice({
    period,
    season,
    bookings,
    sectionTotals: t,
    energy: zeroE,
    config,
    openingCashBalance: 0,
  });

  const isDupJuly = period === "2026-07";
  const cutRaw =
    dbWee.roomsRentalShare > 0 && pdfValues.rooms50 >= 0
      ? (1 - pdfValues.rooms50 / dbWee.roomsRentalShare) * 100
      : 0;
  const adjustments = {
    roomsDiscountPct:
      !isDupJuly && ["2025-12", "2026-01", "2026-02"].includes(period) && cutRaw > 1
        ? mod.round2(cutRaw)
        : 0,
  };
  const opening = pdfValues.cashBeforeB || pdfValues.cashAvail - pdfValues.netGain;
  const transfersNet = mod.round2(pdfValues.cashAvail - opening - pdfValues.netGain);

  await mod.upsertPartnerInvoice({
    partner: "WEE",
    period,
    season,
    invoiceNumber: mod.formatInvoiceNumber(period),
    status: "finalized",
    openingCashBalance: opening,
    monthlyNetGain: pdfValues.netGain,
    monthlyTransfersNet: transfersNet,
    closingCashBalance: pdfValues.cashAvail,
    snapshot: {
      source: "legacy_pdf_2025_26",
      fileName: f,
      hasSheetB: fs.existsSync(bPath),
      pdfValues,
      adjustments,
      ...(isDupJuly
        ? { warning: "InvoiceWee 2025-07a.pdf è un duplicato dei numeri di Giugno 2026 (manca foglio 07b)." }
        : {}),
    },
    finalizedAt: new Date().toISOString(),
  });
  archived.push(`WEE ${period} (cut=${adjustments.roomsDiscountPct}%, close=${pdfValues.cashAvail}${isDupJuly ? " [DUP]" : ""})`);
}

// SPA (scratch + Dropbox Nov-Mar if locally readable)
const spaSources = [];
if (fs.existsSync(path.join(baseDir, "SPA"))) {
  for (const f of fs.readdirSync(path.join(baseDir, "SPA")).filter((x) => x.endsWith("a.pdf")).sort()) {
    spaSources.push({ filePath: path.join(baseDir, "SPA", f), fileName: f, origin: "scratch" });
  }
}
if (fs.existsSync(dropboxSpaDir)) {
  for (const f of fs.readdirSync(dropboxSpaDir).filter((x) => x.endsWith("a.pdf")).sort()) {
    const p = mapPeriod(f);
    if (!spaSources.some((s) => mapPeriod(s.fileName) === p)) {
      spaSources.push({ filePath: path.join(dropboxSpaDir, f), fileName: f, origin: "dropbox" });
    }
  }
}

for (const src of spaSources.sort((a, b) => (mapPeriod(a.fileName) || "").localeCompare(mapPeriod(b.fileName) || ""))) {
  const period = mapPeriod(src.fileName);
  if (!period) continue;
  let rows;
  let bRows = [];
  try {
    rows = pdfRows(src.filePath);
    const bPath = src.filePath.replace(/a\.pdf$/, "b.pdf");
    if (fs.existsSync(bPath)) bRows = pdfRows(bPath);
  } catch (err) {
    console.log(`SKIPPED SPA ${src.fileName} (${src.origin}): ${err.message}`);
    continue;
  }

  const pdfValues = {
    act: findRowAmount(rows, /Income Activities/i) ?? 0,
    retreats: findRowAmount(rows, /Income Retreats/i) ?? 0,
    tukTuk50: findRowAmount(rows, /Income Tuk Tuk/i) ?? 0,
    salary: findRowAmount(rows, /^Salary/i) ?? 0,
    water: findRowAmount(rows, /Water 10%/i) ?? 0,
    yogaSauna: findRowAmount(rows, /Electricity Yoga and Sauna/i) ?? 0,
    ice: findRowAmount(rows, /Electricity Ice Machine/i) ?? 0,
    shop: findRowAmount(rows, /Electricity Shop 50%/i) ?? 0,
    fridge: findRowAmount(rows, /Electricity Fridge Shop/i) ?? 0,
    ordinary: findRowAmount(rows, /Ordinary Costs/i) ?? 0,
    construction: findRowAmount(rows, /Construction Costs/i) ?? 0,
    food: findRowAmount(rows, /Food 100%/i) ?? 0,
    totCosts: findRowAmount(rows, /Total Costs/i) ?? 0,
    cashAvail: findRowAmount(rows, /Total Cash Available/i) ?? 0,
    gainNoConst: findRowAmount(rows, /Total Gain without Constructions/i) ?? 0,
    netGain: findRowAmount(rows, /Total Net Gain/i) ?? 0,
    cashBeforeB: findRowAmount(bRows, /TOTAL CASH AVAILABLE BEFORE/i) ?? 0,
    cashNowB: findRowAmount(bRows, /TOTAL CASH AVAILABLE NOW/i) ?? 0,
  };
  const opening = pdfValues.cashBeforeB || pdfValues.cashAvail - pdfValues.netGain;
  const transfersNet = mod.round2(pdfValues.cashAvail - opening - pdfValues.netGain);

  await mod.upsertPartnerInvoice({
    partner: "SPA",
    period,
    season,
    invoiceNumber: mod.formatInvoiceNumber(period),
    status: "finalized",
    openingCashBalance: opening,
    monthlyNetGain: pdfValues.netGain,
    monthlyTransfersNet: transfersNet,
    closingCashBalance: pdfValues.cashAvail,
    snapshot: {
      source: "legacy_pdf_2025_26",
      origin: src.origin,
      fileName: src.fileName,
      pdfValues,
    },
    finalizedAt: new Date().toISOString(),
  });
  archived.push(`SPA ${period} (${src.origin}, close=${pdfValues.cashAvail})`);
}

// 3. Upsert certified 2026-27 opening cash balances
await mod.upsertHistoryRows([
  {
    id: "opening-2026-27-WEE",
    dataset: "partner_opening_balance",
    season: "2026-27",
    period: "2026-11",
    payload: {
      partner: "WEE",
      openingCashBalance: -100831,
      source: "InvoiceWee 2025-10a.pdf (Oct 2026 closing)",
    },
  },
  {
    id: "opening-2026-27-SPA",
    dataset: "partner_opening_balance",
    season: "2026-27",
    period: "2026-11",
    payload: {
      partner: "SPA",
      openingCashBalance: -24914,
      source: "InvoiceSpa 2025-10a.pdf (Oct 2026 closing)",
    },
  },
]);

console.log(`\n=== 2. ARCHIVED ${archived.length} PARTNER INVOICES ===`);
for (const line of archived) console.log(" ", line);
console.log("\n=== 3. CERTIFIED 2026-27 OPENING BALANCES SAVED ===");
console.log("  WEE: -100,831 THB | SPA: -24,914 THB");
