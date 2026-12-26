import { getAccountingEnv } from "../envLoader";
import {
  AccountingMonthRecord,
  CostEntry,
  CostPaymentMethod,
  DailyIncomeDetail,
  LINEMAN_DEFAULT_COMMISSION_RATE,
  SHOPEE_DEFAULT_COMMISSION_RATE,
  SalaryEntry,
  StaffMember,
  formatPeriod,
  resolveAgencyInvoice,
  round2,
} from "../../../src/admin/accounting/lib/accounting-pizza/types";
import {
  getOrCreateMonthRecord,
  getStaffRoster,
  listAllMonthRecords,
  saveMonthRecord,
  saveStaffRoster,
} from "./supabaseStore";

interface SheetConfig {
  url: string;
  secret: string;
}

function getSheetConfig(): SheetConfig | null {
  const url = getAccountingEnv("GOOGLE_SHEET_SYNC_URL").trim();
  const secret = getAccountingEnv("GOOGLE_SHEET_SYNC_SECRET").trim();
  if (!url || !secret) return null;
  return { url, secret };
}

export function isGoogleSheetSyncEnabled(): boolean {
  return getSheetConfig() !== null;
}

interface RemoteMonthShape {
  period: string;
  costs: CostEntry[];
  dailyHotSpring: Record<string, number>;
  dailyBreakdown?: Record<string, DailyIncomeDetail>;
  lineman: { gross: number; commission: number; net: number };
  shopee: { gross: number; commission: number; net: number };
  salaries: SalaryEntry[];
  historical?: {
    isSeededHistorical?: boolean;
    historicalWalkingStreetTotal?: number;
    historicalSalaryTotal?: number;
    historicalCostsCash?: number;
    notes?: string;
  } | null;
}

function mergeRemoteMonthIntoLocal(remote: RemoteMonthShape, local: AccountingMonthRecord): AccountingMonthRecord {
  const dailyHotSpring: Record<string, number> = {};
  for (let d = 1; d <= 31; d++) {
    const k = String(d);
    dailyHotSpring[k] = round2(Number(remote.dailyHotSpring?.[k]) || 0);
  }

  // Merge salaries: keep active staff rows at 0 if not yet in remote
  const remoteSalMap = new Map((remote.salaries || []).map((s) => [s.staffId, s]));
  const mergedSalaries: SalaryEntry[] = [...(remote.salaries || [])];
  for (const localSal of local.salaries || []) {
    if (!remoteSalMap.has(localSal.staffId)) {
      mergedSalaries.push(localSal);
    }
  }

  const histCostsCash = remote.historical?.historicalCostsCash;
  const historicalCostsByMethod: Partial<Record<CostPaymentMethod, number>> | undefined =
    histCostsCash !== undefined && histCostsCash > 0 ? { CASH: round2(histCostsCash) } : local.historicalCostsByMethod;

  return {
    ...local,
    isSeededHistorical: remote.historical?.isSeededHistorical ?? local.isSeededHistorical,
    costs: Array.isArray(remote.costs)
      ? remote.costs.sort((a, b) => a.date.localeCompare(b.date))
      : local.costs,
    dailyHotSpring,
    dailyBreakdown: remote.dailyBreakdown || local.dailyBreakdown,
    historicalWalkingStreetTotal:
      remote.historical?.historicalWalkingStreetTotal ?? local.historicalWalkingStreetTotal,
    lineman: resolveAgencyInvoice(
      remote.lineman || local.lineman,
      LINEMAN_DEFAULT_COMMISSION_RATE,
      remote.historical?.isSeededHistorical ?? local.isSeededHistorical
    ),
    shopee: resolveAgencyInvoice(
      remote.shopee || local.shopee,
      SHOPEE_DEFAULT_COMMISSION_RATE,
      remote.historical?.isSeededHistorical ?? local.isSeededHistorical
    ),
    salaries: mergedSalaries,
    historicalSalaryTotal:
      remote.historical?.historicalSalaryTotal !== undefined
        ? remote.historical.historicalSalaryTotal
        : local.historicalSalaryTotal,
    historicalCostsByMethod,
    notes: remote.historical?.notes !== undefined ? remote.historical.notes : local.notes,
  };
}

function hasRemoteMonthContent(remote: RemoteMonthShape): boolean {
  const hasCosts = (remote.costs || []).length > 0;
  const hasDaily = Object.values(remote.dailyHotSpring || {}).some((v) => Number(v) !== 0);
  const hasAgencies = (remote.lineman?.net || 0) !== 0 || (remote.shopee?.net || 0) !== 0;
  const hasSalaries = (remote.salaries || []).some((s) => Number(s.amount) !== 0);
  const hasHist = Boolean(
    remote.historical &&
      (remote.historical.historicalWalkingStreetTotal ||
        remote.historical.historicalSalaryTotal ||
        remote.historical.historicalCostsCash)
  );
  return hasCosts || hasDaily || hasAgencies || hasSalaries || hasHist;
}

export async function pullMonthFromSheet(
  year: number,
  month: number
): Promise<{ ok: boolean; updated: boolean; error?: string }> {
  const cfg = getSheetConfig();
  if (!cfg) return { ok: false, updated: false, error: "Google Sheet non configurato." };

  const period = formatPeriod(year, month);
  try {
    const qs = new URLSearchParams({
      action: "pull_month",
      period,
      secret: cfg.secret,
    });
    const res = await fetch(`${cfg.url}?${qs.toString()}`, {
      method: "GET",
      cache: "no-store",
    });
    const json = (await res.json()) as {
      ok: boolean;
      month?: RemoteMonthShape;
      staff?: StaffMember[];
      error?: string;
    };
    if (!json.ok) return { ok: false, updated: false, error: json.error || "Errore lettura Google Sheet." };

    if (Array.isArray(json.staff) && json.staff.length > 0) {
      await saveStaffRoster(json.staff);
    }

    if (json.month && hasRemoteMonthContent(json.month)) {
      const local = await getOrCreateMonthRecord(year, month);
      const merged = mergeRemoteMonthIntoLocal(json.month, local);
      await saveMonthRecord(merged);
      return { ok: true, updated: true };
    }

    return { ok: true, updated: false };
  } catch (err) {
    return { ok: false, updated: false, error: String(err) };
  }
}

export async function pushMonthToSheet(
  record: AccountingMonthRecord
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSheetConfig();
  if (!cfg) return { ok: false, error: "Google Sheet non configurato." };

  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "push_month",
        secret: cfg.secret,
        record,
      }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    return json.ok ? { ok: true } : { ok: false, error: json.error || "Errore push_month." };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pushStaffToSheet(
  staff: StaffMember[]
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSheetConfig();
  if (!cfg) return { ok: false, error: "Google Sheet non configurato." };

  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "push_staff",
        secret: cfg.secret,
        staff,
      }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    return json.ok ? { ok: true } : { ok: false, error: json.error || "Errore push_staff." };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pushAllLocalToSheet(): Promise<{
  ok: boolean;
  count?: number;
  error?: string;
}> {
  const cfg = getSheetConfig();
  if (!cfg) return { ok: false, error: "Google Sheet non configurato." };

  try {
    const months = await listAllMonthRecords();
    const staff = await getStaffRoster();
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "push_all",
        secret: cfg.secret,
        months,
        staff,
      }),
    });
    const json = (await res.json()) as { ok: boolean; count?: number; error?: string };
    return json.ok
      ? { ok: true, count: json.count ?? months.length }
      : { ok: false, error: json.error || "Errore push_all." };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
