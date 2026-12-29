import fs from "fs";
import path from "path";
import { getAccountingEnv } from "../envLoader";
import { resolveDriveSubpath } from "../drive/resolveDriveRoot";
import {
  getPonTargetFileName,
  resolvePonPeriodFolder,
  unlockPdfBuffer,
} from "../pon/accountingPon";
import {
  getOrCreateMonthRecord,
  saveMonthRecord,
} from "../accounting-pizza/supabaseStore";
import {
  isGoogleSheetSyncEnabled,
  pushMonthToSheet,
} from "../accounting-pizza/googleSheetSync";
import {
  LinemanInvoiceSummary,
  parseLinemanDailyBalanceCsvs,
  parseLinemanMonthlyReportCsv,
} from "./parseLinemanReportCsv";
import {
  ShopeeInvoiceSummary,
  parseShopeeMonthlyExcelBuffer,
} from "./parseShopeeMonthlyExcel";

export function isGmailBridgeConfigured(): boolean {
  const url = getAccountingEnv("PIZZERIA_GMAIL_BRIDGE_URL").trim();
  const secret = getAccountingEnv("PIZZERIA_GMAIL_BRIDGE_SECRET").trim();
  return Boolean(url && secret);
}

export function isDedicatedKbankBridgeConfigured(): boolean {
  const url = getAccountingEnv("KBANK_GMAIL_BRIDGE_URL").trim();
  const secret = getAccountingEnv("KBANK_GMAIL_BRIDGE_SECRET").trim();
  return Boolean(url && secret);
}

export function isKbankGmailBridgeConfigured(): boolean {
  return isDedicatedKbankBridgeConfigured() || isGmailBridgeConfigured();
}

export interface GmailBridgeKbankFile {
  fileName: string;
  emailDate?: string;
  subject?: string;
  base64: string;
}

export interface GmailBridgeMonthPayload {
  ok: boolean;
  period: string;
  fetchedAt?: string;
  lineman?:
    | { mode: "monthly"; fileName: string; emailDate?: string; csvText: string }
    | { mode: "daily"; files: Array<{ fileName: string; emailDate?: string; csvText: string }> }
    | null;
  shopee?: { fileName: string; emailDate?: string; base64: string } | null;
  kshop?: {
    csvFileName?: string | null;
    csvText?: string | null;
    pdfFileName?: string | null;
    pdfBase64?: string | null;
    emailDate?: string;
  } | null;
  kbank?: {
    fpp?: GmailBridgeKbankFile | null;
    fpv?: GmailBridgeKbankFile | null;
  } | null;
  error?: string;
}

async function fetchBridgeMonthFromUrl(
  url: string,
  secret: string,
  year: number,
  month: number
): Promise<GmailBridgeMonthPayload> {
  const qs = new URLSearchParams({
    action: "fetch_month",
    year: String(year),
    month: String(month),
    secret,
  });
  const res = await fetch(`${url}?${qs.toString()}`, {
    method: "GET",
    cache: "no-store",
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`Gmail Bridge HTTP ${res.status}`);
  }
  const json = (await res.json()) as GmailBridgeMonthPayload;
  if (!json.ok) {
    throw new Error(json.error || "Errore risposta Gmail Bridge.");
  }
  return json;
}

export async function fetchGmailBridgeMonth(
  year: number,
  month: number
): Promise<GmailBridgeMonthPayload> {
  const url = getAccountingEnv("PIZZERIA_GMAIL_BRIDGE_URL").trim();
  const secret = getAccountingEnv("PIZZERIA_GMAIL_BRIDGE_SECRET").trim();
  if (!url || !secret) {
    throw new Error(
      "Pizzeria Gmail Bridge non configurato (aggiungi PIZZERIA_GMAIL_BRIDGE_URL e PIZZERIA_GMAIL_BRIDGE_SECRET in .env.local)."
    );
  }
  return fetchBridgeMonthFromUrl(url, secret, year, month);
}

