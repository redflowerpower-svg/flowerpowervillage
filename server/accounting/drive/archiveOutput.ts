import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { resolveDriveSubpath } from "./resolveDriveRoot";

const execFileAsync = promisify(execFile);

function findHeadlessBrowser(): string {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    "Nessun browser compatibile (Edge/Chrome) trovato su questo PC per generare PDF."
  );
}

/**
 * Renders a self-contained HTML document to a real A4 PDF file on disk
 * using local headless Edge/Chrome (preserves Thai & Unicode fonts natively).
 */
export async function renderHtmlToPdfFile(html: string, outputPdfPath: string): Promise<void> {
  const browser = findHeadlessBrowser();
  const absOut = path.resolve(outputPdfPath);
  const dir = path.dirname(absOut);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpHtml = path.join(os.tmpdir(), `red-util-pdf-${stamp}.html`);
  const tmpUserDir = path.join(os.tmpdir(), `red-util-edge-${stamp}`);
  fs.writeFileSync(tmpHtml, html, "utf-8");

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
        fileUrl,
      ],
      { timeout: 60000 }
    );
    if (!fs.existsSync(absOut)) {
      throw new Error(`PDF non generato dal browser headless in ${absOut}`);
    }
  } finally {
    if (fs.existsSync(tmpHtml)) {
      fs.unlinkSync(tmpHtml);
    }
    if (fs.existsSync(tmpUserDir)) {
      fs.rmSync(tmpUserDir, { recursive: true, force: true });
    }
  }
}

const MONTH_ABBR_EN = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/**
 * Converts "2026-11" -> "NOV-2026" (English month-year format).
 */
export function formatEnglishMonthYear(period: string): string {
  const [yearStr, monthStr] = period.split("-");
  const monthIdx = Number.parseInt(monthStr || "1", 10) - 1;
  const abbr = MONTH_ABBR_EN[monthIdx] || "JAN";
  return `${abbr}-${yearStr}`;
}

export function getArchiveBaseName(app: "village" | "pizza", period: string): string {
  const monthYearEn = formatEnglishMonthYear(period);
  const appLabel = app === "village" ? "Tickets Flower Power Village" : "Tickets Flower Power Pizza";
  return `${appLabel} ${monthYearEn}`;
}

