import fs from "fs";
import path from "path";
import type {
  DevInvestmentRecord,
  PartnerCode,
  PonInvoiceCalc,
  SpaInvoiceCalc,
  WeeInvoiceCalc,
} from "../../../src/admin/accounting/lib/accounting-village/types";
import {
  formatEnglishMonthYear,
  renderHtmlToPdfFile,
} from "../drive/archiveOutput";
import { resolveDriveSubpath } from "../drive/resolveDriveRoot";

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function thb(n: number): string {
  return `${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} THB`;
}

function baseStyles(): string {
  return `
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", "Tahoma", "Noto Sans Thai", Arial, sans-serif;
      color: #0f172a;
      font-size: 11px;
      line-height: 1.4;
      margin: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 3px solid #0f766e;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .brand { font-size: 18px; font-weight: 900; color: #0f766e; margin: 0; }
    .subtitle { font-size: 11px; color: #475569; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 11px; }
    .meta strong { font-size: 13px; color: #0f172a; }
    h2 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #0f766e;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 3px;
      margin: 14px 0 6px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th, td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; }
    th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .total-row td { background: #f0fdfa; font-weight: 800; border-top: 2px solid #0f766e; }
    .highlight-box {
      margin-top: 14px;
      border: 2px solid #0f766e;
      border-radius: 8px;
      padding: 10px 14px;
      background: #f0fdfa;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .highlight-box .label { font-size: 12px; font-weight: 800; color: #115e59; }
    .highlight-box .val { font-size: 17px; font-weight: 900; color: #0f172a; }
    .ledger { margin-top: 10px; width: 100%; }
    .ledger td { font-size: 11px; }
    .muted { color: #64748b; font-size: 10px; }
    .small-table th, .small-table td { padding: 3px 5px; font-size: 9.5px; }
    .footer { margin-top: 18px; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 9.5px; color: #64748b; text-align: center; }
  `;
}

