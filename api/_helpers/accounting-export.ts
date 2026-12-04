import PDFDocument from "pdfkit";
import { ensureGoogleDriveFolderPath, upsertFileToGoogleDrive, UploadResult } from "./google-drive.js";
import { getOmiseAuthHeader, getOmiseCredentials } from "./omise.js";

export const ACCOUNTING_COMPANY_INFO = {
  name: "ONLY PON CO., LTD.",
  address: "14/32 Moo 1, Tambon Koh Phayam, Mueang Ranong, Ranong 85000, Thailand",
  bank: "Kasikornbank (Ranong Branch)",
  accountNumber: "182-3-50786-7"
};

export const KSHER_FEE_RATE = 0.03745; // 3.5% + 7% VAT

export interface KsherAccountingItem {
  bankCreditDay: string;
  bankRef: string;
  customerDescription: string;
  grossPay: number;
  fee: number;
  netToBank: number;
  _sortTs?: number;
}

export interface OmiseAccountingItem {
  id: string;
  createdAt: string;
  description: string;
  sourceType: string;
  gross: number;
  feeWithVat: number;
  net: number;
  status: string;
}

export interface AccountingMonthlyPayload {
  company: typeof ACCOUNTING_COMPANY_INFO;
  period: string;
  generatedAt: string;
  ksher: {
    feeRate: number;
    totals: {
      gross: number;
      feeWithVat: number;
      netToBank: number;
    };
    items: KsherAccountingItem[];
  };
  omise: {
    totals: {
      gross: number;
      feeWithVat: number;
      net: number;
      availableBalance: number;
    };
    items: OmiseAccountingItem[];
  };
}

export interface AccountingExportResult {
  success: boolean;
  period: string;
  dateFrom: string;
  dateTo: string;
  folderId?: string;
  folderPath?: string;
  folderUrl?: string;
  payload: AccountingMonthlyPayload;
  files: UploadResult[];
  downloads?: {
    jsonContent: string;
    ksherCsvContent: string;
    omiseCsvContent: string;
    htmlContent: string;
    pdfBase64: string;
    omisePdfBase64: string;
  };
  warnings: string[];
}

function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function toBangkokYearMonth(dateInput: string | number | Date): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit"
  }).format(d);
}

function toBangkokDateISO(dateInput: string | number | Date): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(d);
}

function resolveDateRange(input: { period?: string; dateFrom?: string; dateTo?: string }): {
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
} {
  const df = (input.dateFrom || "").trim();
  const dt = (input.dateTo || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(df) && /^\d{4}-\d{2}-\d{2}$/.test(dt)) {
    const sameMonth = df.slice(0, 7) === dt.slice(0, 7);
    const [y, m] = df.split("-").map(Number);
    const lastDay = String(new Date(y, m, 0).getDate()).padStart(2, "0");
    const isFullMonth = sameMonth && df.endsWith("-01") && dt.endsWith(`-${lastDay}`);
    const periodLabel = isFullMonth ? df.slice(0, 7) : `${df}_to_${dt}`;
    return { periodLabel, dateFrom: df, dateTo: dt };
  }

  const period = (input.period || getCurrentMonthBangkok()).trim();
  if (!/^\d{4}-\d{2}$/.test(period)) {
    throw new Error(`Formato periodo non valido "${period}". Atteso YYYY-MM.`);
  }
  const [y, m] = period.split("-").map(Number);
  const lastDay = String(new Date(y, m, 0).getDate()).padStart(2, "0");
  return {
    periodLabel: period,
    dateFrom: `${period}-01`,
    dateTo: `${period}-${lastDay}`
  };
}

function formatBangkokDateTime(dateInput: string | number | Date): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

