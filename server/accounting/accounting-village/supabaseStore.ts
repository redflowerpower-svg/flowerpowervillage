import {
  createDefaultSeasonConfig,
  createEmptyEnergyMeters,
} from "../../../src/admin/accounting/lib/accounting-village/constants";
import type {
  BookingChannel,
  CostShortcut,
  DevInvestmentRecord,
  EnergyMetersMap,
  EnergyMetersReading,
  HistoricalRecord,
  InvoiceStatus,
  KbankSupplier,
  PartnerCode,
  PartnerInvoiceRecord,
  StaffDepartment,
  VillageBookingRecord,
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
  VillageEnabledModules,
  VillagePartnerRules,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStaffMember,
  VillageStructure,
} from "../../../src/admin/accounting/lib/accounting-village/types";
import { getSupabaseAdmin } from "../supabaseAdmin";

// ============================================================
// Mappers (snake_case DB <-> camelCase TS)
// ============================================================

function rowToConfig(row: Record<string, unknown>, season: string): VillageSeasonConfig {
  const def = createDefaultSeasonConfig(season);
  return {
    season: String(row.season || season),
    exchangeRateEur: Number(row.exchange_rate_eur) || def.exchangeRateEur,
    energyCostPerKwh: Number(row.energy_cost_per_kwh) || def.energyCostPerKwh,
    waterCostPerUnit: Number(row.water_cost_per_unit) || def.waterCostPerUnit,
    breakfastCost: Number(row.breakfast_cost) ?? def.breakfastCost,
    restaurantBnbRate: Number(row.restaurant_bnb_rate) ?? def.restaurantBnbRate,
    foodStaffRate: Number(row.food_staff_rate) ?? def.foodStaffRate,
    acBookingCost: Number(row.ac_booking_cost) ?? def.acBookingCost,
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

function rowToBooking(row: Record<string, unknown>): VillageBookingRecord {
  return {
    id: String(row.id),
    season: String(row.season),
    structure: String(row.structure) as VillageStructure,
    roomCode: String(row.room_code),
    checkIn: String(row.check_in).slice(0, 10),
    checkOut: String(row.check_out).slice(0, 10),
    nights: Number(row.nights) || 1,
    channel: String(row.channel) as BookingChannel,
    ratePlan: String(row.rate_plan || ""),
    breakfastPax: Number(row.breakfast_pax) || 0,
    hasAc: Boolean(row.has_ac),
    extraBed: Number(row.extra_bed) || 0,
    pax: Number(row.pax) || 2,
    octorateAmount: Number(row.octorate_amount) || 0,
    grossAmount: Number(row.gross_amount) || 0,
    netGain: Number(row.net_gain) || 0,
    commissionPct: Number(row.commission_pct) || 0,
    bookingCode: String(row.booking_code || ""),
    guestName: String(row.guest_name || ""),
    country: String(row.country || ""),
    notes: String(row.notes || ""),
    excludeFromWee: Boolean(row.exclude_from_wee),
    source: String(row.source || "manual"),
    manualOverride: Boolean(row.manual_override),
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
    source: row.source ? String(row.source) : "manual",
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
    source: row.source ? String(row.source) : "manual",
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
    source: row.source ? String(row.source) : "manual",
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToStaff(row: Record<string, unknown>): VillageStaffMember {
  return {
    id: String(row.id),
    name: String(row.name),
    department: (String(row.department || "FP") as StaffDepartment),
    role: String(row.role || ""),
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order) || 0,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToSalary(row: Record<string, unknown>): VillageSalaryEntry {
  return {
    period: String(row.period),
    staffId: String(row.staff_id),
    season: String(row.season),
    staffName: String(row.staff_name || ""),
    department: (String(row.department || "FP") as StaffDepartment),
    amount: Number(row.amount) || 0,
    loan: Number(row.loan) || 0,
    statusNote: String(row.status_note || ""),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToInvoice(row: Record<string, unknown>): PartnerInvoiceRecord {
  return {
    partner: String(row.partner) as PartnerCode,
    period: String(row.period),
    season: String(row.season),
    invoiceNumber: String(row.invoice_number || ""),
    status: String(row.status || "draft") as InvoiceStatus,
    openingCashBalance: Number(row.opening_cash_balance) || 0,
    monthlyNetGain: Number(row.monthly_net_gain) || 0,
    monthlyTransfersNet: Number(row.monthly_transfers_net) || 0,
    closingCashBalance: Number(row.closing_cash_balance) || 0,
    snapshot: (row.snapshot as Record<string, unknown>) || {},
    pdfExportedAt: row.pdf_exported_at ? String(row.pdf_exported_at) : null,
    finalizedAt: row.finalized_at ? String(row.finalized_at) : null,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToDevInvestment(row: Record<string, unknown>): DevInvestmentRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category || "DEV-FP"),
    totalCost: Number(row.total_cost) || 0,
    recoveredAmount: Number(row.recovered_amount) || 0,
    startPeriod: String(row.start_period || ""),
    notes: String(row.notes || ""),
    active: Boolean(row.active),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function rowToHistory(row: Record<string, unknown>): HistoricalRecord {
  return {
    id: String(row.id),
    dataset: String(row.dataset),
    season: String(row.season),
    period: String(row.period || ""),
    payload: (row.payload as Record<string, unknown>) || {},
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

// ============================================================
// CRUD Operations
// ============================================================

export async function getOrCreateSeasonConfig(season: string): Promise<VillageSeasonConfig> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_config")
    .select("*")
    .eq("season", season)
    .maybeSingle();
  if (error) throw new Error(`Impossibile leggere acc_village_config (${season}): ${error.message}`);
  if (data) return rowToConfig(data as Record<string, unknown>, season);
  return createDefaultSeasonConfig(season);
}

export async function saveSeasonConfig(config: VillageSeasonConfig): Promise<VillageSeasonConfig> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_config").upsert(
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
  if (error) throw new Error(`Impossibile salvare acc_village_config (${config.season}): ${error.message}`);
  return { ...config, updatedAt: now };
}

export async function listBookings(season: string): Promise<VillageBookingRecord[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_bookings")
    .select("*")
    .eq("season", season)
    .order("check_in", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_bookings (${season}): ${error.message}`);
  return (data || []).map((r) => rowToBooking(r as Record<string, unknown>));
}

export async function upsertBookings(bookings: VillageBookingRecord[]): Promise<number> {
  if (bookings.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const rows = bookings.map((b) => ({
    id: b.id,
    season: b.season,
    structure: b.structure,
    room_code: b.roomCode,
    check_in: b.checkIn,
    check_out: b.checkOut,
    nights: b.nights,
    channel: b.channel,
    rate_plan: b.ratePlan,
    breakfast_pax: b.breakfastPax,
    has_ac: b.hasAc,
    extra_bed: b.extraBed,
    pax: b.pax,
    octorate_amount: b.octorateAmount,
    gross_amount: b.grossAmount,
    net_gain: b.netGain,
    commission_pct: b.commissionPct,
    booking_code: b.bookingCode,
    guest_name: b.guestName,
    country: b.country,
    notes: b.notes,
    exclude_from_wee: b.excludeFromWee,
    source: b.source,
    manual_override: b.manualOverride,
    updated_at: now,
  }));
  const { error } = await sb.from("acc_village_bookings").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`Impossibile salvare acc_village_bookings: ${error.message}`);
  return rows.length;
}

export async function deleteBooking(id: string): Promise<void> {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("acc_village_bookings").delete().eq("id", id);
  if (error) throw new Error(`Impossibile eliminare prenotazione ${id}: ${error.message}`);
}

export async function listDailyRecords(season: string, period?: string): Promise<VillageDailyRecord[]> {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_daily").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("entry_date", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_daily (${season}): ${error.message}`);
  return (data || []).map((r) => rowToDaily(r as Record<string, unknown>));
}

export async function upsertDailyRecord(rec: VillageDailyRecord): Promise<VillageDailyRecord> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_daily").upsert(
    {
      entry_date: rec.entryDate,
      season: rec.season,
      period: rec.period,
      restaurant: rec.restaurant || {},
      extra: rec.extra || {},
      activities: rec.activities || {},
      market: rec.market || {},
      notes: rec.notes || "",
      source: rec.source || "manual",
      updated_at: now,
    },
    { onConflict: "entry_date" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_daily (${rec.entryDate}): ${error.message}`);
  return { ...rec, updatedAt: now };
}

export async function listCosts(season: string, period?: string): Promise<VillageCostRecord[]> {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_costs").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("entry_date", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_costs (${season}): ${error.message}`);
  return (data || []).map((r) => rowToCost(r as Record<string, unknown>));
}

export async function upsertCost(cost: VillageCostRecord): Promise<VillageCostRecord> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_costs").upsert(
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
      source: cost.source || "manual",
      notes: cost.notes || "",
      updated_at: now,
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_costs (${cost.id}): ${error.message}`);
  return { ...cost, updatedAt: now };
}

export async function deleteCost(id: string): Promise<void> {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("acc_village_costs").delete().eq("id", id);
  if (error) throw new Error(`Impossibile eliminare spesa ${id}: ${error.message}`);
}

export async function listEnergyReadings(season: string): Promise<EnergyMetersReading[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_energy")
    .select("*")
    .eq("season", season)
    .order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_energy (${season}): ${error.message}`);
  return (data || []).map((r) => rowToEnergy(r as Record<string, unknown>));
}

export async function upsertEnergyReading(reading: EnergyMetersReading): Promise<EnergyMetersReading> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_energy").upsert(
    {
      period: reading.period,
      season: reading.season,
      reading_date: reading.readingDate || null,
      meters: reading.meters,
      is_baseline: Boolean(reading.isBaseline),
      notes: reading.notes || "",
      source: reading.source || "manual",
      updated_at: now,
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_energy (${reading.period}): ${error.message}`);
  return { ...reading, updatedAt: now };
}

export async function getStaffRoster(): Promise<VillageStaffMember[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_staff")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_staff: ${error.message}`);
  return (data || []).map((r) => rowToStaff(r as Record<string, unknown>));
}

export async function saveStaffRoster(roster: VillageStaffMember[]): Promise<VillageStaffMember[]> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const rows = roster.map((s, idx) => ({
    id: s.id,
    name: s.name,
    department: s.department,
    role: s.role || "",
    active: Boolean(s.active),
    sort_order: s.sortOrder ?? idx,
    updated_at: now,
  }));
  if (rows.length > 0) {
    const { error } = await sb.from("acc_village_staff").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(`Impossibile salvare acc_village_staff: ${error.message}`);
  }
  return roster;
}

export async function listSalaries(season: string, period?: string): Promise<VillageSalaryEntry[]> {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_salaries").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_salaries (${season}): ${error.message}`);
  return (data || []).map((r) => rowToSalary(r as Record<string, unknown>));
}

export async function upsertSalaries(entries: VillageSalaryEntry[]): Promise<number> {
  if (entries.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const rows = entries.map((e) => ({
    period: e.period,
    staff_id: e.staffId,
    season: e.season,
    staff_name: e.staffName || "",
    department: e.department,
    amount: e.amount,
    loan: e.loan || 0,
    status_note: e.statusNote || "",
    updated_at: now,
  }));
  const { error } = await sb
    .from("acc_village_salaries")
    .upsert(rows, { onConflict: "period,staff_id" });
  if (error) throw new Error(`Impossibile salvare acc_village_salaries: ${error.message}`);
  return rows.length;
}

export async function listPartnerInvoices(
  season: string,
  partner?: PartnerCode
): Promise<PartnerInvoiceRecord[]> {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_partner_invoices").select("*").eq("season", season);
  if (partner) query = query.eq("partner", partner);
  const { data, error } = await query.order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_partner_invoices (${season}): ${error.message}`);
  return (data || []).map((r) => rowToInvoice(r as Record<string, unknown>));
}

export async function listAllPartnerInvoices(): Promise<PartnerInvoiceRecord[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_partner_invoices")
    .select("*")
    .order("period", { ascending: false });
  if (error) throw new Error(`Impossibile leggere storico acc_village_partner_invoices: ${error.message}`);
  return (data || []).map((r) => rowToInvoice(r as Record<string, unknown>));
}

export async function upsertPartnerInvoice(inv: PartnerInvoiceRecord): Promise<PartnerInvoiceRecord> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_partner_invoices").upsert(
    {
      partner: inv.partner,
      period: inv.period,
      season: inv.season,
      invoice_number: inv.invoiceNumber,
      status: inv.status,
      opening_cash_balance: inv.openingCashBalance,
      monthly_net_gain: inv.monthlyNetGain,
      monthly_transfers_net: inv.monthlyTransfersNet,
      closing_cash_balance: inv.closingCashBalance,
      snapshot: inv.snapshot || {},
      pdf_exported_at: inv.pdfExportedAt || null,
      finalized_at: inv.finalizedAt || null,
      updated_at: now,
    },
    { onConflict: "partner,period" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_partner_invoices (${inv.partner}/${inv.period}): ${error.message}`);
  return { ...inv, updatedAt: now };
}

export async function listDevInvestments(): Promise<DevInvestmentRecord[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_dev_investments")
    .select("*")
    .order("start_period", { ascending: false });
  if (error) throw new Error(`Impossibile leggere acc_village_dev_investments: ${error.message}`);
  return (data || []).map((r) => rowToDevInvestment(r as Record<string, unknown>));
}

export async function upsertDevInvestment(inv: DevInvestmentRecord): Promise<DevInvestmentRecord> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await sb.from("acc_village_dev_investments").upsert(
    {
      id: inv.id,
      title: inv.title,
      category: inv.category,
      total_cost: inv.totalCost,
      recovered_amount: inv.recoveredAmount,
      start_period: inv.startPeriod,
      notes: inv.notes || "",
      active: Boolean(inv.active),
      updated_at: now,
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_dev_investments (${inv.id}): ${error.message}`);
  return { ...inv, updatedAt: now };
}

export async function listHistory(dataset?: string, season?: string): Promise<HistoricalRecord[]> {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_history").select("*");
  if (dataset) query = query.eq("dataset", dataset);
  if (season) query = query.eq("season", season);
  const { data, error } = await query.order("season", { ascending: false }).order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_history: ${error.message}`);
  return (data || []).map((r) => rowToHistory(r as Record<string, unknown>));
}

export async function upsertHistoryRows(rows: HistoricalRecord[]): Promise<number> {
  if (rows.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const payload = rows.map((r) => ({
    id: r.id,
    dataset: r.dataset,
    season: r.season,
    period: r.period || "",
    payload: r.payload || {},
    updated_at: now,
  }));
  const { error } = await sb.from("acc_village_history").upsert(payload, { onConflict: "id" });
  if (error) throw new Error(`Impossibile salvare acc_village_history: ${error.message}`);
  return payload.length;
}