export async function fetchKbankBridgeMonth(
  year: number,
  month: number
): Promise<GmailBridgeMonthPayload> {
  const kUrl = getAccountingEnv("KBANK_GMAIL_BRIDGE_URL").trim();
  const kSecret = getAccountingEnv("KBANK_GMAIL_BRIDGE_SECRET").trim();
  if (kUrl && kSecret) {
    return fetchBridgeMonthFromUrl(kUrl, kSecret, year, month);
  }
  return fetchGmailBridgeMonth(year, month);
}

function resolvePizzaDrivePeriodFolder(year: number, month: number): string {
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const root = resolveDriveSubpath(
    "Tickets Flower Power Pizza",
    [],
    getAccountingEnv("DRIVE_PIZZA_ROOT")
  );
  return path.join(root, period);
}

export async function importKshopFromGmail(
  year: number,
  month: number,
  options: { password?: string; preloaded?: GmailBridgeMonthPayload } = {}
): Promise<{
  found: boolean;
  csvSavedPath?: string;
  csvFileName?: string;
  csvText?: string;
  pdfSavedPath?: string;
  pdfFileName?: string;
  pdfUnlocked?: boolean;
  emailDate?: string;
}> {
  const payload = options.preloaded ?? (await fetchGmailBridgeMonth(year, month));
  const kshop = payload.kshop;
  if (!kshop || (!kshop.csvText && !kshop.pdfBase64)) {
    return { found: false };
  }

  const result: {
    found: boolean;
    csvSavedPath?: string;
    csvFileName?: string;
    csvText?: string;
    pdfSavedPath?: string;
    pdfFileName?: string;
    pdfUnlocked?: boolean;
    emailDate?: string;
  } = {
    found: true,
    emailDate: kshop.emailDate,
  };

  // 1. Save KPSR CSV to Tickets Flower Power Pizza/<YYYY-MM>/
  if (kshop.csvText && kshop.csvFileName) {
    const safeCsv = path.basename(kshop.csvFileName);
    const pizzaPeriodDir = resolvePizzaDrivePeriodFolder(year, month);
    const driveMounted = fs.existsSync(path.dirname(path.dirname(pizzaPeriodDir)));
    result.csvFileName = safeCsv;
    result.csvText = kshop.csvText;
    if (driveMounted) {
      if (!fs.existsSync(pizzaPeriodDir)) fs.mkdirSync(pizzaPeriodDir, { recursive: true });
      const csvPath = path.join(pizzaPeriodDir, safeCsv);
      fs.writeFileSync(csvPath, kshop.csvText, "utf-8");
      result.csvSavedPath = csvPath;
    }
  }

  // 2. Unlock KPSR PDF (uses KSHOP_PDF_PASSWORD from .env.local if omitted) and save directly into Pon Slot 4
  if (kshop.pdfBase64) {
    const rawBuf = Buffer.from(kshop.pdfBase64, "base64");
    const pwd = (options.password || getAccountingEnv("KSHOP_PDF_PASSWORD")).trim();
    const unlocked = await unlockPdfBuffer(rawBuf, pwd);
    const { ponPeriodFolder, driveMounted } = resolvePonPeriodFolder(year, month);
    const targetName = getPonTargetFileName("kpsr", year, month);
    result.pdfFileName = targetName;
    result.pdfUnlocked = !unlocked.alreadyUnlocked;
    if (driveMounted) {
      if (!fs.existsSync(ponPeriodFolder)) fs.mkdirSync(ponPeriodFolder, { recursive: true });
      const pdfPath = path.join(ponPeriodFolder, targetName);
      fs.writeFileSync(pdfPath, unlocked.buffer);
      result.pdfSavedPath = pdfPath;
    }
  }

  return result;
}