export function buildPonInvoiceHtml(
  calc: PonInvoiceCalc,
  activeDevInvestments: DevInvestmentRecord[] = []
): string {
  const monthEn = formatEnglishMonthYear(calc.period);
  const devRows = activeDevInvestments
    .filter((i) => i.active && i.recoveredAmount < i.totalCost)
    .map(
      (i) =>
        `<tr><td>${esc(i.title)}</td><td>${esc(i.startPeriod)}</td><td class="num">${thb(i.totalCost)}</td><td class="num">${thb(i.recoveredAmount)}</td><td class="num">${thb(Math.max(0, i.totalCost - i.recoveredAmount))}</td></tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>PON Invoice ${esc(monthEn)}</title><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <div>
      <p class="brand">FLOWER POWER VILLAGE — ONLY PON CO., LTD.</p>
      <p class="subtitle">Monthly Partner Statement · Koh Phayam, Ranong</p>
    </div>
    <div class="meta">
      <strong>INVOICE ${esc(calc.invoiceNumber)}</strong><br/>
      Period: ${esc(monthEn)} (B.E. ${calc.buddhistYear})<br/>
      Season: ${esc(calc.season)}
    </div>
  </div>

  <h2>1. Village Incomes</h2>
  <table>
    <thead><tr><th>Description</th><th class="num">Amount (THB)</th></tr></thead>
    <tbody>
      <tr><td>FP Bungalows &amp; Tents (Net Room Income)</td><td class="num">${thb(calc.incomes.bungalowsFp)}</td></tr>
      <tr><td>Restaurant (Income minus costs &amp; help)</td><td class="num">${thb(calc.incomes.restaurant)}</td></tr>
      <tr><td>Market (Net Gain)</td><td class="num">${thb(calc.incomes.market)}</td></tr>
      <tr><td>Extra (Laundry, Motorbike, Tuk Tuk, Tickets, Ganja)</td><td class="num">${thb(calc.incomes.extra)}</td></tr>
      <tr class="total-row"><td>TOTAL INCOMES</td><td class="num">${thb(calc.incomes.total)}</td></tr>
    </tbody>
  </table>

  <h2>2. Village Costs</h2>
  <table>
    <thead><tr><th>Description</th><th class="num">Details</th><th class="num">Amount (THB)</th></tr></thead>
    <tbody>
      <tr><td>Salaries (Adjusted × ${calc.costs.salaryMultiplier})</td><td class="num">Raw: ${thb(calc.costs.salaryRaw)}</td><td class="num">${thb(calc.costs.salaryNet)}</td></tr>
      <tr><td>Electricity (Solar + Gen + Public + JV)</td><td class="num">${calc.costs.electricityUnits.toFixed(2)} kWh</td><td class="num">${thb(calc.costs.electricityCost)}</td></tr>
      <tr><td>Ordinary Costs + Staff Food</td><td class="num">Ord ${thb(calc.costs.ordinaryCosts)} / Food ${thb(calc.costs.foodStaff)}</td><td class="num">${thb(calc.costs.ordinaryPlusFoodStaff)}</td></tr>
      <tr><td>Maintenance FP</td><td class="num">—</td><td class="num">${thb(calc.costs.maintenanceFp)}</td></tr>
      <tr><td>Accounting &amp; Taxes</td><td class="num">—</td><td class="num">${thb(calc.costs.accountingCosts)}</td></tr>
      <tr class="total-row"><td colspan="2">TOTAL COSTS</td><td class="num">${thb(calc.costs.total)}</td></tr>
    </tbody>
  </table>

  ${
    calc.exemptDevAmount > 0 && devRows
      ? `<h2>3. Exempt Development Investments</h2>
      <table class="small-table">
        <thead><tr><th>Project</th><th>Start</th><th class="num">Total</th><th class="num">Recovered</th><th class="num">Residual</th></tr></thead>
        <tbody>${devRows}</tbody>
      </table>`
      : ""
  }

  <div class="highlight-box">
    <div>
      <div class="label">NET VILLAGE INCOME: ${thb(calc.netVillageIncome)}</div>
      <div class="muted">Commission Rate: ${calc.commissionPct}%${calc.exemptDevAmount > 0 ? ` · Exempt DEV: ${thb(calc.exemptDevAmount)}` : ""}</div>
    </div>
    <div class="val">PON COMMISSION: ${thb(calc.commissionAmount)}</div>
  </div>

  <div class="footer">Generated by Flower Power Village Accounting Engine · ${esc(new Date().toISOString().slice(0, 10))}</div>
</body></html>`;
}

export function buildWeeInvoiceHtml(calc: WeeInvoiceCalc): string {
  const monthEn = formatEnglishMonthYear(calc.period);
  const detailRows =
    calc.details.length === 0
      ? `<tr><td colspan="8" class="muted" style="text-align:center;">No Jungle Villas bookings in ${esc(monthEn)}</td></tr>`
      : calc.details
          .map(
            (d) => `<tr>
              <td>${esc(d.channelLabel)}</td>
              <td>${esc(d.roomCode)}</td>
              <td>${esc(d.checkIn)}</td>
              <td>${esc(d.checkOut)}</td>
              <td>${esc(d.bookingCode)}</td>
              <td>${esc(d.guestName)}</td>
              <td class="num">${d.days}</td>
              <td class="num">${thb(d.netGain)}</td>
            </tr>`
          )
          .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>WEE Invoice ${esc(monthEn)}</title><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <div>
      <p class="brand">FLOWER POWER VILLAGE — JUNGLE VILLAS (WEE)</p>
      <p class="subtitle">Monthly Partner Statement · Mode: ${esc(calc.mode)}${calc.invoiceDiscountPct ? ` · Discount ${calc.invoiceDiscountPct}%` : ""}</p>
    </div>
    <div class="meta">
      <strong>INVOICE ${esc(calc.invoiceNumber)}</strong><br/>
      Period: ${esc(monthEn)} (B.E. ${calc.buddhistYear})<br/>
      Season: ${esc(calc.season)}
    </div>
  </div>

  <h2>1. Jungle Villas Bookings Detail</h2>
  <table class="small-table">
    <thead><tr><th>Channel</th><th>Room</th><th>Check-In</th><th>Check-Out</th><th>Code</th><th>Guest</th><th class="num">Days</th><th class="num">Net Gain</th></tr></thead>
    <tbody>
      ${detailRows}
      <tr class="total-row"><td colspan="7">TOTAL RENTALS (100%)</td><td class="num">${thb(calc.roomsRentalFull)}</td></tr>
      <tr class="total-row"><td colspan="7">WEE SHARE (50%)</td><td class="num">${thb(calc.roomsRentalShare)}</td></tr>
    </tbody>
  </table>

  <h2>2. Shared Costs (WEE Share)</h2>
  <table>
    <thead><tr><th>Description</th><th class="num">Full (100%)</th><th class="num">WEE Share</th></tr></thead>
    <tbody>
      <tr><td>Staff Salaries (JV)</td><td class="num">${thb(calc.costs.salaryFull)}</td><td class="num">${thb(calc.costs.salaryShare)}</td></tr>
      <tr><td>Electricity (JV + Garden + Pool kWh)</td><td class="num">${calc.costs.electricityUnitsFull.toFixed(2)} kWh</td><td class="num">${thb(calc.costs.electricityCost)} (${calc.costs.electricityUnitsShare.toFixed(2)} kWh)</td></tr>
      <tr><td>Water</td><td class="num">${calc.costs.waterUnitsFull.toFixed(2)} u</td><td class="num">${thb(calc.costs.waterCost)} (${calc.costs.waterUnitsShare.toFixed(2)} u)</td></tr>
      <tr><td>Ordinary Costs JV</td><td class="num">${thb(calc.costs.ordinaryFull)}</td><td class="num">${thb(calc.costs.ordinaryShare)}</td></tr>
      <tr><td>Construction / DEV JV</td><td class="num">${thb(calc.costs.constructionFull)}</td><td class="num">${thb(calc.costs.constructionShare)}</td></tr>
      <tr class="total-row"><td colspan="2">TOTAL WEE COSTS</td><td class="num">${thb(calc.costs.total)}</td></tr>
    </tbody>
  </table>

  <h2>3. Perpetual Cash Balance</h2>
  <table class="ledger">
    <tbody>
      <tr><td>Opening Cash Balance</td><td class="num">${thb(calc.openingCashBalance)}</td></tr>
      <tr><td>Monthly Net Gain (excl. DEV: ${thb(calc.gainWithoutConstructions)})</td><td class="num">${thb(calc.totalNetGain)}</td></tr>
      <tr><td>Transfers OUT (paid to Wee)</td><td class="num">- ${thb(calc.transfersOut)}</td></tr>
      <tr><td>Transfers IN (received from Wee)</td><td class="num">+ ${thb(calc.transfersIn)}</td></tr>
      <tr class="total-row"><td>CLOSING CASH BALANCE</td><td class="num">${thb(calc.closingCashBalance)}</td></tr>
    </tbody>
  </table>

  <div class="footer">Generated by Flower Power Village Accounting Engine · ${esc(new Date().toISOString().slice(0, 10))}</div>
</body></html>`;
}

export function buildSpaInvoiceHtml(calc: SpaInvoiceCalc): string {
  const monthEn = formatEnglishMonthYear(calc.period);

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>SPA Invoice ${esc(monthEn)}</title><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <div>
      <p class="brand">FLOWER POWER VILLAGE — SPA / VALERIO</p>
      <p class="subtitle">Monthly Partner Statement · Koh Phayam, Ranong</p>
    </div>
    <div class="meta">
      <strong>INVOICE ${esc(calc.invoiceNumber)}</strong><br/>
      Period: ${esc(monthEn)} (B.E. ${calc.buddhistYear})<br/>
      Season: ${esc(calc.season)}
    </div>
  </div>

  <h2>1. Monthly Expenses Breakdown</h2>
  <table>
    <thead><tr><th>Description</th><th class="num">Full (100%)</th><th class="num">SPA Share</th></tr></thead>
    <tbody>
      <tr><td>Staff Salaries (SPA)</td><td class="num">${thb(calc.costs.salaryFull)}</td><td class="num">${thb(calc.costs.salaryShare)}</td></tr>
      <tr><td>Water</td><td class="num">${calc.costs.waterUnitsFull.toFixed(2)} u</td><td class="num">${thb(calc.costs.waterCost)} (${calc.costs.waterUnitsShare.toFixed(2)} u)</td></tr>
      <tr><td>Shop Electricity</td><td class="num">${calc.costs.shopUnitsFull.toFixed(2)} kWh</td><td class="num">${thb(calc.costs.shopCost50)} (${calc.costs.shopUnitsShare.toFixed(2)} kWh)</td></tr>
      <tr><td>Shop Fridge Electricity (net of 50% Ice Machine: -${thb(calc.costs.iceCost50)})</td><td class="num">${calc.costs.fridgeUnitsFull.toFixed(2)} kWh</td><td class="num">${thb(calc.costs.fridgeNetCost)}</td></tr>
      <tr><td>Ordinary Costs SPA</td><td class="num">${thb(calc.costs.ordinaryFull)}</td><td class="num">${thb(calc.costs.ordinaryShare)}</td></tr>
      <tr><td>Food Shop</td><td class="num">${thb(calc.costs.foodFull)}</td><td class="num">${thb(calc.costs.foodShare)}</td></tr>
      <tr class="total-row"><td colspan="2">TOTAL SPA COSTS</td><td class="num">${thb(calc.costs.total)}</td></tr>
    </tbody>
  </table>

  <h2>2. Perpetual Cash Balance</h2>
  <table class="ledger">
    <tbody>
      <tr><td>Opening Cash Balance</td><td class="num">${thb(calc.openingCashBalance)}</td></tr>
      <tr><td>Monthly Net Position (excl. utilities: ${thb(calc.totalWithoutUtilities)})</td><td class="num">${thb(calc.totalNetGain)}</td></tr>
      <tr><td>Transfers IN (received from Valerio)</td><td class="num">+ ${thb(calc.transfersIn)}</td></tr>
      <tr><td>Transfers OUT (paid to Valerio)</td><td class="num">- ${thb(calc.transfersOut)}</td></tr>
      <tr class="total-row"><td>CLOSING CASH BALANCE</td><td class="num">${thb(calc.closingCashBalance)}</td></tr>
    </tbody>
  </table>

  <div class="footer">Generated by Flower Power Village Accounting Engine · ${esc(new Date().toISOString().slice(0, 10))}</div>
</body></html>`;
}

export function resolveVillageInvoicesBaseFolder(): string {
  return resolveDriveSubpath("Accounting-Village-Invoices", ["Accounting Flower Power Village"]);
}

export async function exportPartnerInvoicePdf(params: {
  partner: PartnerCode;
  season: string;
  period: string;
  ponInvoice?: PonInvoiceCalc;
  weeInvoice?: WeeInvoiceCalc;
  spaInvoice?: SpaInvoiceCalc;
  activeDevInvestments?: DevInvestmentRecord[];
}): Promise<{ fileName: string; filePath: string; folderPath: string }> {
  const monthEn = formatEnglishMonthYear(params.period);
  const folderPath = path.join(resolveVillageInvoicesBaseFolder(), params.season, params.period);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  const fileName = `${params.partner}_Invoice_${monthEn}.pdf`;
  const filePath = path.join(folderPath, fileName);

  let html = "";
  if (params.partner === "PON" && params.ponInvoice) {
    html = buildPonInvoiceHtml(params.ponInvoice, params.activeDevInvestments || []);
  } else if (params.partner === "WEE" && params.weeInvoice) {
    html = buildWeeInvoiceHtml(params.weeInvoice);
  } else if (params.partner === "SPA" && params.spaInvoice) {
    html = buildSpaInvoiceHtml(params.spaInvoice);
  } else {
    throw new Error(`Dati fattura mancanti per partner ${params.partner}.`);
  }

  await renderHtmlToPdfFile(html, filePath);
  return { fileName, filePath, folderPath };
}
