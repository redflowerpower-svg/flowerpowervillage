import type {
  DevInvestmentRecord,
  EnergyMetersReading,
  EnergyMonthlyComputed,
  HistoricalRecord,
  MonthlySectionTotals,
  PartnerInvoiceRecord,
  PonInvoiceCalc,
  RoomMonthlyKpi,
  SeasonBalanceReport,
  SpaInvoiceCalc,
  VillageBookingRecord,
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStaffMember,
  WeeInvoiceCalc,
} from "../../lib/accounting-village/types";
import type { SeasonMonthInfo } from "../../lib/accounting-village/constants";

export interface VillageAccountingPayload {
  season: string;
  period: string;
  availableSeasons: string[];
  seasonMonths: SeasonMonthInfo[];
  config: VillageSeasonConfig;
  bookings: VillageBookingRecord[];
  roomKpis: RoomMonthlyKpi[];
  dailyRecords: VillageDailyRecord[];
  costs: VillageCostRecord[];
  energyReadings: EnergyMetersReading[];
  prevSeasonBaseline: EnergyMetersReading | null;
  energyByPeriod: Record<string, EnergyMonthlyComputed>;
  staff: VillageStaffMember[];
  salaries: VillageSalaryEntry[];
  sectionTotals: MonthlySectionTotals;
  seasonBalance: SeasonBalanceReport;
  ponInvoice: PonInvoiceCalc;
  weeInvoice: WeeInvoiceCalc;
  spaInvoice: SpaInvoiceCalc;
  savedInvoices: PartnerInvoiceRecord[];
  allPartnerInvoices: PartnerInvoiceRecord[];
  devInvestments: DevInvestmentRecord[];
  history: HistoricalRecord[];
  kbankFpvPdf: {
    found: boolean;
    fileName: string | null;
    folderPath: string;
  };
  syncSummary?: {
    season: string;
    totalFetched: number;
    syncedCount: number;
    skippedManual: number;
    skippedMirrors: number;
    skippedInvalid: number;
    warnings: string[];
  };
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

export function fmtThb(n: number): string {
  return (
    Number(n || 0).toLocaleString("it-IT", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " ฿"
  );
}

export function fmtEur(n: number): string {
  return (
    Number(n || 0).toLocaleString("it-IT", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " €"
  );
}

export function fmtKwh(n: number): string {
  return (
    Number(n || 0).toLocaleString("it-IT", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }) + " kWh"
  );
}

export const MONTHS_IT_FULL: Record<number, string> = {
  1: "Gennaio",
  2: "Febbraio",
  3: "Marzo",
  4: "Aprile",
  5: "Maggio",
  6: "Giugno",
  7: "Luglio",
  8: "Agosto",
  9: "Settembre",
  10: "Ottobre",
  11: "Novembre",
  12: "Dicembre",
};