export function resolveArchivePeriodFolder(
  app: "village" | "pizza",
  period: string
): { driveMounted: boolean; periodFolder: string; ticketsDir: string; summaryDir: string } {
  const primaryFolder =
    app === "village" ? "Tickets Flower Power Village" : "Tickets Flower Power Pizza";
  const fallbacks = app === "village" ? ["Flower Power Accounting"] : [];
  const appRoot = resolveDriveSubpath(primaryFolder, fallbacks);
  const driveMounted = fs.existsSync(path.dirname(appRoot));
  const periodFolder = path.join(appRoot, period);
  const ticketsDir = periodFolder;
  const summaryDir = periodFolder;

  return { driveMounted, periodFolder, ticketsDir, summaryDir };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatBaht(n: number): string {
  return (
    "฿" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatBahtInt(n: number): string {
  return (
    "฿" +
    Math.round(n).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

function formatDateDisplay(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export interface ArchiveTicketInput {
  number: string;
  dateIso: string;
  lines: { qty: number; description: string; total: number }[];
  total: number;
  paidOnlineLabel?: string; // Village uses "Paid Online: Ksher" etc.
}

export interface ArchiveSummaryDayInput {
  dateLabel: string;
  income: number;
  ticketsCount: number;
  ticketCodes: string;
  vat7: number;
  beforeVat: number;
}

export interface ArchiveSummaryInput {
  titleLeft: string;
  monthLabel: string;
  totalIncome: number;
  totalTickets: number;
  ticketCodesRange: string;
  totalVat7: number;
  totalBeforeVat: number;
  days: ArchiveSummaryDayInput[];
}

export function buildTicketsA42x2Html(
  app: "village" | "pizza",
  tickets: ArchiveTicketInput[]
): string {
  const maxLines = app === "village" ? 15 : 22;
  const headerOrg =
    app === "village"
      ? "บริษัท โอนลี่พล จำกัด (สำนักงานใหญ่)"
      : "บริษัท โอนลี่พล จำกัด (สาขาที่ 1)";
  const headerAddr =
    app === "village"
      ? "14/32 ม.1 ต.เกาะพยาม อ.เมือง จ.ระนอง 85000"
      : "129/6 ม.1 ต.บางริ้น อ.เมืองระนอง จ.ระนอง 85000";
  const headerTel =
    app === "village"
      ? "Tel.095-8825573 &nbsp;&nbsp; Tax id. 0845562009083"
      : "Tel.0858844852 &nbsp;&nbsp; Tax id. 0845562009083";

  const pages: ArchiveTicketInput[][] = [];
  for (let i = 0; i < tickets.length; i += 4) {
    pages.push(tickets.slice(i, i + 4));
  }

  const renderCard = (t: ArchiveTicketInput) => {
    const visible = t.lines.slice(0, maxLines);
    const fillerCount = Math.max(1, maxLines - visible.length);
    const vat7 = t.total * (7 / 107);
    const beforeVat = t.total - vat7;

    const lineRows = visible
      .map(
        (l) => `
        <div class="item-row">
          <div class="qty">${l.qty}</div>
          <div class="desc">${escapeHtml(l.description)}</div>
          <div class="amt">${formatBaht(l.total)}</div>
        </div>`
      )
      .join("");

    const fillers = Array.from({ length: fillerCount })
      .map(
        () => `
        <div class="item-row">
          <div class="qty">&nbsp;</div>
          <div class="desc">&nbsp;</div>
          <div class="amt">&nbsp;</div>
        </div>`
      )
      .join("");

    return `
      <div class="card">
        <div class="card-header">
          <div class="title-th">ใบเสร็จรับเงิน/ใบกำกับภาษีอย่างย่อ</div>
          <div class="org-th">${headerOrg}</div>
          <div class="addr-th">${headerAddr}</div>
          <div class="tel-th">${headerTel}</div>
        </div>
        <div class="meta-row">
          <div>
            <div class="bold">Number</div>
            <div class="bold">${escapeHtml(t.number)}</div>
          </div>
          <div style="text-align:right">
            <div class="bold">Date</div>
            <div class="bold">${escapeHtml(formatDateDisplay(t.dateIso))}</div>
          </div>
        </div>
        <div class="items-wrap">
          <div class="items-head">
            <div style="text-align:center">Qty</div>
            <div style="text-align:center">Description</div>
            <div style="text-align:right">Total</div>
          </div>
          ${lineRows}
          ${fillers}
        </div>
        <div class="totals">
          ${t.paidOnlineLabel ? `<div class="paid-online">${escapeHtml(t.paidOnlineLabel)}</div>` : ""}
          <div class="tot-row"><span>Food and beverage</span><span class="num">${formatBaht(t.total)}</span></div>
          <div class="tot-row"><span>Before Vat</span><span class="num">${formatBaht(beforeVat)}</span></div>
          <div class="tot-row"><span>Vat 7%</span><span class="num">${formatBaht(vat7)}</span></div>
          <div class="tot-row grand"><span>Grand Total</span><span class="num">${formatBaht(t.total)}</span></div>
        </div>
      </div>`;
  };

  const pagesHtml = pages
    .map(
      (pg, idx) => `
      <div class="page ${idx < pages.length - 1 ? "page-break" : ""}">
        ${pg.map(renderCard).join("")}
      </div>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4 portrait; margin: 6mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: "Tahoma", "Leelawadee UI", "Segoe UI", Arial, sans-serif; color: #000; background: #fff; }
  .page { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; width: 100%; }
  .page-break { page-break-after: always; break-after: page; }
  .card { width: 90mm; height: 134mm; margin: 0 auto; border: 1.5px solid #000; padding: 2.5mm 3mm; display: flex; flex-direction: column; justify-content: space-between; font-size: ${app === "village" ? "10px" : "9.2px"}; line-height: 1.22; }
  .card-header { text-align: center; border-bottom: 1px solid #000; padding-bottom: 1.5mm; }
  .title-th, .org-th { font-weight: 700; font-size: 1.05em; }
  .addr-th { font-size: 0.92em; }
  .tel-th { font-weight: 700; font-size: 0.95em; }
  .meta-row { display: flex; justify-content: space-between; padding: 1.2mm 0; font-size: 1.05em; }
  .bold { font-weight: 700; }
  .items-wrap { flex: 1; }
  .items-head, .item-row { display: grid; grid-template-columns: 24px 1fr 64px; }
  .items-head { font-weight: 700; border-bottom: 1px solid #cbd5e1; padding-bottom: 0.5mm; margin-bottom: 0.5mm; }
  .item-row .qty { text-align: center; }
  .item-row .desc { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 2px; }
  .item-row .amt { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { border-top: 1px solid #000; padding-top: 1mm; margin-top: 1mm; }
  .paid-online { font-size: 0.9em; font-style: italic; margin-bottom: 0.5mm; }
  .tot-row { display: flex; justify-content: space-between; }
  .tot-row .num { font-variant-numeric: tabular-nums; }
  .tot-row.grand { font-weight: 700; font-size: 1.08em; border-top: 1px solid #000; padding-top: 0.5mm; margin-top: 0.5mm; }
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

export function buildSummaryPdfHtml(summary: ArchiveSummaryInput): string {
  const rowsHtml = summary.days
    .map(
      (d) => `
      <tr>
        <td>${escapeHtml(d.dateLabel)}</td>
        <td class="num">${formatBahtInt(d.income)}</td>
        <td class="ctr">${d.ticketsCount}</td>
        <td class="ctr">${escapeHtml(d.ticketCodes)}</td>
        <td class="num">${formatBahtInt(d.vat7)}</td>
        <td class="num">${formatBahtInt(d.beforeVat)}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #000; font-size: 11px; }
  .top { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 10px; font-size: 16px; font-weight: 800; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #64748b; padding: 4px 7px; }
  tr.tot-row th { background: #fef3c7; border: 1px solid #000; font-weight: 800; }
  tr.head-row th { background: #f1f5f9; border: 1px solid #000; font-weight: 700; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .ctr { text-align: center; }
</style>
</head>
<body>
  <div class="top">
    <div>${escapeHtml(summary.titleLeft)}</div>
    <div>${escapeHtml(summary.monthLabel)}</div>
  </div>
  <table>
    <thead>
      <tr class="tot-row">
        <th style="text-align:left">Total month :</th>
        <th class="num">${formatBahtInt(summary.totalIncome)}</th>
        <th class="ctr">${summary.totalTickets}</th>
        <th class="ctr">${escapeHtml(summary.ticketCodesRange)}</th>
        <th class="num">${formatBahtInt(summary.totalVat7)}</th>
        <th class="num">${formatBahtInt(summary.totalBeforeVat)}</th>
      </tr>
      <tr class="head-row">
        <th style="text-align:left">Date</th>
        <th class="num">Income</th>
        <th class="ctr">Tickets</th>
        <th class="ctr">Ticket Codes</th>
        <th class="num">Vat 7%</th>
        <th class="num">Before Vat</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;
}
