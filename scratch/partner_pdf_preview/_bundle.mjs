// server/accounting/accounting-village/partnerPdf.ts
import fs3 from "fs";
import path3 from "path";

// src/admin/accounting/lib/accounting-village/constants.ts
var FP_ROOMS = [
  { code: "RED", label: "Red Bungalow", structure: "FP", legacyAliases: ["RED"] },
  { code: "YEL", label: "Yellow Bungalow", structure: "FP", legacyAliases: ["YELLOW", "YEL"] },
  { code: "GRE", label: "Green Bungalow", structure: "FP", legacyAliases: ["GREEN", "GRE"] },
  { code: "LAG", label: "Lagoon Tent", structure: "FP", legacyAliases: ["LAGOON", "LAGON", "LAG"] },
  { code: "CAM", label: "Camel Tent", structure: "FP", legacyAliases: ["CAMEL", "CAM"] },
  { code: "PEN", label: "Villa Penthouse", structure: "FP", legacyAliases: ["PENT", "PENTHOUSE", "PEN"] },
  { code: "INT", label: "Internal Room", structure: "FP", legacyAliases: ["INTER", "INTERNAL", "INT"] },
  { code: "EXT", label: "Extra Room", structure: "FP", legacyAliases: ["EXTRA", "EXT"] }
];
var GH_ROOMS = [
  { code: "ROOM 1", label: "Room 1", structure: "GH", legacyAliases: ["ROOM 1", "R1"] },
  { code: "ROOM 2", label: "Room 2", structure: "GH", legacyAliases: ["ROOM 2", "R2"] },
  { code: "ROOM 3", label: "Room 3", structure: "GH", legacyAliases: ["ROOM 3", "R3"] },
  { code: "ROOM 4", label: "Room 4", structure: "GH", legacyAliases: ["ROOM 4", "R4"] },
  { code: "ROOM 5", label: "Room 5", structure: "GH", legacyAliases: ["ROOM 5", "R5"] },
  { code: "LODGE 1", label: "Lodge 1 (Room 6)", structure: "GH", legacyAliases: ["ROOM 6", "R6", "LODGE 1", "LODGE1"] },
  { code: "LODGE 2", label: "Lodge 2", structure: "GH", legacyAliases: ["LODGE 2", "LODGE2"] }
];
var JV_ROOMS = [
  { code: "JV", label: "Jungle Villa", structure: "JV", legacyAliases: ["J.VILLA", "JV", "JUNGLE VILLA"] },
  { code: "JVL", label: "Jungle Villa Left", structure: "JV", legacyAliases: ["J.VILLA L", "JVL"] },
  { code: "JVR", label: "Jungle Villa Right", structure: "JV", legacyAliases: ["J.VILLA R", "JVR"] },
  { code: "P&L", label: "Peace & Love Villa", structure: "JV", legacyAliases: ["P & L", "P&L"] }
];
var ALL_VILLAGE_ROOMS = [...FP_ROOMS, ...GH_ROOMS, ...JV_ROOMS];
var VILLAGE_COST_CODES = [
  { code: "ORDINARY", label: "ORDINARY", description: "Spese ordinarie (acqua, motorini, oggetti vari)", partnerTag: "PON", legacyCol: "C" },
  { code: "MAINT-FP", label: "MAINTENANCE FP", description: "Riparazioni strutturali Flower Power", partnerTag: "PON", legacyCol: "D" },
  { code: "DEV-FP", label: "DEVELOP FP", description: "Nuove costruzioni Flower Power", partnerTag: null, legacyCol: "E" },
  { code: "MAINT-GH", label: "MAINTENANCE GH", description: "Riparazioni strutturali GuestHouse", partnerTag: null, legacyCol: "F" },
  { code: "DEV-GH", label: "DEVELOP GH", description: "Nuove costruzioni GuestHouse", partnerTag: null, legacyCol: "G" },
  { code: "COSTS-JV", label: "COSTS JV", description: "Spese generali Jungle Villas", partnerTag: "WEE", legacyCol: "M" },
  { code: "DEV-JV", label: "DEVELOP JV", description: "Nuove costruzioni Jungle Villas", partnerTag: "WEE", legacyCol: "N" },
  { code: "COSTS-SPA", label: "COSTS SPA", description: "Spese anticipate SPA / Valerio", partnerTag: "SPA", legacyCol: "Q" },
  { code: "DEV-SPA", label: "DEVELOP SPA", description: "Nuove costruzioni SPA", partnerTag: "SPA", legacyCol: "R" },
  { code: "ACCOUNT", label: "ACCOUNTING", description: "Spese commercialista e tasse", partnerTag: "PON", legacyCol: "P" },
  { code: "WATER", label: "WATER", description: "Acqua pubblica totale", partnerTag: null, legacyCol: "O" },
  { code: "DIESEL", label: "DIESEL", description: "Gasolio generatore", partnerTag: null, legacyCol: "I" },
  { code: "ENERGY-FP", label: "ENERGY FP", description: "PJ Power Flower Power \u2014 Corrente pubblica", partnerTag: "PON", legacyCol: "L" },
  { code: "ENERGY-JV", label: "ENERGY JV", description: "PJ Power Jungle Villas \u2014 Corrente pubblica", partnerTag: "WEE", legacyCol: "U" },
  { code: "TRSFR-OUT-WEE", label: "TRANSFER OUT WEE", description: "Trasferimento bancario verso Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-IN-WEE", label: "TRANSFER IN WEE", description: "Trasferimento bancario da Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-OUT-SPA", label: "TRANSFER OUT SPA", description: "Trasferimento bancario verso Valerio", partnerTag: "SPA", legacyCol: "J" },
  { code: "TRSFR-IN-SPA", label: "TRANSFER IN SPA", description: "Trasferimento bancario da Valerio", partnerTag: "SPA", legacyCol: "K" },
  { code: "NOMINEE-FP", label: "NOMINEE FP", description: "Commissione 10% Nominee (calcolata da Invoice PON)", partnerTag: "PON", legacyCol: "S" },
  { code: "PUBLIC-2", label: "PUBLIC 2", description: "Quota teorica Public 2 FP (esclusa SPA)", partnerTag: null, legacyCol: "V" }
];
var VILLAGE_COST_CODE_MAP = VILLAGE_COST_CODES.reduce((acc, item) => {
  acc[item.code] = item;
  return acc;
}, {});
var MONTH_ABBRS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function getMonthAbbr(period) {
  const month = Number.parseInt(String(period || "").slice(5, 7), 10);
  return MONTH_ABBRS[month - 1] || "";
}

