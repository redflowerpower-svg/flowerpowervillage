import { supabase } from "../../../../lib/supabase";
import {
  createDefaultSeasonConfig,
  createEmptyEnergyMeters,
  parseSeasonStartYear,
} from "./constants";
import type {
  CostShortcut,
  EnergyMetersMap,
  EnergyMetersReading,
  KbankSupplier,
  PartnerCode,
  StaffDepartment,
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
  VillageEnabledModules,
  VillagePartnerRules,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStaffMember,
} from "./types";

function rowToConfig(row: Record<string, unknown>, season: string): VillageSeasonConfig {
  const def = createDefaultSeasonConfig(season);
  return {
    season: String(row.season || season),
    exchangeRateEur: Number(row.exchange_rate_eur) || def.exchangeRateEur,
    energyCostPerKwh: Number(row.energy_cost_per_kwh) || def.energyCostPerKwh,
    waterCostPerUnit: Number(row.water_cost_per_unit) || def.waterCostPerUnit,
    breakfastCost: row.breakfast_cost !== null && row.breakfast_cost !== undefined ? Number(row.breakfast_cost) : def.breakfastCost,
    restaurantBnbRate: row.restaurant_bnb_rate !== null && row.restaurant_bnb_rate !== undefined ? Number(row.restaurant_bnb_rate) : def.restaurantBnbRate,
    foodStaffRate: row.food_staff_rate !== null && row.food_staff_rate !== undefined ? Number(row.food_staff_rate) : def.foodStaffRate,
    acBookingCost: row.ac_booking_cost !== null && row.ac_booking_cost !== undefined ? Number(row.ac_booking_cost) : def.acBookingCost,
    acExtraPriceDivisor: Number(row.ac_extra_price_divisor) || def.acExtraPriceDivisor,
    dieselTanicheDefault: Number(row.diesel_taniche_default) || def.dieselTanicheDefault,
    otaCommissions: { ...def.otaCommissions, ...(row.ota_commissions as Record<string, number>) },
    partnerRules: { ...def.partnerRules, ...(row.partner_rules as Partial<VillagePartnerRules>) },
    enabledModules: { ...def.enabledModules, ...(row.enabled_modules as Partial<VillageEnabledModules>) },
    costShortcuts: Array.isArray(row.cost_shortcuts) ? (row.cost_shortcuts as CostShortcut[]) : def.costShortcuts,
    kbankSuppliers: Array.isArray(row.kbank_suppliers) ? (row.kbank_suppliers as KbankSupplier[]) : def.kbankSuppliers,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToDaily(row: Record<string, unknown>): VillageDailyRecord {
  return {
    entryDate: String(row.entry_date).slice(0, 10),
    season: String(row.season),
    period: String(row.period),
    restaurant: (row.restaurant as VillageDailyRecord["restaurant"]) || {},
    extra: (row.extra as VillageDailyRecord["extra"]) || {},
    activities: (row.activities as VillageDailyRecord["activities"]) || {},
    market: (row.market as VillageDailyRecord["market"]) || {},
    notes: row.notes ? String(row.notes) : "",
    source: row.source ? String(row.source) : "mobile_pwa",
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToCost(row: Record<string, unknown>): VillageCostRecord {
  return {
    id: String(row.id),
    season: String(row.season),
    period: String(row.period),
    entryDate: String(row.entry_date).slice(0, 10),
    code: String(row.code) as VillageCostCode,
    description: String(row.description || ""),
    amount: Number(row.amount) || 0,
    quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
    partnerTag: row.partner_tag ? (String(row.partner_tag) as PartnerCode) : null,
    source: row.source ? String(row.source) : "mobile_pwa",
    notes: row.notes ? String(row.notes) : "",
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToEnergy(row: Record<string, unknown>): EnergyMetersReading {
  return {
    period: String(row.period),
    season: String(row.season),
    readingDate: row.reading_date ? String(row.reading_date).slice(0, 10) : null,
    meters: { ...createEmptyEnergyMeters(), ...(row.meters as Partial<EnergyMetersMap>) },
    isBaseline: Boolean(row.is_baseline),
    notes: row.notes ? String(row.notes) : "",
    source: row.source ? String(row.source) : "mobile_pwa",
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToSalary(row: Record<string, unknown>): VillageSalaryEntry {
  return {
    period: String(row.period),
    staffId: String(row.staff_id),
    season: String(row.season),
    staffName: String(row.staff_name || ""),
    department: String(row.department || "FP") as StaffDepartment,
    amount: Number(row.amount) || 0,
    loan: Number(row.loan) || 0,
    statusNote: String(row.status_note || ""),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function fetchSeasonConfig(season: string): Promise<VillageSeasonConfig> {
  const { data, error } = await supabase
    .from("acc_village_config")
    .select("*")
    .eq("season", season)
    .maybeSingle();
  if (error) throw new Error(`Errore lettura config ${season}: ${error.message}`);
  if (!data) return createDefaultSeasonConfig(season);
  return rowToConfig(data as Record<string, unknown>, season);
}

export async function saveSeasonConfig(config: VillageSeasonConfig): Promise<VillageSeasonConfig> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_config").upsert(
    {
      season: config.season,
      exchange_rate_eur: config.exchangeRateEur,
      energy_cost_per_kwh: config.energyCostPerKwh,
      water_cost_per_unit: config.waterCostPerUnit,
      breakfast_cost: config.breakfastCost,
      restaurant_bnb_rate: config.restaurantBnbRate,
      food_staff_rate: config.foodStaffRate,
      ac_booking_cost: config.acBookingCost,
      ac_extra_price_divisor: config.acExtraPriceDivisor,
      diesel_taniche_default: config.dieselTanicheDefault,
      ota_commissions: config.otaCommissions,
      partner_rules: config.partnerRules,
      enabled_modules: config.enabledModules,
      cost_shortcuts: config.costShortcuts,
      kbank_suppliers: config.kbankSuppliers,
      updated_at: now,
    },
    { onConflict: "season" }
  );
  if (error) throw new Error(`Errore salvataggio config ${config.season}: ${error.message}`);
  return { ...config, updatedAt: now };
}

export async function fetchDailyByPeriod(period: string): Promise<VillageDailyRecord[]> {
  const { data, error } = await supabase
    .from("acc_village_daily")
    .select("*")
    .eq("period", period)
    .order("entry_date", { ascending: true });
  if (error) throw new Error(`Errore lettura chiusure ${period}: ${error.message}`);
  return (data || []).map((r) => rowToDaily(r as Record<string, unknown>));
}

export async function upsertDailyRecord(rec: VillageDailyRecord): Promise<VillageDailyRecord> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_daily").upsert(
    {
      entry_date: rec.entryDate,
      season: rec.season,
      period: rec.period,
      restaurant: rec.restaurant || {},
      extra: rec.extra || {},
      activities: rec.activities || {},
      market: rec.market || {},
      notes: rec.notes || "",
      source: rec.source || "mobile_pwa",
      updated_at: now,
    },
    { onConflict: "entry_date" }
  );
  if (error) throw new Error(`Errore salvataggio giorno ${rec.entryDate}: ${error.message}`);
  return { ...rec, updatedAt: now };
}

export async function fetchCostsByPeriod(period: string): Promise<VillageCostRecord[]> {
  const { data, error } = await supabase
    .from("acc_village_costs")
    .select("*")
    .eq("period", period)
    .order("entry_date", { ascending: false })
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`Errore lettura spese ${period}: ${error.message}`);
  return (data || []).map((r) => rowToCost(r as Record<string, unknown>));
}

export async function upsertCostRecord(cost: VillageCostRecord): Promise<VillageCostRecord> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_costs").upsert(
    {
      id: cost.id,
      season: cost.season,
      period: cost.period,
      entry_date: cost.entryDate,
      code: cost.code,
      description: cost.description || "",
      amount: cost.amount,
      quantity: cost.quantity ?? null,
      partner_tag: cost.partnerTag ?? null,
      source: cost.source || "mobile_pwa",
      notes: cost.notes || "",
      updated_at: now,
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Errore salvataggio spesa: ${error.message}`);
  return { ...cost, updatedAt: now };
}

export async function deleteCostRecord(id: string): Promise<void> {
  const { error } = await supabase.from("acc_village_costs").delete().eq("id", id);
  if (error) throw new Error(`Errore eliminazione spesa: ${error.message}`);
}

export async function fetchEnergyBySeason(season: string): Promise<EnergyMetersReading[]> {
  const startYear = parseSeasonStartYear(season);
  const prevOctPeriod = `${startYear}-10`;
  const { data, error } = await supabase
    .from("acc_village_energy")
    .select("*")
    .or(`season.eq.${season},period.eq.${prevOctPeriod}`)
    .order("period", { ascending: true });
  if (error) throw new Error(`Errore lettura contatori ${season}: ${error.message}`);
  return (data || []).map((r) => rowToEnergy(r as Record<string, unknown>));
}

export async function upsertEnergyReading(reading: EnergyMetersReading): Promise<EnergyMetersReading> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_energy").upsert(
    {
      period: reading.period,
      season: reading.season,
      reading_date: reading.readingDate || null,
      meters: reading.meters,
      is_baseline: Boolean(reading.isBaseline),
      notes: reading.notes || "",
      source: reading.source || "mobile_pwa",
      updated_at: now,
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Errore salvataggio contatori ${reading.period}: ${error.message}`);
  return { ...reading, updatedAt: now };
}

export async function fetchSalariesByPeriod(period: string): Promise<VillageSalaryEntry[]> {
  const { data, error } = await supabase
    .from("acc_village_salaries")
    .select("*")
    .eq("period", period)
    .order("department", { ascending: true })
    .order("staff_name", { ascending: true });
  if (error) throw new Error(`Error loading salaries ${period}: ${error.message}`);
  return (data || []).map((r) => rowToSalary(r as Record<string, unknown>));
}

export async function fetchVillageStaff(): Promise<VillageStaffMember[]> {
  const { data, error } = await supabase
    .from("acc_village_staff")
    .select("*")
    .order("department", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw new Error(`Error loading Village staff: ${error.message}`);
  return (data || []).map((r: any) => ({
    id: String(r.id),
    name: String(r.name || ""),
    department: String(r.department || "FP") as StaffDepartment,
    role: String(r.role || ""),
    active: Boolean(r.active),
    sortOrder: Number(r.sort_order) || 0,
  }));
}

export async function upsertVillageSalaryEntry(entry: VillageSalaryEntry): Promise<VillageSalaryEntry> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_salaries").upsert(
    {
      period: entry.period,
      staff_id: entry.staffId,
      season: entry.season,
      staff_name: entry.staffName,
      department: entry.department,
      amount: Number(entry.amount) || 0,
      loan: Number(entry.loan) || 0,
      status_note: entry.statusNote || "",
      updated_at: now,
    },
    { onConflict: "period,staff_id" }
  );
  if (error) throw new Error(`Error saving salary: ${error.message}`);
  return { ...entry, updatedAt: now };
}

export async function upsertVillageStaffMember(member: VillageStaffMember): Promise<VillageStaffMember> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("acc_village_staff").upsert(
    {
      id: member.id,
      name: member.name,
      department: member.department,
      role: member.role || "",
      active: Boolean(member.active),
      sort_order: Number(member.sortOrder) || 0,
      updated_at: now,
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Error saving staff member: ${error.message}`);
  return member;
}

export async function deleteVillageStaffMember(id: string): Promise<void> {
  const { error } = await supabase.from("acc_village_staff").delete().eq("id", id);
  if (error) throw new Error(`Error deleting staff member: ${error.message}`);
}

export interface VillagePeriodSummaryStats {
  period: string;
  season: string;
  restaurantIncome: number;
  extraIncome: number;
  activitiesIncome: number;
  totalIncomes: number;
  totalCosts: number;
  totalSalary: number;
  net: number;
  costsByCode: Record<string, number>;
}

export async function fetchVillageStatsData(
  seasonFilter?: string
): Promise<VillagePeriodSummaryStats[]> {
  let dailyQ = supabase.from("acc_village_daily").select("period, season, restaurant, extra, activities");
  let costsQ = supabase.from("acc_village_costs").select("period, season, code, amount");
  let salQ = supabase.from("acc_village_salaries").select("period, season, amount, loan");
  if (seasonFilter) {
    dailyQ = dailyQ.eq("season", seasonFilter);
    costsQ = costsQ.eq("season", seasonFilter);
    salQ = salQ.eq("season", seasonFilter);
  }
  const [dailyRes, costsRes, salRes] = await Promise.all([dailyQ, costsQ, salQ]);
  if (dailyRes.error) throw new Error(`Error loading daily stats: ${dailyRes.error.message}`);
  if (costsRes.error) throw new Error(`Error loading costs stats: ${costsRes.error.message}`);
  if (salRes.error) throw new Error(`Error loading salary stats: ${salRes.error.message}`);

  const map = new Map<string, VillagePeriodSummaryStats>();
  const ensure = (p: string, s: string) => {
    let item = map.get(p);
    if (!item) {
      item = {
        period: p,
        season: s,
        restaurantIncome: 0,
        extraIncome: 0,
        activitiesIncome: 0,
        totalIncomes: 0,
        totalCosts: 0,
        totalSalary: 0,
        net: 0,
        costsByCode: {},
      };
      map.set(p, item);
    }
    return item;
  };

  for (const r of dailyRes.data || []) {
    const p = String((r as any).period || "");
    if (!/^\d{4}-\d{2}$/.test(p)) continue;
    const b = ensure(p, String((r as any).season || ""));
    const rest = ((r as any).restaurant as Record<string, unknown>) || {};
    const ext = ((r as any).extra as Record<string, unknown>) || {};
    const act = ((r as any).activities as Record<string, unknown>) || {};
    b.restaurantIncome += Number(rest.incomeFp) || 0;
    const ganjaGain = (Number(ext.ganjaIn) || 0) - (Number(ext.ganjaOut) || 0);
    b.extraIncome +=
      (Number(ext.ac) || 0) +
      (Number(ext.laundry) || 0) +
      (Number(ext.motorbike) || 0) +
      (Number(ext.tickets) || 0) +
      ganjaGain +
      (Number(ext.tukTuk) || 0);
    b.activitiesIncome +=
      (Number(act.massage) || 0) +
      (Number(act.sauna) || 0) +
      (Number(act.iceBath) || 0) +
      (Number(act.gym) || 0) +
      (Number(act.yoga) || 0) +
      (Number(act.pilates) || 0) +
      (Number(act.qiGong) || 0) +
      (Number(act.x1) || 0) +
      (Number(act.x2) || 0) +
      (Number(act.x3) || 0);
  }

  for (const c of costsRes.data || []) {
    const p = String((c as any).period || "");
    if (!/^\d{4}-\d{2}$/.test(p)) continue;
    const b = ensure(p, String((c as any).season || ""));
    const amt = Number((c as any).amount) || 0;
    const code = String((c as any).code || "ORDINARY");
    b.totalCosts += amt;
    b.costsByCode[code] = (b.costsByCode[code] || 0) + amt;
  }

  for (const s of salRes.data || []) {
    const p = String((s as any).period || "");
    if (!/^\d{4}-\d{2}$/.test(p)) continue;
    const b = ensure(p, String((s as any).season || ""));
    b.totalSalary += (Number((s as any).amount) || 0) + (Number((s as any).loan) || 0);
  }

  return Array.from(map.values())
    .map((b) => {
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const totalIncomes = r2(b.restaurantIncome + b.extraIncome + b.activitiesIncome);
      const totalCosts = r2(b.totalCosts);
      const totalSalary = r2(b.totalSalary);
      const costsByCode: Record<string, number> = {};
      for (const [k, v] of Object.entries(b.costsByCode)) costsByCode[k] = r2(v);
      return {
        ...b,
        restaurantIncome: r2(b.restaurantIncome),
        extraIncome: r2(b.extraIncome),
        activitiesIncome: r2(b.activitiesIncome),
        totalIncomes,
        totalCosts,
        totalSalary,
        net: r2(totalIncomes - totalCosts - totalSalary),
        costsByCode,
      };
    })
    .filter((b) => b.totalIncomes > 0 || b.totalCosts > 0 || b.totalSalary > 0)
    .sort((a, b) => b.period.localeCompare(a.period));
}

export interface StaffDayOffItem {
  id: string;
  date: string;
  fraction: 0.5 | 1;
  note?: string;
}

export async function fetchVillageDaysOff(
  period: string
): Promise<Record<string, StaffDayOffItem[]>> {
  const { data, error } = await supabase
    .from("acc_village_history")
    .select("payload")
    .eq("id", `days_off_${period}`)
    .maybeSingle();
  if (error) return {};
  const payload = (data?.payload as Record<string, StaffDayOffItem[]>) || {};
  return payload && typeof payload === "object" ? payload : {};
}

export async function saveVillageDaysOffMap(
  period: string,
  season: string,
  map: Record<string, StaffDayOffItem[]>
): Promise<void> {
  const { error } = await supabase.from("acc_village_history").upsert(
    {
      id: `days_off_${period}`,
      dataset: "staff_days_off",
      season,
      period,
      payload: map,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Error saving days off: ${error.message}`);
}

import type { BaseSalaryMap } from "../baseSalaryHistory";

export async function fetchVillageBaseSalaries(): Promise<BaseSalaryMap> {
  const { data, error } = await supabase
    .from("acc_village_history")
    .select("payload")
    .eq("id", "staff_base_salaries")
    .maybeSingle();
  if (error) return {};
  const payload = (data?.payload as BaseSalaryMap) || {};
  return payload && typeof payload === "object" ? payload : {};
}

export async function saveVillageBaseSalaries(map: BaseSalaryMap): Promise<void> {
  const { error } = await supabase.from("acc_village_history").upsert(
    {
      id: "staff_base_salaries",
      dataset: "staff_base_salaries",
      season: "global",
      period: "all",
      payload: map,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Error saving base salaries: ${error.message}`);
}