export async function importAgenciesFromGmail(
  year: number,
  month: number,
  options: { force?: boolean; preloaded?: GmailBridgeMonthPayload } = {}
): Promise<{
  lineman: LinemanInvoiceSummary | null;
  shopee: ShopeeInvoiceSummary | null;
  updatedLineman: boolean;
  updatedShopee: boolean;
}> {
  const payload = options.preloaded ?? (await fetchGmailBridgeMonth(year, month));
  const record = await getOrCreateMonthRecord(year, month);

  let linemanSummary: LinemanInvoiceSummary | null = null;
  let shopeeSummary: ShopeeInvoiceSummary | null = null;
  let updatedLineman = false;
  let updatedShopee = false;

  if (payload.lineman) {
    if (payload.lineman.mode === "monthly" && payload.lineman.csvText) {
      linemanSummary = parseLinemanMonthlyReportCsv(payload.lineman.csvText, year, month);
    } else if (payload.lineman.mode === "daily" && payload.lineman.files?.length > 0) {
      linemanSummary = parseLinemanDailyBalanceCsvs(payload.lineman.files, year, month);
    }
  }

  if (payload.shopee?.base64) {
    const buf = Buffer.from(payload.shopee.base64, "base64");
    shopeeSummary = parseShopeeMonthlyExcelBuffer(buf, year, month);
  }

  const force = Boolean(options.force);
  const linemanMissingOrEst =
    !record.lineman ||
    record.lineman.gross === 0 ||
    record.lineman.commission === 0;
  const shopeeMissingOrEst =
    !record.shopee ||
    record.shopee.gross === 0 ||
    record.shopee.commission === 0;

  if (linemanSummary && linemanSummary.gross > 0 && (force || linemanMissingOrEst)) {
    record.lineman = {
      gross: linemanSummary.gross,
      commission: linemanSummary.commission,
      net: linemanSummary.net,
    };
    updatedLineman = true;
  }

  if (shopeeSummary && shopeeSummary.gross > 0 && (force || shopeeMissingOrEst)) {
    record.shopee = {
      gross: shopeeSummary.gross,
      commission: shopeeSummary.commission,
      net: shopeeSummary.net,
    };
    updatedShopee = true;
  }

  if (updatedLineman || updatedShopee) {
    record.isSeededHistorical = false;
    const saved = await saveMonthRecord(record);
    if (isGoogleSheetSyncEnabled()) {
      await pushMonthToSheet(saved);
    }
  }

  return {
    lineman: linemanSummary,
    shopee: shopeeSummary,
    updatedLineman,
    updatedShopee,
  };
}

export async function importKbankFromGmail(
  year: number,
  month: number,
  options: {
    slot?: "fpp_bank" | "fpv_bank" | "both";
    password?: string;
    preloaded?: GmailBridgeMonthPayload;
  } = {}
): Promise<{
  foundFpp: boolean;
  foundFpv: boolean;
  savedFiles: string[];
  unlockedFiles: string[];
}> {
  const targetSlot = options.slot || "both";
  const pwd = (options.password || getAccountingEnv("KBANK_PDF_PASSWORD")).trim();
  const payload =
    options.preloaded && !isDedicatedKbankBridgeConfigured()
      ? options.preloaded
      : await fetchKbankBridgeMonth(year, month);

  const kbank = payload.kbank;
  const result = {
    foundFpp: false,
    foundFpv: false,
    savedFiles: [] as string[],
    unlockedFiles: [] as string[],
  };
  if (!kbank) return result;

  const { ponPeriodFolder, driveMounted } = resolvePonPeriodFolder(year, month);
  const items: Array<{ slot: "fpp_bank" | "fpv_bank"; data?: GmailBridgeKbankFile | null }> = [];
  if (targetSlot === "fpp_bank" || targetSlot === "both") {
    items.push({ slot: "fpp_bank", data: kbank.fpp });
  }
  if (targetSlot === "fpv_bank" || targetSlot === "both") {
    items.push({ slot: "fpv_bank", data: kbank.fpv });
  }

  for (const item of items) {
    if (!item.data?.base64) continue;
    if (item.slot === "fpp_bank") result.foundFpp = true;
    else result.foundFpv = true;

    const rawBuf = Buffer.from(item.data.base64, "base64");
    const unlocked = await unlockPdfBuffer(rawBuf, pwd);
    const targetName = getPonTargetFileName(item.slot, year, month);
    if (driveMounted) {
      if (!fs.existsSync(ponPeriodFolder)) fs.mkdirSync(ponPeriodFolder, { recursive: true });
      fs.writeFileSync(path.join(ponPeriodFolder, targetName), unlocked.buffer);
      result.savedFiles.push(targetName);
      if (!unlocked.alreadyUnlocked) {
        result.unlockedFiles.push(targetName);
      }
    }
  }

  return result;
}
