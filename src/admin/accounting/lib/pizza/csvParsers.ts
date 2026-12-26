import { KpsrTransaction, PizzaItemLine, PizzaReceiptHeader } from "./types";

/**
 * Parses an RFC-4180 CSV string into rows of string cells,
 * properly handling quoted fields, embedded commas, and escaped quotes ("").
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field.trim());
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && i + 1 < text.length && text[i + 1] === "\n") {
          i++;
        }
        row.push(field.trim());
        if (row.some((cell) => cell !== "")) {
          rows.push(row);
        }
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== "")) {
      rows.push(row);
    }
  }

  return rows;
}

function parseDdMmYyyyTime(
  raw: string,
  separator: "/" | "-"
): {
  dateIso: string;
  day: number;
  month: number;
  year: number;
  timestampMs: number;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const [datePart, timePart = "00:00:00"] = trimmed.split(/\s+/);
  const dParts = datePart.split(separator).map((x) => Number.parseInt(x, 10));
  if (dParts.length !== 3 || dParts.some(Number.isNaN)) return null;

  const [day, month, year] = dParts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const tParts = timePart.split(":").map((x) => Number.parseInt(x, 10));
  const hour = tParts[0] || 0;
  const min = tParts[1] || 0;
  const sec = tParts[2] || 0;

  const dateIso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const timestampMs = Date.UTC(year, month - 1, day, hour, min, sec);

  return { dateIso, day, month, year, timestampMs };
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, "").trim();
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parses Loyverse "Receipts by item" CSV (Dati1-item.csv).
 */
export function parseDati1ItemCsv(rawText: string): PizzaItemLine[] {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase());
  const idxDate = header.indexOf("date");
  const idxReceipt = header.indexOf("receipt number");
  const idxType = header.indexOf("receipt type");
  const idxItem = header.indexOf("item");
  const idxQty = header.indexOf("quantity");
  const idxNet = header.indexOf("net sales");

  if (idxDate === -1 || idxReceipt === -1 || idxItem === -1 || idxNet === -1) {
    throw new Error(
      "Formato Dati1-item.csv non valido: colonne obbligatorie (Date, Receipt number, Item, Net sales) mancanti."
    );
  }

  const result: PizzaItemLine[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateTimeStr = r[idxDate] || "";
    const parsedDate = parseDdMmYyyyTime(dateTimeStr, "/");
    if (!parsedDate) continue;

    result.push({
      dateTimeStr,
      ...parsedDate,
      receiptNumber: String(r[idxReceipt] || "").trim(),
      receiptType: idxType >= 0 ? (r[idxType] || "").trim() : "Sale",
      item: (r[idxItem] || "").trim(),
      quantity: idxQty >= 0 ? parseNumber(r[idxQty]) : 1,
      netSales: parseNumber(r[idxNet]),
    });
  }

  return result;
}

/**
 * Parses Loyverse "Receipts" CSV (Dati2.csv).
 */
export function parseDati2Csv(rawText: string): PizzaReceiptHeader[] {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase());
  const idxReceipt = header.indexOf("receipt number");
  const idxType = header.indexOf("receipt type");
  const idxNet = header.indexOf("net sales");
  const idxPay = header.indexOf("payment type");

  if (idxReceipt === -1 || idxNet === -1 || idxPay === -1) {
    throw new Error(
      "Formato Dati2.csv non valido: colonne obbligatorie (Receipt number, Net sales, Payment type) mancanti."
    );
  }

  const result: PizzaReceiptHeader[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const receiptNumber = String(r[idxReceipt] || "").trim();
    if (!receiptNumber) continue;
    result.push({
      receiptNumber,
      receiptType: idxType >= 0 ? (r[idxType] || "").trim() : "Sale",
      netSales: parseNumber(r[idxNet]),
      paymentType: (r[idxPay] || "").trim(),
    });
  }

  return result;
}

/**
 * Parses K-Shop bank report CSV (KPSR_Check.csv).
 * Finds the header row containing "Date Time" & "Amount", then parses Payment rows.
 */
export function parseKpsrCheckCsv(rawText: string): KpsrTransaction[] {
  const rows = parseCsvRows(rawText);
  if (rows.length < 7) return [];

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const lower = rows[i].map((c) => c.toLowerCase());
    if (lower.includes("date time") && lower.includes("amount")) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      "Formato KPSR_Check.csv non valido: intestazione (Date Time, Amount) non trovata."
    );
  }

  const header = rows[headerIdx].map((h) => h.toLowerCase());
  const idxNo = header.indexOf("no.");
  const idxDate = header.indexOf("date time");
  const idxTxId = header.indexOf("transaction id");
  const idxTxType = header.indexOf("transaction type");
  const idxAmount = header.indexOf("amount");
  const idxSource = header.indexOf("source of fund");

  const result: KpsrTransaction[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const txType = idxTxType >= 0 ? (r[idxTxType] || "").trim() : "Payment";
    if (txType.toLowerCase() !== "payment") continue;

    const dateTimeStr = r[idxDate] || "";
    const parsedDate = parseDdMmYyyyTime(dateTimeStr, "-");
    if (!parsedDate) continue;

    const amount = parseNumber(r[idxAmount]);
    if (amount <= 0) continue;

    result.push({
      index: idxNo >= 0 ? Number.parseInt(r[idxNo] || "0", 10) || result.length + 1 : result.length + 1,
      dateTimeStr,
      ...parsedDate,
      transactionId: idxTxId >= 0 ? (r[idxTxId] || "").trim() : "",
      transactionType: txType,
      amount,
      sourceOfFund: idxSource >= 0 ? (r[idxSource] || "").trim() : "",
    });
  }

  return result;
}
