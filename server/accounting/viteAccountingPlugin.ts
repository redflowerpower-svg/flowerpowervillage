import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import type { IncomingMessage, ServerResponse } from "http";
import type { Plugin } from "vite";
import * as XLSX from "xlsx";
import { getAccountingEnv } from "./envLoader";
import {
  getSupabaseAdmin,
  getVillageMenuDishes,
  getVillageResiduals,
  isSupabaseConfigured,
  replaceVillageMenuDishes,
  upsertVillageResidual,
} from "./supabaseAdmin";
import { resolveDriveSubpath } from "./drive/resolveDriveRoot";
import {
  ArchiveSummaryInput,
  ArchiveTicketInput,
  buildSummaryPdfHtml,
  buildTicketsA42x2Html,
  formatEnglishMonthYear,
  getArchiveBaseName,
  renderHtmlToPdfFile,
  resolveArchivePeriodFolder,
} from "./drive/archiveOutput";
import {
  PonUploadSlot,
  renameExistingPonFiles,
  resolvePonPeriodFolder,
  saveUploadedPonFile,
  scanPonMonthStatus,
  syncKsherToPon,
  syncTicketsToPon,
  unlockExistingPonPdf,
} from "./pon/accountingPon";
import { fetchLivePaymentsForMonth } from "./livePayments";
import {
  fetchLoyverseMonthData,
  isLoyverseConfigured,
  verifyLoyverseToken,
} from "./loyverse/loyverseApi";
import {
  importAgenciesFromGmail,
  importKbankFromGmail,
  importKshopFromGmail,
  isGmailBridgeConfigured,
  isKbankGmailBridgeConfigured,
} from "./gmail/pizzeriaGmailBridge";
import { runMonthlyAutopilot } from "./autopilot/monthlyAutopilot";
import { parseCostsExcelBuffer } from "./accounting-pizza/parseCostsExcel";
import {
  buildLoyverseImportSnapshot,
  parseLoyverseItemsCsv,
  parseLoyverseReceiptsCsv,
} from "./accounting-pizza/parseLoyverseCsv";
import {
  getDishAnalytics,
  getOrCreateMonthRecord,
  getStaffRoster,
  getYearBalances,
  saveMonthRecord,
  saveStaffRoster,
} from "./accounting-pizza/supabaseStore";
import {
  deleteBooking as deleteVillageBooking,
  deleteCost as deleteVillageCost,
  getOrCreateSeasonConfig as getVillageSeasonConfig,
  getStaffRoster as getVillageStaffRoster,
  listBookings as listVillageBookings,
  listCosts as listVillageCosts,
  listDailyRecords as listVillageDailyRecords,
  listDevInvestments as listVillageDevInvestments,
  listEnergyReadings as listVillageEnergyReadings,
  listHistory as listVillageHistory,
  listAllPartnerInvoices as listAllVillagePartnerInvoices,
  listPartnerInvoices as listVillagePartnerInvoices,
  listSalaries as listVillageSalaries,
  saveSeasonConfig as saveVillageSeasonConfig,
  saveStaffRoster as saveVillageStaffRoster,
  upsertBookings as upsertVillageBookings,
  upsertCost as upsertVillageCost,
  upsertDailyRecord as upsertVillageDailyRecord,
  upsertDevInvestment as upsertVillageDevInvestment,
  upsertEnergyReading as upsertVillageEnergyReading,
  upsertPartnerInvoice as upsertVillagePartnerInvoice,
  upsertSalaries as upsertVillageSalaries,
} from "./accounting-village/supabaseStore";
import {
  parseAndImportOctorateBuffer,
  syncOctorateBookingsForSeason,
} from "./accounting-village/octorateSync";
import {
  findKbankFpvPdfForPeriod,
  scanKbankFpvTransactions,
} from "./accounting-village/kbankFpvParser";
import {
  buildPartnerPreviewHtml,
  buildSavedInvoicePreviewHtml,
  exportAllPartnerInvoicesPdf,
  exportPartnerInvoicePdf,
  resolveVillageInvoicesBaseFolder,
} from "./accounting-village/partnerPdf";
import {
  getPreviousPeriod as getVillagePreviousPeriod,
  getPreviousSeason as getVillagePreviousSeason,
  getSeasonForDate as getVillageSeasonForDate,
  getSeasonForPeriod as getVillageSeasonForPeriod,
  getSeasonMonths as getVillageSeasonMonths,
} from "../../src/admin/accounting/lib/accounting-village/constants";
import {
  computeBookingFinancials as computeVillageBookingFinancials,
  computeEnergyMonth as computeVillageEnergyMonth,
  computeMonthlySectionTotals as computeVillageMonthlySectionTotals,
  computePonInvoice as computeVillagePonInvoice,
  computeRoomMonthlyKpis as computeVillageRoomMonthlyKpis,
  computeSeasonBalance as computeVillageSeasonBalance,
  computeSpaInvoice as computeVillageSpaInvoice,
  computeWeeInvoice as computeVillageWeeInvoice,
} from "../../src/admin/accounting/lib/accounting-village/engine";
import type {
  DevInvestmentRecord as VillageDevInvestmentRecord,
  EnergyMetersReading as VillageEnergyMetersReading,
  EnergyMonthlyComputed as VillageEnergyMonthlyComputed,
  PartnerCode as VillagePartnerCode,
  PartnerInvoiceRecord as VillagePartnerInvoiceRecord,
  VillageBookingRecord,
  VillageCostRecord,
  VillageDailyRecord,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStaffMember,
} from "../../src/admin/accounting/lib/accounting-village/types";
import {
  isGoogleSheetSyncEnabled,
  pullMonthFromSheet,
  pushAllLocalToSheet,
  pushMonthToSheet,
  pushStaffToSheet,
} from "./accounting-pizza/googleSheetSync";
import { generateMonthlyTickets } from "../../src/admin/accounting/lib/accounting/solver";
import { parseKsherCsvToPayments } from "../../src/admin/accounting/lib/accounting/csvParser";
import type {
  DailyIncomeInput,
  Dish,
  ManualFixedReceipt,
  MonthlyGenerationResult,
  MonthlyResidualRecord,
  OnlinePayment,
} from "../../src/admin/accounting/lib/accounting/types";
import {
  AgencyInvoice,
  CostEntry,
  LINEMAN_DEFAULT_COMMISSION_RATE,
  SHOPEE_DEFAULT_COMMISSION_RATE,
  SalaryEntry,
  StaffMember,
  computeMonthlyBalance,
  resolveAgencyInvoice,
  round2,
} from "../../src/admin/accounting/lib/accounting-pizza/types";

const MAX_BODY_BYTES = 50 * 1024 * 1024; // 50 MB (no Vercel 4.5 MB limit locally)

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

function readBodyBuffer(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`Payload troppo grande (limite ${Math.round(maxBytes / 1024 / 1024)} MB).`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const buf = await readBodyBuffer(req);
  if (buf.length === 0) return {} as T;
  return JSON.parse(buf.toString("utf8")) as T;
}

async function readFormData(req: IncomingMessage): Promise<FormData> {
  const buf = await readBodyBuffer(req);
  const contentType = req.headers["content-type"] || "";
  const webReq = new Request("http://localhost/upload", {
    method: "POST",
    headers: { "content-type": contentType },
    body: new Uint8Array(buf),
  });
  return await webReq.formData();
}

function parseYearMonth(yearRaw: string | null, monthRaw: string | null) {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const year = yearRaw ? Number.parseInt(yearRaw, 10) : prev.getFullYear();
  const month = monthRaw ? Number.parseInt(monthRaw, 10) : prev.getMonth() + 1;
  return {
    year: Number.isFinite(year) ? year : prev.getFullYear(),
    month: Number.isFinite(month) && month >= 1 && month <= 12 ? month : prev.getMonth() + 1,
  };
}

function dmyToIso(raw: string): string {
  const m = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return raw.slice(0, 10);
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/**
 * Matches ONLY invoiced Village suppliers entered in the Pizzeria Telegram Mini App:
 * "Makro Invoice" (including macro/markro typos) and "Zaino".
 * Plain "Makro" (without "Invoice") is intentionally excluded.
 */
function matchVillageInvoiceSupplier(description: string): "Makro Invoice" | "Zaino" | null {
  const d = String(description || "").trim();
  if (/\b(makro|macro|markro)\s+invoice\b/i.test(d)) return "Makro Invoice";
  if (/\bzaino\b/i.test(d)) return "Zaino";
  return null;
}

function resolveDriveAccountingRoot(): string {
  return resolveDriveSubpath(
    "Tickets Flower Power Village",
    ["Flower Power Accounting"],
    getAccountingEnv("DRIVE_ACCOUNTING_ROOT")
  );
}

function resolveDrivePizzaRoot(): string {
  return resolveDriveSubpath(
    "Tickets Flower Power Pizza",
    [],
    getAccountingEnv("DRIVE_PIZZA_ROOT")
  );
}

type PizzaCsvKind = "dati1" | "dati2" | "kpsr";

function classifyPizzaCsv(filePath: string, fileName: string): PizzaCsvKind | null {
  const lower = fileName.toLowerCase();
  if (lower === "dati1-item.csv" || lower.startsWith("receipts-by-item")) return "dati1";
  if (lower === "dati2.csv" || lower.startsWith("receipts-")) return "dati2";
  if (lower.startsWith("kpsr")) return "kpsr";

  try {
    const head = fs.readFileSync(filePath, "utf-8").slice(0, 1024).toLowerCase();
    if (
      head.includes("transaction report") ||
      (head.includes("date time") && head.includes("amount"))
    ) {
      return "kpsr";
    }
    if (head.includes("receipt number") && head.includes("item") && head.includes("net sales")) {
      return "dati1";
    }
    if (head.includes("receipt number") && head.includes("payment type")) {
      return "dati2";
    }
  } catch {
    // Ignore unreadable files
  }
  return null;
}

function scanPizzaDriveFolder(folderPath: string) {
  if (!fs.existsSync(folderPath)) {
    return {
      exists: false,
      csvFiles: [] as string[],
      detected: {
        dati1: null as string | null,
        dati2: null as string | null,
        kpsr: null as string | null,
      },
    };
  }

  const csvFiles = fs.readdirSync(folderPath).filter((f) => f.toLowerCase().endsWith(".csv"));
  const detected: { dati1: string | null; dati2: string | null; kpsr: string | null } = {
    dati1: null,
    dati2: null,
    kpsr: null,
  };

  for (const f of csvFiles) {
    const kind = classifyPizzaCsv(path.join(folderPath, f), f);
    if (kind && !detected[kind]) detected[kind] = f;
  }

  return { exists: true, csvFiles, detected };
}

function findLoyverseCsvsInDrive(year: number, month: number): {
  itemsPath: string | null;
  receiptsPath: string | null;
  folderUsed: string | null;
} {
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const candidates = [
    path.join(resolveDrivePizzaRoot(), period),
    resolveDriveSubpath("Accounting Flower Power Pizza", []),
  ];

  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".csv"));
    let itemsPath: string | null = null;
    let receiptsPath: string | null = null;

    for (const f of files) {
      const lower = f.toLowerCase();
      if (!itemsPath && (lower.startsWith("receipts-by-item") || lower === "dati1-item.csv")) {
        itemsPath = path.join(dir, f);
      } else if (!receiptsPath && (lower.startsWith("receipts-") || lower === "dati2.csv")) {
        receiptsPath = path.join(dir, f);
      }
    }

    if (itemsPath || receiptsPath) {
      return { itemsPath, receiptsPath, folderUsed: dir };
    }
  }

  return { itemsPath: null, receiptsPath: null, folderUsed: null };
}

