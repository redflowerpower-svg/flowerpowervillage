import * as XLSX from "xlsx";
import { CostEntry, round2 } from "../../../src/admin/accounting/lib/accounting-pizza/types";

/**
 * Convert an Excel serial number, Date, or string (DD/MM/YYYY, YYYY-MM-DD) into YYYY-MM-DD.
 */
function normalizeExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")}`;
  }

  const str = String(raw).trim();
  if (!str) return null;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(str);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  }

  return null;
}

/**
 * Clean messy numeric strings (e.g. "2631.75", "1,200.50", "145.0", "฿ 300") into a clean number.
 */
function parseCleanAmount(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return round2(raw);
  }
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;

  // Remove currency symbols and spaces
  s = s.replace(/[฿$€\s]/g, "");
  // If both comma and dot exist, assume comma is thousands separator
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/,/g, "");
  } else if (s.includes(",") && !s.includes(".")) {
    // If comma has 2 decimals at end (e.g. "120,50"), treat as decimal; otherwise thousands
    if (/,\d{1,2}$/.test(s)) {
      s = s.replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  }

  const num = Number.parseFloat(s);
  if (!Number.isFinite(num)) return null;
  return round2(num);
}

export interface ParsedCostsResult {
  entries: CostEntry[];
  totalRowsRead: number;
  skippedOtherMonth: number;
  skippedInvalid: number;
  detectedPeriods: string[];
}

/**
 * Parse the manager's daily Cash costs workbook (Costi.xlsx):
 * - Forward-fills empty Column A dates from the previous row
 * - Cleans Column C numeric amounts
 * - Filters to targetYear / targetMonth
 * - Tags every entry as CASH with source "costi_xlsx"
 */
export function parseCostsExcelBuffer(
  buffer: Buffer,
  targetYear: number,
  targetMonth: number
): ParsedCostsResult {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    return {
      entries: [],
      totalRowsRead: 0,
      skippedOtherMonth: 0,
      skippedInvalid: 0,
      detectedPeriods: [],
    };
  }

  const ws = wb.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });

  const targetPrefix = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
  const entries: CostEntry[] = [];
  const detectedSet = new Set<string>();

  let currentDate: string | null = null;
  let totalRowsRead = 0;
  let skippedOtherMonth = 0;
  let skippedInvalid = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const rawDate = row[0];
    const rawDesc = row[1];
    const rawAmount = row[2];

    const maybeDate = normalizeExcelDate(rawDate);
    if (maybeDate) {
      currentDate = maybeDate;
    }

    const desc = String(rawDesc ?? "").trim();
    const amount = parseCleanAmount(rawAmount);

    // Skip empty or header rows (e.g. "DATE | DESCRIPTION | CASH")
    if (!desc && amount === null) continue;
    if (/^(date|data)$/i.test(String(rawDate ?? "").trim()) && /^(description|descrizione)$/i.test(desc)) {
      continue;
    }

    totalRowsRead++;

    if (!currentDate || !desc || amount === null || amount === 0) {
      skippedInvalid++;
      continue;
    }

    const period = currentDate.slice(0, 7);
    detectedSet.add(period);

    if (period !== targetPrefix) {
      skippedOtherMonth++;
      continue;
    }

    entries.push({
      id: `costi-${currentDate}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      date: currentDate,
      description: desc,
      amount,
      method: "CASH",
      source: "costi_xlsx",
    });
  }

  return {
    entries,
    totalRowsRead,
    skippedOtherMonth,
    skippedInvalid,
    detectedPeriods: Array.from(detectedSet).sort(),
  };
}