function getBangkokIsoTimestamp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}+07:00`;
}

export function getCurrentMonthBangkok(now: Date = new Date()): string {
  return toBangkokYearMonth(now);
}

export function getPreviousMonthBangkok(now: Date = new Date()): string {
  const current = toBangkokYearMonth(now);
  const [yStr, mStr] = current.split("-");
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month <= 0) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

function csvEscape(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function htmlEscape(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Aggregates Ksher transactions for `period` (YYYY-MM) from Supabase
 * (`payment_transactions` + `telegram_config` pending_booking_* confirmed records).
 */
async function collectKsherItemsForRange(
  dateFrom: string,
  dateTo: string,
  supabaseAdmin: any,
  warnings: string[]
): Promise<KsherAccountingItem[]> {
  if (!supabaseAdmin) {
    warnings.push("Supabase non configurato: impossibile leggere le transazioni Ksher dal DB.");
    return [];
  }

  const seenKeys = new Set<string>();
  const items: KsherAccountingItem[] = [];

  // 1. Primary ledger: payment_transactions
  try {
    const { data, error } = await supabaseAdmin
      .from("payment_transactions")
      .select("*")
      .eq("gateway", "ksher")
      .order("date", { ascending: true });

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (String(row.status || "PAID").toUpperCase() === "REFUNDED") continue;
        const rowDate = toBangkokDateISO(row.date || row.created_at);
        if (!rowDate || rowDate < dateFrom || rowDate > dateTo) continue;

        const key = String(row.orderNo || row.transactionId || row.id || "").trim();
        if (key) seenKeys.add(key);

        const gross = round2(Number(row.grossAmount ?? row.amount ?? 0));
        const fee = row.gatewayFee != null ? round2(Number(row.gatewayFee)) : round2(gross * KSHER_FEE_RATE);
        const net = row.netAmount != null ? round2(Number(row.netAmount)) : round2(gross - fee);
        const channelLabel = row.paymentChannel ? ` (${String(row.paymentChannel)})` : "";

        items.push({
          bankCreditDay: formatBangkokDateTime(row.date || row.created_at),
          bankRef: String(row.transactionId || row.orderNo || row.id || "Ksher"),
          customerDescription: `${row.customerName || "Guest"}${channelLabel}`,
          grossPay: gross,
          fee,
          netToBank: net,
          _sortTs: new Date(row.date || row.created_at).getTime() || 0
        });
      }
    }
  } catch (err: any) {
    warnings.push(`Lettura payment_transactions: ${err?.message || err}`);
  }

  // 2. Confirmed website bookings via Ksher in telegram_config (`pending_booking_%`)
  try {
    const { data: kvRows, error: kvErr } = await supabaseAdmin
      .from("telegram_config")
      .select("id, chat_id")
      .like("id", "pending_booking_%");

    if (!kvErr && Array.isArray(kvRows)) {
      for (const row of kvRows) {
        if (!row?.chat_id) continue;
        let rec: any = null;
        try {
          rec = JSON.parse(row.chat_id);
        } catch {
          continue;
        }
        if (!rec || rec.gateway !== "ksher") continue;
        if (rec.status !== "confirmed") continue;

        const ts = rec.updatedAt || rec.createdAt;
        const rowDate = ts ? toBangkokDateISO(ts) : "";
        if (!rowDate || rowDate < dateFrom || rowDate > dateTo) continue;

        const sessionId = String(rec.sessionId || row.id.replace(/^pending_booking_/, "")).trim();
        if (seenKeys.has(sessionId) || seenKeys.has(`KSHER-${sessionId}`)) continue;
        seenKeys.add(sessionId);

        const gross = round2(Number(rec.depositAmount ?? rec.grandTotal ?? 0));
        if (gross <= 0) continue;
        const fee = round2(gross * KSHER_FEE_RATE);
        const net = round2(gross - fee);

        const octPart = rec.octorateReservationId ? ` / Oct #${rec.octorateReservationId}` : "";
        const bankRef = `Ref ${sessionId}${octPart}`;
        const accPart = rec.accommodationName ? ` (${rec.accommodationName})` : "";

        items.push({
          bankCreditDay: formatBangkokDateTime(ts),
          bankRef,
          customerDescription: `${rec.guestName || "Guest"}${accPart}`,
          grossPay: gross,
          fee,
          netToBank: net,
          _sortTs: Number(ts) || 0
        });
      }
    }
  } catch (err: any) {
    warnings.push(`Lettura pending_booking Ksher: ${err?.message || err}`);
  }

  items.sort((a, b) => (a._sortTs || 0) - (b._sortTs || 0));
  return items.map(({ _sortTs, ...clean }) => clean);
}

