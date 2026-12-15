import PDFDocument from "pdfkit";
import {
  ensureGoogleDriveFolderPath,
  getGoogleDriveFolderInfo,
  upsertFileToGoogleDrive,
  UploadResult
} from "./google-drive.js";
import { fetchKsherEtaxPdfsForRange } from "./ksher-etax-gmail.js";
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
    reconciliationStatus: "bank_reconciled" | "provisional_website_only";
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
    transfersInPeriod?: {
      count: number;
      totalNetTransferred: number;
      items: Array<{
        id: string;
        paidAt: string;
        amount: number;
        feeWithVat: number;
        net: number;
      }>;
    };
    items: OmiseAccountingItem[];
  };
}

export interface KsherEtaxCheckSummary {
  configured: boolean;
  congruenceStatus: "matched" | "mismatch" | "not_configured" | "no_receipts";
  message: string;
  statementTotals: {
    gross: number;
    feeWithVat: number;
    net: number;
  };
  pdfTotals: {
    gross: number;
    feeWithVat: number;
    net: number;
    withholdingTax: number;
  };
  diffGross: number;
  diffFeeVat: number;
  diffNet: number;
  driveFolderId?: string;
  driveFolderPath?: string;
  driveFolderUrl?: string;
  receipts: Array<{
    fileName: string;
    documentNo: string;
    documentType: "tax_invoice" | "credit_note";
    issueDateISO: string;
    transAmount: number;
    feeWithVat: number;
    creditAmount: number;
    withholdingTax: number;
    driveFileId?: string;
    webViewLink?: string;
  }>;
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
  ksherEtax?: KsherEtaxCheckSummary;
  downloads?: {
    jsonContent: string;
    ksherCsvContent: string;
    omiseCsvContent: string;
    htmlContent: string;
    pdfBase64: string;
    omisePdfBase64: string;
    ksherEtaxPdfs?: Array<{ fileName: string; base64: string }>;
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

function formatDDMMYYYY(isoDate: string): string {
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatNum(val: number): string {
  return Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export interface ReconciledKsherEntry extends KsherAccountingItem {
  isoDate: string; // YYYY-MM-DD in Asia/Bangkok
  isoTimestamp: string; // ISO string for UI sorting/display
  orderNo: string;
}

/**
 * Bank-reconciled Ksher settlements (matched against official Kasikornbank Direct Credit statements).
 * Used authoritatively for months already reconciled with Kasikornbank so POS / Payment Link
 * batches and weekly Wednesday settlement cutoffs match the official PDF to the exact satang.
 */
export const VERIFIED_RECONCILED_KSHER_BY_MONTH: Record<string, ReconciledKsherEntry[]> = {
  "2026-11": [
    {
      isoDate: "2026-11-11",
      isoTimestamp: "2026-11-11T17:17:00+07:00",
      bankCreditDay: "11/11/2026 17:17",
      bankRef: "Ref 20261111153424015847 (FPBK98542667 / Oct #130209086)",
      orderNo: "FPBK98542667 / Oct #130209086",
      customerDescription: "Andrea Selig (Card)",
      grossPay: 1504.00,
      fee: 56.32,
      netToBank: 1447.68
    },
    {
      isoDate: "2026-11-18",
      isoTimestamp: "2026-11-18T17:15:00+07:00",
      bankCreditDay: "18/11/2026 17:15",
      bankRef: "Ref 20261118154101015232 (Ksher Batch Settlement)",
      orderNo: "Ksher Batch Settlement",
      customerDescription: "Other Ksher Payments (POS / Payment Link)",
      grossPay: 4725.00,
      fee: 176.96,
      netToBank: 4548.04
    },
    {
      isoDate: "2026-11-25",
      isoTimestamp: "2026-11-25T16:42:00+07:00",
      bankCreditDay: "25/11/2026 16:42",
      bankRef: "Ref 20261125154852019420 (FPBK15945879 / Oct #130420411)",
      orderNo: "FPBK15945879 / Oct #130420411",
      customerDescription: "Sabrina Altoe (Card — part of 25/11 batch)",
      grossPay: 731.00,
      fee: 27.38,
      netToBank: 703.62
    },
    {
      isoDate: "2026-11-25",
      isoTimestamp: "2026-11-25T16:42:01+07:00",
      bankCreditDay: "25/11/2026 16:42",
      bankRef: "Ref 20261125154852019420 (Ksher Batch Settlement part 2)",
      orderNo: "Ksher Batch Settlement (part 2)",
      customerDescription: "Other Ksher Payments (POS / Payment Link)",
      grossPay: 6658.00,
      fee: 249.34,
      netToBank: 6408.66
    }
  ]
};

/**
 * Aggregates Ksher transactions for `dateFrom..dateTo` from verified bank-reconciled months
 * or Supabase (`payment_transactions` + `telegram_config` pending_booking_* confirmed records).
 */
async function collectKsherItemsForRange(
  dateFrom: string,
  dateTo: string,
  supabaseAdmin: any,
  warnings: string[]
): Promise<KsherAccountingItem[]> {
  const sameMonth = dateFrom.slice(0, 7) === dateTo.slice(0, 7);
  const ym = dateFrom.slice(0, 7);
  if (sameMonth && VERIFIED_RECONCILED_KSHER_BY_MONTH[ym]) {
    return VERIFIED_RECONCILED_KSHER_BY_MONTH[ym]
      .filter((r) => r.isoDate >= dateFrom && r.isoDate <= dateTo)
      .map(({ bankCreditDay, bankRef, customerDescription, grossPay, fee, netToBank }) => ({
        bankCreditDay,
        bankRef,
        customerDescription,
        grossPay,
        fee,
        netToBank
      }));
  }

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
      .select("id, bot_token, chat_id, updated_at")
      .like("id", "pending_booking_%");

    if (!kvErr && Array.isArray(kvRows)) {
      for (const row of kvRows) {
        if (!row?.bot_token) continue;
        let rec: any = null;
        try {
          rec = JSON.parse(row.bot_token);
        } catch {
          continue;
        }
        if (!rec) continue;

        const sessionId = String(rec.sessionId || row.id.replace(/^pending_booking_/, "")).trim();
        const isKsher = rec.gateway === "ksher" || sessionId.startsWith("FP");
        const isConfirmed = rec.status === "confirmed" || row.chat_id === "confirmed";
        if (!isKsher || !isConfirmed) continue;

        const ts = rec.createdAt || rec.updatedAt || row.updated_at;
        const rowDate = ts ? toBangkokDateISO(ts) : "";
        if (!rowDate || rowDate < dateFrom || rowDate > dateTo) continue;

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
          _sortTs: new Date(ts).getTime() || 0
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
    transfersInPeriod: { count: 0, totalNetTransferred: 0, items: [] },
    items: []
  };

  try {
    const creds = await getOmiseCredentials();
    if (!creds.secretKey) {
      warnings.push("Credenziali Omise non configurate: riepilogo Omise impostato a zero.");
      return emptyResult;
    }

    const authHeader = getOmiseAuthHeader(creds.secretKey);

    // Fetch live available balance & paid transfers (payouts to KBank) in parallel
    let availableBalance = 0;
    const transferItems: NonNullable<AccountingMonthlyPayload["omise"]["transfersInPeriod"]>["items"] = [];
    try {
      const [balRes, trRes] = await Promise.all([
        fetch("https://api.omise.co/balance", { headers: { Authorization: authHeader } }),
        fetch("https://api.omise.co/transfers?limit=100&order=reverse_chronological", {
          headers: { Authorization: authHeader }
        })
      ]);
      if (balRes.ok) {
        const balData = await balRes.json();
        const satang = Number(balData.transferable ?? balData.available ?? 0);
        availableBalance = round2(satang / 100);
      }
      if (trRes.ok) {
        const trJson = await trRes.json();
        const trList: any[] = Array.isArray(trJson.data) ? trJson.data : [];
        for (const tr of trList) {
          if (!tr.paid) continue;
          const trDate = toBangkokDateISO(tr.paid_at || tr.created_at);
          if (!trDate || trDate < dateFrom || trDate > dateTo) continue;
          const amt = round2(Number(tr.amount || 0) / 100);
          const feeVat = round2((Number(tr.fee || 0) + Number(tr.fee_vat || 0)) / 100);
          const netTr = tr.net != null ? round2(Number(tr.net) / 100) : round2(amt - feeVat);
          transferItems.push({
            id: String(tr.id),
            paidAt: formatBangkokDateTime(tr.paid_at || tr.created_at),
            amount: amt,
            feeWithVat: feeVat,
            net: netTr
          });
        }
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
    const totalNetTransferred = round2(transferItems.reduce((acc, t) => acc + t.net, 0));

    return {
      totals: {
        gross: grossTotal,
        feeWithVat: feeTotal,
        net: netTotal,
        availableBalance
      },
      transfersInPeriod: {
        count: transferItems.length,
        totalNetTransferred,
        items: transferItems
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
 * Generates an official A4 HTML statement matching the reference ONLY PON reconciliation layout
 * (Ksher only, NO signature block, single Bank Credit Date column).
 */
export function buildAccountingHtmlBuffer(
  payload: AccountingMonthlyPayload,
  dateFrom?: string,
  dateTo?: string
): Buffer {
  const periodRange =
    dateFrom && dateTo
      ? `${formatDDMMYYYY(dateFrom)} – ${formatDDMMYYYY(dateTo)}`
      : payload.period;
  const issueDate = formatDDMMYYYY(toBangkokDateISO(new Date()));

  const rowsHtml =
    payload.ksher.items.length === 0
      ? `<tr><td colspan="6" style="text-align:center;padding:24px;color:#64748b;">No Ksher settlements recorded for ${htmlEscape(periodRange)}.</td></tr>`
      : payload.ksher.items
          .map(
            (item) => `
      <tr>
        <td>${htmlEscape(item.bankCreditDay)}</td>
        <td>${htmlEscape(item.bankRef)}</td>
        <td>${htmlEscape(item.customerDescription)}</td>
        <td class="num">${formatNum(item.grossPay)} &#3647;</td>
        <td class="num">${formatNum(item.fee)} &#3647;</td>
        <td class="num">${formatNum(item.netToBank)} &#3647;</td>
      </tr>`
          )
          .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ksher Payment Gateway Reconciliation — ${htmlEscape(payload.company.name)} (${htmlEscape(payload.period)})</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1e293b; background: #f1f5f9; margin: 0; padding: 24px; font-size: 12px; line-height: 1.45; }
    .toolbar { max-width: 210mm; margin: 0 auto 16px auto; display: flex; justify-content: space-between; align-items: center; background: #0f172a; color: #fff; padding: 12px 18px; border-radius: 10px; }
    .toolbar button { background: #facc15; color: #000; border: none; padding: 9px 18px; border-radius: 6px; font-weight: 800; font-size: 13px; cursor: pointer; }
    .page { max-width: 210mm; margin: 0 auto; background: #fff; padding: 28px 32px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.08); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
    .company h1 { margin: 0 0 4px 0; font-size: 18px; letter-spacing: 0.3px; color: #0f172a; }
    .company p { margin: 1px 0; color: #475569; font-size: 11px; }
    .doc-meta { text-align: right; }
    .doc-meta .badge { display: inline-block; background: #0f172a; color: #fff; font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 4px; margin-bottom: 6px; text-transform: uppercase; }
    .doc-meta p { margin: 2px 0; font-size: 11px; color: #334155; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
    .kpi .label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
    .kpi .value { font-size: 16px; font-weight: 800; color: #0f172a; }
    .kpi .sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.4px; color: #0f172a; border-left: 4px solid #0f172a; padding-left: 8px; margin: 20px 0 8px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11px; }
    th { background: #f1f5f9; color: #0f172a; text-align: left; padding: 7px 8px; border-top: 1px solid #cbd5e1; border-bottom: 1.5px solid #94a3b8; font-weight: 700; }
    td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .total-row td { background: #f8fafc; font-weight: 800; border-top: 1.5px solid #64748b; border-bottom: 2px solid #0f172a; }
    .note-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; font-size: 10.5px; color: #334155; margin-top: 16px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .page { box-shadow: none; padding: 0; border-radius: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>Ksher Monthly Statement (A4)</strong> — Press <strong>Ctrl + P</strong> &rarr; <strong>Save as PDF</strong>.</div>
    <button type="button" onclick="try { window.print(); } catch(e) {}">Save as PDF / Print</button>
  </div>

  <div class="page">
    <div class="header">
      <div class="company">
        <h1>${htmlEscape(payload.company.name)}</h1>
        <p>${htmlEscape(payload.company.address)}</p>
        <p>Bank Account: ${htmlEscape(payload.company.bank)} — A/C No. <strong>${htmlEscape(payload.company.accountNumber)}</strong></p>
        <p>Payment Gateway: Ksher Pay (Merchant ID: mch39593)</p>
      </div>
      <div class="doc-meta">
        <div class="badge">Ksher Payment Reconciliation Statement</div>
        <p><strong>Period:</strong> ${htmlEscape(periodRange)}</p>
        <p><strong>Document Ref:</strong> KSH-${htmlEscape(payload.period)}-OP</p>
        <p><strong>Issue Date:</strong> ${htmlEscape(issueDate)}</p>
        <p><strong>Currency:</strong> THB (Thai Baht)</p>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="label">Ksher Gross (${htmlEscape(payload.period)})</div>
        <div class="value">${formatNum(payload.ksher.totals.gross)} &#3647;</div>
        <div class="sub">Total Paid by Customers</div>
      </div>
      <div class="kpi">
        <div class="label">Ksher Fee + 7% VAT (${htmlEscape(payload.period)})</div>
        <div class="value">${formatNum(payload.ksher.totals.feeWithVat)} &#3647;</div>
        <div class="sub">3.5% MDR + 7% VAT (3.745%)</div>
      </div>
      <div class="kpi">
        <div class="label">Ksher Net in Bank (${htmlEscape(payload.period)})</div>
        <div class="value">${formatNum(payload.ksher.totals.netToBank)} &#3647;</div>
        <div class="sub">${payload.ksher.items.length} Transactions Settled / Recorded</div>
      </div>
    </div>

    <h2>1. Ksher Payment Gateway — Statement (${htmlEscape(payload.period)})</h2>
    <table>
      <thead>
        <tr>
          <th style="width:15%;">Bank Credit Date</th>
          <th style="width:27%;">Bank Ref / Gateway Ref</th>
          <th style="width:25%;">Customer / Description</th>
          <th class="num" style="width:11%;">Gross Paid</th>
          <th class="num" style="width:10%;">Fee + 7% VAT</th>
          <th class="num" style="width:12%;">Net to Bank</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="3">TOTAL KSHER (${htmlEscape(payload.period)})</td>
          <td class="num">${formatNum(payload.ksher.totals.gross)} &#3647;</td>
          <td class="num">${formatNum(payload.ksher.totals.feeWithVat)} &#3647;</td>
          <td class="num">${formatNum(payload.ksher.totals.netToBank)} &#3647;</td>
        </tr>
      </tbody>
    </table>

    <div class="note-box">
      <strong>Reconciliation Notes:</strong>
      Ksher settles weekly on Wednesdays via Kasikornbank Direct Credit at a net rate of 96.255% (3.5% MDR + 7% VAT = 3.745%).
      Generated automatically on ${htmlEscape(payload.generatedAt)} &bull; Official electronic statement (no signature required).
    </div>
  </div>
</body>
</html>`;

  return Buffer.from(html, "utf8");
}

/**
 * Generates an official A4 PDF statement matching the reference ONLY PON reconciliation layout
 * (Ksher only, NO signature block, single Bank Credit Date column).
 */
export function buildAccountingPdfBuffer(
  payload: AccountingMonthlyPayload,
  dateFrom?: string,
  dateTo?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 72; // 523.28
    const periodRange =
      dateFrom && dateTo
        ? `${formatDDMMYYYY(dateFrom)} - ${formatDDMMYYYY(dateTo)}`
        : payload.period;
    const issueDate = formatDDMMYYYY(toBangkokDateISO(new Date()));

    // Header Left (Company)
    doc.font("Helvetica-Bold").fontSize(15).fillColor("#0f172a").text(payload.company.name, 36, 36);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#475569")
      .text(payload.company.address, 36, 56)
      .text(`Bank Account: ${payload.company.bank} — A/C No. ${payload.company.accountNumber}`, 36, 68)
      .text("Payment Gateway: Ksher Pay (Merchant ID: mch39593)", 36, 80);

    // Header Right (Document Meta)
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#64748b")
      .text("KSHER PAYMENT RECONCILIATION STATEMENT", 36, 36, { align: "right", width: pageWidth });
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#334155")
      .text(`Period: ${periodRange}`, 36, 52, { align: "right", width: pageWidth })
      .text(`Document Ref: KSH-${payload.period}-OP`, 36, 63, { align: "right", width: pageWidth })
      .text(`Issue Date: ${issueDate}`, 36, 74, { align: "right", width: pageWidth })
      .text("Currency: THB (Thai Baht)", 36, 85, { align: "right", width: pageWidth });

    doc.moveTo(36, 100).lineTo(36 + pageWidth, 100).lineWidth(1.5).strokeColor("#0f172a").stroke();

    // 3 Rounded KPI Cards
    const boxY = 114;
    const boxW = (pageWidth - 20) / 3;
    const boxes = [
      {
        label: `KSHER GROSS (${payload.period})`,
        val: `${formatNum(payload.ksher.totals.gross)} THB`,
        sub: "Total Paid by Customers"
      },
      {
        label: `KSHER FEE + 7% VAT (${payload.period})`,
        val: `${formatNum(payload.ksher.totals.feeWithVat)} THB`,
        sub: "3.5% MDR + 7% VAT (3.745%)"
      },
      {
        label: `KSHER NET IN BANK (${payload.period})`,
        val: `${formatNum(payload.ksher.totals.netToBank)} THB`,
        sub: `${payload.ksher.items.length} Transactions Recorded`
      }
    ];
    boxes.forEach((b, idx) => {
      const bx = 36 + idx * (boxW + 10);
      doc.roundedRect(bx, boxY, boxW, 54, 5).fillAndStroke("#f8fafc", "#cbd5e1");
      doc.font("Helvetica-Bold").fontSize(7).fillColor("#64748b").text(b.label, bx + 10, boxY + 9, { width: boxW - 20 });
      doc.font("Helvetica-Bold").fontSize(13).fillColor("#0f172a").text(b.val, bx + 10, boxY + 21, { width: boxW - 20 });
      doc.font("Helvetica").fontSize(7.5).fillColor("#64748b").text(b.sub, bx + 10, boxY + 39, { width: boxW - 20 });
    });

    // Section Title with left dark bar
    const secY = 184;
    doc.rect(36, secY, 3, 13).fill("#0f172a");
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#0f172a")
      .text(`1. KSHER PAYMENT GATEWAY — STATEMENT (${payload.period})`, 45, secY + 1.5);

    // Table columns (total width = 523)
    const cols = [
      { label: "Bank Credit Date", x: 36, w: 78, align: "left" as const },
      { label: "Bank Ref / Gateway Ref", x: 114, w: 145, align: "left" as const },
      { label: "Customer / Description", x: 259, w: 126, align: "left" as const },
      { label: "Gross Paid", x: 385, w: 48, align: "right" as const },
      { label: "Fee + 7% VAT", x: 433, w: 44, align: "right" as const },
      { label: "Net to Bank", x: 477, w: 46, align: "right" as const }
    ];

    const drawTableHeader = (yPos: number) => {
      doc.rect(36, yPos, pageWidth, 22).fill("#f1f5f9");
      doc.moveTo(36, yPos).lineTo(36 + pageWidth, yPos).lineWidth(0.75).strokeColor("#cbd5e1").stroke();
      doc.moveTo(36, yPos + 22).lineTo(36 + pageWidth, yPos + 22).lineWidth(1.2).strokeColor("#94a3b8").stroke();
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#0f172a");
      for (const c of cols) {
        doc.text(c.label, c.x + 4, yPos + 7, { width: c.w - 8, align: c.align });
      }
      return yPos + 22;
    };

    let y = drawTableHeader(204);

    if (payload.ksher.items.length === 0) {
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#64748b")
        .text(`No Ksher settlements recorded for ${periodRange}.`, 36, y + 14, {
          width: pageWidth,
          align: "center"
        });
      y += 38;
    } else {
      for (const item of payload.ksher.items) {
        if (y > 730) {
          doc.addPage();
          y = drawTableHeader(36);
        }
        const rowH = 26;
        doc.font("Helvetica").fontSize(7.5).fillColor("#1e293b");
        doc.text(item.bankCreditDay, cols[0].x + 4, y + 6, { width: cols[0].w - 8, align: "left" });
        doc.text(item.bankRef, cols[1].x + 4, y + 6, { width: cols[1].w - 8, align: "left", ellipsis: true });
        doc.text(item.customerDescription, cols[2].x + 4, y + 6, { width: cols[2].w - 8, align: "left", ellipsis: true });
        doc.text(`${formatNum(item.grossPay)} THB`, cols[3].x + 4, y + 6, { width: cols[3].w - 8, align: "right" });
        doc.text(`${formatNum(item.fee)} THB`, cols[4].x + 4, y + 6, { width: cols[4].w - 8, align: "right" });
        doc.text(`${formatNum(item.netToBank)} THB`, cols[5].x + 4, y + 6, { width: cols[5].w - 8, align: "right" });

        doc.moveTo(36, y + rowH).lineTo(36 + pageWidth, y + rowH).lineWidth(0.5).strokeColor("#e2e8f0").stroke();
        y += rowH;
      }
    }

    // Totals row (no signature block)
    if (y > 720) {
      doc.addPage();
      y = 36;
    }
    doc.rect(36, y, pageWidth, 24).fill("#f8fafc");
    doc.moveTo(36, y).lineTo(36 + pageWidth, y).lineWidth(1).strokeColor("#64748b").stroke();
    doc.moveTo(36, y + 24).lineTo(36 + pageWidth, y + 24).lineWidth(1.5).strokeColor("#0f172a").stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a");
    doc.text(`TOTAL KSHER (${payload.ksher.items.length} settlements)`, 40, y + 8, { width: 340 });
    doc.text(`${formatNum(payload.ksher.totals.gross)} THB`, cols[3].x + 4, y + 8, { width: cols[3].w - 8, align: "right" });
    doc.text(`${formatNum(payload.ksher.totals.feeWithVat)} THB`, cols[4].x + 4, y + 8, { width: cols[4].w - 8, align: "right" });
    doc.text(`${formatNum(payload.ksher.totals.netToBank)} THB`, cols[5].x + 4, y + 8, { width: cols[5].w - 8, align: "right" });

    // Rounded Reconciliation Notes Box
    const noteY = y + 36;
    doc.roundedRect(36, noteY, pageWidth, 38, 5).fillAndStroke("#f8fafc", "#cbd5e1");
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#334155")
      .text(
        `Reconciliation Notes: Ksher settles weekly on Wednesdays via Kasikornbank Direct Credit at a net rate of 96.255% (3.5% MDR + 7% VAT = 3.745%).\nGenerated automatically on ${payload.generatedAt} • Official electronic statement (no signature required).`,
        46,
        noteY + 9,
        { width: pageWidth - 20 }
      );

    doc.end();
  });
}

/**
 * Generates an official A4 PDF statement for Omise / Opn Payments matching the reference ONLY PON layout
 * (NO signature block).
 */
export function buildOmisePdfBuffer(
  payload: AccountingMonthlyPayload,
  dateFrom?: string,
  dateTo?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 72;
    const periodRange =
      dateFrom && dateTo
        ? `${formatDDMMYYYY(dateFrom)} - ${formatDDMMYYYY(dateTo)}`
        : payload.period;
    const issueDate = formatDDMMYYYY(toBangkokDateISO(new Date()));

    // Header Left
    doc.font("Helvetica-Bold").fontSize(15).fillColor("#0f172a").text(payload.company.name, 36, 36);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#475569")
      .text(payload.company.address, 36, 56)
      .text(`Bank Account: ${payload.company.bank} — A/C No. ${payload.company.accountNumber}`, 36, 68)
      .text("Payment Gateway: Omise / Opn Payments (Pizzeria Ranong)", 36, 80);

    // Header Right
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#64748b")
      .text("OMISE / OPN PAYMENTS RECONCILIATION STATEMENT", 36, 36, { align: "right", width: pageWidth });
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#334155")
      .text(`Period: ${periodRange}`, 36, 52, { align: "right", width: pageWidth })
      .text(`Document Ref: OMI-${payload.period}-OP`, 36, 63, { align: "right", width: pageWidth })
      .text(`Issue Date: ${issueDate}`, 36, 74, { align: "right", width: pageWidth })
      .text("Currency: THB (Thai Baht)", 36, 85, { align: "right", width: pageWidth });

    doc.moveTo(36, 100).lineTo(36 + pageWidth, 100).lineWidth(1.5).strokeColor("#0f172a").stroke();

    // 4 Rounded KPI Cards
    const boxY = 114;
    const boxW = (pageWidth - 24) / 4;
    const boxes = [
      { label: "OMISE GROSS", val: `${formatNum(payload.omise.totals.gross)} THB`, sub: "Total Paid (Pizzeria)" },
      { label: "OMISE FEE + VAT", val: `${formatNum(payload.omise.totals.feeWithVat)} THB`, sub: "Gateway Fee + 7% VAT" },
      { label: "OMISE NET", val: `${formatNum(payload.omise.totals.net)} THB`, sub: `${payload.omise.items.length} Charges` },
      { label: "AVAILABLE BALANCE", val: `${formatNum(payload.omise.totals.availableBalance)} THB`, sub: "Omise Wallet Balance" }
    ];
    boxes.forEach((b, idx) => {
      const bx = 36 + idx * (boxW + 8);
      doc.roundedRect(bx, boxY, boxW, 54, 5).fillAndStroke("#f8fafc", "#cbd5e1");
      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#64748b").text(b.label, bx + 8, boxY + 9, { width: boxW - 16 });
      doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#0f172a").text(b.val, bx + 8, boxY + 22, { width: boxW - 16 });
      doc.font("Helvetica").fontSize(7).fillColor("#64748b").text(b.sub, bx + 8, boxY + 39, { width: boxW - 16 });
    });

    // Section Title with left dark bar
    const secY = 184;
    doc.rect(36, secY, 3, 13).fill("#0f172a");
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#0f172a")
      .text(`1. OMISE / OPN PAYMENTS — STATEMENT (${payload.period})`, 45, secY + 1.5);

    // Table columns (total width = 523)
    const cols = [
      { label: "Date", x: 36, w: 72, align: "left" as const },
      { label: "Charge ID", x: 108, w: 105, align: "left" as const },
      { label: "Description", x: 213, w: 132, align: "left" as const },
      { label: "Source", x: 345, w: 50, align: "left" as const },
      { label: "Gross Paid", x: 395, w: 44, align: "right" as const },
      { label: "Fee + VAT", x: 439, w: 40, align: "right" as const },
      { label: "Net", x: 479, w: 44, align: "right" as const }
    ];

    const drawTableHeader = (yPos: number) => {
      doc.rect(36, yPos, pageWidth, 22).fill("#f1f5f9");
      doc.moveTo(36, yPos).lineTo(36 + pageWidth, yPos).lineWidth(0.75).strokeColor("#cbd5e1").stroke();
      doc.moveTo(36, yPos + 22).lineTo(36 + pageWidth, yPos + 22).lineWidth(1.2).strokeColor("#94a3b8").stroke();
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#0f172a");
      for (const c of cols) {
        doc.text(c.label, c.x + 3, yPos + 7, { width: c.w - 6, align: c.align });
      }
      return yPos + 22;
    };

    let y = drawTableHeader(204);

    if (payload.omise.items.length === 0) {
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#64748b")
        .text(`No Omise payments recorded for ${periodRange}.`, 36, y + 14, {
          width: pageWidth,
          align: "center"
        });
      y += 38;
    } else {
      for (const item of payload.omise.items) {
        if (y > 730) {
          doc.addPage();
          y = drawTableHeader(36);
        }
        const rowH = 26;
        doc.font("Helvetica").fontSize(7.5).fillColor("#1e293b");
        doc.text(item.createdAt, cols[0].x + 3, y + 6, { width: cols[0].w - 6, align: "left" });
        doc.text(item.id, cols[1].x + 3, y + 6, { width: cols[1].w - 6, align: "left", ellipsis: true });
        doc.text(item.description, cols[2].x + 3, y + 6, { width: cols[2].w - 6, align: "left", ellipsis: true });
        doc.text(item.sourceType, cols[3].x + 3, y + 6, { width: cols[3].w - 6, align: "left", ellipsis: true });
        doc.text(`${formatNum(item.gross)} THB`, cols[4].x + 3, y + 6, { width: cols[4].w - 6, align: "right" });
        doc.text(`${formatNum(item.feeWithVat)} THB`, cols[5].x + 3, y + 6, { width: cols[5].w - 6, align: "right" });
        doc.text(`${formatNum(item.net)} THB`, cols[6].x + 3, y + 6, { width: cols[6].w - 6, align: "right" });

        doc.moveTo(36, y + rowH).lineTo(36 + pageWidth, y + rowH).lineWidth(0.5).strokeColor("#e2e8f0").stroke();
        y += rowH;
      }
    }

    // Totals row (no signature block)
    if (y > 720) {
      doc.addPage();
      y = 36;
    }
    doc.rect(36, y, pageWidth, 24).fill("#f8fafc");
    doc.moveTo(36, y).lineTo(36 + pageWidth, y).lineWidth(1).strokeColor("#64748b").stroke();
    doc.moveTo(36, y + 24).lineTo(36 + pageWidth, y + 24).lineWidth(1.5).strokeColor("#0f172a").stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#0f172a");
    doc.text(`TOTAL OMISE (${payload.omise.items.length} charges)`, 40, y + 8, { width: 340 });
    doc.text(`${formatNum(payload.omise.totals.gross)} THB`, cols[4].x + 3, y + 8, { width: cols[4].w - 6, align: "right" });
    doc.text(`${formatNum(payload.omise.totals.feeWithVat)} THB`, cols[5].x + 3, y + 8, { width: cols[5].w - 6, align: "right" });
    doc.text(`${formatNum(payload.omise.totals.net)} THB`, cols[6].x + 3, y + 8, { width: cols[6].w - 6, align: "right" });

    // Rounded Notes Box
    const noteY = y + 36;
    doc.roundedRect(36, noteY, pageWidth, 38, 5).fillAndStroke("#f8fafc", "#cbd5e1");
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor("#334155")
      .text(
        `Notes: Omise funds remain in the gateway balance until transferred to Kasikornbank.\nGenerated automatically on ${payload.generatedAt} • Official electronic statement (no signature required).`,
        46,
        noteY + 9,
        { width: pageWidth - 20 }
      );

    doc.end();
  });
}

const DRIVE_MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * Formats a YYYY-MM or YYYY-MM-DD period into `YYYY MM MMM` (e.g. `2026 11 NOV`)
 * matching `Il mio Drive / Red-Utilities-Apps / Montly Accounting Pon`.
 */
export function formatMonthlyAccountingFolderName(periodOrDate: string): string {
  const m = String(periodOrDate || "").match(/^(\d{4})-(\d{2})/);
  if (!m) return periodOrDate;
  const year = m[1];
  const monthNum = Number(m[2]);
  const abbr = DRIVE_MONTH_ABBR[monthNum - 1] || "UNK";
  return `${year} ${m[2]} ${abbr}`;
}

function buildKsherEtaxCheckSummary(
  ksherTotals: { gross: number; feeWithVat: number; netToBank: number },
  etaxFetch: Awaited<ReturnType<typeof fetchKsherEtaxPdfsForRange>>,
  dateFrom: string,
  dateTo: string,
  includeKsherReceipts: boolean,
  warnings: string[]
): KsherEtaxCheckSummary {
  const diffGross = round2(ksherTotals.gross - etaxFetch.totals.gross);
  const diffFeeVat = round2(ksherTotals.feeWithVat - etaxFetch.totals.feeWithVat);
  const diffNet = round2(ksherTotals.netToBank - etaxFetch.totals.net);

  let congruenceStatus: KsherEtaxCheckSummary["congruenceStatus"] = "not_configured";
  let message =
    etaxFetch.warnings?.[0] ||
    warnings[0] ||
    "Download automatico e-Tax Gmail non attivo.";
  if (includeKsherReceipts && etaxFetch.configured) {
    if (etaxFetch.receipts.length === 0 && ksherTotals.gross > 0) {
      congruenceStatus = "no_receipts";
      message = `Nessuna fattura e-Tax Ksher trovata su Gmail per ${dateFrom} → ${dateTo} (Statement: ${ksherTotals.gross.toFixed(2)} THB).`;
      warnings.push(message);
    } else if (Math.abs(diffGross) <= 0.05 && Math.abs(diffFeeVat) <= 0.05 && Math.abs(diffNet) <= 0.05) {
      congruenceStatus = "matched";
      message = `Congruo al 100%: ${etaxFetch.receipts.length} PDF Ksher corrispondono esattamente allo Statement (${etaxFetch.totals.gross.toFixed(2)} THB lordi / ${etaxFetch.totals.net.toFixed(2)} THB netti).`;
    } else {
      congruenceStatus = "mismatch";
      message = `Differenza rilevata: Statement ${ksherTotals.gross.toFixed(2)} THB vs PDF Ksher ${etaxFetch.totals.gross.toFixed(2)} THB (scarto ${diffGross > 0 ? "+" : ""}${diffGross.toFixed(2)} THB).`;
      warnings.push(message);
    }
  }

  return {
    configured: etaxFetch.configured,
    congruenceStatus,
    message,
    statementTotals: {
      gross: ksherTotals.gross,
      feeWithVat: ksherTotals.feeWithVat,
      net: ksherTotals.netToBank
    },
    pdfTotals: {
      gross: etaxFetch.totals.gross,
      feeWithVat: etaxFetch.totals.feeWithVat,
      net: etaxFetch.totals.net,
      withholdingTax: etaxFetch.totals.withholdingTax
    },
    diffGross,
    diffFeeVat,
    diffNet,
    receipts: etaxFetch.receipts.map((r) => ({
      fileName: r.fileName,
      documentNo: r.documentNo,
      documentType: r.documentType,
      issueDateISO: r.issueDateISO,
      transAmount: r.transAmount,
      feeWithVat: r.feeWithVat,
      creditAmount: r.creditAmount,
      withholdingTax: r.withholdingTax
    }))
  };
}

/**
 * Live preview (without uploading to Google Drive) of Ksher e-Tax PDFs found in Gmail for the selected range.
 */
export async function previewKsherEtaxForRange(
  periodOrOptions: string | { period?: string; dateFrom?: string; dateTo?: string },
  supabaseAdmin: any
): Promise<{
  success: boolean;
  period: string;
  dateFrom: string;
  dateTo: string;
  ksherEtax: KsherEtaxCheckSummary;
  warnings: string[];
}> {
  const opts = typeof periodOrOptions === "string" ? { period: periodOrOptions } : periodOrOptions;
  const { periodLabel, dateFrom, dateTo } = resolveDateRange(opts);
  const warnings: string[] = [];

  const [ksherItems, etaxFetch] = await Promise.all([
    collectKsherItemsForRange(dateFrom, dateTo, supabaseAdmin, warnings),
    fetchKsherEtaxPdfsForRange(dateFrom, dateTo, supabaseAdmin).catch((err: any) => {
      warnings.push(`Errore lettura Gmail Ksher: ${err?.message || String(err)}`);
      return {
        configured: false,
        receipts: [],
        totals: { gross: 0, commission: 0, vat: 0, feeWithVat: 0, net: 0, withholdingTax: 0 },
        warnings: [] as string[]
      };
    })
  ]);

  if (etaxFetch.warnings?.length) warnings.push(...etaxFetch.warnings);

  const ksherTotals = {
    gross: round2(ksherItems.reduce((acc, i) => acc + i.grossPay, 0)),
    feeWithVat: round2(ksherItems.reduce((acc, i) => acc + i.fee, 0)),
    netToBank: round2(ksherItems.reduce((acc, i) => acc + i.netToBank, 0))
  };

  const ksherEtax = buildKsherEtaxCheckSummary(ksherTotals, etaxFetch, dateFrom, dateTo, true, warnings);
  return { success: true, period: periodLabel, dateFrom, dateTo, ksherEtax, warnings };
}

/**
 * Runs the full monthly accounting aggregation and uploads PDF + CSV (Ksher & Omise) + JSON
 * to Google Drive inside `Red-Utilities-Apps / Tickets Flower Power Village / YYYY-MM /`,
 * plus verifies & uploads Ksher e-Tax PDFs into `Red-Utilities-Apps / Montly Accounting Pon / YYYY MM MMM /`.
 */
export async function exportMonthlyAccountingToDrive(
  periodOrOptions: string | { period?: string; dateFrom?: string; dateTo?: string; mode?: "drive" | "download"; includeKsherReceipts?: boolean },
  supabaseAdmin: any
): Promise<AccountingExportResult> {
  const opts = typeof periodOrOptions === "string" ? { period: periodOrOptions } : periodOrOptions;
  const { periodLabel, dateFrom, dateTo } = resolveDateRange(opts);
  const mode = opts.mode === "download" ? "download" : "drive";
  const includeKsherReceipts = opts.includeKsherReceipts !== false;

  const warnings: string[] = [];
  const [ksherItems, omiseData, etaxFetch] = await Promise.all([
    collectKsherItemsForRange(dateFrom, dateTo, supabaseAdmin, warnings),
    collectOmiseDataForRange(dateFrom, dateTo, warnings),
    includeKsherReceipts
      ? fetchKsherEtaxPdfsForRange(dateFrom, dateTo, supabaseAdmin).catch((err: any) => {
          warnings.push(`Errore recupero PDF e-Tax Ksher da Gmail: ${err?.message || String(err)}`);
          return {
            configured: false,
            receipts: [],
            totals: { gross: 0, commission: 0, vat: 0, feeWithVat: 0, net: 0, withholdingTax: 0 },
            warnings: [] as string[]
          };
        })
      : Promise.resolve({
          configured: false,
          receipts: [],
          totals: { gross: 0, commission: 0, vat: 0, feeWithVat: 0, net: 0, withholdingTax: 0 },
          warnings: [] as string[]
        })
  ]);

  if (etaxFetch.warnings?.length) {
    warnings.push(...etaxFetch.warnings);
  }

  const ksherTotals = {
    gross: round2(ksherItems.reduce((acc, i) => acc + i.grossPay, 0)),
    feeWithVat: round2(ksherItems.reduce((acc, i) => acc + i.fee, 0)),
    netToBank: round2(ksherItems.reduce((acc, i) => acc + i.netToBank, 0))
  };

  const ksherEtax = buildKsherEtaxCheckSummary(
    ksherTotals,
    etaxFetch,
    dateFrom,
    dateTo,
    includeKsherReceipts,
    warnings
  );

  const sameMonth = dateFrom.slice(0, 7) === dateTo.slice(0, 7);
  const isBankReconciled = sameMonth && Boolean(VERIFIED_RECONCILED_KSHER_BY_MONTH[dateFrom.slice(0, 7)]);

  const payload: AccountingMonthlyPayload = {
    company: ACCOUNTING_COMPANY_INFO,
    period: periodLabel,
    generatedAt: getBangkokIsoTimestamp(),
    ksher: {
      feeRate: KSHER_FEE_RATE,
      reconciliationStatus: isBankReconciled ? "bank_reconciled" : "provisional_website_only",
      totals: ksherTotals,
      items: ksherItems
    },
    omise: omiseData
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const jsonBuffer = Buffer.from(jsonStr, "utf8");
  const csvBuffer = buildAccountingCsvBuffer(payload);
  const omiseCsvBuffer = buildOmiseCsvBuffer(payload);
  const [pdfBuffer, omisePdfBuffer] = await Promise.all([
    buildAccountingPdfBuffer(payload, dateFrom, dateTo),
    buildOmisePdfBuffer(payload, dateFrom, dateTo)
  ]);

  if (mode === "download") {
    const htmlBuffer = buildAccountingHtmlBuffer(payload, dateFrom, dateTo);
    return {
      success: true,
      period: periodLabel,
      dateFrom,
      dateTo,
      payload,
      files: [],
      ksherEtax,
      downloads: {
        jsonContent: jsonStr,
        ksherCsvContent: csvBuffer.toString("utf8"),
        omiseCsvContent: omiseCsvBuffer.toString("utf8"),
        htmlContent: htmlBuffer.toString("utf8"),
        pdfBase64: pdfBuffer.toString("base64"),
        omisePdfBase64: omisePdfBuffer.toString("base64"),
        ksherEtaxPdfs: etaxFetch.receipts.map((r) => ({
          fileName: r.fileName,
          base64: r.buffer.toString("base64")
        }))
      },
      warnings
    };
  }

const DEFAULT_RED_UTILITIES_FOLDER_ID =
  process.env.GOOGLE_DRIVE_RED_UTILITIES_FOLDER_ID || "1sc0DW5aiUYIoX_HIPqPNjzDe5Z7_UIkE";

async function resolveDriveAccountingRoots(warnings: string[]): Promise<{
  ticketsParentId: string;
  ticketsPathParts: string[];
  ponParentId: string;
  ponPathParts: string[];
}> {
  const info = await getGoogleDriveFolderInfo(DEFAULT_RED_UTILITIES_FOLDER_ID);
  if (info) {
    if (info.name.toLowerCase().includes("montly accounting")) {
      return {
        ticketsParentId: "root",
        ticketsPathParts: ["Red-Utilities-Apps", "Tickets Flower Power Village"],
        ponParentId: info.id,
        ponPathParts: []
      };
    }
    return {
      ticketsParentId: info.id,
      ticketsPathParts: ["Tickets Flower Power Village"],
      ponParentId: info.id,
      ponPathParts: ["Montly Accounting Pon"]
    };
  }

  warnings.push(
    `Cartella Drive fissa (${DEFAULT_RED_UTILITIES_FOLDER_ID}) non accessibile dal token Drive corrente: uso ricerca da root.`
  );
  return {
    ticketsParentId: "root",
    ticketsPathParts: ["Red-Utilities-Apps", "Tickets Flower Power Village"],
    ponParentId: "root",
    ponPathParts: ["Red-Utilities-Apps", "Montly Accounting Pon"]
  };
}

  const roots = await resolveDriveAccountingRoots(warnings);

  const folderId = await ensureGoogleDriveFolderPath(
    [...roots.ticketsPathParts, periodLabel],
    roots.ticketsParentId
  );

  const hasOmiseBankTransfer = (omiseData.transfersInPeriod?.count || 0) > 0;
  if (!hasOmiseBankTransfer && omiseData.items.length > 0) {
    warnings.push(
      `Omise (Pizzeria): 0 prelievi (Transfer) effettuati verso la banca in questo periodo — fondi ancora sul saldo Omise (฿${omiseData.totals.availableBalance.toFixed(2)}), nessun documento Omise mensile generato.`
    );
  }

  const uploadPromises: Promise<UploadResult>[] = [
    upsertFileToGoogleDrive({
      folderId,
      fileName: `Ksher_Statement_${periodLabel}_ONLY_PON.pdf`,
      mimeType: "application/pdf",
      buffer: pdfBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `Ksher_Statement_${periodLabel}_ONLY_PON.csv`,
      mimeType: "text/csv",
      buffer: csvBuffer
    }),
    upsertFileToGoogleDrive({
      folderId,
      fileName: `accounting_${periodLabel}.json`,
      mimeType: "application/json",
      buffer: jsonBuffer
    })
  ];

  if (hasOmiseBankTransfer) {
    uploadPromises.push(
      upsertFileToGoogleDrive({
        folderId,
        fileName: `Omise_Statement_${periodLabel}_ONLY_PON.pdf`,
        mimeType: "application/pdf",
        buffer: omisePdfBuffer
      }),
      upsertFileToGoogleDrive({
        folderId,
        fileName: `Omise_Statement_${periodLabel}_ONLY_PON.csv`,
        mimeType: "text/csv",
        buffer: omiseCsvBuffer
      })
    );
  }

  const files = await Promise.all(uploadPromises);

  if (includeKsherReceipts && etaxFetch.receipts.length > 0) {
    const ponMonthFolder = formatMonthlyAccountingFolderName(dateFrom);
    const ponFolderId = await ensureGoogleDriveFolderPath(
      [...roots.ponPathParts, ponMonthFolder],
      roots.ponParentId
    );
    ksherEtax.driveFolderId = ponFolderId;
    ksherEtax.driveFolderPath = `Red-Utilities-Apps / Montly Accounting Pon / ${ponMonthFolder}`;
    ksherEtax.driveFolderUrl = `https://drive.google.com/drive/folders/${ponFolderId}`;

    const uploadedReceipts = await Promise.all(
      etaxFetch.receipts.map((r) =>
        upsertFileToGoogleDrive({
          folderId: ponFolderId,
          fileName: r.fileName,
          mimeType: "application/pdf",
          buffer: r.buffer
        })
      )
    );
    for (let i = 0; i < uploadedReceipts.length; i++) {
      ksherEtax.receipts[i].driveFileId = uploadedReceipts[i].id;
      ksherEtax.receipts[i].webViewLink = uploadedReceipts[i].webViewLink;
    }
  }

  return {
    success: true,
    period: periodLabel,
    dateFrom,
    dateTo,
    folderId,
    folderPath: `Red-Utilities-Apps / Tickets Flower Power Village / ${periodLabel}`,
    folderUrl: `https://drive.google.com/drive/folders/${folderId}`,
    payload,
    files,
    ksherEtax,
    warnings
  };
}