async function buildAccountingPizzaPayload(
  year: number,
  month: number,
  balanceYear?: number,
  dishYear?: number,
  dishMonth?: number,
  dishQuery?: string
) {
  const rawRecord = await getOrCreateMonthRecord(year, month);
  const record = {
    ...rawRecord,
    lineman: resolveAgencyInvoice(
      rawRecord.lineman,
      LINEMAN_DEFAULT_COMMISSION_RATE,
      rawRecord.isSeededHistorical
    ),
    shopee: resolveAgencyInvoice(
      rawRecord.shopee,
      SHOPEE_DEFAULT_COMMISSION_RATE,
      rawRecord.isSeededHistorical
    ),
  };
  const balance = computeMonthlyBalance(record);
  const bYear = balanceYear || year;
  const yearBalances = await getYearBalances(bYear);
  const prevYearBalances = await getYearBalances(year - 1);
  const prevYearMonthBalance = prevYearBalances.find((b) => b.month === month) || null;
  const staff = await getStaffRoster();
  const dishAnalytics = await getDishAnalytics({
    year: dishYear,
    month: dishMonth,
    query: dishQuery,
  });

  return {
    record,
    balance,
    balanceYear: bYear,
    yearBalances,
    prevYearMonthBalance,
    staff,
    dishAnalytics,
    sheetSyncEnabled: isGoogleSheetSyncEnabled(),
  };
}

