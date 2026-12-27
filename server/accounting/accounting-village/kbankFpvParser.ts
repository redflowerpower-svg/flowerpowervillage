import fs from "fs";
import path from "path";
import { getSeasonForDate } from "../../../src/admin/accounting/lib/accounting-village/constants";
import { round2 } from "../../../src/admin/accounting/lib/accounting-village/engine";
import type {
  KbankSupplier,
  VillageCostCode,
  VillageCostRecord,
} from "../../../src/admin/accounting/lib/accounting-village/types";
import {
  getPonTargetFileName,
  resolvePonPeriodFolder,
  unlockPdfBuffer,
} from "../pon/accountingPon";

export interface KbankFpvPdfInfo {
  found: boolean;
  fileName: string | null;
  fullPath: string | null;
  folderPath: string;
}

export interface KbankFpvCandidate {
  id: string;
  entryDate: string;
  description: string;
  amount: number;
  direction: "out" | "in";
  suggestedCode: VillageCostCode;
  matchedRule: string;
  rawLine: string;
  alreadyExists: boolean;
}

export interface KbankFpvScanResult {
  period: string;
  pdfFound: boolean;
  fileName: string | null;
  totalLinesParsed: number;
  candidates: KbankFpvCandidate[];
  warnings: string[];
}

export function findKbankFpvPdfForPeriod(year: number, month: number): KbankFpvPdfInfo {
  const { ponPeriodFolder } = resolvePonPeriodFolder(year, month);
  if (!fs.existsSync(ponPeriodFolder)) {
    return { found: false, fileName: null, fullPath: null, folderPath: ponPeriodFolder };
  }

  const targetName = getPonTargetFileName("fpv_bank", year, month);
  const entries = fs
    .readdirSync(ponPeriodFolder, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith(".pdf"))
    .map((d) => d.name);

  const exact = entries.find((f) => f.toLowerCase() === targetName.toLowerCase());
  if (exact) {
    return {
      found: true,
      fileName: exact,
      fullPath: path.join(ponPeriodFolder, exact),
      folderPath: ponPeriodFolder,
    };
  }

  const fallback = entries.find(
    (f) =>
      /^FPV\s+resultFile_.*\.pdf$/i.test(f) ||
      /786-?7.*\.pdf$/i.test(f) ||
      /02\s*-\s*Bank\s*Statement.*Village.*\.pdf$/i.test(f)
  );
  if (fallback) {
    return {
      found: true,
      fileName: fallback,
      fullPath: path.join(ponPeriodFolder, fallback),
      folderPath: ponPeriodFolder,
    };
  }

  return { found: false, fileName: null, fullPath: null, folderPath: ponPeriodFolder };
}

function parseKbankDateToIso(dmy: string): string {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{2,4})$/);
  if (!m) return "";
  const dd = m[1];
  const mm = m[2];
  let yyyy = Number.parseInt(m[3], 10);
  if (m[3].length === 2) yyyy = 2000 + yyyy;
  return `${yyyy}-${mm}-${dd}`;
}

function parseMoney(raw: string): number {
  const clean = raw.replace(/,/g, "").trim();
  const n = Number(clean);
  return Number.isFinite(n) ? round2(Math.abs(n)) : 0;
}

function classifyTransaction(
  lineUpper: string,
  direction: "out" | "in",
  suppliers: KbankSupplier[]
): { code: VillageCostCode; label: string; rule: string } | null {
  for (const sup of suppliers) {
    const key = sup.bankName.trim().toUpperCase();
    if (key && lineUpper.includes(key)) {
      return {
        code: "ORDINARY",
        label: sup.label || sup.bankName,
        rule: `Fornitore: ${sup.bankName}`,
      };
    }
  }

  if (lineUpper.includes("PJ POWER") || lineUpper.includes("P.J. POWER")) {
    return {
      code: "ENERGY-FP",
      label: "PJ Power",
      rule: "Keyword: PJ POWER",
    };
  }

  if (lineUpper.includes("WEE") || lineUpper.includes("JUNGLE VILLA")) {
    return {
      code: direction === "in" ? "TRSFR-IN-WEE" : "TRSFR-OUT-WEE",
      label: direction === "in" ? "Transfer IN Wee" : "Transfer OUT Wee",
      rule: "Partner: WEE / JUNGLE",
    };
  }

  if (lineUpper.includes("VALERIO") || /\bSPA\b/.test(lineUpper)) {
    return {
      code: direction === "in" ? "TRSFR-IN-SPA" : "TRSFR-OUT-SPA",
      label: direction === "in" ? "Transfer IN SPA" : "Transfer OUT SPA",
      rule: "Partner: SPA / VALERIO",
    };
  }

  return null;
}