/**
 * Aggregates Omise / Opn Payments charges & balance for `period` (YYYY-MM).
 */
async function collectOmiseDataForRange(
  dateFrom: string,
  dateTo: string,
  warnings: string[]
): Promise<AccountingMonthlyPayload["omise"]> {
  const emptyResult: AccountingMonthlyPayload["omise"] = {
    totals: { gross: 0, feeWithVat: 0, net: 0, availableBalance: 0 },
    items: []
  };

  try {
    const creds = await getOmiseCredentials();
    if (!creds.secretKey) {
      warnings.push("Credenziali Omise non configurate: riepilogo Omise impostato a zero.");
      return emptyResult;
    }

    const authHeader = getOmiseAuthHeader(creds.secretKey);

    // Fetch live available balance
    let availableBalance = 0;
    try {
      const balRes = await fetch("https://api.omise.co/balance", {
        headers: { Authorization: authHeader }
      });
      if (balRes.ok) {
        const balData = await balRes.json();
        const satang = Number(balData.transferable ?? balData.available ?? 0);
        availableBalance = round2(satang / 100);
      }
    } catch {
      // Non-blocking
    }

    // Paginate charges up to 5 pages (500 charges max)
    const items: OmiseAccountingItem[] = [];
    let offset = 0;
    const limit = 100;

    for (let page = 0; page < 5; page++) {
      const chRes = await fetch(
        `https://api.omise.co/charges?limit=${limit}&offset=${offset}&order=reverse_chronological`,
        { headers: { Authorization: authHeader } }
      );
      if (!chRes.ok) {
        warnings.push(`Omise API charges HTTP ${chRes.status}`);
        break;
      }
      const chJson = await chRes.json();
      const batch: any[] = Array.isArray(chJson.data) ? chJson.data : [];
      if (batch.length === 0) break;

      let reachedOlderDate = false;
      for (const ch of batch) {
        const chDate = toBangkokDateISO(ch.created_at);
        if (chDate && chDate < dateFrom) {
          reachedOlderDate = true;
          continue;
        }
        if (!chDate || chDate > dateTo) continue;
        if (!ch.paid || ch.status !== "successful" || ch.refunded) continue;

        const gross = round2(Number(ch.amount || 0) / 100);
        const feeWithVat = round2((Number(ch.fee || 0) + Number(ch.fee_vat || 0)) / 100);
        const net = ch.net != null ? round2(Number(ch.net) / 100) : round2(gross - feeWithVat);

        items.push({
          id: String(ch.id),
          createdAt: formatBangkokDateTime(ch.created_at),
          description: String(ch.description || ch.metadata?.orderId || "Pizza Order"),
          sourceType: String(ch.source?.type || ch.card?.brand || "card"),
          gross,
          feeWithVat,
          net,
          status: String(ch.status)
        });
      }

      if (reachedOlderDate || batch.length < limit) break;
      if (chJson.total && offset + limit >= chJson.total) break;
      offset += limit;
    }

    const grossTotal = round2(items.reduce((acc, i) => acc + i.gross, 0));
    const feeTotal = round2(items.reduce((acc, i) => acc + i.feeWithVat, 0));
    const netTotal = round2(items.reduce((acc, i) => acc + i.net, 0));

    return {
      totals: {
        gross: grossTotal,
        feeWithVat: feeTotal,
        net: netTotal,
        availableBalance
      },
      items
    };
  } catch (err: any) {
    warnings.push(`Errore lettura Omise: ${err?.message || err}`);
    return emptyResult;
  }
}

/**
 * Generates the 6-column CSV (with UTF-8 BOM for Excel).
 * Columns: Bank Credit Day, Bank Ref, Customer Description, Gross Pay, Fee, Net to the Bank
 */