async function handleAccountingRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const rawUrl = req.url || "";
  if (!rawUrl.startsWith("/api/acc")) return false;

  const url = new URL(rawUrl, "http://localhost");
  const route = url.pathname.replace(/^\/api\/acc\/?/, "").replace(/\/$/, "").toLowerCase();
  const method = (req.method || "GET").toUpperCase();

  try {
    // 0. Health / Local Mode Status
    if (route === "status" && (method === "GET" || method === "HEAD")) {
      const driveRoot = resolveDriveAccountingRoot();
      const driveMounted = fs.existsSync(path.dirname(driveRoot));
      sendJson(res, 200, {
        localMode: true,
        environment: "local",
        driveMounted,
        sheetSyncEnabled: isGoogleSheetSyncEnabled(),
        supabaseConnected: isSupabaseConfigured(),
        loyverseConfigured: isLoyverseConfigured(),
        gmailBridgeConfigured: isGmailBridgeConfigured(),
        kbankGmailBridgeConfigured: isKbankGmailBridgeConfigured(),
      });
      return true;
    }

    // 1. Village Menu Database (Supabase acc_village_menu_dishes)
    if (route === "database") {
      if (method === "GET") {
        const dishes = await getVillageMenuDishes();
        sendJson(res, 200, { dishes });
        return true;
      }
      if (method === "PUT") {
        const body = await readJsonBody<{ dishes?: Dish[] }>(req);
        if (!Array.isArray(body.dishes)) {
          sendJson(res, 400, { error: "Formato listino non valido." });
          return true;
        }
        const count = await replaceVillageMenuDishes(body.dishes);
        sendJson(res, 200, { ok: true, count });
        return true;
      }
    }

    // 2. Village Monthly Residuals (Supabase acc_village_monthly_residuals)
    if (route === "residuals") {
      if (method === "GET") {
        const period = url.searchParams.get("period");
        const result = await getVillageResiduals(period);
        if (period) {
          sendJson(res, 200, { period, record: result.record ?? null });
        } else {
          sendJson(res, 200, { residuals: result.residuals ?? {} });
        }
        return true;
      }
      if (method === "PUT") {
        const body = await readJsonBody<Partial<MonthlyResidualRecord>>(req);
        if (!body.period || !/^\d{4}-\d{2}$/.test(body.period)) {
          sendJson(res, 400, { error: "Periodo non valido (atteso formato YYYY-MM)." });
          return true;
        }
        const record = await upsertVillageResidual({ ...body, period: body.period });
        sendJson(res, 200, { ok: true, record });
        return true;
      }
    }

    // 2b. Village Suppliers (Makro Invoice & Zaino ONLY) auto-loaded from Telegram/Supabase costs
    if (route === "village-suppliers" && method === "GET") {
      const { year, month } = parseYearMonth(
        url.searchParams.get("year"),
        url.searchParams.get("month")
      );
      const period = `${year}-${String(month).padStart(2, "0")}`;
      const syncSheet = url.searchParams.get("syncSheet") !== "0";
      let sheetSynced = false;
      if (syncSheet && isGoogleSheetSyncEnabled()) {
        try {
          const pullRes = await pullMonthFromSheet(year, month);
          sheetSynced = pullRes.ok;
        } catch {
          sheetSynced = false;
        }
      }

      const record = await getOrCreateMonthRecord(year, month);
      const invoices = (record.costs || [])
        .map((c) => {
          const supplier = matchVillageInvoiceSupplier(String(c.description || ""));
          if (!supplier) return null;
          return {
            id: c.id,
            date: c.date,
            supplier,
            description: c.description,
            amount: round2(Number(c.amount) || 0),
            method: c.method || "CASH",
            source: c.source || "telegram",
            note: c.note || "",
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.date.localeCompare(b.date));

      const totalMakroInvoice = round2(
        invoices.filter((i) => i.supplier === "Makro Invoice").reduce((s, i) => s + i.amount, 0)
      );
      const totalZaino = round2(
        invoices.filter((i) => i.supplier === "Zaino").reduce((s, i) => s + i.amount, 0)
      );
      const totalAll = round2(totalMakroInvoice + totalZaino);

      sendJson(res, 200, {
        period,
        sheetSynced,
        invoices,
        totalMakroInvoice,
        totalZaino,
        totalAll,
      });
      return true;
    }

    // 3. Village Ticket Generator
    if (route === "generate" && method === "POST") {
      const body = await readJsonBody<{
        year: number;
        month: number;
        startTicketNumber: number;
        dailyInputs?: DailyIncomeInput[];
        closedDates?: string[];
        targetTotalIncome: number;
        onlinePayments: OnlinePayment[];
        manualReceipts?: ManualFixedReceipt[];
        baseSeed?: number;
      }>(req);

      const dishes = await getVillageMenuDishes();
      const result = generateMonthlyTickets({
        year: Number(body.year),
        month: Number(body.month),
        startTicketNumber: Number(body.startTicketNumber) || 1,
        dailyInputs: body.dailyInputs || [],
        closedDates: body.closedDates || [],
        targetTotalIncome: Number(body.targetTotalIncome) || 0,
        onlinePayments: body.onlinePayments || [],
        manualReceipts: body.manualReceipts || [],
        dishes,
        baseSeed: body.baseSeed,
      });
      sendJson(res, 200, result);
      return true;
    }

    // 4. Village Excel Export
    if (route === "export-excel" && method === "POST") {
      const data = await readJsonBody<MonthlyGenerationResult>(req);
      const wb = XLSX.utils.book_new();

      const riepRows: Array<Array<string | number>> = [
        ["ONLY PON CO., LTD.", `Mese ${data.month}/${data.year}`, "", "", "", ""],
        [
          "Totale Mese",
          data.totalGeneratedIncome,
          data.totalTickets,
          data.ticketRange,
          data.totalVat7,
          data.totalBeforeVat,
        ],
        ["Date", "Income", "Tickets", "Ticket Codes", "Vat 7%", "Before Vat"],
        ...data.dailySummary.map((r) => [
          r.date,
          r.income,
          r.ticketsCount,
          r.ticketCodes,
          r.vat7,
          r.beforeVat,
        ]),
      ];

      if (data.supplierSummary) {
        const nextMonth = data.month === 12 ? 1 : data.month + 1;
        const nextYear = data.month === 12 ? data.year + 1 : data.year;
        riepRows.push(
          [],
          [
            "Fornitori Imponibili",
            data.supplierSummary.taxableTotal,
            `% Usata: ${data.supplierSummary.appliedPercent}%`,
            data.supplierSummary.appliedSupplierValue,
            `Residuo per ${String(nextMonth).padStart(2, "0")}/${nextYear}`,
            data.supplierSummary.residualForNextMonth,
          ]
        );
      }

      const wsRiep = XLSX.utils.aoa_to_sheet(riepRows);
      XLSX.utils.book_append_sheet(wb, wsRiep, "Riep_Mese");

      const ticketRows: Array<Array<string | number>> = [
        [
          "Number",
          "Date",
          "Table",
          "Tipo",
          "Qty",
          "Description",
          "Total",
          "Before Vat",
          "Vat 7%",
          "Grand Total",
        ],
      ];
      for (const tk of data.tickets) {
        for (let i = 0; i < tk.lines.length; i++) {
          const line = tk.lines[i];
          ticketRows.push([
            tk.number,
            tk.date,
            tk.table,
            tk.isOnlinePayment ? tk.paymentNote || "Paid Online: Ksher" : "Cash",
            line.qty,
            line.description,
            line.total,
            i === 0 ? tk.beforeVat : "",
            i === 0 ? tk.vat7 : "",
            i === 0 ? tk.grandTotal : "",
          ]);
        }
      }
      const wsTickets = XLSX.utils.aoa_to_sheet(ticketRows);
      XLSX.utils.book_append_sheet(wb, wsTickets, "Scontrini_Dettaglio");

      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      res.statusCode = 200;
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="Contabilita_${data.year}_${String(data.month).padStart(2, "0")}.xlsx"`
      );
      res.end(buf);
      return true;
    }

    // 5. Drive Accounting (Village)
    if (route === "drive-accounting") {
      if (method === "GET") {
        const year = url.searchParams.get("year") || "2026";
        const month = String(url.searchParams.get("month") || "11").padStart(2, "0");
        const action = url.searchParams.get("action") || "json";
        const period = `${year}-${month}`;
        const driveRoot = resolveDriveAccountingRoot();
        const folderPath = path.join(driveRoot, period);

        if (action === "list-csv") {
          if (!fs.existsSync(folderPath)) {
            sendJson(res, 200, { period, exists: false, csvFiles: [] });
            return true;
          }
          const csvFiles = fs
            .readdirSync(folderPath)
            .filter((f) => f.toLowerCase().endsWith(".csv"));
          sendJson(res, 200, { period, exists: true, csvFiles });
          return true;
        }

        const filePath = path.join(folderPath, `accounting_${period}.json`);
        if (!fs.existsSync(filePath)) {
          sendJson(res, 404, {
            error: `File non trovato su Google Drive per il periodo ${period} (${filePath}).`,
          });
          return true;
        }

        const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        const payments: OnlinePayment[] = [];

        if (raw.ksher?.items && Array.isArray(raw.ksher.items)) {
          raw.ksher.items.forEach((item: Record<string, unknown>, idx: number) => {
            const gross = Number(item.grossPay) || 0;
            if (gross > 0) {
              payments.push({
                id: `drive-ksher-${period}-${idx + 1}`,
                date: dmyToIso(String(item.bankCreditDay || "")),
                amount: gross,
                description: String(item.customerDescription || "Ksher Payment"),
                source: "Ksher",
              });
            }
          });
        }

        if (raw.omise?.items && Array.isArray(raw.omise.items)) {
          raw.omise.items.forEach((item: Record<string, unknown>, idx: number) => {
            const gross = Number(item.gross) || 0;
            const status = String(item.status || "successful");
            if (gross > 0 && status === "successful") {
              payments.push({
                id: `drive-omise-${period}-${idx + 1}`,
                date: dmyToIso(String(item.createdAt || "")),
                amount: gross,
                description: `${String(item.description || "Omise")} (${String(item.sourceType || "online")})`,
                source: "Omise",
              });
            }
          });
        }

        payments.sort((a, b) => a.date.localeCompare(b.date));
        sendJson(res, 200, {
          period,
          generatedAt: raw.generatedAt || null,
          reconciliationStatus: raw.ksher?.reconciliationStatus || "unknown",
          ksherTotals: raw.ksher?.totals || null,
          omiseTotals: raw.omise?.totals || null,
          payments,
        });
        return true;
      }

      if (method === "POST") {
        const body = await readJsonBody<{
          action: "read-csv" | "open-folder";
          year: number;
          month: number;
          fileName?: string;
        }>(req);
        const period = `${body.year}-${String(body.month).padStart(2, "0")}`;
        const driveRoot = resolveDriveAccountingRoot();
        const folderPath = path.join(driveRoot, period);

        if (body.action === "open-folder") {
          const target = fs.existsSync(folderPath) ? folderPath : driveRoot;
          if (fs.existsSync(target)) {
            execFile("explorer.exe", [target]);
            sendJson(res, 200, { ok: true, opened: target });
            return true;
          }
          sendJson(res, 404, { error: `Cartella non trovata: ${target}` });
          return true;
        }

        if (body.action === "read-csv") {
          const safeName = path.basename(body.fileName || "");
          if (!safeName || !safeName.toLowerCase().endsWith(".csv")) {
            sendJson(res, 400, { error: "Nome file CSV non valido." });
            return true;
          }
          const csvPath = path.join(folderPath, safeName);
          if (!fs.existsSync(csvPath)) {
            sendJson(res, 404, { error: `CSV non trovato: ${safeName}` });
            return true;
          }
          const text = fs.readFileSync(csvPath, "utf-8");
          const payments = parseKsherCsvToPayments(text);
          sendJson(res, 200, { ok: true, fileName: safeName, payments });
          return true;
        }

        sendJson(res, 400, { error: "Azione non supportata." });
        return true;
      }
    }

    // 5b. Live Ksher + Omise Payments (read-only from FP Village)
    if (route === "live-payments" && method === "GET") {
      const { year, month } = parseYearMonth(
        url.searchParams.get("year"),
        url.searchParams.get("month")
      );
      const result = await fetchLivePaymentsForMonth(year, month);
      sendJson(res, 200, result);
      return true;
    }

    // 5c. Loyverse REST API v1.0 (live read-only POS receipts)
    if (route === "loyverse" && method === "GET") {
      if (!isLoyverseConfigured()) {
        sendJson(res, 400, {
          error: "LOYVERSE_API_TOKEN non configurato in .env.local.",
        });
        return true;
      }

      const action = url.searchParams.get("action") || "tickets";
      if (action === "status") {
        const info = await verifyLoyverseToken();
        sendJson(res, 200, { configured: true, ...info });
        return true;
      }

      const { year, month } = parseYearMonth(
        url.searchParams.get("year"),
        url.searchParams.get("month")
      );
      const data = await fetchLoyverseMonthData(year, month);

      // Optional: attach KPSR_Check.csv from Drive folder for 1-click Step 1 completion
      let kpsrName: string | null = null;
      let kpsrRaw: string | null = null;
      const folderPath = path.join(resolveDrivePizzaRoot(), data.period);
      const scanned = scanPizzaDriveFolder(folderPath);
      if (scanned.detected.kpsr) {
        const kp = path.join(folderPath, scanned.detected.kpsr);
        if (fs.existsSync(kp)) {
          kpsrName = scanned.detected.kpsr;
          kpsrRaw = fs.readFileSync(kp, "utf-8");
        }
      }

      sendJson(res, 200, {
        period: data.period,
        receiptCount: data.receiptCount,
        lineCount: data.lineCount,
        dati1Items: data.dati1Items,
        dati2Headers: data.dati2Headers,
        kpsrName,
        kpsrRaw,
      });
      return true;
    }

    // 5d. Monthly Auto-Pilot Orchestrator (non-destructive by default; force=true refreshes all)
    if (route === "autopilot" && method === "POST") {
      const body = await readJsonBody<{ year?: number; month?: number; force?: boolean }>(req);
      const { year, month } = parseYearMonth(
        body.year ? String(body.year) : null,
        body.month ? String(body.month) : null
      );
      const report = await runMonthlyAutopilot({
        year,
        month,
        force: Boolean(body.force),
      });
      sendJson(res, 200, report);
      return true;
    }

    // 5e. Pizzeria & KBank Gmail Bridge (K-Shop CSV+PDF, LINE MAN, ShopeeFood, KBank FPP/FPV)
    if (route === "gmail-bridge" && method === "POST") {
      const body = await readJsonBody<{
        action: "import-kshop" | "import-agencies" | "import-kbank";
        year?: number;
        month?: number;
        force?: boolean;
        password?: string;
        slot?: "fpp_bank" | "fpv_bank" | "both";
      }>(req);
      const { year, month } = parseYearMonth(
        body.year ? String(body.year) : null,
        body.month ? String(body.month) : null
      );

      if (body.action === "import-kbank") {
        if (!isKbankGmailBridgeConfigured()) {
          sendJson(res, 400, {
            error:
              "Gmail Bridge non configurato. Segui scripts/google-apps-script/pizzeria-gmail-bridge/README_SETUP.md e aggiungi PIZZERIA_GMAIL_BRIDGE_URL/SECRET (o KBANK_GMAIL_BRIDGE_URL/SECRET) in .env.local.",
          });
          return true;
        }
        const result = await importKbankFromGmail(year, month, {
          slot: body.slot || "both",
          password: (body.password || getAccountingEnv("KBANK_PDF_PASSWORD")).trim(),
        });
        const ponStatus = await scanPonMonthStatus(year, month);
        sendJson(res, 200, { ok: true, result, status: ponStatus });
        return true;
      }

      if (!isGmailBridgeConfigured()) {
        sendJson(res, 400, {
          error:
            "Pizzeria Gmail Bridge non configurato. Segui scripts/google-apps-script/pizzeria-gmail-bridge/README_SETUP.md e aggiungi PIZZERIA_GMAIL_BRIDGE_URL e PIZZERIA_GMAIL_BRIDGE_SECRET in .env.local.",
        });
        return true;
      }

      if (body.action === "import-kshop") {
        const result = await importKshopFromGmail(year, month, {
          password: (body.password || getAccountingEnv("KSHOP_PDF_PASSWORD")).trim(),
        });
        const ponStatus = await scanPonMonthStatus(year, month);
        sendJson(res, 200, { ok: true, result, status: ponStatus });
        return true;
      }

      if (body.action === "import-agencies") {
        const result = await importAgenciesFromGmail(year, month, {
          force: body.force !== false,
        });
        const payload = await buildAccountingPizzaPayload(year, month);
        sendJson(res, 200, { ok: true, result, ...payload });
        return true;
      }

      sendJson(res, 400, { error: "Azione gmail-bridge non valida." });
      return true;
    }

    // 5f. Manual Monthly Telegram Reminder Checklist (local button in Auto-Pilot card)
    if (route === "monthly-reminder" && method === "POST") {
      const body = await readJsonBody<{ year?: number; month?: number }>(req);
      const { year, month } = parseYearMonth(
        body.year ? String(body.year) : null,
        body.month ? String(body.month) : null
      );
      const period = `${year}-${String(month).padStart(2, "0")}`;
      const monthsIt = [
        "Gennaio",
        "Febbraio",
        "Marzo",
        "Aprile",
        "Maggio",
        "Giugno",
        "Luglio",
        "Agosto",
        "Settembre",
        "Ottobre",
        "Novembre",
        "Dicembre",
      ];
      const monthLabel = `${monthsIt[month - 1]} ${year}`;
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      const prevPeriod = `${prevYear}-${String(prevMonth).padStart(2, "0")}`;

      const record = await getOrCreateMonthRecord(year, month);
      const suppliersCount = (record.costs || []).filter(
        (c) => matchVillageInvoiceSupplier(String(c.description || "")) !== null
      ).length;
      const hasLoyverse = Boolean(record.loyverseImport && record.loyverseImport.dishes.length > 0);
      const hasLineman = Number(record.lineman?.gross || 0) > 0;
      const hasShopee = Number(record.shopee?.gross || 0) > 0;

      const ponStatus = await scanPonMonthStatus(year, month);
      const resLookup = await getVillageResiduals(prevPeriod);
      const residualAmt = resLookup.record?.residualForNextMonth ?? null;

      const readyLines = [
        `• Loyverse API: ${hasLoyverse ? "già importato" : "pronto al download automatico"}`,
        `• Pagamenti Ksher & Omise: live dal gestionale`,
        `• Fatture Telegram Makro Invoice / Zaino: <b>${suppliersCount}</b> trovate per il Village`,
        `• LINE MAN / Shopee: ${hasLineman && hasShopee ? "già compilati" : "recuperabili da Gmail Bridge"}`,
        `• Cartella Monthly Pon: <b>${ponStatus.completedCount}/${ponStatus.totalCount}</b> documenti pronti`,
      ];
      if (residualAmt !== null) {
        readyLines.push(
          `• Residuo Village riportato: <b>${residualAmt.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} THB</b>`
        );
      }

      const missingPonSlots = ponStatus.slots
        .filter((s) => !s.ready)
        .map((s) => s.label);

      const message = [
        `✅✅✅✅✅✅✅✅✅✅`,
        `📅 <b>Checklist Chiusura Contabile — ${monthLabel} (${period})</b>`,
        ``,
        `<b>Stato attuale:</b>`,
        ...readyLines,
        ``,
        missingPonSlots.length > 0
          ? `<b>Da completare:</b>\n${missingPonSlots.map((s) => `• ${s}`).join("\n")}`
          : `🎉 <b>Tutti i documenti Monthly Pon sono pronti!</b>`,
        ``,
        `Apri sul PC: <code>http://localhost:3000/admin?dept=accounting</code>`,
      ].join("\n");

      let botToken = getAccountingEnv("TELEGRAM_VILLAGE_BOT_TOKEN").trim();
      let chatId = getAccountingEnv("TELEGRAM_VILLAGE_CHAT_ID").trim();
      try {
        const sb = getSupabaseAdmin();
        const { data } = await sb
          .from("telegram_config")
          .select("bot_token, chat_id")
          .eq("id", "village")
          .maybeSingle();
        if (data?.bot_token && data?.chat_id) {
          botToken = String(data.bot_token);
          chatId = String(data.chat_id);
        }
      } catch {
        // fallback to env vars
      }

      if (!botToken || !chatId) {
        sendJson(res, 400, {
          ok: false,
          error: "Credenziali Telegram Village non configurate.",
          preview: message,
        });
        return true;
      }

      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          message_thread_id: 9,
        }),
      });
      const tgJson = (await tgRes.json()) as { ok?: boolean; description?: string };
      sendJson(res, 200, {
        ok: Boolean(tgJson.ok),
        period,
        telegramSent: Boolean(tgJson.ok),
        error: tgJson.ok ? undefined : tgJson.description || "Errore invio Telegram.",
      });
      return true;
    }

    // 6. Drive Pizza
    if (route === "drive-pizza") {
      if (method === "GET") {
        const year = url.searchParams.get("year") || String(new Date().getFullYear());
        const month = String(url.searchParams.get("month") || new Date().getMonth() + 1).padStart(2, "0");
        const action = url.searchParams.get("action") || "status";
        const period = `${year}-${month}`;
        const monthNum = Number.parseInt(month, 10);
        const driveRoot = resolveDrivePizzaRoot();
        const driveMounted = fs.existsSync(path.dirname(driveRoot));
        const folderPath = path.join(driveRoot, period);

        if (action === "last-ticket") {
          const candidateDirs = [folderPath, path.join(folderPath, "Riepilogo")];
          let maxNum = 0;
          let sourceFile: string | null = null;

          for (const dir of candidateDirs) {
            if (!fs.existsSync(dir)) continue;

            const jsonFiles = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".json"));
            for (const f of jsonFiles) {
              try {
                const rawJson = fs.readFileSync(path.join(dir, f), "utf-8").replace(/^\uFEFF/, "");
                const parsed = JSON.parse(rawJson);
                const n = Number(parsed.lastTicketNumber || 0);
                if (Number.isFinite(n) && n > maxNum) {
                  maxNum = n;
                  sourceFile = f;
                }
              } catch {
                // Ignore malformed json
              }
            }

            const xlsxFiles = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".xlsx"));
            for (const f of xlsxFiles) {
              try {
                const wb = XLSX.readFile(path.join(dir, f));
                const wsRiep = wb.Sheets["Riep.Mese"];
                if (wsRiep) {
                  const rangeCell = wsRiep["D2"]?.v;
                  if (typeof rangeCell === "string" && rangeCell.includes("/")) {
                    const matches = rangeCell.match(/\d+\/(\d+)/g) || [];
                    for (const m of matches) {
                      const n = Number.parseInt(m.split("/")[1] || "0", 10);
                      if (n > maxNum) {
                        maxNum = n;
                        sourceFile = f;
                      }
                    }
                  }
                  const countCell = Number(wsRiep["C2"]?.v || 0);
                  if (Number.isFinite(countCell) && countCell > maxNum) {
                    maxNum = countCell;
                    sourceFile = f;
                  }
                }
                const wsTk = wb.Sheets["Tickets"];
                if (wsTk) {
                  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wsTk, { header: 1 });
                  for (let i = 1; i < rows.length; i++) {
                    const code = String(rows[i]?.[2] || "");
                    const m = code.match(/^\d+\/(\d+)$/);
                    if (m) {
                      const n = Number.parseInt(m[1], 10);
                      if (n > maxNum) {
                        maxNum = n;
                        sourceFile = f;
                      }
                    }
                  }
                }
              } catch {
                // Ignore malformed xlsx
              }
            }
          }

          if (maxNum > 0) {
            sendJson(res, 200, {
              period,
              found: true,
              sourceFile,
              lastTicketCode: `${monthNum}/${maxNum}`,
              nextTicketCode: `${monthNum}/${maxNum + 1}`,
            });
            return true;
          }

          sendJson(res, 200, {
            period,
            found: false,
            sourceFile: null,
            lastTicketCode: null,
            nextTicketCode: `${monthNum}/1`,
          });
          return true;
        }

        const { exists, csvFiles, detected } = scanPizzaDriveFolder(folderPath);
        const files = [
          { key: "dati1", label: "Dati1-item.csv", found: detected.dati1 !== null, fileName: detected.dati1 },
          { key: "dati2", label: "Dati2.csv", found: detected.dati2 !== null, fileName: detected.dati2 },
          { key: "kpsr", label: "KPSR_Check.csv", found: detected.kpsr !== null, fileName: detected.kpsr },
        ];
        const allPresent = files.every((f) => f.found);

        if (action === "status") {
          sendJson(res, 200, { period, driveMounted, folderPath, exists, csvFiles, files, allPresent });
          return true;
        }

        if (!exists) {
          sendJson(res, 404, {
            error: `Cartella non trovata su Google Drive per ${period} (${folderPath}).`,
          });
          return true;
        }

        const missing = files.filter((f) => !f.found).map((f) => f.label);
        if (missing.length > 0) {
          sendJson(res, 404, { error: `File mancanti in ${period}: ${missing.join(", ")}` });
          return true;
        }

        sendJson(res, 200, {
          period,
          folderPath,
          dati1Name: detected.dati1!,
          dati2Name: detected.dati2!,
          kpsrName: detected.kpsr!,
          dati1Raw: fs.readFileSync(path.join(folderPath, detected.dati1!), "utf-8"),
          dati2Raw: fs.readFileSync(path.join(folderPath, detected.dati2!), "utf-8"),
          kpsrRaw: fs.readFileSync(path.join(folderPath, detected.kpsr!), "utf-8"),
        });
        return true;
      }

      if (method === "POST") {
        const body = await readJsonBody<{ action: "open-folder"; year: number; month: number }>(req);
        const period = `${body.year}-${String(body.month).padStart(2, "0")}`;
        const driveRoot = resolveDrivePizzaRoot();
        const folderPath = path.join(driveRoot, period);

        if (body.action === "open-folder") {
          if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
          execFile("explorer.exe", [folderPath]);
          sendJson(res, 200, { ok: true, opened: folderPath });
          return true;
        }
        sendJson(res, 400, { error: "Azione non supportata." });
        return true;
      }
    }

    // 7. Save Archive PDF/Excel to Google Drive
    if (route === "save-archive") {
      if (method === "POST") {
        const body = await readJsonBody<{
          app: "village" | "pizza";
          period: string;
          ticketsFileName?: string;
          isMissingTickets?: boolean;
          tickets: ArchiveTicketInput[];
          summary?: ArchiveSummaryInput;
          summaryExcelBase64?: string;
        }>(req);

        if (!body.app || !body.period || !Array.isArray(body.tickets)) {
          sendJson(res, 400, { error: "Parametri mancanti per il salvataggio su Drive." });
          return true;
        }

        const { driveMounted, periodFolder, ticketsDir, summaryDir } =
          resolveArchivePeriodFolder(body.app, body.period);

        if (!driveMounted) {
          sendJson(res, 400, {
            error:
              "Google Drive per Desktop non è avviato o montato su questo PC (disco G:\\ non rilevato). Avvia Google Drive e riprova.",
          });
          return true;
        }

        const savedFiles: string[] = [];
        const monthYearEn = formatEnglishMonthYear(body.period);
        const appBaseName = getArchiveBaseName(body.app, body.period);
        let updatedLastTicketCode: string | null = null;

        if (body.tickets.length > 0) {
          if (!fs.existsSync(ticketsDir)) fs.mkdirSync(ticketsDir, { recursive: true });
          const safePdfName = path.basename(body.ticketsFileName || `${appBaseName}.pdf`);
          let ticketsPdfPath = path.join(ticketsDir, safePdfName);
          if (body.isMissingTickets && fs.existsSync(ticketsPdfPath)) {
            const ext = path.extname(safePdfName);
            const base = path.basename(safePdfName, ext);
            let suffix = 2;
            while (fs.existsSync(path.join(ticketsDir, `${base}_${suffix}${ext}`))) suffix++;
            ticketsPdfPath = path.join(ticketsDir, `${base}_${suffix}${ext}`);
          }
          const ticketsHtml = buildTicketsA42x2Html(body.app, body.tickets);
          await renderHtmlToPdfFile(ticketsHtml, ticketsPdfPath);
          savedFiles.push(ticketsPdfPath);

          let maxNum = 0;
          let prefix = `${Number.parseInt(body.period.split("-")[1] || "1", 10)}/`;
          for (const t of body.tickets) {
            const m = String(t.number || "").match(/^(\d+\/)(\d+)$/);
            if (m) {
              const n = Number.parseInt(m[2], 10);
              if (n > maxNum) {
                maxNum = n;
                prefix = m[1];
              }
            }
          }
          if (maxNum > 0) {
            if (!fs.existsSync(summaryDir)) fs.mkdirSync(summaryDir, { recursive: true });
            const lastJsonPath = path.join(summaryDir, `LastTicket_${monthYearEn}.json`);
            let prevMax = 0;
            if (fs.existsSync(lastJsonPath)) {
              try {
                const prev = JSON.parse(fs.readFileSync(lastJsonPath, "utf-8"));
                prevMax = Number(prev.lastTicketNumber || 0);
              } catch {
                // ignore
              }
            }
            const finalMax = Math.max(prevMax, maxNum);
            updatedLastTicketCode = `${prefix}${finalMax}`;
            fs.writeFileSync(
              lastJsonPath,
              JSON.stringify(
                {
                  app: body.app,
                  period: body.period,
                  lastTicketNumber: finalMax,
                  lastTicketCode: updatedLastTicketCode,
                  nextTicketCode: `${prefix}${finalMax + 1}`,
                  updatedAt: new Date().toISOString(),
                },
                null,
                2
              ),
              "utf-8"
            );
            savedFiles.push(lastJsonPath);
          }
        }

        if (body.summary) {
          if (!fs.existsSync(summaryDir)) fs.mkdirSync(summaryDir, { recursive: true });
          const summaryPdfPath = path.join(summaryDir, `${appBaseName} - Summary.pdf`);
          const summaryHtml = buildSummaryPdfHtml(body.summary);
          await renderHtmlToPdfFile(summaryHtml, summaryPdfPath);
          savedFiles.push(summaryPdfPath);

          if (body.summaryExcelBase64) {
            const summaryXlsxPath = path.join(summaryDir, `${appBaseName} - Summary.xlsx`);
            fs.writeFileSync(summaryXlsxPath, Buffer.from(body.summaryExcelBase64, "base64"));
            savedFiles.push(summaryXlsxPath);
          }
        }

        sendJson(res, 200, {
          ok: true,
          periodFolder,
          ticketsDir,
          summaryDir,
          savedFiles,
          updatedLastTicketCode,
        });
        return true;
      }

      if (method === "PUT") {
        const body = await readJsonBody<{ app: "village" | "pizza"; period: string }>(req);
        const { driveMounted, periodFolder } = resolveArchivePeriodFolder(body.app, body.period);
        if (!driveMounted) {
          sendJson(res, 400, { error: "Google Drive non rilevato su questo PC." });
          return true;
        }
        if (!fs.existsSync(periodFolder)) fs.mkdirSync(periodFolder, { recursive: true });
        execFile("explorer.exe", [periodFolder]);
        sendJson(res, 200, { ok: true, opened: periodFolder });
        return true;
      }
    }

    // 8. Monthly Accounting Pon
    if (route === "pon-accounting") {
      if (method === "GET") {
        const { year, month } = parseYearMonth(
          url.searchParams.get("year"),
          url.searchParams.get("month")
        );
        const status = await scanPonMonthStatus(year, month);
        sendJson(res, 200, status);
        return true;
      }

      if (method === "POST") {
        const contentType = req.headers["content-type"] || "";

        if (contentType.includes("multipart/form-data")) {
          const formData = await readFormData(req);
          const file = formData.get("file");
          const slot = String(formData.get("slot") || "") as PonUploadSlot;
          const password = String(formData.get("password") || "").trim();
          const { year, month } = parseYearMonth(
            formData.get("year") ? String(formData.get("year")) : null,
            formData.get("month") ? String(formData.get("month")) : null
          );

          if (!(file instanceof File)) {
            sendJson(res, 400, { error: "Nessun file ricevuto." });
            return true;
          }
          if (!["fpp_bank", "fpv_bank", "ksher", "kpsr"].includes(slot)) {
            sendJson(res, 400, { error: "Slot upload non valido." });
            return true;
          }

          const arrayBuf = await file.arrayBuffer();
          const result = await saveUploadedPonFile({
            year,
            month,
            slot,
            originalName: file.name,
            buffer: Buffer.from(arrayBuf),
            password,
          });
          const status = await scanPonMonthStatus(year, month);
          sendJson(res, 200, {
            ok: true,
            fileName: result.fileName,
            unlockedPdf: result.unlockedPdf,
            status,
          });
          return true;
        }

        const body = await readJsonBody<{
          action:
            | "sync-tickets"
            | "sync-ksher"
            | "unlock-kpsr"
            | "unlock-pdf"
            | "rename-existing"
            | "open-folder";
          year?: number;
          month?: number;
          target?: "village" | "pizza" | "all";
          slot?: PonUploadSlot;
          fileName?: string;
          password?: string;
        }>(req);

        const { year, month } = parseYearMonth(
          body.year ? String(body.year) : null,
          body.month ? String(body.month) : null
        );

        if (body.action === "sync-ksher") {
          const syncResult = syncKsherToPon({ year, month });
          const status = await scanPonMonthStatus(year, month);
          sendJson(res, 200, { ok: true, syncResult, status });
          return true;
        }

        if (body.action === "sync-tickets") {
          const syncResult = syncTicketsToPon({
            year,
            month,
            target: body.target || "all",
          });
          const status = await scanPonMonthStatus(year, month);
          sendJson(res, 200, { ok: true, syncResult, status });
          return true;
        }

        if (body.action === "unlock-kpsr" || body.action === "unlock-pdf") {
          const slot: PonUploadSlot = body.slot || "kpsr";
          const defaultPwd = (
            slot === "kpsr"
              ? getAccountingEnv("KSHOP_PDF_PASSWORD")
              : getAccountingEnv("KBANK_PDF_PASSWORD")
          ).trim();
          const unlockResult = await unlockExistingPonPdf({
            year,
            month,
            slot,
            fileName: body.fileName,
            password: body.password || defaultPwd,
          });
          const status = await scanPonMonthStatus(year, month);
          sendJson(res, 200, { ok: true, unlockResult, status });
          return true;
        }

        if (body.action === "rename-existing") {
          const renameResult = renameExistingPonFiles({ year, month });
          const status = await scanPonMonthStatus(year, month);
          sendJson(res, 200, { ok: true, renameResult, status });
          return true;
        }

        if (body.action === "open-folder") {
          const { ponRoot, ponPeriodFolder } = resolvePonPeriodFolder(year, month);
          if (!fs.existsSync(ponPeriodFolder)) fs.mkdirSync(ponPeriodFolder, { recursive: true });
          const target = fs.existsSync(ponPeriodFolder) ? ponPeriodFolder : ponRoot;
          execFile("explorer.exe", [target]);
          sendJson(res, 200, { ok: true, opened: target });
          return true;
        }

        sendJson(res, 400, { error: "Azione non supportata." });
        return true;
      }
    }

    // 9. Accounting Pizza (Supabase + Google Sheet/Telegram Sync)
    if (route === "accounting-pizza") {
      if (method === "GET") {
        const { year, month } = parseYearMonth(
          url.searchParams.get("year"),
          url.searchParams.get("month")
        );
        const balanceYearRaw = url.searchParams.get("balanceYear");
        const balanceYear = balanceYearRaw ? Number.parseInt(balanceYearRaw, 10) : year;

        const dishPeriod = url.searchParams.get("dishPeriod");
        let dishYear: number | undefined;
        let dishMonth: number | undefined;
        if (dishPeriod && dishPeriod !== "all" && /^\d{4}-\d{2}$/.test(dishPeriod)) {
          dishYear = Number.parseInt(dishPeriod.slice(0, 4), 10);
          dishMonth = Number.parseInt(dishPeriod.slice(5, 7), 10);
        }
        const dishQuery = url.searchParams.get("dishQuery") || undefined;

        if (isGoogleSheetSyncEnabled() && url.searchParams.get("skipSync") !== "1") {
          await pullMonthFromSheet(year, month);
        }

        const payload = await buildAccountingPizzaPayload(
          year,
          month,
          balanceYear,
          dishYear,
          dishMonth,
          dishQuery
        );
        sendJson(res, 200, payload);
        return true;
      }

      if (method === "POST") {
        const contentType = req.headers["content-type"] || "";

        if (contentType.includes("multipart/form-data")) {
          const fd = await readFormData(req);
          const action = String(fd.get("action") || "");
          const { year, month } = parseYearMonth(
            String(fd.get("year") || ""),
            String(fd.get("month") || "")
          );
          const record = await getOrCreateMonthRecord(year, month);

          if (action === "upload_costi_xlsx") {
            const file = fd.get("file");
            if (!(file instanceof File)) {
              sendJson(res, 400, { error: "Nessun file Costi.xlsx caricato." });
              return true;
            }
            const buf = Buffer.from(await file.arrayBuffer());
            const parsed = parseCostsExcelBuffer(buf, year, month);
            const preserved = record.costs.filter((c) => c.source !== "costi_xlsx");
            record.costs = [...preserved, ...parsed.entries].sort((a, b) =>
              a.date.localeCompare(b.date)
            );
            record.isSeededHistorical = false;
            const saved = await saveMonthRecord(record);
            if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);

            const payload = await buildAccountingPizzaPayload(year, month);
            sendJson(res, 200, {
              ...payload,
              importSummary: {
                importedCount: parsed.entries.length,
                totalRowsRead: parsed.totalRowsRead,
                skippedOtherMonth: parsed.skippedOtherMonth,
                skippedInvalid: parsed.skippedInvalid,
                detectedPeriods: parsed.detectedPeriods,
              },
            });
            return true;
          }

          if (action === "upload_loyverse") {
            const itemsFile = fd.get("itemsFile");
            const receiptsFile = fd.get("receiptsFile");

            if (!(itemsFile instanceof File) && !(receiptsFile instanceof File)) {
              sendJson(res, 400, { error: "Carica almeno uno dei due file CSV di Loyverse." });
              return true;
            }

            let itemsResult;
            let itemsName: string | undefined;
            if (itemsFile instanceof File) {
              const text = await itemsFile.text();
              itemsResult = parseLoyverseItemsCsv(text, year, month);
              itemsName = itemsFile.name;
              record.dailyHotSpring = itemsResult.dailyHotSpring;
            }

            let paymentBreakdown;
            let receiptsName: string | undefined;
            if (receiptsFile instanceof File) {
              const text = await receiptsFile.text();
              paymentBreakdown = parseLoyverseReceiptsCsv(text, year, month);
              receiptsName = receiptsFile.name;
            }

            record.loyverseImport = buildLoyverseImportSnapshot(
              itemsResult,
              paymentBreakdown,
              record.loyverseImport,
              itemsName,
              receiptsName
            );
            record.isSeededHistorical = false;
            const saved = await saveMonthRecord(record);
            if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);

            const payload = await buildAccountingPizzaPayload(year, month);
            sendJson(res, 200, {
              ...payload,
              loyverseSummary: {
                matchedRows: itemsResult?.matchedRows ?? 0,
                skippedOtherMonth: itemsResult?.skippedOtherMonth ?? 0,
                hotSpringTotal: record.loyverseImport.hotSpringTotal,
                loyverseLinemanTotal: record.loyverseImport.loyverseLinemanTotal,
                loyverseShopeeTotal: record.loyverseImport.loyverseShopeeTotal,
                dishesCount: record.loyverseImport.dishes.length,
              },
            });
            return true;
          }

          sendJson(res, 400, { error: `Azione multipart non supportata: ${action}` });
          return true;
        }

        const body = await readJsonBody<{
          action: string;
          year?: number;
          month?: number;
          costs?: CostEntry[];
          dailyHotSpring?: Record<string, number>;
          lineman?: AgencyInvoice;
          shopee?: AgencyInvoice;
          salaries?: SalaryEntry[];
          notes?: string;
          staff?: StaffMember[];
          syncActiveToMonth?: boolean;
        }>(req);

        const { year, month } = parseYearMonth(
          body.year ? String(body.year) : null,
          body.month ? String(body.month) : null
        );

        if (body.action === "sync_pull") {
          if (!isGoogleSheetSyncEnabled()) {
            sendJson(res, 400, {
              error: "Google Sheet non configurato (GOOGLE_SHEET_SYNC_URL / SECRET).",
            });
            return true;
          }
          const pullRes = await pullMonthFromSheet(year, month);
          if (!pullRes.ok) {
            sendJson(res, 500, { error: pullRes.error || "Errore lettura Google Sheet." });
            return true;
          }
          const payload = await buildAccountingPizzaPayload(year, month);
          sendJson(res, 200, { ...payload, sheetSyncUpdated: pullRes.updated });
          return true;
        }

        if (body.action === "sync_push_all") {
          if (!isGoogleSheetSyncEnabled()) {
            sendJson(res, 400, {
              error: "Google Sheet non configurato (GOOGLE_SHEET_SYNC_URL / SECRET).",
            });
            return true;
          }
          const pushRes = await pushAllLocalToSheet();
          if (!pushRes.ok) {
            sendJson(res, 500, { error: pushRes.error || "Errore invio storico a Google Sheet." });
            return true;
          }
          const payload = await buildAccountingPizzaPayload(year, month);
          sendJson(res, 200, { ...payload, pushedMonthsCount: pushRes.count });
          return true;
        }

        if (body.action === "save_staff" && Array.isArray(body.staff)) {
          const savedRoster = await saveStaffRoster(body.staff);
          if (isGoogleSheetSyncEnabled()) await pushStaffToSheet(savedRoster);
          if (body.syncActiveToMonth) {
            const record = await getOrCreateMonthRecord(year, month);
            const existingMap = new Map(record.salaries.map((s) => [s.staffId, s]));
            const nextSalaries: SalaryEntry[] = [];
            for (const member of savedRoster) {
              const prev = existingMap.get(member.id);
              if (member.active) {
                nextSalaries.push(
                  prev
                    ? { ...prev, staffName: member.name }
                    : { staffId: member.id, staffName: member.name, amount: 0 }
                );
              } else if (prev && prev.amount > 0) {
                nextSalaries.push({ ...prev, staffName: member.name });
              }
            }
            record.salaries = nextSalaries;
            const saved = await saveMonthRecord(record);
            if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
          }
          sendJson(res, 200, await buildAccountingPizzaPayload(year, month));
          return true;
        }

        const record = await getOrCreateMonthRecord(year, month);

        if (body.action === "save_costs" && Array.isArray(body.costs)) {
          record.costs = body.costs
            .map((c) => ({
              ...c,
              amount: round2(Number(c.amount) || 0),
              description: String(c.description || "").trim(),
            }))
            .sort((a, b) => a.date.localeCompare(b.date));
          record.isSeededHistorical = false;
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
          sendJson(res, 200, await buildAccountingPizzaPayload(year, month));
          return true;
        }

        if (body.action === "save_incomes") {
          if (body.dailyHotSpring) {
            const cleaned: Record<string, number> = {};
            for (let d = 1; d <= 31; d++) {
              cleaned[String(d)] = round2(Number(body.dailyHotSpring[String(d)]) || 0);
            }
            record.dailyHotSpring = cleaned;
          }
          if (body.lineman) {
            const gross = round2(Number(body.lineman.gross) || 0);
            const commission = round2(Number(body.lineman.commission) || 0);
            const net =
              body.lineman.net !== undefined
                ? round2(Number(body.lineman.net) || 0)
                : round2(gross - commission);
            record.lineman = { gross, commission, net };
          }
          if (body.shopee) {
            const gross = round2(Number(body.shopee.gross) || 0);
            const commission = round2(Number(body.shopee.commission) || 0);
            const net =
              body.shopee.net !== undefined
                ? round2(Number(body.shopee.net) || 0)
                : round2(gross - commission);
            record.shopee = { gross, commission, net };
          }
          record.isSeededHistorical = false;
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
          sendJson(res, 200, await buildAccountingPizzaPayload(year, month));
          return true;
        }

        if (body.action === "save_salaries" && Array.isArray(body.salaries)) {
          record.salaries = body.salaries.map((s) => ({
            ...s,
            amount: round2(Number(s.amount) || 0),
          }));
          record.isSeededHistorical = false;
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
          sendJson(res, 200, await buildAccountingPizzaPayload(year, month));
          return true;
        }

        if (body.action === "import_loyverse_from_api") {
          if (!isLoyverseConfigured()) {
            sendJson(res, 400, {
              error: "LOYVERSE_API_TOKEN non configurato in .env.local.",
            });
            return true;
          }

          const apiData = await fetchLoyverseMonthData(year, month);
          record.dailyHotSpring = apiData.accountingItems.dailyHotSpring;
          record.loyverseImport = buildLoyverseImportSnapshot(
            apiData.accountingItems,
            apiData.paymentBreakdown,
            record.loyverseImport,
            "Loyverse API (live)",
            "Loyverse API (live)"
          );
          record.isSeededHistorical = false;
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);

          const payload = await buildAccountingPizzaPayload(year, month);
          sendJson(res, 200, {
            ...payload,
            loyverseSummary: {
              matchedRows: apiData.accountingItems.matchedRows,
              skippedOtherMonth: apiData.accountingItems.skippedOtherMonth,
              hotSpringTotal: record.loyverseImport.hotSpringTotal,
              loyverseLinemanTotal: record.loyverseImport.loyverseLinemanTotal,
              loyverseShopeeTotal: record.loyverseImport.loyverseShopeeTotal,
              dishesCount: record.loyverseImport.dishes.length,
              source: "api",
            },
          });
          return true;
        }

        if (body.action === "import_loyverse_from_drive") {
          const found = findLoyverseCsvsInDrive(year, month);
          if (!found.itemsPath && !found.receiptsPath) {
            sendJson(res, 404, {
              error: `Nessun CSV Loyverse trovato su Drive per ${year}-${String(month).padStart(2, "0")} (cercato in Tickets Flower Power Pizza/${year}-${String(month).padStart(2, "0")} e Accounting Flower Power Pizza).`,
            });
            return true;
          }

          let itemsResult;
          let itemsName: string | undefined;
          if (found.itemsPath) {
            const text = fs.readFileSync(found.itemsPath, "utf8");
            itemsResult = parseLoyverseItemsCsv(text, year, month);
            itemsName = path.basename(found.itemsPath);
            record.dailyHotSpring = itemsResult.dailyHotSpring;
          }

          let paymentBreakdown;
          let receiptsName: string | undefined;
          if (found.receiptsPath) {
            const text = fs.readFileSync(found.receiptsPath, "utf8");
            paymentBreakdown = parseLoyverseReceiptsCsv(text, year, month);
            receiptsName = path.basename(found.receiptsPath);
          }

          record.loyverseImport = buildLoyverseImportSnapshot(
            itemsResult,
            paymentBreakdown,
            record.loyverseImport,
            itemsName,
            receiptsName
          );
          record.isSeededHistorical = false;
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);

          const payload = await buildAccountingPizzaPayload(year, month);
          sendJson(res, 200, {
            ...payload,
            loyverseSummary: {
              matchedRows: itemsResult?.matchedRows ?? 0,
              skippedOtherMonth: itemsResult?.skippedOtherMonth ?? 0,
              hotSpringTotal: record.loyverseImport.hotSpringTotal,
              loyverseLinemanTotal: record.loyverseImport.loyverseLinemanTotal,
              loyverseShopeeTotal: record.loyverseImport.loyverseShopeeTotal,
              dishesCount: record.loyverseImport.dishes.length,
              folderUsed: found.folderUsed,
            },
          });
          return true;
        }

        if (body.action === "save_notes") {
          record.notes = body.notes ?? "";
          const saved = await saveMonthRecord(record);
          if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
          sendJson(res, 200, await buildAccountingPizzaPayload(year, month));
          return true;
        }

        sendJson(res, 400, { error: `Azione non riconosciuta: ${body.action}` });
        return true;
      }
    }