export async function scanKbankFpvTransactions(
  year: number,
  month: number,
  suppliers: KbankSupplier[],
  existingCosts: VillageCostRecord[]
): Promise<KbankFpvScanResult> {
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const info = findKbankFpvPdfForPeriod(year, month);
  if (!info.found || !info.fullPath) {
    return {
      period,
      pdfFound: false,
      fileName: null,
      totalLinesParsed: 0,
      candidates: [],
      warnings: [
        `PDF KBank FPV (Slot 2) non trovato in ${info.folderPath}. Importa o carica prima l'estratto conto FPV in Monthly Pon.`,
      ],
    };
  }

  const warnings: string[] = [];
  const rawBuf = fs.readFileSync(info.fullPath);
  const unlocked = await unlockPdfBuffer(rawBuf, "09083");

  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(unlocked.buffer, "application/pdf");
  const pageCount = doc.countPages();
  const textBlocks: string[] = [];

  for (let p = 0; p < pageCount; p++) {
    const page = doc.loadPage(p);
    const structured = page.toStructuredText("preserve-whitespace");
    textBlocks.push(structured.asText());
  }

  const fullText = textBlocks.join("\n");
  const lines = fullText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const candidates: KbankFpvCandidate[] = [];
  let totalLinesParsed = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const dateMatch = line.match(/^(\d{2}-\d{2}-\d{2})\b/);
    if (!dateMatch) continue;

    const entryDate = parseKbankDateToIso(dateMatch[1]);
    if (!entryDate || !entryDate.startsWith(period)) continue;

    totalLinesParsed += 1;
    // Combine continuation line if it doesn't start with a new date
    const nextLine = i + 1 < lines.length && !/^\d{2}-\d{2}-\d{2}\b/.test(lines[i + 1])
      ? lines[i + 1]
      : "";
    const combined = `${line} ${nextLine}`.trim();
    const upper = combined.toUpperCase();

    // Skip opening/closing balance lines
    if (upper.includes("BEGINNING BALANCE") || upper.includes("ENDING BALANCE")) {
      continue;
    }

    const amounts = Array.from(combined.matchAll(/\b\d{1,3}(?:,\d{3})*\.\d{2}\b/g)).map((m) =>
      parseMoney(m[0])
    );
    if (amounts.length === 0) continue;

    // In KBank e-statements, transaction amount precedes the running balance
    const amount = amounts.length >= 2 ? amounts[amounts.length - 2] : amounts[0];
    if (amount <= 0) continue;

    const isCredit =
      upper.includes("TRANSFER DEPOSIT") ||
      upper.includes("DEPOSIT") ||
      upper.includes("CREDIT") ||
      upper.includes("DIRECT CREDIT") ||
      upper.includes("RECEIVED");
    const direction: "out" | "in" = isCredit ? "in" : "out";

    const matched = classifyTransaction(upper, direction, suppliers);
    if (!matched) continue;

    const alreadyExists = existingCosts.some(
      (c) =>
        c.entryDate === entryDate &&
        c.code === matched.code &&
        Math.abs(Number(c.amount) - amount) < 0.05
    );

    const id = `kbank-${entryDate}-${matched.code}-${Math.round(amount * 100)}-${i}`;
    candidates.push({
      id,
      entryDate,
      description: matched.label,
      amount,
      direction,
      suggestedCode: matched.code,
      matchedRule: matched.rule,
      rawLine: combined.slice(0, 180),
      alreadyExists,
    });
  }

  if (totalLinesParsed === 0) {
    warnings.push(
      `Nessuna riga transazione ${period} rilevata nel PDF ${info.fileName}. Verifica che il PDF corrisponda al mese selezionato.`
    );
  }

  // Ensure season lookup stays valid for any future consumer
  if (candidates.length > 0) {
    getSeasonForDate(candidates[0].entryDate);
  }

  return {
    period,
    pdfFound: true,
    fileName: info.fileName,
    totalLinesParsed,
    candidates,
    warnings,
  };
}
