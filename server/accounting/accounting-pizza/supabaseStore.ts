import {
  AccountingMonthRecord,
  COST_PAYMENT_METHODS,
  CostPaymentMethod,
  DishMonthlyStat,
  MonthlyBalanceSummary,
  StaffMember,
  computeMonthlyBalance,
  formatPeriod,
  round2,
} from "../../../src/admin/accounting/lib/accounting-pizza/types";
import { getSupabaseAdmin } from "../supabaseAdmin";

function rowToStaff(row: Record<string, unknown>): StaffMember {
  return {
    id: String(row.id),
    name: String(row.name),
    role: row.role ? String(row.role) : "",
    active: Boolean(row.active),
    joinedPeriod: row.joined_period ? String(row.joined_period) : "",
    exitedPeriod: row.exited_period ? String(row.exited_period) : "",
    joinedDate: row.joined_date ? String(row.joined_date) : "",
    exitedDate: row.exited_date ? String(row.exited_date) : "",
  };
}

function rowToMonth(row: Record<string, unknown>): AccountingMonthRecord {
  return {
    period: String(row.period),
    year: Number(row.year),
    month: Number(row.month),
    updatedAt: String(row.updated_at || new Date().toISOString()),
    isSeededHistorical: Boolean(row.is_seeded_historical),
    costs: Array.isArray(row.costs) ? (row.costs as AccountingMonthRecord["costs"]) : [],
    historicalCostsByMethod: (row.historical_costs_by_method as AccountingMonthRecord["historicalCostsByMethod"]) ?? undefined,
    dailyHotSpring: (row.daily_hot_spring as Record<string, number>) || {},
    dailyBreakdown: (row.daily_breakdown as AccountingMonthRecord["dailyBreakdown"]) ?? undefined,
    historicalWalkingStreetTotal: Number(row.historical_walking_street_total) || 0,
    lineman: (row.lineman as AccountingMonthRecord["lineman"]) || { gross: 0, commission: 0, net: 0 },
    shopee: (row.shopee as AccountingMonthRecord["shopee"]) || { gross: 0, commission: 0, net: 0 },
    loyverseImport: (row.loyverse_import as AccountingMonthRecord["loyverseImport"]) ?? undefined,
    salaries: Array.isArray(row.salaries) ? (row.salaries as AccountingMonthRecord["salaries"]) : [],
    historicalSalaryTotal:
      row.historical_salary_total !== null && row.historical_salary_total !== undefined
        ? Number(row.historical_salary_total)
        : undefined,
    notes: row.notes ? String(row.notes) : "",
  };
}

export async function getStaffRoster(): Promise<StaffMember[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_pizza_staff")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_pizza_staff: ${error.message}`);
  return (data || []).map((r) => rowToStaff(r as Record<string, unknown>));
}

export async function saveStaffRoster(roster: StaffMember[]): Promise<StaffMember[]> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const rows = roster.map((s, idx) => ({
    id: String(s.id),
    name: String(s.name),
    role: String(s.role || ""),
    active: Boolean(s.active),
    joined_period: String(s.joinedPeriod || ""),
    exited_period: String(s.exitedPeriod || ""),
    joined_date: String(s.joinedDate || ""),
    exited_date: String(s.exitedDate || ""),
    sort_order: idx,
    updated_at: now,
  }));

  const keepIds = new Set(rows.map((r) => r.id));
  const { data: existing, error: listErr } = await sb.from("acc_pizza_staff").select("id");
  if (listErr) throw new Error(`Impossibile leggere staff esistente: ${listErr.message}`);

  if (rows.length > 0) {
    const { error: upErr } = await sb
      .from("acc_pizza_staff")
      .upsert(rows, { onConflict: "id" });
    if (upErr) throw new Error(`Impossibile salvare staff: ${upErr.message}`);
  }

  const removedIds = (existing || []).map((r) => String(r.id)).filter((id) => !keepIds.has(id));
  if (removedIds.length > 0) {
    const { error: delErr } = await sb.from("acc_pizza_staff").delete().in("id", removedIds);
    if (delErr) throw new Error(`Impossibile rimuovere staff eliminati: ${delErr.message}`);
  }

  return roster;
}

export async function getOrCreateMonthRecord(
  year: number,
  month: number
): Promise<AccountingMonthRecord> {
  const sb = getSupabaseAdmin();
  const period = formatPeriod(year, month);
  const { data, error } = await sb
    .from("acc_pizza_months")
    .select("*")
    .eq("period", period)
    .maybeSingle();
  if (error) throw new Error(`Impossibile leggere mese ${period}: ${error.message}`);
  if (data) return rowToMonth(data as Record<string, unknown>);

  // Pre-populate salaries with active staff
  const activeStaff = (await getStaffRoster()).filter((s) => s.active);
  const dailyHotSpring: Record<string, number> = {};
  for (let d = 1; d <= 31; d++) dailyHotSpring[String(d)] = 0;

  return {
    period,
    year,
    month,
    updatedAt: new Date().toISOString(),
    costs: [],
    dailyHotSpring,
    historicalWalkingStreetTotal: 0,
    lineman: { gross: 0, commission: 0, net: 0 },
    shopee: { gross: 0, commission: 0, net: 0 },
    salaries: activeStaff.map((s) => ({
      staffId: s.id,
      staffName: s.name,
      amount: 0,
    })),
  };
}