async function buildVillageAccountingPayload(
  seasonInput?: string | null,
  periodInput?: string | null,
  weeModeOverride?: "checkin_month" | "prorata"
) {
  const now = new Date();
  const defaultPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defaultPeriod = `${defaultPrev.getFullYear()}-${String(defaultPrev.getMonth() + 1).padStart(2, "0")}`;
  const defaultSeason = getVillageSeasonForPeriod(defaultPeriod);

  const season = seasonInput && /^\d{4}-\d{2}$/.test(seasonInput)
    ? seasonInput
    : periodInput && /^\d{4}-\d{2}$/.test(periodInput)
    ? getVillageSeasonForPeriod(periodInput)
    : defaultSeason;

  const seasonMonths = getVillageSeasonMonths(season);
  const period =
    periodInput &&
    /^\d{4}-\d{2}$/.test(periodInput) &&
    seasonMonths.some((m) => m.period === periodInput)
      ? periodInput
      : seasonMonths[0].period;

  const prevSeason = getVillagePreviousSeason(season);

  const [
    config,
    bookings,
    dailyRecords,
    costs,
    energyReadings,
    prevSeasonEnergy,
    staff,
    salaries,
    savedInvoices,
    allPartnerInvoices,
    devInvestments,
    rawHistory,
  ] = await Promise.all([
    getVillageSeasonConfig(season),
    listVillageBookings(season),
    listVillageDailyRecords(season),
    listVillageCosts(season),
    listVillageEnergyReadings(season),
    listVillageEnergyReadings(prevSeason).catch(() => [] as VillageEnergyMetersReading[]),
    getVillageStaffRoster(),
    listVillageSalaries(season),
    listVillagePartnerInvoices(season),
    listAllVillagePartnerInvoices().catch(() => [] as VillagePartnerInvoiceRecord[]),
    listVillageDevInvestments(),
    listVillageHistory(),
  ]);

  const history = rawHistory.filter((h) => h.dataset !== "tg_slip_draft");

  const allEnergyByPeriod = new Map<string, VillageEnergyMetersReading>();
  for (const r of prevSeasonEnergy) allEnergyByPeriod.set(r.period, r);
  for (const r of energyReadings) allEnergyByPeriod.set(r.period, r);

  const roomKpis = computeVillageRoomMonthlyKpis(bookings, season);
  const seasonBalance = computeVillageSeasonBalance(
    season,
    bookings,
    dailyRecords,
    costs,
    salaries,
    config
  );

  // Compute monthly energy deltas across the season using previous period as baseline
  const energyByPeriod: Record<string, VillageEnergyMonthlyComputed> = {};
  for (const m of seasonMonths) {
    const curr = allEnergyByPeriod.get(m.period);
    if (!curr) continue;
    const prev = allEnergyByPeriod.get(getVillagePreviousPeriod(m.period)) || null;
    energyByPeriod[m.period] = computeVillageEnergyMonth(curr, prev, config);
  }

  const getOrZeroEnergy = (p: string): VillageEnergyMonthlyComputed => {
    if (energyByPeriod[p]) return energyByPeriod[p];
    const emptyReading: VillageEnergyMetersReading = {
      period: p,
      season,
      readingDate: null,
      meters: {
        generator: 0,
        inverter1: 0,
        inverter2: 0,
        inverter3: 0,
        inverter4: 0,
        public1: 0,
        shopFridge: 0,
        shop: 0,
        ghSolar: 0,
        ghPublic: 0,
        inputInverter: 0,
        energyJv: 0,
        gardenJv: 0,
        pool: 0,
        ice: 0,
        public2: 0,
        yoga: 0,
        sauna: 0,
        houseSpa: 0,
        extra: 0,
      },
      isBaseline: false,
    };
    return computeVillageEnergyMonth(emptyReading, null, config);
  };

  // Extract season opening balances for WEE & SPA from acc_village_history
  const findOpeningBalance = (partner: "WEE" | "SPA"): number => {
    const candidates = history.filter((h) => h.dataset === "partner_opening_balance");
    const exactSeason = candidates.find((h) => {
      const pTag = String((h.payload as Record<string, unknown>)?.partner || h.id || "").toUpperCase();
      return h.season === season && pTag.includes(partner);
    });
    const fallback = candidates.find((h) => {
      const pTag = String((h.payload as Record<string, unknown>)?.partner || h.id || "").toUpperCase();
      return pTag.includes(partner);
    });
    const row = exactSeason || fallback;
    if (!row) return 0;
    const pl = row.payload as Record<string, unknown>;
    const raw =
      pl.openingCashBalance ??
      pl.opening_cash_balance ??
      pl.openingBalance ??
      pl.balance ??
      pl.amount ??
      0;
    return Number.isFinite(Number(raw)) ? Number(raw) : 0;
  };

  let weeOpening = findOpeningBalance("WEE");
  let spaOpening = findOpeningBalance("SPA");

  const findSavedAdj = (partner: "PON" | "WEE", targetPeriod: string) => {
    const row = savedInvoices.find((i) => i.partner === partner && i.period === targetPeriod);
    const snap = (row?.snapshot || {}) as Record<string, unknown>;
    return (snap.adjustments || undefined) as Record<string, unknown> | undefined;
  };

  // Chain perpetual cash balances month by month up to `period`
  let weeInvoice = computeVillageWeeInvoice({
    period,
    season,
    bookings,
    sectionTotals: computeVillageMonthlySectionTotals(period, dailyRecords, costs, salaries, config),
    energy: getOrZeroEnergy(period),
    config,
    openingCashBalance: weeOpening,
    modeOverride: weeModeOverride,
    monthlyCosts: costs,
    monthlySalaries: salaries,
    adjustments: findSavedAdj("WEE", period),
  });
  let spaInvoice = computeVillageSpaInvoice({
    period,
    season,
    sectionTotals: computeVillageMonthlySectionTotals(period, dailyRecords, costs, salaries, config),
    energy: getOrZeroEnergy(period),
    config,
    openingCashBalance: spaOpening,
    monthlyCosts: costs,
    monthlySalaries: salaries,
  });

  for (const m of seasonMonths) {
    const mTotals = computeVillageMonthlySectionTotals(m.period, dailyRecords, costs, salaries, config);
    const mEnergy = getOrZeroEnergy(m.period);

    const finalizedWee = savedInvoices.find(
      (i) => i.partner === "WEE" && i.period === m.period && i.status === "finalized"
    );
    const finalizedSpa = savedInvoices.find(
      (i) => i.partner === "SPA" && i.period === m.period && i.status === "finalized"
    );

    const calcWee = computeVillageWeeInvoice({
      period: m.period,
      season,
      bookings,
      sectionTotals: mTotals,
      energy: mEnergy,
      config,
      openingCashBalance: weeOpening,
      modeOverride: m.period === period ? weeModeOverride : undefined,
      monthlyCosts: costs,
      monthlySalaries: salaries,
      adjustments: findSavedAdj("WEE", m.period),
    });
    const calcSpa = computeVillageSpaInvoice({
      period: m.period,
      season,
      sectionTotals: mTotals,
      energy: mEnergy,
      config,
      openingCashBalance: spaOpening,
      monthlyCosts: costs,
      monthlySalaries: salaries,
    });

    if (m.period === period) {
      weeInvoice = calcWee;
      spaInvoice = calcSpa;
      break;
    }

    weeOpening = finalizedWee ? finalizedWee.closingCashBalance : calcWee.closingCashBalance;
    spaOpening = finalizedSpa ? finalizedSpa.closingCashBalance : calcSpa.closingCashBalance;
  }

  const sectionTotals = computeVillageMonthlySectionTotals(
    period,
    dailyRecords,
    costs,
    salaries,
    config
  );
  const fpRoomTotalKpi = roomKpis.find(
    (k) => k.period === period && k.structure === "FP" && k.roomCode === "TOTAL"
  );
  const ponInvoice = computeVillagePonInvoice({
    period,
    season,
    sectionTotals,
    fpRoomNetGain: fpRoomTotalKpi ? fpRoomTotalKpi.netGain : 0,
    energy: getOrZeroEnergy(period),
    config,
    activeDevInvestments: devInvestments,
    adjustments: findSavedAdj("PON", period),
  });

  const [pyStr, pmStr] = period.split("-");
  const kbankFpvPdf = findKbankFpvPdfForPeriod(
    Number.parseInt(pyStr, 10),
    Number.parseInt(pmStr, 10)
  );

  const seasonSet = new Set<string>([defaultSeason, season, "2025-26", "2026-27"]);
  for (const h of history) {
    if (/^\d{4}-\d{2}$/.test(h.season)) seasonSet.add(h.season);
  }
  const availableSeasons = Array.from(seasonSet).sort().reverse();

  return {
    season,
    period,
    availableSeasons,
    seasonMonths,
    config,
    bookings,
    roomKpis,
    dailyRecords,
    costs,
    energyReadings,
    prevSeasonBaseline: prevSeasonEnergy.length > 0 ? prevSeasonEnergy[prevSeasonEnergy.length - 1] : null,
    energyByPeriod,
    staff,
    salaries,
    sectionTotals,
    seasonBalance,
    ponInvoice,
    weeInvoice,
    spaInvoice,
    savedInvoices,
    allPartnerInvoices,
    devInvestments,
    history,
    kbankFpvPdf: {
      found: kbankFpvPdf.found,
      fileName: kbankFpvPdf.fileName,
      folderPath: kbankFpvPdf.folderPath,
    },
  };
}

    // 6. Local Dev parity for /fp-accounting Pizza Mobile API (/api/acc/mobile-pizza)
    if (route === "mobile-pizza" || route === "acc-mobile-pizza") {
      const targetPeriodRaw =
        method === "GET"
          ? url.searchParams.get("period")
          : null;
      const body =
        method === "POST"
          ? await readJsonBody<{
              action?: string;
              period?: string;
              cost?: {
                id?: string;
                date?: string;
                description?: string;
                amount?: number;
                method?: string;
                note?: string;
              };
              id?: string;
              income?: {
                date?: string;
                cash?: number;
                scan?: number;
                card?: number;
                lineman?: number;
                shopee?: number;
                note?: string;
              };
              salaries?: Array<{ staffId: string; staffName: string; amount: number; note?: string; payments?: Array<{ id: string; date: string; amount: number; note?: string }> }>;
              payment?: { staffId?: string; staffName?: string; date?: string; amount?: number; note?: string };
              staffId?: string;
              paymentId?: string;
              staffMember?: { name?: string; role?: string; joinedDate?: string };
            }>(req)
          : {};

      if (method === "POST" && body.action === "notify-village") {
        sendJson(res, 200, { ok: true, telegramSent: false, localMode: true });
        return true;
      }

      const periodStr = String(targetPeriodRaw || body.period || "").trim();
      const now = new Date();
      const pm = periodStr.match(/^(\d{4})-(\d{2})$/);
      const year = pm ? Number.parseInt(pm[1], 10) : now.getFullYear();
      const month = pm ? Number.parseInt(pm[2], 10) : now.getMonth() + 1;
      const period = `${year}-${String(month).padStart(2, "0")}`;

      if (isGoogleSheetSyncEnabled()) {
        try {
          await pullMonthFromSheet(year, month);
        } catch {
          // Use Supabase cache if offline
        }
      }

      const record = await getOrCreateMonthRecord(year, month);
      const staff = await getStaffRoster();

      const buildResp = (rec: typeof record, sheetSynced: boolean) => {
        const bd = rec.dailyBreakdown || {};
        let cash = 0;
        let scan = 0;
        let card = 0;
        let lineman = 0;
        let shopee = 0;
        let registerTotal = 0;
        let daysCount = 0;
        for (let d = 1; d <= 31; d++) {
          const key = String(d);
          const det = bd[key];
          const hs = Number(rec.dailyHotSpring?.[key]) || 0;
          if (det) {
            cash += Number(det.cash) || 0;
            scan += Number(det.scan) || 0;
            card += Number(det.card) || 0;
            lineman += Number(det.lineman) || 0;
            shopee += Number(det.shopee) || 0;
            registerTotal += Number(det.registerTotal) || (Number(det.cash) || 0) + (Number(det.scan) || 0) + (Number(det.card) || 0);
            if ((Number(det.registerTotal) || 0) > 0 || (Number(det.lineman) || 0) > 0 || (Number(det.shopee) || 0) > 0) daysCount += 1;
          } else if (hs > 0) {
            registerTotal += hs;
            daysCount += 1;
          }
        }
        return {
          ok: true,
          period,
          year,
          month,
          costs: rec.costs || [],
          dailyHotSpring: rec.dailyHotSpring || {},
          dailyBreakdown: bd,
          lineman: rec.lineman,
          shopee: rec.shopee,
          salaries: rec.salaries || [],
          notes: rec.notes || "",
          dailySummary: {
            daysCount,
            cash: round2(cash),
            scan: round2(scan),
            card: round2(card),
            registerTotal: round2(registerTotal),
            lineman: round2(lineman),
            shopee: round2(shopee),
          },
          staff,
          sheetSynced,
        };
      };

      if (method === "GET") {
        sendJson(res, 200, buildResp(record, isGoogleSheetSyncEnabled()));
        return true;
      }

      if (method === "POST") {
        if (body.action === "upsert-cost" && body.cost) {
          const c = body.cost;
          const id = c.id || `pwa-${c.date}-${Date.now().toString(36)}`;
          const entry = {
            id,
            date: String(c.date || "").slice(0, 10),
            description: String(c.description || "").trim(),
            amount: round2(Number(c.amount) || 0),
            method: (c.method || "CASH") as CostEntry["method"],
            source: "mobile_pwa" as const,
            note: String(c.note || "").trim(),
          };
          const exists = (record.costs || []).some((x) => x.id === id);
          record.costs = exists
            ? (record.costs || []).map((x) => (x.id === id ? entry : x))
            : [...(record.costs || []), entry];
          record.costs.sort((a, b) => a.date.localeCompare(b.date));
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "delete-cost" && body.id) {
          record.costs = (record.costs || []).filter((x) => x.id !== body.id);
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "save-daily-income" && body.income) {
          const inc = body.income;
          const date = String(inc.date || "").slice(0, 10);
          const dayNum = String(Number.parseInt(date.slice(8, 10), 10));
          const cash = round2(Number(inc.cash) || 0);
          const scan = round2(Number(inc.scan) || 0);
          const card = round2(Number(inc.card) || 0);
          const lineman = round2(Number(inc.lineman) || 0);
          const shopee = round2(Number(inc.shopee) || 0);
          const registerTotal = round2(cash + scan + card);
          record.dailyBreakdown = {
            ...(record.dailyBreakdown || {}),
            [dayNum]: {
              registerTotal,
              cash,
              scan,
              card,
              lineman,
              shopee,
              note: String(inc.note || "").trim(),
              updatedAt: new Date().toISOString(),
            },
          };
          record.dailyHotSpring = { ...(record.dailyHotSpring || {}), [dayNum]: registerTotal };
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "save-salaries" && Array.isArray(body.salaries)) {
          record.salaries = body.salaries;
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "add-salary-payment" && body.payment) {
          const p = body.payment;
          const sid = String(p.staffId || "").trim();
          const sname = String(p.staffName || "").trim();
          const date = String(p.date || "").slice(0, 10) || `${period}-01`;
          const amount = round2(Number(p.amount) || 0);
          const note = String(p.note || "").trim();
          const payId = `sp-${Date.now().toString(36)}`;
          const list = [...(record.salaries || [])] as Array<SalaryEntry & { payments?: Array<{ id: string; date: string; amount: number; note?: string }> }>;
          const idx = list.findIndex((x) => x.staffId === sid);
          if (idx >= 0) {
            const prev = Array.isArray(list[idx].payments) ? [...list[idx].payments!] : [];
            const nextPay = [...prev, { id: payId, date, amount, note }];
            list[idx] = {
              ...list[idx],
              amount: prev.length > 0 ? round2(nextPay.reduce((s, x) => s + (Number(x.amount) || 0), 0)) : round2((Number(list[idx].amount) || 0) + amount),
              payments: nextPay,
            };
          } else {
            list.push({ staffId: sid, staffName: sname, amount, note: "", payments: [{ id: payId, date, amount, note }] });
          }
          record.salaries = list;
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "delete-salary-payment" && body.staffId && body.paymentId) {
          const list = [...(record.salaries || [])] as Array<SalaryEntry & { payments?: Array<{ id: string; date: string; amount: number; note?: string }> }>;
          const idx = list.findIndex((x) => x.staffId === body.staffId);
          if (idx >= 0) {
            const nextPay = (list[idx].payments || []).filter((x) => x.id !== body.paymentId);
            list[idx] = {
              ...list[idx],
              amount: round2(nextPay.reduce((s, x) => s + (Number(x.amount) || 0), 0)),
              payments: nextPay,
            };
          }
          record.salaries = list;
          const saved = await saveMonthRecord(record);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushMonthToSheet(saved)).ok : false;
          sendJson(res, 200, buildResp(saved, pushed));
          return true;
        }
        if (body.action === "add-staff" && body.staffMember) {
          const st = body.staffMember;
          const name = String(st.name || "").trim().toUpperCase();
          const role = String(st.role || "").trim();
          const joinedDate = String(st.joinedDate || "").slice(0, 10) || `${period}-01`;
          if (!name) {
            sendJson(res, 400, { ok: false, error: "Staff name is required." });
            return true;
          }
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
          const nextStaff: StaffMember[] = [
            ...staff,
            {
              id: `stf-${slug || "member"}-${Date.now().toString(36)}`,
              name,
              role,
              active: true,
              joinedDate,
              joinedPeriod: joinedDate.slice(0, 7),
              exitedDate: "",
              exitedPeriod: "",
            },
          ];
          await saveStaffRoster(nextStaff);
          const pushed = isGoogleSheetSyncEnabled() ? (await pushStaffToSheet(nextStaff)).ok : false;
          const resp = buildResp(record, pushed);
          sendJson(res, 200, { ...resp, staff: nextStaff });
          return true;
        }
      }
      sendJson(res, 400, { ok: false, error: "Invalid mobile-pizza request." });
      return true;
    }

    // 7. Accounting Flower Power Village (Supabase acc_village_* + Octorate + KBank FPV + Partner PDFs)
    if (route === "village-accounting/upload-bookings" && method === "POST") {
      const formData = await readFormData(req);
      const file = formData.get("file");
      const seasonRaw = String(formData.get("season") || "2025-26");
      const periodRaw = String(formData.get("period") || "");
      if (!(file instanceof File)) {
        sendJson(res, 400, { error: "Seleziona un file Excel (.xlsx/.xls) o CSV Octorate." });
        return true;
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const config = await getVillageSeasonConfig(seasonRaw);
      const summary = await parseAndImportOctorateBuffer(buffer, file.name, seasonRaw, config);
      const payload = await buildVillageAccountingPayload(seasonRaw, periodRaw || undefined);
      sendJson(res, 200, { ...payload, syncSummary: summary });
      return true;
    }

    if (route === "village-accounting") {
      if (method === "GET") {
        const seasonRaw = url.searchParams.get("season");
        const periodRaw = url.searchParams.get("period");
        const weeModeRaw = url.searchParams.get("weeMode");
        const weeMode =
          weeModeRaw === "prorata" || weeModeRaw === "checkin_month" ? weeModeRaw : undefined;
        const payload = await buildVillageAccountingPayload(seasonRaw, periodRaw, weeMode);
        sendJson(res, 200, payload);
        return true;
      }

      if (method === "POST") {
        const body = await readJsonBody<{
          action: string;
          season?: string;
          period?: string;
          weeMode?: "checkin_month" | "prorata";
          config?: VillageSeasonConfig;
          booking?: Partial<VillageBookingRecord>;
          id?: string;
          daily?: VillageDailyRecord;
          cost?: VillageCostRecord;
          costs?: VillageCostRecord[];
          energy?: VillageEnergyMetersReading;
          staff?: VillageStaffMember[];
          salaries?: VillageSalaryEntry[];
          investment?: VillageDevInvestmentRecord;
          partner?: VillagePartnerCode;
          adjustments?: Record<string, unknown>;
        }>(req);

        const season = body.season && /^\d{4}-\d{2}$/.test(body.season) ? body.season : "2025-26";
        const period = body.period && /^\d{4}-\d{2}$/.test(body.period) ? body.period : undefined;

        if (body.action === "save-config" && body.config) {
          await saveVillageSeasonConfig({ ...body.config, season });
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "upsert-booking" && body.booking) {
          const b = body.booking;
          const checkIn = String(b.checkIn || "").slice(0, 10);
          const checkOut = String(b.checkOut || "").slice(0, 10);
          if (!checkIn || !checkOut) {
            sendJson(res, 400, { error: "Date check-in e check-out obbligatorie." });
            return true;
          }
          const bookingSeason = getVillageSeasonForDate(checkIn);
          const config = await getVillageSeasonConfig(bookingSeason);
          const structure = (b.structure || "FP") as VillageBookingRecord["structure"];
          const channel = (b.channel || "private") as VillageBookingRecord["channel"];
          const financials = computeVillageBookingFinancials(
            {
              structure,
              channel,
              checkIn,
              checkOut,
              octorateAmount: Number(b.octorateAmount) || 0,
              breakfastPax: Number(b.breakfastPax) || 0,
              hasAc: Boolean(b.hasAc),
              notes: b.notes || "",
            },
            config
          );
          const full: VillageBookingRecord = {
            id: b.id || `man-${checkIn}-${Date.now().toString(36)}`,
            season: bookingSeason,
            structure,
            roomCode: String(b.roomCode || "RED"),
            checkIn,
            checkOut,
            nights: financials.nights,
            channel,
            ratePlan: String(b.ratePlan || ""),
            breakfastPax: Math.max(0, Number(b.breakfastPax) || 0),
            hasAc: Boolean(b.hasAc),
            extraBed: Math.max(0, Number(b.extraBed) || 0),
            pax: Math.max(1, Number(b.pax) || 2),
            octorateAmount: Number(b.octorateAmount) || 0,
            grossAmount:
              b.manualOverride && b.grossAmount !== undefined ? Number(b.grossAmount) : financials.grossAmount,
            netGain:
              b.manualOverride && b.netGain !== undefined ? Number(b.netGain) : financials.netGain,
            commissionPct: financials.commissionPct,
            bookingCode: String(b.bookingCode || ""),
            guestName: String(b.guestName || ""),
            country: String(b.country || ""),
            notes: String(b.notes || ""),
            excludeFromWee: Boolean(b.excludeFromWee ?? financials.excludeFromWee),
            source: b.source || "manual_desktop",
            manualOverride: b.manualOverride !== undefined ? Boolean(b.manualOverride) : true,
          };
          await upsertVillageBookings([full]);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "delete-booking" && body.id) {
          await deleteVillageBooking(body.id);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "sync-octorate") {
          const syncSummary = await syncOctorateBookingsForSeason(season);
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          sendJson(res, 200, { ...payload, syncSummary });
          return true;
        }

        if (body.action === "upsert-daily" && body.daily) {
          const d = body.daily;
          const entryDate = String(d.entryDate || "").slice(0, 10);
          await upsertVillageDailyRecord({
            ...d,
            entryDate,
            period: entryDate.slice(0, 7),
            season: getVillageSeasonForDate(entryDate),
            source: d.source || "desktop",
          });
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "upsert-cost" && body.cost) {
          const c = body.cost;
          const entryDate = String(c.entryDate || "").slice(0, 10);
          await upsertVillageCost({
            ...c,
            id: c.id || `desk-${entryDate}-${c.code}-${Date.now().toString(36)}`,
            entryDate,
            period: entryDate.slice(0, 7),
            season: getVillageSeasonForDate(entryDate),
            source: c.source || "desktop",
          });
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "upsert-costs-batch" && Array.isArray(body.costs)) {
          for (const c of body.costs) {
            const entryDate = String(c.entryDate || "").slice(0, 10);
            await upsertVillageCost({
              ...c,
              id: c.id || `kbank-${entryDate}-${c.code}-${Date.now().toString(36)}`,
              entryDate,
              period: entryDate.slice(0, 7),
              season: getVillageSeasonForDate(entryDate),
              source: c.source || "kbank_fpv",
            });
          }
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "delete-cost" && body.id) {
          await deleteVillageCost(body.id);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "upsert-energy" && body.energy) {
          const e = body.energy;
          await upsertVillageEnergyReading({
            ...e,
            season: getVillageSeasonForPeriod(e.period),
            source: e.source || "desktop",
          });
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "save-staff" && Array.isArray(body.staff)) {
          await saveVillageStaffRoster(body.staff);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "save-salaries" && Array.isArray(body.salaries)) {
          await upsertVillageSalaries(body.salaries);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "upsert-dev-investment" && body.investment) {
          await upsertVillageDevInvestment(body.investment);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "save-partner-adjustments" && body.partner && (body.partner === "PON" || body.partner === "WEE")) {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const targetPeriod = payload.period;
          const existing = payload.savedInvoices.find(
            (i) => i.partner === body.partner && i.period === targetPeriod
          );
          const prevSnap = (existing?.snapshot || {}) as Record<string, unknown>;
          const invCalc = body.partner === "PON" ? payload.ponInvoice : payload.weeInvoice;
          await upsertVillagePartnerInvoice({
            partner: body.partner,
            period: targetPeriod,
            season: payload.season,
            invoiceNumber: existing?.invoiceNumber || invCalc.invoiceNumber,
            status: existing?.status || "draft",
            openingCashBalance:
              existing?.openingCashBalance ??
              (body.partner === "WEE" ? payload.weeInvoice.openingCashBalance : 0),
            monthlyNetGain:
              existing?.monthlyNetGain ??
              (body.partner === "PON"
                ? payload.ponInvoice.netVillageIncome
                : payload.weeInvoice.totalNetGain),
            monthlyTransfersNet:
              existing?.monthlyTransfersNet ??
              (body.partner === "WEE" ? payload.weeInvoice.transfersNet : 0),
            closingCashBalance:
              existing?.closingCashBalance ??
              (body.partner === "PON"
                ? payload.ponInvoice.commissionAmount
                : payload.weeInvoice.closingCashBalance),
            snapshot: {
              ...prevSnap,
              adjustments: body.adjustments || {},
            },
            pdfExportedAt: existing?.pdfExportedAt ?? null,
            finalizedAt: existing?.finalizedAt ?? null,
          });
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "preview-saved-invoice-html" && body.partner && body.period) {
          const allInvoices = await listAllVillagePartnerInvoices();
          const saved = allInvoices.find(
            (i) => i.partner === body.partner && i.period === body.period
          );
          if (!saved) {
            sendJson(res, 404, { error: `Fattura archiviata non trovata per ${body.partner} ${body.period}.` });
            return true;
          }
          const cfg = await getVillageSeasonConfig(saved.season);
          const html = buildSavedInvoicePreviewHtml({
            partner: saved.partner,
            period: saved.period,
            season: saved.season,
            invoiceNumber: saved.invoiceNumber,
            openingCashBalance: saved.openingCashBalance,
            monthlyNetGain: saved.monthlyNetGain,
            monthlyTransfersNet: saved.monthlyTransfersNet,
            closingCashBalance: saved.closingCashBalance,
            snapshot: saved.snapshot,
            config: cfg,
          });
          sendJson(res, 200, { ok: true, html });
          return true;
        }

        if (body.action === "finalize-partner-invoice" && body.partner) {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const nowIso = new Date().toISOString();
          let record: VillagePartnerInvoiceRecord;
          if (body.partner === "PON") {
            const inv = payload.ponInvoice;
            record = {
              partner: "PON",
              period: payload.period,
              season: payload.season,
              invoiceNumber: inv.invoiceNumber,
              status: "finalized",
              openingCashBalance: 0,
              monthlyNetGain: inv.netVillageIncome,
              monthlyTransfersNet: 0,
              closingCashBalance: inv.commissionAmount,
              snapshot: inv as unknown as Record<string, unknown>,
              finalizedAt: nowIso,
            };
          } else if (body.partner === "WEE") {
            const inv = payload.weeInvoice;
            record = {
              partner: "WEE",
              period: payload.period,
              season: payload.season,
              invoiceNumber: inv.invoiceNumber,
              status: "finalized",
              openingCashBalance: inv.openingCashBalance,
              monthlyNetGain: inv.totalNetGain,
              monthlyTransfersNet: inv.transfersNet,
              closingCashBalance: inv.closingCashBalance,
              snapshot: inv as unknown as Record<string, unknown>,
              finalizedAt: nowIso,
            };
          } else {
            const inv = payload.spaInvoice;
            record = {
              partner: "SPA",
              period: payload.period,
              season: payload.season,
              invoiceNumber: inv.invoiceNumber,
              status: "finalized",
              openingCashBalance: inv.openingCashBalance,
              monthlyNetGain: inv.totalNetGain,
              monthlyTransfersNet: inv.transfersNet,
              closingCashBalance: inv.closingCashBalance,
              snapshot: inv as unknown as Record<string, unknown>,
              finalizedAt: nowIso,
            };
          }
          await upsertVillagePartnerInvoice(record);
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "unfinalize-partner-invoice" && body.partner) {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const existing = payload.savedInvoices.find(
            (i) => i.partner === body.partner && i.period === payload.period
          );
          if (existing) {
            await upsertVillagePartnerInvoice({
              ...existing,
              status: "draft",
              finalizedAt: null,
            });
          }
          sendJson(res, 200, await buildVillageAccountingPayload(season, period, body.weeMode));
          return true;
        }

        if (body.action === "export-partner-pdf" && body.partner) {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const pdf = await exportPartnerInvoicePdf({
            partner: body.partner,
            season: payload.season,
            period: payload.period,
            ponInvoice: payload.ponInvoice,
            weeInvoice: payload.weeInvoice,
            spaInvoice: payload.spaInvoice,
            config: payload.config,
            activeDevInvestments: payload.devInvestments,
          });
          const existing = payload.savedInvoices.find(
            (i) => i.partner === body.partner && i.period === payload.period
          );
          if (existing) {
            await upsertVillagePartnerInvoice({
              ...existing,
              pdfExportedAt: new Date().toISOString(),
            });
          }
          sendJson(res, 200, { ok: true, ...pdf });
          return true;
        }

        if (body.action === "export-all-partner-pdfs") {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const batch = await exportAllPartnerInvoicesPdf({
            season: payload.season,
            period: payload.period,
            ponInvoice: payload.ponInvoice,
            weeInvoice: payload.weeInvoice,
            spaInvoice: payload.spaInvoice,
            config: payload.config,
            activeDevInvestments: payload.devInvestments,
          });
          const exportedAt = new Date().toISOString();
          for (const partnerCode of ["PON", "WEE", "SPA"] as VillagePartnerCode[]) {
            const existing = payload.savedInvoices.find(
              (i) => i.partner === partnerCode && i.period === payload.period
            );
            if (existing) {
              await upsertVillagePartnerInvoice({
                ...existing,
                pdfExportedAt: exportedAt,
              });
            }
          }
          sendJson(res, 200, { ok: true, ...batch });
          return true;
        }

        if (body.action === "preview-partner-pdf-html" && body.partner) {
          const payload = await buildVillageAccountingPayload(season, period, body.weeMode);
          const html = buildPartnerPreviewHtml({
            partner: body.partner,
            ponInvoice: payload.ponInvoice,
            weeInvoice: payload.weeInvoice,
            spaInvoice: payload.spaInvoice,
            config: payload.config,
            activeDevInvestments: payload.devInvestments,
          });
          sendJson(res, 200, { ok: true, html });
          return true;
        }

        if (body.action === "open-invoices-folder") {
          const baseFolder = resolveVillageInvoicesBaseFolder();
          const target = period ? path.join(baseFolder, season, period) : baseFolder;
          const openTarget = fs.existsSync(target) ? target : baseFolder;
          if (!fs.existsSync(openTarget)) fs.mkdirSync(openTarget, { recursive: true });
          execFile("explorer.exe", [openTarget]);
          sendJson(res, 200, { ok: true, opened: openTarget });
          return true;
        }

        if (body.action === "scan-kbank-fpv") {
          const targetPeriod = period || getVillageSeasonMonths(season)[0].period;
          const [yStr, mStr] = targetPeriod.split("-");
          const config = await getVillageSeasonConfig(season);
          const existingCosts = await listVillageCosts(season, targetPeriod);
          const scan = await scanKbankFpvTransactions(
            Number.parseInt(yStr, 10),
            Number.parseInt(mStr, 10),
            config.kbankSuppliers,
            existingCosts
          );
          sendJson(res, 200, scan);
          return true;
        }

        sendJson(res, 400, { error: `Azione village-accounting non riconosciuta: ${body.action}` });
        return true;
      }
    }

    sendJson(res, 404, { error: `Endpoint contabilità locale non trovato: /api/acc/${route}` });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { error: message, details: String(err) });
    return true;
  }
}

export function viteAccountingPlugin(): Plugin {
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url || !req.url.startsWith("/api/acc")) {
      next();
      return;
    }
    void handleAccountingRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, { error: String(err) });
      }
    });
  };

  return {
    name: "fp-local-accounting",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