// server/accounting/drive/archiveOutput.ts
import fs2 from "fs";
import path2 from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";

// server/accounting/drive/resolveDriveRoot.ts
import fs from "fs";
import path from "path";
var DRIVE_NAMES = ["Il mio Drive", "My Drive", "Google Drive"];
var DRIVE_LETTERS = ["G", "H", "I", "F", "E", "D", "C", "J", "K", "L", "M", "N", "O", "P"];
function resolveDriveSubpath(primaryFolder, fallbackFolders = [], envOverride) {
  if (envOverride && fs.existsSync(envOverride)) {
    return envOverride;
  }
  const candidates = [primaryFolder, ...fallbackFolders];
  const userProfile = process.env.USERPROFILE || "";
  for (const folderName of candidates) {
    const subpath = path.join("Red-Utilities-Apps", folderName);
    for (const letter of DRIVE_LETTERS) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path.join(`${letter}:\\`, driveName, subpath);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
    if (userProfile) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path.join(userProfile, driveName, subpath);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return path.join("G:\\Il mio Drive", "Red-Utilities-Apps", primaryFolder);
}

// server/accounting/drive/archiveOutput.ts
var execFileAsync = promisify(execFile);
function findHeadlessBrowser() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  for (const p of candidates) {
    if (fs2.existsSync(p)) return p;
  }
  throw new Error(
    "Nessun browser compatibile (Edge/Chrome) trovato su questo PC per generare PDF."
  );
}
async function renderHtmlToPdfFile(html, outputPdfPath) {
  const browser = findHeadlessBrowser();
  const absOut = path2.resolve(outputPdfPath);
  const dir = path2.dirname(absOut);
  if (!fs2.existsSync(dir)) {
    fs2.mkdirSync(dir, { recursive: true });
  }
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpHtml = path2.join(os.tmpdir(), `red-util-pdf-${stamp}.html`);
  const tmpUserDir = path2.join(os.tmpdir(), `red-util-edge-${stamp}`);
  fs2.writeFileSync(tmpHtml, html, "utf-8");
  try {
    const fileUrl = `file:///${tmpHtml.replace(/\\/g, "/")}`;
    await execFileAsync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        `--user-data-dir=${tmpUserDir}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${absOut}`,
        fileUrl
      ],
      { timeout: 6e4 }
    );
    if (!fs2.existsSync(absOut)) {
      throw new Error(`PDF non generato dal browser headless in ${absOut}`);
    }
  } finally {
    if (fs2.existsSync(tmpHtml)) {
      fs2.unlinkSync(tmpHtml);
    }
    if (fs2.existsSync(tmpUserDir)) {
      fs2.rmSync(tmpUserDir, { recursive: true, force: true });
    }
  }
}