export function buildAccountingCsvBuffer(payload: AccountingMonthlyPayload): Buffer {
  const headers = [
    "Bank Credit Day",
    "Bank Ref",
    "Customer Description",
    "Gross Pay",
    "Fee",
    "Net to the Bank"
  ];

  const lines = [headers.map(csvEscape).join(",")];
  for (const item of payload.ksher.items) {
    lines.push(
      [
        item.bankCreditDay,
        item.bankRef,
        item.customerDescription,
        item.grossPay.toFixed(2),
        item.fee.toFixed(2),
        item.netToBank.toFixed(2)
      ]
        .map(csvEscape)
        .join(",")
    );
  }

  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

/**
 * Generates Omise CSV (with UTF-8 BOM for Excel).
 */
export function buildOmiseCsvBuffer(payload: AccountingMonthlyPayload): Buffer {
  const headers = [
    "Date",
    "Charge ID",
    "Description",
    "Source",
    "Gross Pay",
    "Fee + VAT",
    "Net",
    "Status"
  ];

  const lines = [headers.map(csvEscape).join(",")];
  for (const item of payload.omise.items) {
    lines.push(
      [
        item.createdAt,
        item.id,
        item.description,
        item.sourceType,
        item.gross.toFixed(2),
        item.feeWithVat.toFixed(2),
        item.net.toFixed(2),
        item.status
      ]
        .map(csvEscape)
        .join(",")
    );
  }

  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

/**
 * Generates an official A4 HTML statement (Ksher only, NO signature block, single Bank Credit Date column).
 */
export function buildAccountingHtmlBuffer(payload: AccountingMonthlyPayload): Buffer {
  const rowsHtml =
    payload.ksher.items.length === 0
      ? `<tr><td colspan="6" style="text-align:center;padding:24px;color:#666;">No Ksher settlements recorded for ${htmlEscape(payload.period)}.</td></tr>`
      : payload.ksher.items
          .map(
            (item) => `
      <tr>
        <td>${htmlEscape(item.bankCreditDay)}</td>
        <td class="mono">${htmlEscape(item.bankRef)}</td>
        <td>${htmlEscape(item.customerDescription)}</td>
        <td class="num">${item.grossPay.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="num">${item.fee.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="num bold">${item.netToBank.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>`
          )
          .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Ksher Statement ${htmlEscape(payload.period)} - ${htmlEscape(payload.company.name)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; padding: 24px; }
    .header { border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company-name { font-size: 16px; font-weight: 800; letter-spacing: 0.3px; }
    .company-meta { font-size: 10px; color: #374151; margin-top: 4px; line-height: 1.45; }
    .doc-title { text-align: right; }
    .doc-title h1 { font-size: 13px; margin: 0; text-transform: uppercase; letter-spacing: 0.5px; }
    .doc-title .period { font-size: 12px; font-weight: 700; margin-top: 4px; color: #065f46; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi { border: 1px solid #d1d5db; border-radius: 6px; padding: 10px 12px; background: #f9fafb; }
    .kpi .label { font-size: 9px; text-transform: uppercase; color: #6b7280; font-weight: 700; }
    .kpi .value { font-size: 14px; font-weight: 800; margin-top: 4px; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th { background: #111827; color: #ffffff; text-align: left; padding: 7px 6px; font-size: 9px; text-transform: uppercase; }
    th.num, td.num { text-align: right; font-family: monospace; }
    td { border-bottom: 1px solid #e5e7eb; padding: 6px; vertical-align: top; }
    td.mono { font-family: monospace; font-size: 9.5px; }
    td.bold { font-weight: 700; }
    tfoot td { border-top: 2px solid #111827; border-bottom: none; font-weight: 800; background: #f3f4f6; padding: 8px 6px; }
    .footer-note { margin-top: 18px; font-size: 9px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="company-name">${htmlEscape(payload.company.name)}</div>
      <div class="company-meta">
        ${htmlEscape(payload.company.address)}<br />
        ${htmlEscape(payload.company.bank)} &mdash; A/C No. ${htmlEscape(payload.company.accountNumber)}
      </div>
    </div>
    <div class="doc-title">
      <h1>Ksher Pay Settlement Statement</h1>
      <div class="period">Period: ${htmlEscape(payload.period)}</div>
      <div style="font-size:9px;color:#6b7280;margin-top:3px;">Currency: THB</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="label">Gross Paid</div>
      <div class="value">${payload.ksher.totals.gross.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} THB</div>
    </div>
    <div class="kpi">
      <div class="label">Fee + 7% VAT (3.745%)</div>
      <div class="value">${payload.ksher.totals.feeWithVat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} THB</div>
    </div>
    <div class="kpi">
      <div class="label">Net Credited to Bank</div>
      <div class="value">${payload.ksher.totals.netToBank.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} THB</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:14%;">Bank Credit Date</th>
        <th style="width:27%;">Bank Ref</th>
        <th style="width:26%;">Customer Description</th>
        <th class="num" style="width:11%;">Gross Pay</th>
        <th class="num" style="width:10%;">Fee</th>
        <th class="num" style="width:12%;">Net to Bank</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL (${payload.ksher.items.length} settlements)</td>
        <td class="num">${payload.ksher.totals.gross.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="num">${payload.ksher.totals.feeWithVat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="num">${payload.ksher.totals.netToBank.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer-note">
    Generated automatically on ${htmlEscape(payload.generatedAt)} &bull; Official electronic statement (no signature required).
  </div>
</body>
</html>`;

  return Buffer.from(html, "utf8");
}

/**
 * Generates an official A4 PDF statement using PDFKit
 * (Ksher of the selected month only, NO signature block, single Bank Credit Date column).
 */
export function buildAccountingPdfBuffer(payload: AccountingMonthlyPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 72; // 595.28 - 72 = 523.28

    // Header
    doc.font("Helvetica-Bold").fontSize(14).fillColor("#111827").text(payload.company.name, 36, 36);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#374151")
      .text(payload.company.address, 36, 54)
      .text(`${payload.company.bank} — A/C No. ${payload.company.accountNumber}`, 36, 66);

    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor("#111827")
      .text("KSHER PAY SETTLEMENT STATEMENT", 36, 36, { align: "right", width: pageWidth });
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#065f46")
      .text(`Period: ${payload.period} (THB)`, 36, 51, { align: "right", width: pageWidth });

    doc.moveTo(36, 84).lineTo(36 + pageWidth, 84).lineWidth(1.2).strokeColor("#111827").stroke();

    // Summary boxes
    const boxY = 96;
    const boxW = (pageWidth - 16) / 3;
    const boxes = [
      { label: "GROSS PAID", val: `${payload.ksher.totals.gross.toFixed(2)} THB` },
      { label: "FEE + 7% VAT (3.745%)", val: `${payload.ksher.totals.feeWithVat.toFixed(2)} THB` },
      { label: "NET TO BANK", val: `${payload.ksher.totals.netToBank.toFixed(2)} THB` }
    ];
    boxes.forEach((b, idx) => {
      const bx = 36 + idx * (boxW + 8);
      doc.rect(bx, boxY, boxW, 38).fillAndStroke("#f9fafb", "#d1d5db");
      doc.font("Helvetica-Bold").fontSize(7).fillColor("#6b7280").text(b.label, bx + 8, boxY + 7);
      doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#111827").text(b.val, bx + 8, boxY + 19);
    });

    // Table columns (total width = 523)
    const cols = [
      { label: "Bank Credit Date", x: 36, w: 78, align: "left" as const },
      { label: "Bank Ref", x: 114, w: 145, align: "left" as const },
      { label: "Customer Description", x: 259, w: 134, align: "left" as const },
      { label: "Gross Pay", x: 393, w: 46, align: "right" as const },
      { label: "Fee", x: 439, w: 38, align: "right" as const },
      { label: "Net to Bank", x: 477, w: 46, align: "right" as const }
    ];

    const drawTableHeader = (yPos: number) => {
      doc.rect(36, yPos, pageWidth, 20).fill("#111827");
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
      for (const c of cols) {
        doc.text(c.label, c.x + 3, yPos + 6, { width: c.w - 6, align: c.align });
      }
      return yPos + 20;
    };

    let y = drawTableHeader(148);

    if (payload.ksher.items.length === 0) {
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#6b7280")
        .text(`No Ksher settlements recorded for ${payload.period}.`, 36, y + 14, {
          width: pageWidth,
          align: "center"
        });
      y += 36;
    } else {
      for (const item of payload.ksher.items) {
        if (y > 745) {
          doc.addPage();
          y = drawTableHeader(36);
        }
        const rowH = 22;
        doc.font("Helvetica").fontSize(7.5).fillColor("#111827");
        doc.text(item.bankCreditDay, cols[0].x + 3, y + 5, { width: cols[0].w - 6, align: "left" });
        doc.text(item.bankRef, cols[1].x + 3, y + 5, { width: cols[1].w - 6, align: "left", ellipsis: true });
        doc.text(item.customerDescription, cols[2].x + 3, y + 5, { width: cols[2].w - 6, align: "left", ellipsis: true });
        doc.text(item.grossPay.toFixed(2), cols[3].x + 3, y + 5, { width: cols[3].w - 6, align: "right" });
        doc.text(item.fee.toFixed(2), cols[4].x + 3, y + 5, { width: cols[4].w - 6, align: "right" });
        doc.font("Helvetica-Bold").text(item.netToBank.toFixed(2), cols[5].x + 3, y + 5, {
          width: cols[5].w - 6,
          align: "right"
        });

        doc
          .moveTo(36, y + rowH)
          .lineTo(36 + pageWidth, y + rowH)
          .lineWidth(0.5)
          .strokeColor("#e5e7eb")
          .stroke();
        y += rowH;
      }
    }

    // Totals row (no signature block)
    if (y > 750) {
      doc.addPage();
      y = 36;
    }
    doc.rect(36, y + 2, pageWidth, 22).fill("#f3f4f6");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#111827");
    doc.text(`TOTAL (${payload.ksher.items.length} settlements)`, 39, y + 8, { width: 350 });
    doc.text(payload.ksher.totals.gross.toFixed(2), cols[3].x + 3, y + 8, { width: cols[3].w - 6, align: "right" });
    doc.text(payload.ksher.totals.feeWithVat.toFixed(2), cols[4].x + 3, y + 8, { width: cols[4].w - 6, align: "right" });
    doc.text(payload.ksher.totals.netToBank.toFixed(2), cols[5].x + 3, y + 8, { width: cols[5].w - 6, align: "right" });

    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#6b7280")
      .text(
        `Generated on ${payload.generatedAt} • Official electronic statement (no signature required).`,
        36,
        y + 34,
        { width: pageWidth }
      );

    doc.end();
  });
}

/**
 * Generates an official A4 PDF statement for Omise / Opn Payments using PDFKit
 * (NO signature block).
 */
export function buildOmisePdfBuffer(payload: AccountingMonthlyPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 72;

    // Header
    doc.font("Helvetica-Bold").fontSize(14).fillColor("#111827").text(payload.company.name, 36, 36);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#374151")
      .text(payload.company.address, 36, 54)
      .text(`${payload.company.bank} — A/C No. ${payload.company.accountNumber}`, 36, 66);

    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor("#111827")
      .text("OMISE / OPN PAYMENTS STATEMENT", 36, 36, { align: "right", width: pageWidth });
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#0369a1")
      .text(`Period: ${payload.period} (THB)`, 36, 51, { align: "right", width: pageWidth });

    doc.moveTo(36, 84).lineTo(36 + pageWidth, 84).lineWidth(1.2).strokeColor("#111827").stroke();

    // 4 Summary boxes
    const boxY = 96;
    const boxW = (pageWidth - 24) / 4;
    const boxes = [
      { label: "GROSS PAID", val: `${payload.omise.totals.gross.toFixed(2)} THB` },
      { label: "FEE + VAT", val: `${payload.omise.totals.feeWithVat.toFixed(2)} THB` },
      { label: "NET", val: `${payload.omise.totals.net.toFixed(2)} THB` },
      { label: "AVAILABLE BALANCE", val: `${payload.omise.totals.availableBalance.toFixed(2)} THB` }
    ];
    boxes.forEach((b, idx) => {
      const bx = 36 + idx * (boxW + 8);
      doc.rect(bx, boxY, boxW, 38).fillAndStroke("#f9fafb", "#d1d5db");
      doc.font("Helvetica-Bold").fontSize(6.8).fillColor("#6b7280").text(b.label, bx + 6, boxY + 7);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#111827").text(b.val, bx + 6, boxY + 19);
    });

    // Table columns (total width = 523)
    const cols = [
      { label: "Date", x: 36, w: 72, align: "left" as const },
      { label: "Charge ID", x: 108, w: 105, align: "left" as const },
      { label: "Description", x: 213, w: 132, align: "left" as const },
      { label: "Source", x: 345, w: 50, align: "left" as const },
      { label: "Gross Pay", x: 395, w: 44, align: "right" as const },
      { label: "Fee + VAT", x: 439, w: 40, align: "right" as const },
      { label: "Net", x: 479, w: 44, align: "right" as const }
    ];

    const drawTableHeader = (yPos: number) => {
      doc.rect(36, yPos, pageWidth, 20).fill("#111827");
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#ffffff");
      for (const c of cols) {
        doc.text(c.label, c.x + 3, yPos + 6, { width: c.w - 6, align: c.align });
      }
      return yPos + 20;
    };

    let y = drawTableHeader(148);

    if (payload.omise.items.length === 0) {
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#6b7280")
        .text(`No Omise payments recorded for ${payload.period}.`, 36, y + 14, {
          width: pageWidth,
          align: "center"
        });
      y += 36;
    } else {
      for (const item of payload.omise.items) {
        if (y > 745) {
          doc.addPage();
          y = drawTableHeader(36);
        }
        const rowH = 22;
        doc.font("Helvetica").fontSize(7.5).fillColor("#111827");
        doc.text(item.createdAt, cols[0].x + 3, y + 5, { width: cols[0].w - 6, align: "left" });
        doc.text(item.id, cols[1].x + 3, y + 5, { width: cols[1].w - 6, align: "left", ellipsis: true });
        doc.text(item.description, cols[2].x + 3, y + 5, { width: cols[2].w - 6, align: "left", ellipsis: true });
        doc.text(item.sourceType, cols[3].x + 3, y + 5, { width: cols[3].w - 6, align: "left", ellipsis: true });
        doc.text(item.gross.toFixed(2), cols[4].x + 3, y + 5, { width: cols[4].w - 6, align: "right" });
        doc.text(item.feeWithVat.toFixed(2), cols[5].x + 3, y + 5, { width: cols[5].w - 6, align: "right" });
        doc.font("Helvetica-Bold").text(item.net.toFixed(2), cols[6].x + 3, y + 5, {
          width: cols[6].w - 6,
          align: "right"
        });

        doc
          .moveTo(36, y + rowH)
          .lineTo(36 + pageWidth, y + rowH)
          .lineWidth(0.5)
          .strokeColor("#e5e7eb")
          .stroke();
        y += rowH;
      }
    }

    // Totals row (no signature block)
    if (y > 750) {
      doc.addPage();
      y = 36;
    }
    doc.rect(36, y + 2, pageWidth, 22).fill("#f3f4f6");
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#111827");
    doc.text(`TOTAL (${payload.omise.items.length} charges)`, 39, y + 8, { width: 350 });
    doc.text(payload.omise.totals.gross.toFixed(2), cols[4].x + 3, y + 8, { width: cols[4].w - 6, align: "right" });
    doc.text(payload.omise.totals.feeWithVat.toFixed(2), cols[5].x + 3, y + 8, { width: cols[5].w - 6, align: "right" });
    doc.text(payload.omise.totals.net.toFixed(2), cols[6].x + 3, y + 8, { width: cols[6].w - 6, align: "right" });

    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#6b7280")
      .text(
        `Generated on ${payload.generatedAt} • Official electronic statement (no signature required).`,
        36,
        y + 34,
        { width: pageWidth }
      );

    doc.end();
  });
}

/**
 * Runs the full monthly accounting aggregation and uploads JSON + CSV + PDF + HTML
 * to Google Drive inside `Red Utilities Apps / Flower Power Accounting / YYYY-MM /`.
 */
export async function exportMonthlyAccountingToDrive(
  periodOrOptions: string | { period?: string; dateFrom?: string; dateTo?: string; mode?: "drive" | "download" },
  supabaseAdmin: any
): Promise<AccountingExportResult> {
  const opts = typeof periodOrOptions === "string" ? { period: periodOrOptions } : periodOrOptions;
  const { periodLabel, dateFrom, dateTo } = resolveDateRange(opts);
  const mode = opts.mode === "download" ? "download" : "drive";

  const warnings: string[] = [];
  const [ksherItems, omiseData] = await Promise.all([
    collectKsherItemsForRange(dateFrom, dateTo, supabaseAdmin, warnings),
    collectOmiseDataForRange(dateFrom, dateTo, warnings)
  ]);

  const ksherTotals = {
    gross: round2(ksherItems.reduce((acc, i) => acc + i.grossPay, 0)),
    feeWithVat: round2(ksherItems.reduce((acc, i) => acc + i.fee, 0)),
    netToBank: round2(ksherItems.reduce((acc, i) => acc + i.netToBank, 0))
  };

  const payload: AccountingMonthlyPayload = {
    company: ACCOUNTING_COMPANY_INFO,
    period: periodLabel,
    generatedAt: getBangkokIsoTimestamp(),
    ksher: {
      feeRate: KSHER_FEE_RATE,
      totals: ksherTotals,
      items: ksherItems
    },
    omise: omiseData
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const jsonBuffer = Buffer.from(jsonStr, "utf8");
  const csvBuffer = buildAccountingCsvBuffer(payload);
  const omiseCsvBuffer = buildOmiseCsvBuffer(payload);
  const htmlBuffer = buildAccountingHtmlBuffer(payload);
  const [pdfBuffer, omisePdfBuffer] = await Promise.all([
    buildAccountingPdfBuffer(payload),
    buildOmisePdfBuffer(payload)
  ]);

  if (mode === "download") {
    return {
      success: true,
      period: periodLabel,
      dateFrom,
      dateTo,
      payload,
      files: [],
      downloads: {
        jsonContent: jsonStr,
        ksherCsvContent: csvBuffer.toString("utf8"),
        omiseCsvContent: omiseCsvBuffer.toString("utf8"),
        htmlContent: htmlBuffer.toString("utf8"),
        pdfBase64: pdfBuffer.toString("base64"),
        omisePdfBase64: omisePdfBuffer.toString("base64")
      },
      warnings
    };
  }

  const folderId = await ensureGoogleDriveFolderPath([
    "Red Utilities Apps",
    "Flower Power Accounting",
    periodLabel
  ]);

  const files = await Promise.all([
    upsertFileToGoogleDrive({
      folderId,
      fileName: `accounting_${periodLabel}.json`,
      mimeType: "application/json",
      buffer: jsonBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `statement_${periodLabel}.csv`,
      mimeType: "text/csv",
      buffer: csvBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `omise_statement_${periodLabel}.csv`,
      mimeType: "text/csv",
      buffer: omiseCsvBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `statement_${periodLabel}.pdf`,
      mimeType: "application/pdf",
      buffer: pdfBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `omise_statement_${periodLabel}.pdf`,
      mimeType: "application/pdf",
      buffer: omisePdfBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `statement_${periodLabel}.html`,
      mimeType: "text/html",
      buffer: htmlBuffer
    })
  ]);

  return {
    success: true,
    period: periodLabel,
    dateFrom,
    dateTo,
    folderId,
    folderPath: `Red Utilities Apps / Flower Power Accounting / ${periodLabel}`,
    folderUrl: `https://drive.google.com/drive/folders/${folderId}`,
    payload,
    files,
    warnings
  };
}