export async function saveMonthRecord(
  record: AccountingMonthRecord
): Promise<AccountingMonthRecord> {
  const sb = getSupabaseAdmin();
  const updated: AccountingMonthRecord = {
    ...record,
    updatedAt: new Date().toISOString(),
  };

  const { error } = await sb.from("acc_pizza_months").upsert(
    {
      period: updated.period,
      year: updated.year,
      month: updated.month,
      is_seeded_historical: Boolean(updated.isSeededHistorical),
      costs: updated.costs || [],
      historical_costs_by_method: updated.historicalCostsByMethod ?? null,
      daily_hot_spring: updated.dailyHotSpring || {},
      daily_breakdown: updated.dailyBreakdown ?? null,
      historical_walking_street_total: Number(updated.historicalWalkingStreetTotal) || 0,
      lineman: updated.lineman || { gross: 0, commission: 0, net: 0 },
      shopee: updated.shopee || { gross: 0, commission: 0, net: 0 },
      loyverse_import: updated.loyverseImport ?? null,
      salaries: updated.salaries || [],
      historical_salary_total:
        updated.historicalSalaryTotal !== undefined && updated.historicalSalaryTotal !== null
          ? Number(updated.historicalSalaryTotal)
          : null,
      notes: updated.notes || "",
      updated_at: updated.updatedAt,
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Impossibile salvare mese ${updated.period}: ${error.message}`);
  return updated;
}

export async function listAllMonthRecords(): Promise<AccountingMonthRecord[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_pizza_months")
    .select("*")
    .order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_pizza_months: ${error.message}`);
  return (data || []).map((r) => rowToMonth(r as Record<string, unknown>));
}

export async function getYearBalances(year: number): Promise<MonthlyBalanceSummary[]> {
  const all = await listAllMonthRecords();
  const map = new Map(all.filter((r) => r.year === year).map((r) => [r.month, r]));
  const summaries: MonthlyBalanceSummary[] = [];

  for (let m = 1; m <= 12; m++) {
    const rec = map.get(m);
    if (rec) {
      summaries.push(computeMonthlyBalance(rec));
    } else {
      summaries.push({
        period: formatPeriod(year, m),
        year,
        month: m,
        incomesHotSpring: 0,
        incomesWalkingStreet: 0,
        linemanNet: 0,
        shopeeNet: 0,
        totalIncomes: 0,
        totalSalary: 0,
        totalCosts: 0,
        gain: 0,
        costsByMethod: Object.fromEntries(COST_PAYMENT_METHODS.map((k) => [k, 0])) as Record<
          CostPaymentMethod,
          number
        >,
      });
    }
  }
  return summaries;
}

export interface AggregatedDishRow extends DishMonthlyStat {
  monthsPresent: number;
}

export async function getDishAnalytics(options: {
  year?: number;
  month?: number;
  query?: string;
}): Promise<{
  periodsWithDishes: string[];
  dishes: AggregatedDishRow[];
  categories: { category: string; quantity: number; netSales: number }[];
}> {
  const all = await listAllMonthRecords();
  const periodsWithDishes = all
    .filter((r) => r.loyverseImport && r.loyverseImport.dishes.length > 0)
    .map((r) => r.period)
    .sort()
    .reverse();

  const filtered = all.filter((r) => {
    if (!r.loyverseImport || r.loyverseImport.dishes.length === 0) return false;
    if (options.year && r.year !== options.year) return false;
    if (options.month && r.month !== options.month) return false;
    return true;
  });

  const dishMap = new Map<string, AggregatedDishRow>();
  const catMap = new Map<string, { category: string; quantity: number; netSales: number }>();

  const q = (options.query || "").trim().toLowerCase();

  for (const rec of filtered) {
    for (const d of rec.loyverseImport!.dishes) {
      if (q && !d.item.toLowerCase().includes(q) && !d.category.toLowerCase().includes(q)) {
        continue;
      }

      const key = `${d.item.toLowerCase()}::${d.category.toLowerCase()}`;
      const existing = dishMap.get(key);
      if (existing) {
        existing.quantity = round2(existing.quantity + d.quantity);
        existing.grossSales = round2(existing.grossSales + d.grossSales);
        existing.discounts = round2(existing.discounts + d.discounts);
        existing.netSales = round2(existing.netSales + d.netSales);
        existing.refundCount += d.refundCount;
        existing.refundTotal = round2(existing.refundTotal + d.refundTotal);
        existing.monthsPresent += 1;
      } else {
        dishMap.set(key, { ...d, monthsPresent: 1 });
      }

      const catKey = d.category || "Altro";
      const catCur = catMap.get(catKey);
      if (catCur) {
        catCur.quantity = round2(catCur.quantity + d.quantity);
        catCur.netSales = round2(catCur.netSales + d.netSales);
      } else {
        catMap.set(catKey, {
          category: catKey,
          quantity: round2(d.quantity),
          netSales: round2(d.netSales),
        });
      }
    }
  }

  return {
    periodsWithDishes,
    dishes: Array.from(dishMap.values()).sort((a, b) => b.netSales - a.netSales),
    categories: Array.from(catMap.values()).sort((a, b) => b.netSales - a.netSales),
  };
}