// server/accounting/accounting-village/partnerPdf.ts
var MONTH_NAMES_EN = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER"
];
function esc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function getMonthFullEn(period) {
  const m = Number.parseInt(String(period || "").slice(5, 7), 10);
  return MONTH_NAMES_EN[m - 1] || "JANUARY";
}
function getYearStr(period) {
  return String(period || "").slice(0, 4);
}
function thbInt(n) {
  const num = Number(n || 0);
  const rounded = Math.round(num);
  const abs = Math.abs(rounded).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });
  return rounded < 0 ? `-\u0E3F${abs}` : `\u0E3F${abs}`;
}
function thbSmart(n) {
  const num = Number(n || 0);
  const hasCents = Math.abs(num - Math.round(num)) >= 5e-3;
  if (!hasCents) return thbInt(num);
  const abs = Math.abs(num).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return num < 0 ? `-\u0E3F${abs}` : `\u0E3F${abs}`;
}
function numUnits(n) {
  const num = Number(n || 0);
  if (Math.abs(num) < 5e-3) return "0";
  const isInt = Math.abs(num - Math.round(num)) < 5e-3;
  return isInt ? Math.round(num).toLocaleString("en-US", { maximumFractionDigits: 0 }) : num.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
function formatDmyShort(iso) {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
}
function lastDayOfMonthDmy(period) {
  const [yStr, mStr] = period.split("-");
  const y = Number.parseInt(yStr || "2026", 10);
  const m = Number.parseInt(mStr || "1", 10);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(lastDay).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}
function legacyRoomLabel(code) {
  const upper = String(code || "").trim().toUpperCase();
  if (upper === "JVL") return "J.VILLA L";
  if (upper === "JVR") return "J.VILLA R";
  if (upper === "JV") return "J.VILLA";
  if (upper === "P&L") return "P & L";
  return upper;
}
function invoiceStyles() {
  return `
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Verdana", "Tahoma", "Leelawadee UI", "Noto Sans Thai", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { width: 100%; }
    .inv-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 4px 10px 14px 10px;
    }
    .inv-title {
      font-size: 27px;
      font-weight: 700;
      letter-spacing: 0.01em;
      line-height: 1.1;
    }
    .inv-partner {
      font-size: 27px;
      font-weight: 700;
      padding-right: 18px;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 24px;
    }
    .meta-box {
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .meta-box td {
      border: 1px solid #000;
      padding: 3px 8px;
      vertical-align: top;
      font-size: 11px;
      line-height: 1.25;
    }
    .meta-label {
      background: #D9E2F3;
      font-weight: 700;
      white-space: nowrap;
    }
    .meta-val {
      background: #fff;
      min-width: 104px;
    }
    .sec-title {
      text-align: center;
      font-size: 20px;
      font-weight: 700;
      margin: 22px 0 12px;
      letter-spacing: 0.01em;
    }
    .inv-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .inv-table th {
      background: #D9E2F3;
      border: 1px solid #000;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 700;
      text-align: center;
    }
    .inv-table td {
      border: 1px solid #000;
      padding: 4px 8px;
      font-size: 11px;
      line-height: 1.28;
      vertical-align: middle;
    }
    .inv-table td.num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      width: 22%;
      padding-right: 12px;
    }
    .inv-table td.unit {
      text-align: center;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      width: 14%;
    }
    .inv-table tr.total-row td {
      font-weight: 700;
    }
    .inv-table tr.tall td {
      padding-top: 8px;
      padding-bottom: 8px;
    }
    .th-sub {
      display: block;
      font-size: 10.5px;
      font-weight: 400;
      color: #000;
      margin-top: 1px;
    }
    .inv-footer {
      margin-top: 22px;
      font-size: 9.8px;
      line-height: 1.45;
      color: #000;
      padding-left: 2px;
    }
    .dev-note {
      margin-top: 12px;
      font-size: 9px;
      color: #334155;
      border-top: 1px dashed #94a3b8;
      padding-top: 6px;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }
  `;
}
function accountingStyles() {
  return `
    @page { size: A4 portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Verdana", "Tahoma", "Leelawadee UI", "Noto Sans Thai", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 9.5px;
      line-height: 1.25;
    }
    .acc-sheet { width: 100%; }
    .acc-table {
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .acc-table th, .acc-table td {
      border: 1px solid #000;
      padding: 3px 6px;
      vertical-align: middle;
    }
    .green { background: #D8E4BC; }
    .blue { background: #D9E2F3; }
    .yellow { background: #FFFF00; }
    .bold { font-weight: 700; }
    .ctr { text-align: center; }
    .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .top-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 14px;
    }
    .sec-label {
      font-size: 10px;
      font-weight: 700;
      margin: 12px 0 3px;
      text-transform: uppercase;
    }
    .rent-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.5px solid #000;
      font-size: 8.8px;
    }
    .rent-table th {
      background: #D8E4BC;
      border: 1px solid #000;
      padding: 4px 4px;
      text-align: center;
      font-weight: 700;
      line-height: 1.15;
    }
    .rent-table td {
      border: 1px solid #000;
      padding: 2.5px 4px;
      vertical-align: middle;
      white-space: nowrap;
    }
    .rent-table td.guest-col {
      white-space: normal;
      word-break: break-word;
      max-width: 145px;
    }
    .total-inline td {
      border: 1px solid #000;
      padding: 2.5px 6px;
    }
    .no-border { border: none !important; }
    .note-arrow {
      font-size: 9px;
      margin-top: 3px;
      text-align: right;
      padding-right: 4px;
    }
    .spa-top-left-head {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      margin-bottom: 0;
    }
    .spa-acc-title {
      font-size: 13px;
      font-weight: 700;
      padding-bottom: 6px;
      white-space: nowrap;
    }
  `;
}
function renderMetaBoxes(period, buddhistYear, invoiceNumber) {
  const yearStr = getYearStr(period);
  const monthEn = getMonthFullEn(period);
  return `
    <div class="meta-row">
      <table class="meta-box" style="width: 34%;">
        <tr>
          <td class="meta-label" style="width: 44%;">YEAR<span class="th-sub">\u0E1B\u0E23\u0E30\u0E08\u0E33\u0E1B\u0E35</span></td>
          <td class="meta-val">${esc(yearStr)}<br/>${esc(buddhistYear)}</td>
        </tr>
        <tr>
          <td class="meta-label">MONTH<span class="th-sub">\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
          <td class="meta-val">${esc(monthEn)}</td>
        </tr>
      </table>
      <table class="meta-box" style="width: 38%; margin-right: 12px;">
        <tr>
          <td class="meta-label" style="width: 48%;">INVOICE N\xB0<span class="th-sub">\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E25\u0E02\u0E43\u0E1A\u0E01\u0E33\u0E01\u0E31\u0E1A</span></td>
          <td class="meta-val">${esc(invoiceNumber)}</td>
        </tr>
      </table>
    </div>
  `;
}
function renderPaymentFooter(en, th) {
  const cleanEn = String(en || "").trim();
  const cleanTh = String(th || "").trim();
  if (!cleanEn && !cleanTh) return "";
  return `
    <div class="inv-footer">
      ${cleanEn ? `<div>${esc(cleanEn)}</div>` : ""}
      ${cleanTh ? `<div>${esc(cleanTh)}</div>` : ""}
    </div>
  `;
}
function wrapHtml(title, styles, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>${styles}</style>
</head>
<body>${body}</body>
</html>`;
}
function renderPonBody(calc, config, activeDevInvestments = []) {
  const rules = config?.partnerRules;
  const activeDevs = activeDevInvestments.filter(
    (i) => i.active && i.recoveredAmount < i.totalCost
  );
  const devSummary = calc.exemptDevAmount > 0 && activeDevs.length > 0 ? `<div class="dev-note"><strong>Exempt DEV Investments:</strong> ${activeDevs.map((d) => `${esc(d.title)} (Residual ${thbInt(Math.max(0, d.totalCost - d.recoveredAmount))})`).join(" \xB7 ")}</div>` : "";
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">PON</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Gross Income Bungalows<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E1A\u0E31\u0E07\u0E01\u0E30\u0E42\u0E25</span></td>
            <td class="num">${thbInt(calc.incomes.bungalowsFp)}</td>
          </tr>
          <tr>
            <td>Income Restaurant<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E23\u0E49\u0E32\u0E19\u0E2D\u0E32\u0E2B\u0E32\u0E23</span></td>
            <td class="num">${thbInt(calc.incomes.restaurant)}</td>
          </tr>
          <tr>
            <td>Income Market<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E23\u0E49\u0E32\u0E19\u0E04\u0E49\u0E32</span></td>
            <td class="num">${thbInt(calc.incomes.market)}</td>
          </tr>
          <tr>
            <td>Income SPA<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E2A\u0E1B\u0E32</span></td>
            <td class="num">${thbInt(calc.incomes.extra)}</td>
          </tr>
          <tr class="total-row">
            <td>Total incomes<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.incomes.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryNet)}</td>
          </tr>
          <tr>
            <td>Electricity Units<span class="th-sub">\u0E04\u0E48\u0E32\u0E44\u0E1F\u0E1F\u0E49\u0E32</span></td>
            <td class="unit">${numUnits(calc.costs.electricityUnits)}</td>
            <td class="num">${thbInt(calc.costs.electricityCost)}</td>
          </tr>
          <tr>
            <td>Ordinary Costs<span class="th-sub">\u0E04\u0E48\u0E32\u0E43\u0E0A\u0E49\u0E08\u0E48\u0E32\u0E22\u0E17\u0E31\u0E48\u0E27\u0E44\u0E1B</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryPlusFoodStaff)}</td>
          </tr>
          <tr>
            <td>Maintenance and Extra Costs<span class="th-sub">\u0E04\u0E48\u0E32\u0E1A\u0E33\u0E23\u0E38\u0E07\u0E23\u0E31\u0E01\u0E29\u0E32\u0E15\u0E48\u0E32\u0E07\u0E46</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.maintenanceFp)}</td>
          </tr>
          <tr>
            <td>Accounting Costs<span class="th-sub">\u0E15\u0E49\u0E19\u0E17\u0E38\u0E19\u0E17\u0E32\u0E07\u0E1A\u0E31\u0E0D\u0E0A\u0E35</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.accountingCosts)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs<span class="th-sub">\u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Flower Power Village income<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14\u0E02\u0E2D\u0E07 Flower Power</span></td>
            <td class="num">${thbInt(calc.netVillageIncome)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Commission ${esc(calc.commissionPct)}%<span class="th-sub">\u0E04\u0E2D\u0E21\u0E21\u0E34\u0E2A\u0E0A\u0E31\u0E48\u0E19 ${esc(calc.commissionPct)}%</span></td>
            <td class="num">${thbInt(calc.commissionAmount)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.ponPaymentFooterEn, rules?.ponPaymentFooterTh)}
      ${devSummary}
    </div>
  `;
}
function buildPonInvoiceHtml(calc, activeDevInvestments = [], config) {
  return wrapHtml(
    `InvoicePon ${calc.period}`,
    invoiceStyles(),
    renderPonBody(calc, config, activeDevInvestments)
  );
}
function renderWeeInvoiceBody(calc, config) {
  const rules = config?.partnerRules;
  const roomPct = rules?.weeRoomSharePct ?? 50;
  const elecPct = rules?.weeElectricitySharePct ?? 50;
  const waterPct = rules?.weeWaterSharePct ?? 20;
  const ordPct = rules?.weeOrdinarySharePct ?? 50;
  const constPct = rules?.weeConstructionSharePct ?? 50;
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">WEE</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Rooms Rental ${esc(roomPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E40\u0E0A\u0E48\u0E32\u0E2B\u0E49\u0E2D\u0E07\u0E1E\u0E31\u0E01</span></td>
            <td class="num">${thbInt(calc.roomsRentalShare)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryShare)}</td>
          </tr>
          <tr>
            <td>Electricity ${esc(elecPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E44\u0E1F\u0E1F\u0E49\u0E32 ${esc(elecPct)}%</span></td>
            <td class="unit">${numUnits(calc.costs.electricityUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.electricityCost)}</td>
          </tr>
          <tr>
            <td>Water ${esc(waterPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E19\u0E49\u0E33 ${esc(waterPct)}%</span></td>
            <td class="unit">${numUnits(calc.costs.waterUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.waterCost)}</td>
          </tr>
          <tr class="tall">
            <td>Ordinary Costs ${esc(ordPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryShare)}</td>
          </tr>
          <tr class="tall">
            <td>Construction Costs ${esc(constPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.constructionShare)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs<span class="th-sub">\u0E23\u0E27\u0E21\u0E15\u0E49\u0E19\u0E17\u0E38\u0E19\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Cash Available<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E17\u0E35\u0E48\u0E21\u0E35\u0E2D\u0E22\u0E39\u0E48\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.closingCashBalance)}</td>
          </tr>
          <tr class="tall">
            <td>Total Gain without Constructions</td>
            <td class="num">${thbInt(calc.gainWithoutConstructions)}</td>
          </tr>
          <tr class="tall total-row">
            <td>Total Net Gain</td>
            <td class="num">${thbInt(calc.totalNetGain)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.weePaymentFooterEn, rules?.weePaymentFooterTh)}
    </div>
  `;
}
function buildWeeInvoiceHtml(calc, config) {
  return wrapHtml(`InvoiceWee ${calc.period}a`, invoiceStyles(), renderWeeInvoiceBody(calc, config));
}
function renderWeeAccountingBody(calc) {
  const yearStr = getYearStr(calc.period);
  const monthAbbr = getMonthAbbr(calc.period);
  const costItems = calc.costItems || [];
  const costTotal100 = costItems.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const costTotal50 = costTotal100 * 0.5;
  const totalDeposit = calc.totalNetGain - calc.transfersOut + calc.transfersIn;
  const summaryDate = lastDayOfMonthDmy(calc.period);
  const costRows = costItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No JV cost entries for this month</td></tr>` : costItems.map(
    (r) => `
          <tr>
            <td class="ctr" style="width: 22%;">${esc(r.date)}</td>
            <td style="width: 56%;">${esc(r.description)}</td>
            <td class="num" style="width: 22%;">${r.amount > 0 ? thbInt(r.amount) : ""}</td>
          </tr>`
  ).join("");
  const transferRows = (calc.transferItems || []).map(
    (t) => `
        <tr>
          <td class="ctr">${esc(t.date)}</td>
          <td class="num">${t.direction === "in" ? thbInt(Math.abs(t.amount)) : ""}</td>
          <td class="num">${t.direction === "out" ? thbInt(-Math.abs(t.amount)) : ""}</td>
          <td class="num">${thbInt(t.amount)}</td>
        </tr>`
  ).join("");
  const rentRows = calc.details.length === 0 ? `<tr><td colspan="9" class="ctr" style="color:#64748b;">No Jungle Villas bookings in ${esc(getMonthFullEn(calc.period))}</td></tr>` : calc.details.map(
    (d) => `
          <tr>
            <td>${esc(d.channelLabel)}</td>
            <td class="ctr">${esc(formatDmyShort(d.checkIn))}</td>
            <td class="ctr">${esc(formatDmyShort(d.checkOut))}</td>
            <td>${esc(legacyRoomLabel(d.roomCode))}</td>
            <td>${esc(d.bookingCode)}</td>
            <td class="guest-col">${esc(d.guestName)}</td>
            <td class="ctr">${d.days}</td>
            <td class="num">${thbInt(d.dailyGross)}</td>
            <td class="num">${thbInt(d.netGain)}</td>
          </tr>`
  ).join("");
  return `
    <div class="acc-sheet">
      <div class="top-grid">
        <table class="acc-table" style="width: 49%;">
          <thead>
            <tr class="green">
              <th style="width: 24%;">DATE</th>
              <th style="width: 26%;">MONTLY<br/>INCOME</th>
              <th style="width: 25%;">MONEY<br/>TRANSF OUT</th>
              <th style="width: 25%;">TOTAL<br/>DEPOSIT</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="ctr">${esc(summaryDate)}</td>
              <td class="num">${thbInt(calc.totalNetGain)}</td>
              <td class="num">${calc.transfersOut > 0 ? thbInt(calc.transfersOut) : ""}</td>
              <td class="num">${thbInt(totalDeposit)}</td>
            </tr>
            ${transferRows}
          </tbody>
        </table>

        <table class="acc-table" style="width: 11%; margin-top: 0;">
          <tr>
            <td class="yellow ctr bold" style="padding: 5px 4px; font-size: 11px;">
              ${esc(yearStr)}<br/><span style="font-size: 9px;">${esc(monthAbbr)}</span>
            </td>
          </tr>
        </table>

        <div style="width: 37%;">
          <table class="acc-table" style="width: 100%;">
            <tr>
              <td class="green" style="width: 68%; font-size: 8.8px;">TOTAL CASH AVAILABLE BEFORE</td>
              <td class="num" style="width: 32%;">${thbInt(calc.openingCashBalance)}</td>
            </tr>
            <tr>
              <td class="green bold" style="font-size: 8.8px;">TOTAL CASH AVAILABLE NOW</td>
              <td class="yellow num bold">${thbInt(calc.closingCashBalance)}</td>
            </tr>
          </table>
          <div class="note-arrow">&lt;-- Disponibilit\xE0 contanti di questo mese</div>
        </div>
      </div>

      <div class="sec-label">COSTS OF THE MONTH:</div>
      <table class="acc-table" style="width: 50%;">
        <thead>
          <tr class="green">
            <th style="width: 22%;">DATE</th>
            <th style="width: 56%;">DESCRIPTION</th>
            <th style="width: 22%;">COST</th>
          </tr>
        </thead>
        <tbody>
          ${costRows}
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL:</td>
            <td class="num bold">${thbInt(costTotal100)}</td>
          </tr>
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL 50% :</td>
            <td class="num bold">${thbInt(costTotal50)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-label">RENTS OF THE MONTH:</div>
      <table class="rent-table">
        <thead>
          <tr>
            <th style="width: 15%;">ONLINE<br/>AGENCY</th>
            <th style="width: 9%;">CHECK<br/>IN</th>
            <th style="width: 9%;">CHECK<br/>OUT</th>
            <th style="width: 10%;">LOCATION<br/>NAME</th>
            <th style="width: 11%;">GUEST<br/>CODE</th>
            <th style="width: 23%;">GUEST<br/>NAME</th>
            <th style="width: 5%;">TOT<br/>DAYS</th>
            <th style="width: 9%;">DAILY<br/>GROSS</th>
            <th style="width: 9%;">NET<br/>GAIN</th>
          </tr>
        </thead>
        <tbody>
          ${rentRows}
        </tbody>
      </table>
    </div>
  `;
}
function buildWeeAccountingHtml(calc) {
  return wrapHtml(`InvoiceWee ${calc.period}b`, accountingStyles(), renderWeeAccountingBody(calc));
}
function renderSpaInvoiceBody(calc, config) {
  const rules = config?.partnerRules;
  const waterPct = rules?.spaWaterSharePct ?? 10;
  const icePct = rules?.spaIceSharePct ?? 50;
  const shopPct = rules?.spaShopSharePct ?? 50;
  const fridgePct = rules?.spaFridgeSharePct ?? 100;
  const ordPct = rules?.spaOrdinarySharePct ?? 50;
  const foodPct = rules?.spaFoodSharePct ?? 100;
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">SPA</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Income Activities</td>
            <td class="num">${thbInt(calc.incomes.activities)}</td>
          </tr>
          <tr>
            <td>Income Retreats</td>
            <td class="num">${thbInt(calc.incomes.retreats)}</td>
          </tr>
          <tr>
            <td>Income Tuk Tuk 50%</td>
            <td class="num">${thbInt(calc.incomes.tukTuk50)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryShare)}</td>
          </tr>
          <tr>
            <td>Water ${esc(waterPct)}%</td>
            <td class="unit">${numUnits(calc.costs.waterUnitsFull)}</td>
            <td class="num">${thbInt(calc.costs.waterCost)}</td>
          </tr>
          <tr>
            <td>Electricity Yoga and Sauna 50%</td>
            <td class="unit">${numUnits(calc.costs.yogaSaunaUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.yogaSaunaCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Ice Machine ${esc(icePct)}%</td>
            <td class="unit">${numUnits(calc.costs.iceUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.iceCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Shop ${esc(shopPct)}%</td>
            <td class="unit">${numUnits(calc.costs.shopUnitsFull)}</td>
            <td class="num">${thbSmart(calc.costs.shopCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Fridge Shop ${esc(fridgePct)}%</td>
            <td class="unit">${numUnits(calc.costs.fridgeUnitsFull)}</td>
            <td class="num">${thbSmart(calc.costs.fridgeNetCost)}</td>
          </tr>
          <tr class="tall">
            <td>Ordinary Costs ${esc(ordPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryShare)}</td>
          </tr>
          <tr class="tall">
            <td>Construction Costs 50%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.constructionShare)}</td>
          </tr>
          <tr>
            <td>Food ${esc(foodPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.foodShare)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Cash Available<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E17\u0E35\u0E48\u0E21\u0E35\u0E2D\u0E22\u0E39\u0E48\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.closingCashBalance)}</td>
          </tr>
          <tr class="tall">
            <td>Total Gain without Constructions</td>
            <td class="num">${thbInt(calc.gainWithoutConstructions)}</td>
          </tr>
          <tr class="tall total-row">
            <td>Total Net Gain</td>
            <td class="num">${thbInt(calc.totalNetGain)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.spaPaymentFooterEn, rules?.spaPaymentFooterTh)}
    </div>
  `;
}
function buildSpaInvoiceHtml(calc, config) {
  return wrapHtml(`InvoiceSpa ${calc.period}a`, invoiceStyles(), renderSpaInvoiceBody(calc, config));
}
function renderSpaAccountingBody(calc) {
  const yearStr = getYearStr(calc.period);
  const monthEn = getMonthFullEn(calc.period);
  const costItems = calc.costItems || [];
  const transferItems = calc.transferItems || [];
  const costTotal100 = costItems.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const costTotal50 = costTotal100 * 0.5;
  const transferRows = transferItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No transfers recorded</td></tr>` : transferItems.map(
    (t) => `
          <tr>
            <td class="ctr" style="width: 28%;">${esc(t.date)}</td>
            <td style="width: 48%;">${esc(t.description)}</td>
            <td class="num" style="width: 24%;">${thbInt(t.amount)}</td>
          </tr>`
  ).join("");
  const costRows = costItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No SPA cost entries for this month</td></tr>` : costItems.map(
    (r) => `
          <tr>
            <td class="ctr" style="width: 26%;">${esc(r.date)}</td>
            <td style="width: 52%;">${esc(r.description)}</td>
            <td class="num" style="width: 22%;">${thbSmart(r.amount)}</td>
          </tr>`
  ).join("");
  return `
    <div class="acc-sheet">
      <div class="top-grid" style="align-items: flex-start;">
        <div style="width: 54%;">
          <div class="spa-top-left-head">
            <table class="acc-table" style="width: 54%;">
              <tr>
                <td class="blue bold" style="width: 48%;">YEAR</td>
                <td class="ctr" style="width: 52%;">${esc(yearStr)}</td>
              </tr>
              <tr>
                <td class="blue bold">MONTH</td>
                <td class="ctr">${esc(monthEn)}</td>
              </tr>
            </table>
            <div class="spa-acc-title">ACCOUNTING SPA</div>
          </div>

          <table class="acc-table" style="width: 100%; border-top: none;">
            <thead>
              <tr class="green">
                <th style="width: 28%; border-top: none;">DATE</th>
                <th style="width: 48%; border-top: none;">DESCRIPTION</th>
                <th style="width: 24%; border-top: none;">MONEY<br/>TRANSFERS</th>
              </tr>
            </thead>
            <tbody>
              ${transferRows}
            </tbody>
          </table>
        </div>

        <table class="acc-table" style="width: 43%; margin-top: 14px;">
          <tr>
            <td class="green" style="width: 68%;">INCOME OF THE MONTH</td>
            <td class="num" style="width: 32%;">${thbInt(calc.totalNetGain)}</td>
          </tr>
          <tr>
            <td class="green">TOTAL CASH AVAILABLE BEFORE</td>
            <td class="num">${thbInt(calc.openingCashBalance)}</td>
          </tr>
          <tr>
            <td class="green bold">TOTAL CASH AVAILABLE NOW</td>
            <td class="num bold">${thbInt(calc.closingCashBalance)}</td>
          </tr>
        </table>
      </div>

      <div class="sec-label" style="margin-top: 16px;">COSTS OF THE MONTH:</div>
      <table class="acc-table" style="width: 54%;">
        <thead>
          <tr class="green">
            <th style="width: 26%;">DATE</th>
            <th style="width: 52%;">DESCRIPTION</th>
            <th style="width: 22%;">COST</th>
          </tr>
        </thead>
        <tbody>
          ${costRows}
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL:</td>
            <td class="num bold">${thbSmart(costTotal100)}</td>
          </tr>
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL 50%:</td>
            <td class="num bold">${thbSmart(costTotal50)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}
function buildSpaAccountingHtml(calc) {
  return wrapHtml(`InvoiceSpa ${calc.period}b`, accountingStyles(), renderSpaAccountingBody(calc));
}
function buildPartnerPreviewHtml(params) {
  if (params.partner === "PON" && params.ponInvoice) {
    return buildPonInvoiceHtml(
      params.ponInvoice,
      params.activeDevInvestments || [],
      params.config
    );
  }
  if (params.partner === "WEE" && params.weeInvoice) {
    const combinedStyles = `${invoiceStyles()}
${accountingStyles().replace(/@page\s*\{[^}]*\}/g, "")}`;
    return wrapHtml(
      `InvoiceWee ${params.weeInvoice.period} (Preview a + b)`,
      combinedStyles,
      `${renderWeeInvoiceBody(params.weeInvoice, params.config)}
       <div class="page-break"></div>
       ${renderWeeAccountingBody(params.weeInvoice)}`
    );
  }
  if (params.partner === "SPA" && params.spaInvoice) {
    const combinedStyles = `${invoiceStyles()}
${accountingStyles().replace(/@page\s*\{[^}]*\}/g, "")}`;
    return wrapHtml(
      `InvoiceSpa ${params.spaInvoice.period} (Preview a + b)`,
      combinedStyles,
      `${renderSpaInvoiceBody(params.spaInvoice, params.config)}
       <div class="page-break"></div>
       ${renderSpaAccountingBody(params.spaInvoice)}`
    );
  }
  throw new Error(`Dati fattura mancanti per preview partner ${params.partner}.`);
}
function resolveVillageInvoicesBaseFolder() {
  return resolveDriveSubpath("Accounting-Village-Invoices", ["Accounting Flower Power Village"]);
}
async function exportPartnerInvoicePdf(params) {
  const folderPath = params.outputFolderOverride || path3.join(resolveVillageInvoicesBaseFolder(), params.season, params.period);
  if (!fs3.existsSync(folderPath)) {
    fs3.mkdirSync(folderPath, { recursive: true });
  }
  const jobs = [];
  if (params.partner === "PON" && params.ponInvoice) {
    jobs.push({
      fileName: `InvoicePon ${params.period}.pdf`,
      html: buildPonInvoiceHtml(
        params.ponInvoice,
        params.activeDevInvestments || [],
        params.config
      )
    });
  } else if (params.partner === "WEE" && params.weeInvoice) {
    jobs.push({
      fileName: `InvoiceWee ${params.period}a.pdf`,
      html: buildWeeInvoiceHtml(params.weeInvoice, params.config)
    });
    jobs.push({
      fileName: `InvoiceWee ${params.period}b.pdf`,
      html: buildWeeAccountingHtml(params.weeInvoice)
    });
  } else if (params.partner === "SPA" && params.spaInvoice) {
    jobs.push({
      fileName: `InvoiceSpa ${params.period}a.pdf`,
      html: buildSpaInvoiceHtml(params.spaInvoice, params.config)
    });
    jobs.push({
      fileName: `InvoiceSpa ${params.period}b.pdf`,
      html: buildSpaAccountingHtml(params.spaInvoice)
    });
  } else {
    throw new Error(`Dati fattura mancanti per partner ${params.partner}.`);
  }
  const files = [];
  for (const job of jobs) {
    const filePath = path3.join(folderPath, job.fileName);
    await renderHtmlToPdfFile(job.html, filePath);
    files.push({ fileName: job.fileName, filePath });
  }
  return {
    fileName: files[0].fileName,
    filePath: files[0].filePath,
    files,
    folderPath
  };
}
async function exportAllPartnerInvoicesPdf(params) {
  const allFiles = [];
  let folderPath = "";
  for (const partner of ["PON", "WEE", "SPA"]) {
    const res = await exportPartnerInvoicePdf({
      partner,
      season: params.season,
      period: params.period,
      ponInvoice: params.ponInvoice,
      weeInvoice: params.weeInvoice,
      spaInvoice: params.spaInvoice,
      config: params.config,
      activeDevInvestments: params.activeDevInvestments,
      outputFolderOverride: params.outputFolderOverride
    });
    folderPath = res.folderPath;
    allFiles.push(...res.files);
  }
  return { files: allFiles, folderPath };
}
export {
  buildPartnerPreviewHtml,
  buildPonInvoiceHtml,
  buildSpaAccountingHtml,
  buildSpaInvoiceHtml,
  buildWeeAccountingHtml,
  buildWeeInvoiceHtml,
  exportAllPartnerInvoicesPdf,
  exportPartnerInvoicePdf,
  resolveVillageInvoicesBaseFolder
};
