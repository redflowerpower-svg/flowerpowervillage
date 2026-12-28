import {
  ALL_VILLAGE_ROOMS,
  BOOKING_CHANNELS,
  VILLAGE_COST_CODES,
  formatInvoiceNumber,
  getBuddhistYear,
  getMonthAbbr,
  getSeasonForDate,
  getSeasonMonths,
} from "./constants";
import type {
  ActivitiesTotals,
  BookingChannel,
  BookingMonthlyAllocation,
  ComputedBookingFinancials,
  DevInvestmentRecord,
  EnergyMetersReading,
  EnergyMonthlyComputed,
  ExtraTotals,
  MarketTotals,
  MonthlySectionTotals,
  ParsedRoomInfo,
  PartnerCostLineItem,
  PartnerTransferLineItem,
  PonInvoiceAdjustments,
  PonInvoiceCalc,
  RestaurantTotals,
  RoomMonthlyKpi,
  SeasonBalanceHalf,
  SeasonBalanceReport,
  SpaInvoiceCalc,
  StaffDepartment,
  VillageBookingRecord,
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStructure,
  WeeBookingDetailRow,
  WeeInvoiceAdjustments,
  WeeInvoiceCalc,
} from "./types";

export function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}

function parseUtcDate(iso: string): Date {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-").map((x) => Number.parseInt(x, 10));
  if (parts.length !== 3 || parts.some((x) => !Number.isFinite(x))) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysBetween(checkIn: string, checkOut: string): number {
  const a = parseUtcDate(checkIn);
  const b = parseUtcDate(checkOut);
  const diff = Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diff);
}

// ============================================================
// 1. BOOKING NORMALIZATION & OTA FINANCIALS (ALL EXCEL BUGS FIXED)
// ============================================================

export function normalizeOctorateChannel(rawSource: string): BookingChannel {
  const s = String(rawSource || "").trim().toLowerCase();
  if (!s) return "private";
  if (s.includes("autosubmit") || s.startsWith("private")) return "private";
  if (s.includes("octoevo") || s.startsWith("website") || s.includes("booking engine")) return "website";
  if (s.startsWith("booking")) return "booking";
  if (s.startsWith("agoda")) return "agoda";
  if (s.startsWith("airbnb")) return "airbnb";
  if (s.startsWith("expedia")) return "expedia";
  if (s.startsWith("c-trip") || s.startsWith("ctrip") || s.includes("trip.com")) return "ctrip";
  return "private";
}

export function parseOctorateRoomInfo(rawRoomName: string, pax = 2): ParsedRoomInfo {
  const raw = String(rawRoomName || "").trim();
  const lower = raw.toLowerCase();

  // Extract rate plan flags (matching VBA logic + 06-05-2026 bnb rule)
  const ratePlan = /\b14d\b/i.test(raw) || lower.endsWith("14d") ? "14d" : "";
  const hasAc = /\bAC\b/.test(raw) || /\ba\/c\b/i.test(raw) || /\bair\s*con/i.test(raw);
  const hasBnb = /\bbnb\b/i.test(raw) || /\bbreakfast\b/i.test(raw) || /\bbf\b/i.test(raw);
  const safePax = Number.isFinite(Number(pax)) && Number(pax) > 0 ? Number(pax) : 2;
  const breakfastPax = hasBnb ? safePax : 0;

  let structure: VillageStructure = "FP";
  let roomCode = raw.toUpperCase().slice(0, 10);
  let recognized = false;

  // Jungle Villas (check specific L/R before generic JV)
  if (
    /^jvr\b/i.test(raw) ||
    (lower.startsWith("jungle") && (/\bright\b/i.test(raw) || lower.includes(" r") || raw[13] === "R"))
  ) {
    structure = "JV";
    roomCode = "JVR";
    recognized = true;
  } else if (
    /^jvl\b/i.test(raw) ||
    (lower.startsWith("jungle") && (/\bleft\b/i.test(raw) || lower.includes(" l") || raw[13] === "L"))
  ) {
    structure = "JV";
    roomCode = "JVL";
    recognized = true;
  } else if (lower.startsWith("jungle") || /^j\.?\s*villa/i.test(raw) || /^jv\b/i.test(raw)) {
    structure = "JV";
    roomCode = "JV";
    recognized = true;
  } else if (lower.startsWith("peace") || /^p\s*&\s*l/i.test(raw)) {
    structure = "JV";
    roomCode = "P&L";
    recognized = true;
  }
  // Hubitat GuestHouse & Lodges
  else if (/^lodge\s*1\b/i.test(raw) || /^room\s*6\b/i.test(raw) || /^r6\b/i.test(raw)) {
    structure = "GH";
    roomCode = "LODGE 1";
    recognized = true;
  } else if (/^lodge\s*2\b/i.test(raw) || /^lodge2\b/i.test(raw)) {
    structure = "GH";
    roomCode = "LODGE 2";
    recognized = true;
  } else if (/^(?:room\s*|r)([1-5])\b/i.test(raw)) {
    const m = raw.match(/^(?:room\s*|r)([1-5])\b/i);
    structure = "GH";
    roomCode = `ROOM ${m![1]}`;
    recognized = true;
  }
  // Flower Power Village Bungalows & Tents
  else if (lower.startsWith("inter")) {
    structure = "FP";
    roomCode = "INT";
    recognized = true;
  } else if (lower.startsWith("pent")) {
    structure = "FP";
    roomCode = "PEN";
    recognized = true;
  } else if (lower.startsWith("red")) {
    structure = "FP";
    roomCode = "RED";
    recognized = true;
  } else if (lower.startsWith("yellow") || lower.startsWith("yel")) {
    structure = "FP";
    roomCode = "YEL";
    recognized = true;
  } else if (lower.startsWith("green") || lower.startsWith("gre")) {
    structure = "FP";
    roomCode = "GRE";
    recognized = true;
  } else if (lower.startsWith("lagoon") || lower.startsWith("lagon") || lower.startsWith("lag")) {
    structure = "FP";
    roomCode = "LAG";
    recognized = true;
  } else if (lower.startsWith("camel") || lower.startsWith("cam")) {
    structure = "FP";
    roomCode = "CAM";
    recognized = true;
  } else if (lower.startsWith("extra") || lower.startsWith("ext")) {
    structure = "FP";
    roomCode = "EXT";
    recognized = true;
  }

  return {
    structure,
    roomCode,
    ratePlan,
    hasAc,
    breakfastPax,
    recognized,
  };
}

export function normalizeLegacyRoomCode(rawRoom: string): { structure: VillageStructure; roomCode: string } | null {
  const upper = String(rawRoom || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!upper) return null;
  for (const r of ALL_VILLAGE_ROOMS) {
    if (r.code === upper) return { structure: r.structure, roomCode: r.code };
    if (r.legacyAliases?.includes(upper)) return { structure: r.structure, roomCode: r.code };
  }
  return null;
}

export interface BookingFinancialInput {
  structure: VillageStructure;
  channel: BookingChannel;
  checkIn: string;
  checkOut: string;
  octorateAmount: number;
  breakfastPax: number;
  hasAc: boolean;
  notes?: string;
}

/**
 * Computes exact netGain, grossAmount and roomDailyRate fixing ALL 4 legacy Excel bugs:
 * 1. Always uses the booking's OWN channel commission (never Booking $AB$3 or Agoda $AI$3).
 * 2. AC cost uses the exact net sign: grsGain - (bkfGross + acGross) * (1 - commRate)
 *    (legacy Excel subtracted 1 + 17.2% = 117.2% of AC instead of 1 - commRate!).
 * 3. Website AC is preserved (legacy VBA overwrote BL cell with the amount).
 * 4. Extra room counter in FP stays separate from Yellow.
 */
export function computeBookingFinancials(
  input: BookingFinancialInput,
  config: VillageSeasonConfig
): ComputedBookingFinancials {
  const nights = daysBetween(input.checkIn, input.checkOut);
  const commPct = Number(config.otaCommissions[input.channel] ?? BOOKING_CHANNELS[input.channel].defaultCommissionPct) || 0;
  const commRate = commPct / 100;
  const amount = Number(input.octorateAmount) || 0;
  const bkfPax = Math.max(0, Number(input.breakfastPax) || 0);
  const hasAc = Boolean(input.hasAc);

  const breakfastGross = round2(nights * bkfPax * config.breakfastCost);
  const acGross = round2(nights * (hasAc ? 1 : 0) * config.acBookingCost);
  const excludeFromWee =
    input.structure === "JV" &&
    input.channel === "private" &&
    String(input.notes || "").trim().toUpperCase().startsWith("FPV");

  if (input.channel === "private") {
    const netGain = round2(amount);
    return {
      nights,
      commissionPct: 0,
      grossAmount: netGain,
      grsGain: netGain,
      breakfastGross,
      acGross,
      roomDailyRate: round2(netGain / nights),
      netGain,
      excludeFromWee,
    };
  }

  const channelMeta = BOOKING_CHANNELS[input.channel];
  let grossAmount: number;
  let grsGain: number;

  if (channelMeta.octorateProvidesGross) {
    // Booking.com provides gross -> deduct commission
    grossAmount = round2(amount);
    grsGain = round2(grossAmount * (1 - commRate));
  } else {
    // Other OTAs (Agoda, Airbnb, Expedia, C-Trip, Website) provide net/grsGain
    grsGain = round2(amount);
    grossAmount = round2(grsGain * (1 + commRate));
  }

  const extrasNetDeduction = (breakfastGross + acGross) * (1 - commRate);
  const netGain = round2(grsGain - extrasNetDeduction);
  const roomDailyRate = round2((grossAmount - breakfastGross - acGross) / nights);

  return {
    nights,
    commissionPct: commPct,
    grossAmount,
    grsGain,
    breakfastGross,
    acGross,
    roomDailyRate,
    netGain,
    excludeFromWee,
  };
}

// ============================================================
// 2. MULTI-MONTH PRO-RATA SPLIT ("CAVALLI") — UNLIMITED DURATION
// ============================================================

export function splitBookingAcrossMonths(booking: VillageBookingRecord): BookingMonthlyAllocation[] {
  const start = parseUtcDate(booking.checkIn);
  const end = parseUtcDate(booking.checkOut);
  const totalNights = Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));

  const nightsByPeriod = new Map<string, number>();
  const cursor = new Date(start.getTime());
  for (let i = 0; i < totalNights; i++) {
    const period = toIsoDate(cursor).slice(0, 7);
    nightsByPeriod.set(period, (nightsByPeriod.get(period) || 0) + 1);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const periods = Array.from(nightsByPeriod.keys()).sort();
  const allocations: BookingMonthlyAllocation[] = [];
  let allocatedNet = 0;
  let allocatedGross = 0;

  for (let i = 0; i < periods.length; i++) {
    const period = periods[i];
    const nightsInMonth = nightsByPeriod.get(period)!;
    const isLast = i === periods.length - 1;
    const proRataNetGain = isLast
      ? round2(booking.netGain - allocatedNet)
      : round2((booking.netGain / totalNights) * nightsInMonth);
    const proRataGross = isLast
      ? round2(booking.grossAmount - allocatedGross)
      : round2((booking.grossAmount / totalNights) * nightsInMonth);

    allocatedNet = round2(allocatedNet + proRataNetGain);
    allocatedGross = round2(allocatedGross + proRataGross);

    allocations.push({
      bookingId: booking.id,
      period,
      season: getSeasonForDate(`${period}-01`),
      structure: booking.structure,
      roomCode: booking.roomCode,
      channel: booking.channel,
      nightsInMonth,
      totalNights,
      proRataNetGain,
      proRataGross,
    });
  }

  return allocations;
}

export function computeRoomMonthlyKpis(bookings: VillageBookingRecord[], season: string): RoomMonthlyKpi[] {
  const seasonPeriods = new Set(getSeasonMonths(season).map((m) => m.period));
  const map = new Map<string, { period: string; structure: VillageStructure | "ALL"; roomCode: string; days: number; netGain: number }>();

  const add = (period: string, structure: VillageStructure | "ALL", roomCode: string, days: number, netGain: number) => {
    const key = `${period}|${structure}|${roomCode}`;
    const cur = map.get(key) || { period, structure, roomCode, days: 0, netGain: 0 };
    cur.days += days;
    cur.netGain = round2(cur.netGain + netGain);
    map.set(key, cur);
  };

  for (const b of bookings) {
    const allocs = splitBookingAcrossMonths(b);
    for (const a of allocs) {
      if (!seasonPeriods.has(a.period)) continue;
      add(a.period, a.structure, a.roomCode, a.nightsInMonth, a.proRataNetGain);
      add(a.period, a.structure, "TOTAL", a.nightsInMonth, a.proRataNetGain);
      add(a.period, "ALL", "TOTAL", a.nightsInMonth, a.proRataNetGain);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => a.period.localeCompare(b.period) || a.structure.localeCompare(b.structure) || a.roomCode.localeCompare(b.roomCode))
    .map((x) => ({
      ...x,
      adr: x.days > 0 ? round2(x.netGain / x.days) : 0,
    }));
}

// ============================================================
// 3. ENERGY METERS (17 METERS) — BUG FIXED: JV UNITS = KWH ONLY!
// ============================================================

export function computeEnergyMonth(
  current: EnergyMetersReading,
  previous: EnergyMetersReading | null,
  config: VillageSeasonConfig
): EnergyMonthlyComputed {
  const kwhCost = Number(config.energyCostPerKwh) || 21.4;
  const c = current.meters;
  const p = previous?.meters;
  const warnings: string[] = [];

  const safeDelta = (label: string, currVal: number, prevVal: number | undefined): number => {
    const cv = Number(currVal) || 0;
    const pv = Number(prevVal) || 0;
    if (previous && cv > 0 && cv < pv) {
      warnings.push(`${label}: lettura (${cv}) inferiore al mese precedente (${pv})`);
      return 0;
    }
    return previous ? round2(Math.max(0, cv - pv)) : 0;
  };

  const totSolarCurrent = round2(
    (Number(c.inverter1) || 0) +
      (Number(c.inverter2) || 0) +
      (Number(c.inverter3) || 0) +
      (Number(c.inverter4) || 0)
  );
  const totSolarPrev = p
    ? round2(
        (Number(p.inverter1) || 0) +
          (Number(p.inverter2) || 0) +
          (Number(p.inverter3) || 0) +
          (Number(p.inverter4) || 0)
      )
    : 0;

  const genUnits = safeDelta("1 Generator", c.generator, p?.generator);
  const solarUnits = previous ? safeDelta("2 Solar Total", totSolarCurrent, totSolarPrev) : 0;
  const public1Units = safeDelta("3 Public", c.public1, p?.public1);
  const shopFridgeUnits = safeDelta("4 Shop Fridge", c.shopFridge, p?.shopFridge);
  const shopUnits = safeDelta("5 Shop", c.shop, p?.shop);
  const ghSolarDelta = safeDelta("6 GH Solar", c.ghSolar, p?.ghSolar);
  const ghPublicDelta = safeDelta("7 GH Public", c.ghPublic, p?.ghPublic);
  const ghSolarPublicUnits = round2(ghSolarDelta + ghPublicDelta);
  const inputInverterUnits = safeDelta("8 Input Inverter", c.inputInverter, p?.inputInverter);

  const realSolarUnits = round2(Math.max(0, solarUnits - shopFridgeUnits - inputInverterUnits));
  const solarSavedBaht = round2(realSolarUnits * kwhCost);

  // CRITICAL BUG FIX: legacy Excel added AN (Pool Baht cost!) instead of AM (Pool kWh)!
  const jvBaseUnits = safeDelta("9 Jungle Villas", c.energyJv, p?.energyJv);
  const gardenJvUnits = safeDelta("10 Garden JV", c.gardenJv, p?.gardenJv);
  const poolUnits = safeDelta("11 Pool", c.pool, p?.pool);
  const jvTotalUnits = round2(jvBaseUnits + gardenJvUnits + poolUnits);
  const jvTotalCost = round2(jvTotalUnits * kwhCost);

  const iceUnits = safeDelta("12 Ice Machine", c.ice, p?.ice);
  const public2Units = safeDelta("13 Public 2", c.public2, p?.public2);
  // Yoga meter in legacy Excel was occasionally entered as direct monthly value; treat as delta when previous exists and curr >= prev
  const yogaUnits = previous && (Number(c.yoga) || 0) >= (Number(p?.yoga) || 0)
    ? round2((Number(c.yoga) || 0) - (Number(p?.yoga) || 0))
    : round2(Math.max(0, Number(c.yoga) || 0));
  const saunaUnits = safeDelta("15 Sauna", c.sauna, p?.sauna);
  const houseSpaUnits = safeDelta("16 House SPA", c.houseSpa, p?.houseSpa);

  const public2FpNetCost = round2(Math.max(0, public2Units - yogaUnits) * kwhCost);
  const totalUnitsForPon = round2(genUnits + realSolarUnits + public1Units + jvTotalUnits);
  const totalCostForPon = round2(totalUnitsForPon * kwhCost);

  return {
    period: current.period,
    kwhCost,
    totSolarCurrent,
    genUnits,
    genCost: round2(genUnits * kwhCost),
    solarUnits,
    shopFridgeUnits,
    shopUnits,
    inputInverterUnits,
    realSolarUnits,
    solarSavedBaht,
    public1Units,
    public1Cost: round2(public1Units * kwhCost),
    ghSolarPublicUnits,
    jvBaseUnits,
    gardenJvUnits,
    poolUnits,
    jvTotalUnits,
    jvTotalCost,
    iceUnits,
    iceCost: round2(iceUnits * kwhCost),
    public2Units,
    public2Cost: round2(public2Units * kwhCost),
    yogaUnits,
    yogaCost: round2(yogaUnits * kwhCost),
    saunaUnits,
    saunaCost: round2(saunaUnits * kwhCost),
    houseSpaUnits,
    houseSpaCost: round2(houseSpaUnits * kwhCost),
    public2FpNetCost,
    totalUnitsForPon,
    totalCostForPon,
    warnings,
  };
}

// ============================================================
// 4. DAILY SECTIONS, COSTS, SALARIES & SEASON BALANCE
// ============================================================

export function createEmptyCostsByCode(): Record<VillageCostCode, number> {
  const out = {} as Record<VillageCostCode, number>;
  for (const item of VILLAGE_COST_CODES) out[item.code] = 0;
  return out;
}

export function computeMonthlySectionTotals(
  period: string,
  dailyRecords: VillageDailyRecord[],
  costs: VillageCostRecord[],
  salaries: VillageSalaryEntry[],
  config: VillageSeasonConfig
): MonthlySectionTotals {
  const monthDaily = dailyRecords.filter((d) => d.period === period);
  const monthCosts = costs.filter((c) => c.period === period);
  const monthSalaries = salaries.filter((s) => s.period === period);

  const rest: RestaurantTotals = {
    incomeFp: 0,
    nBnbFp: 0,
    bnbFpBaht: 0,
    costs: 0,
    outCosts: 0,
    help: 0,
    nFoodStaff: 0,
    foodStaffBaht: 0,
    cash: 0,
    wholesale: 0,
    foodShop: 0,
    workedDays: 0,
    netGain: 0,
    incomeForPon: 0,
  };

  const act: ActivitiesTotals = {
    massage: 0,
    sauna: 0,
    iceBath: 0,
    gym: 0,
    yoga: 0,
    pilates: 0,
    qiGong: 0,
    x1: 0,
    x2: 0,
    x3: 0,
    total: 0,
  };

  const extra: ExtraTotals = {
    acGross: 0,
    acNetGain: 0,
    laundry: 0,
    motorbike: 0,
    tickets: 0,
    ganjaIn: 0,
    ganjaOut: 0,
    ganjaGain: 0,
    tukTuk: 0,
    activitiesTotal: 0,
  };

  const mkt: MarketTotals = {
    income: 0,
    home: 0,
    tickets: 0,
    rents: 0,
    xtr20: 0,
    costs: 0,
    outCost: 0,
    cash: 0,
    workedDays: 0,
    gain: 0,
  };

  for (const d of monthDaily) {
    const r = d.restaurant || {};
    const incFp = Number(r.incomeFp) || 0;
    rest.incomeFp += incFp;
    if (incFp > 0) rest.workedDays += 1;
    rest.nBnbFp += Number(r.nBnbFp) || 0;
    rest.costs += Number(r.costs) || 0;
    rest.outCosts += Number(r.outCosts) || 0;
    rest.help += Number(r.help) || 0;
    rest.nFoodStaff += Number(r.nFoodStaff) || 0;
    rest.cash += Number(r.cash) || 0;
    rest.wholesale += Number(r.wholesale) || 0;
    rest.foodShop += Number(r.foodShop) || 0;

    const e = d.extra || {};
    extra.acGross += Number(e.ac) || 0;
    extra.laundry += Number(e.laundry) || 0;
    extra.motorbike += Number(e.motorbike) || 0;
    extra.tickets += Number(e.tickets) || 0;
    extra.ganjaIn += Number(e.ganjaIn) || 0;
    extra.ganjaOut += Number(e.ganjaOut) || 0;
    extra.tukTuk += Number(e.tukTuk) || 0;

    const a = d.activities || {};
    act.massage += Number(a.massage) || 0;
    act.sauna += Number(a.sauna) || 0;
    act.iceBath += Number(a.iceBath) || 0;
    act.gym += Number(a.gym) || 0;
    act.yoga += Number(a.yoga) || 0;
    act.pilates += Number(a.pilates) || 0;
    act.qiGong += Number(a.qiGong) || 0;
    act.x1 += Number(a.x1) || 0;
    act.x2 += Number(a.x2) || 0;
    act.x3 += Number(a.x3) || 0;

    const m = d.market || {};
    const mInc = Number(m.income) || 0;
    mkt.income += mInc;
    if (mInc > 0) mkt.workedDays += 1;
    mkt.home += Number(m.home) || 0;
    mkt.tickets += Number(m.tickets) || 0;
    mkt.rents += Number(m.rents) || 0;
    mkt.xtr20 += Number(m.xtr20) || 0;
    mkt.costs += Number(m.costs) || 0;
    mkt.outCost += Number(m.outCost) || 0;
    mkt.cash += Number(m.cash) || 0;
  }

  rest.incomeFp = round2(rest.incomeFp);
  rest.bnbFpBaht = round2(rest.nBnbFp * config.restaurantBnbRate);
  rest.costs = round2(rest.costs);
  rest.outCosts = round2(rest.outCosts);
  rest.help = round2(rest.help);
  rest.foodStaffBaht = round2(rest.nFoodStaff * config.foodStaffRate);
  rest.cash = round2(rest.cash);
  rest.wholesale = round2(rest.wholesale);
  rest.foodShop = round2(rest.foodShop);
  rest.incomeForPon = round2(rest.incomeFp - rest.costs - rest.outCosts - rest.help);
  rest.netGain = round2(rest.incomeFp + rest.bnbFpBaht - rest.costs - rest.outCosts - rest.help - rest.foodStaffBaht);

  act.total = round2(
    act.massage + act.sauna + act.iceBath + act.gym + act.yoga + act.pilates + act.qiGong + act.x1 + act.x2 + act.x3
  );

  extra.acGross = round2(extra.acGross);
  extra.acNetGain = round2(
    extra.acGross - (extra.acGross / (config.acExtraPriceDivisor || 40)) * config.energyCostPerKwh
  );
  extra.laundry = round2(extra.laundry);
  extra.motorbike = round2(extra.motorbike);
  extra.tickets = round2(extra.tickets);
  extra.ganjaIn = round2(extra.ganjaIn);
  extra.ganjaOut = round2(extra.ganjaOut);
  extra.ganjaGain = round2(extra.ganjaIn - extra.ganjaOut);
  extra.tukTuk = round2(extra.tukTuk);
  extra.activitiesTotal = act.total;

  mkt.income = round2(mkt.income);
  mkt.costs = round2(mkt.costs);
  mkt.outCost = round2(mkt.outCost);
  mkt.gain = round2(mkt.income - mkt.costs - mkt.outCost);

  const costsByCode = createEmptyCostsByCode();
  for (const c of monthCosts) {
    if (costsByCode[c.code] !== undefined) {
      costsByCode[c.code] = round2(costsByCode[c.code] + (Number(c.amount) || 0));
    }
  }

  const salaryByDept: Record<StaffDepartment, number> = { FP: 0, JV: 0, SPA: 0 };
  for (const s of monthSalaries) {
    const dept: StaffDepartment = s.department === "JV" || s.department === "SPA" ? s.department : "FP";
    salaryByDept[dept] = round2(salaryByDept[dept] + (Number(s.amount) || 0));
  }
  const salaryTotal = round2(salaryByDept.FP + salaryByDept.JV + salaryByDept.SPA);

  return {
    period,
    restaurant: rest,
    extra,
    activities: act,
    market: mkt,
    costsByCode,
    salaryByDept,
    salaryTotal,
  };
}

function emptyHalf(label: "high" | "low" | "year"): SeasonBalanceHalf {
  return {
    label,
    workedDays: 0,
    accommodations: { fp: 0, gh: 0, jvFull: 0, jvHalf: 0, total: 0 },
    restaurant: {
      incomeFp: 0,
      nBnbFp: 0,
      bnbFpBaht: 0,
      costs: 0,
      outCosts: 0,
      help: 0,
      nFoodStaff: 0,
      foodStaffBaht: 0,
      cash: 0,
      wholesale: 0,
      foodShop: 0,
      workedDays: 0,
      netGain: 0,
      incomeForPon: 0,
    },
    extra: {
      acGross: 0,
      acNetGain: 0,
      laundry: 0,
      motorbike: 0,
      tickets: 0,
      ganjaIn: 0,
      ganjaOut: 0,
      ganjaGain: 0,
      tukTuk: 0,
      activitiesTotal: 0,
    },
    activities: {
      massage: 0,
      sauna: 0,
      iceBath: 0,
      gym: 0,
      yoga: 0,
      pilates: 0,
      qiGong: 0,
      x1: 0,
      x2: 0,
      x3: 0,
      total: 0,
    },
    market: {
      income: 0,
      home: 0,
      tickets: 0,
      rents: 0,
      xtr20: 0,
      costs: 0,
      outCost: 0,
      cash: 0,
      workedDays: 0,
      gain: 0,
    },
    grossIncomeAll: 0,
    grossIncomeAllEur: 0,
    grossIncomeFpOnly: 0,
    grossIncomeFpOnlyEur: 0,
    costs: {
      ordinary: 0,
      maintFp: 0,
      devFp: 0,
      maintGh: 0,
      devGh: 0,
      costsJvFull: 0,
      costsJvHalf: 0,
      devJvFull: 0,
      devJvHalf: 0,
      foodStaff: 0,
      diesel: 0,
      energyFp: 0,
      public2Fp: 0,
      energyJvHalf: 0,
      water: 0,
      accounting: 0,
      nomineeFp: 0,
      salaryFp: 0,
      salaryJv: 0,
      salarySpa: 0,
      salaryTotal: 0,
      totalAllCosts: 0,
      totalNoDev: 0,
    },
    netGainAll: 0,
    netGainAllEur: 0,
    netGainNoDev: 0,
    netGainNoDevEur: 0,
  };
}

function finalizeHalf(h: SeasonBalanceHalf, fx: number): SeasonBalanceHalf {
  const rate = fx > 0 ? fx : 37.2;
  h.accommodations.fp = round2(h.accommodations.fp);
  h.accommodations.gh = round2(h.accommodations.gh);
  h.accommodations.jvFull = round2(h.accommodations.jvFull);
  h.accommodations.jvHalf = round2(h.accommodations.jvFull * 0.5);
  h.accommodations.total = round2(h.accommodations.fp + h.accommodations.gh + h.accommodations.jvHalf);

  h.grossIncomeAll = round2(
    h.market.income +
      h.restaurant.incomeFp +
      h.restaurant.bnbFpBaht +
      h.accommodations.fp +
      h.accommodations.gh +
      h.accommodations.jvHalf +
      h.extra.acNetGain +
      h.extra.laundry +
      h.extra.motorbike +
      h.extra.tickets +
      h.extra.ganjaGain +
      h.extra.tukTuk +
      h.activities.total
  );
  h.grossIncomeAllEur = round2(h.grossIncomeAll / rate);

  h.grossIncomeFpOnly = round2(
    h.market.income +
      h.restaurant.incomeFp +
      h.restaurant.bnbFpBaht +
      h.extra.acNetGain +
      h.extra.laundry +
      h.extra.motorbike +
      h.extra.tickets +
      h.extra.ganjaGain +
      h.extra.tukTuk +
      h.activities.total
  );
  h.grossIncomeFpOnlyEur = round2(h.grossIncomeFpOnly / rate);

  h.costs.costsJvHalf = round2(h.costs.costsJvFull * 0.5);
  h.costs.devJvHalf = round2(h.costs.devJvFull * 0.5);
  h.costs.salaryTotal = round2(h.costs.salaryFp + h.costs.salaryJv + h.costs.salarySpa);

  // FIXED BUGS: no double counting of COSTS-JV, WATER is NOT called RED JOBS, SALARY never double-counts Low Season!
  h.costs.totalAllCosts = round2(
    h.market.costs +
      h.market.outCost +
      h.restaurant.costs +
      h.restaurant.outCosts +
      h.restaurant.help +
      h.costs.ordinary +
      h.costs.maintFp +
      h.costs.devFp +
      h.costs.maintGh +
      h.costs.devGh +
      h.costs.costsJvHalf +
      h.costs.devJvHalf +
      h.costs.foodStaff +
      h.costs.diesel +
      h.costs.energyFp +
      h.costs.public2Fp +
      h.costs.energyJvHalf +
      h.costs.water +
      h.costs.accounting +
      h.costs.nomineeFp +
      h.costs.salaryTotal
  );

  h.costs.totalNoDev = round2(
    h.costs.totalAllCosts - h.costs.devFp - h.costs.devGh - h.costs.devJvHalf
  );

  h.netGainAll = round2(h.grossIncomeAll - h.costs.totalAllCosts);
  h.netGainAllEur = round2(h.netGainAll / rate);
  h.netGainNoDev = round2(h.grossIncomeAll - h.costs.totalNoDev);
  h.netGainNoDevEur = round2(h.netGainNoDev / rate);
  return h;
}

export function computeSeasonBalance(
  season: string,
  bookings: VillageBookingRecord[],
  dailyRecords: VillageDailyRecord[],
  costs: VillageCostRecord[],
  salaries: VillageSalaryEntry[],
  config: VillageSeasonConfig
): SeasonBalanceReport {
  const months = getSeasonMonths(season);
  const kpis = computeRoomMonthlyKpis(bookings, season);
  const high = emptyHalf("high");
  const low = emptyHalf("low");

  const accumulate = (target: SeasonBalanceHalf, mPeriod: string) => {
    const t = computeMonthlySectionTotals(mPeriod, dailyRecords, costs, salaries, config);
    target.workedDays += t.restaurant.workedDays;

    for (const k of kpis) {
      if (k.period !== mPeriod || k.roomCode !== "TOTAL") continue;
      if (k.structure === "FP") target.accommodations.fp += k.netGain;
      if (k.structure === "GH") target.accommodations.gh += k.netGain;
      if (k.structure === "JV") target.accommodations.jvFull += k.netGain;
    }

    (Object.keys(target.restaurant) as Array<keyof RestaurantTotals>).forEach((k) => {
      target.restaurant[k] = round2(target.restaurant[k] + t.restaurant[k]);
    });
    (Object.keys(target.extra) as Array<keyof ExtraTotals>).forEach((k) => {
      target.extra[k] = round2(target.extra[k] + t.extra[k]);
    });
    (Object.keys(target.activities) as Array<keyof ActivitiesTotals>).forEach((k) => {
      target.activities[k] = round2(target.activities[k] + t.activities[k]);
    });
    (Object.keys(target.market) as Array<keyof MarketTotals>).forEach((k) => {
      target.market[k] = round2(target.market[k] + t.market[k]);
    });

    target.costs.ordinary = round2(target.costs.ordinary + t.costsByCode.ORDINARY);
    target.costs.maintFp = round2(target.costs.maintFp + t.costsByCode["MAINT-FP"]);
    target.costs.devFp = round2(target.costs.devFp + t.costsByCode["DEV-FP"]);
    target.costs.maintGh = round2(target.costs.maintGh + t.costsByCode["MAINT-GH"]);
    target.costs.devGh = round2(target.costs.devGh + t.costsByCode["DEV-GH"]);
    target.costs.costsJvFull = round2(target.costs.costsJvFull + t.costsByCode["COSTS-JV"]);
    target.costs.devJvFull = round2(target.costs.devJvFull + t.costsByCode["DEV-JV"]);
    target.costs.foodStaff = round2(target.costs.foodStaff + t.restaurant.foodStaffBaht);
    target.costs.diesel = round2(target.costs.diesel + t.costsByCode.DIESEL);
    target.costs.energyFp = round2(target.costs.energyFp + t.costsByCode["ENERGY-FP"]);
    target.costs.public2Fp = round2(target.costs.public2Fp + t.costsByCode["PUBLIC-2"]);
    target.costs.energyJvHalf = round2(target.costs.energyJvHalf + t.costsByCode["ENERGY-JV"] * 0.5);
    target.costs.water = round2(target.costs.water + t.costsByCode.WATER);
    target.costs.accounting = round2(target.costs.accounting + t.costsByCode.ACCOUNT);
    target.costs.nomineeFp = round2(target.costs.nomineeFp + t.costsByCode["NOMINEE-FP"]);
    target.costs.salaryFp = round2(target.costs.salaryFp + t.salaryByDept.FP);
    target.costs.salaryJv = round2(target.costs.salaryJv + t.salaryByDept.JV);
    target.costs.salarySpa = round2(target.costs.salarySpa + t.salaryByDept.SPA);
  };

  for (const m of months) {
    accumulate(m.half === "high" ? high : low, m.period);
  }

  const year = emptyHalf("year");
  year.workedDays = high.workedDays + low.workedDays;
  year.accommodations.fp = round2(high.accommodations.fp + low.accommodations.fp);
  year.accommodations.gh = round2(high.accommodations.gh + low.accommodations.gh);
  year.accommodations.jvFull = round2(high.accommodations.jvFull + low.accommodations.jvFull);

  (Object.keys(year.restaurant) as Array<keyof RestaurantTotals>).forEach((k) => {
    year.restaurant[k] = round2(high.restaurant[k] + low.restaurant[k]);
  });
  (Object.keys(year.extra) as Array<keyof ExtraTotals>).forEach((k) => {
    year.extra[k] = round2(high.extra[k] + low.extra[k]);
  });
  (Object.keys(year.activities) as Array<keyof ActivitiesTotals>).forEach((k) => {
    year.activities[k] = round2(high.activities[k] + low.activities[k]);
  });
  (Object.keys(year.market) as Array<keyof MarketTotals>).forEach((k) => {
    year.market[k] = round2(high.market[k] + low.market[k]);
  });

  (Object.keys(year.costs) as Array<keyof SeasonBalanceHalf["costs"]>).forEach((k) => {
    year.costs[k] = round2(high.costs[k] + low.costs[k]);
  });

  return {
    season,
    exchangeRateEur: config.exchangeRateEur,
    high: finalizeHalf(high, config.exchangeRateEur),
    low: finalizeHalf(low, config.exchangeRateEur),
    year: finalizeHalf(year, config.exchangeRateEur),
  };
}

// ============================================================
// 5. OFFICIAL PARTNER INVOICES (PON, WEE, SPA) — ALL BUGS FIXED
// ============================================================

export function computePonInvoice(params: {
  period: string;
  season: string;
  sectionTotals: MonthlySectionTotals;
  fpRoomNetGain: number;
  energy: EnergyMonthlyComputed;
  config: VillageSeasonConfig;
  activeDevInvestments?: DevInvestmentRecord[];
  adjustments?: PonInvoiceAdjustments;
}): PonInvoiceCalc {
  const {
    period,
    season,
    sectionTotals: t,
    fpRoomNetGain,
    energy,
    config,
    activeDevInvestments = [],
    adjustments,
  } = params;
  const rules = config.partnerRules;

  // FIXED BUG: legacy Excel summed col F (Tickets) TWICE and skipped col G (Ganja)!
  const incomeExtra = round2(
    t.extra.laundry + t.extra.motorbike + t.extra.tukTuk + t.extra.tickets + t.extra.ganjaGain
  );
  const rawIncomes = {
    bungalowsFp: round2(fpRoomNetGain),
    restaurant: t.restaurant.incomeForPon,
    market: t.market.gain,
    extra: incomeExtra,
    total: 0,
  };
  rawIncomes.total = round2(
    rawIncomes.bungalowsFp + rawIncomes.restaurant + rawIncomes.market + rawIncomes.extra
  );

  const cut = (val: number, pct?: number) => {
    const p = Number(pct) || 0;
    if (p === 0) return round2(val);
    return round2(val * (1 - p / 100));
  };

  const incomes = {
    bungalowsFp: cut(rawIncomes.bungalowsFp, adjustments?.bungalowsCutPct),
    restaurant: cut(rawIncomes.restaurant, adjustments?.restaurantCutPct),
    market: cut(rawIncomes.market, adjustments?.marketCutPct),
    extra: cut(rawIncomes.extra, adjustments?.extraCutPct),
    total: 0,
  };
  incomes.total = round2(incomes.bungalowsFp + incomes.restaurant + incomes.market + incomes.extra);

  const salaryNet = round2(t.salaryTotal * rules.ponSalaryMultiplier);
  const electricityCost = round2(energy.totalUnitsForPon * config.energyCostPerKwh);
  const ordinaryCosts = t.costsByCode.ORDINARY;
  const foodStaff = t.restaurant.foodStaffBaht;
  const extraCost = round2(Math.max(0, Number(adjustments?.extraCostAmount) || 0));
  const ordinaryPlusFoodStaff = round2(ordinaryCosts + foodStaff + extraCost);
  const maintenanceFp = t.costsByCode["MAINT-FP"];
  const accountingCosts = t.costsByCode.ACCOUNT; // Excluded self NOMINEE-FP to avoid circular reference

  const costs = {
    salaryRaw: t.salaryTotal,
    salaryMultiplier: rules.ponSalaryMultiplier,
    salaryNet,
    electricityUnits: energy.totalUnitsForPon,
    electricityCost,
    ordinaryCosts,
    foodStaff,
    ordinaryPlusFoodStaff,
    maintenanceFp,
    accountingCosts,
    total: round2(salaryNet + electricityCost + ordinaryPlusFoodStaff + maintenanceFp + accountingCosts),
  };

  const exemptDevAmount = rules.ponExemptDevInvestments
    ? round2(
        activeDevInvestments
          .filter((inv) => inv.active && inv.recoveredAmount < inv.totalCost)
          .reduce((s, inv) => s + Math.max(0, inv.totalCost - inv.recoveredAmount), 0)
      )
    : 0;

  const netVillageIncome = round2(incomes.total - costs.total);
  const commissionBase = Math.max(0, netVillageIncome - exemptDevAmount);
  const commissionAmount = round2(
    (netVillageIncome >= 0 ? commissionBase : netVillageIncome) * (rules.ponCommissionPct / 100)
  );

  return {
    partner: "PON",
    period,
    season,
    invoiceNumber: formatInvoiceNumber(period),
    buddhistYear: getBuddhistYear(period),
    incomes,
    rawIncomes,
    adjustments,
    costs,
    exemptDevAmount,
    netVillageIncome,
    commissionPct: rules.ponCommissionPct,
    commissionAmount,
  };
}

function formatDmy(iso: string): string {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function computeWeeInvoice(params: {
  period: string;
  season: string;
  bookings: VillageBookingRecord[];
  sectionTotals: MonthlySectionTotals;
  energy: EnergyMonthlyComputed;
  config: VillageSeasonConfig;
  openingCashBalance: number;
  modeOverride?: "checkin_month" | "prorata";
  monthlyCosts?: VillageCostRecord[];
  monthlySalaries?: VillageSalaryEntry[];
  adjustments?: WeeInvoiceAdjustments;
}): WeeInvoiceCalc {
  const {
    period,
    season,
    bookings,
    sectionTotals: t,
    energy,
    config,
    openingCashBalance,
    modeOverride,
    monthlyCosts = [],
    monthlySalaries = [],
    adjustments,
  } = params;
  const rules = config.partnerRules;
  const mode = modeOverride || rules.weeBookingMode;
  const effectiveDiscountPct =
    adjustments?.roomsDiscountPct !== undefined
      ? Number(adjustments.roomsDiscountPct) || 0
      : Number(rules.weeInvoiceDiscountPct) || 0;
  const discountFactor = (100 - effectiveDiscountPct) / 100;

  const details: WeeBookingDetailRow[] = [];

  for (const b of bookings) {
    if (b.structure !== "JV") continue;
    if (b.excludeFromWee) continue;

    if (mode === "checkin_month") {
      if (b.checkIn.slice(0, 7) !== period) continue;
      const days = b.nights;
      const dailyGross = days > 0 ? round2((b.netGain / days) * discountFactor) : 0;
      const netGain = round2(dailyGross * days);
      details.push({
        bookingId: b.id,
        channel: b.channel,
        channelLabel: BOOKING_CHANNELS[b.channel].label,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        roomCode: b.roomCode,
        bookingCode: b.bookingCode,
        guestName: b.guestName,
        days,
        dailyGross,
        netGain,
      });
    } else {
      const alloc = splitBookingAcrossMonths(b).find((a) => a.period === period);
      if (!alloc) continue;
      const dailyGross = alloc.nightsInMonth > 0 ? round2((alloc.proRataNetGain / alloc.nightsInMonth) * discountFactor) : 0;
      const netGain = round2(dailyGross * alloc.nightsInMonth);
      details.push({
        bookingId: b.id,
        channel: b.channel,
        channelLabel: BOOKING_CHANNELS[b.channel].label,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        roomCode: b.roomCode,
        bookingCode: b.bookingCode,
        guestName: b.guestName,
        days: alloc.nightsInMonth,
        dailyGross,
        netGain,
      });
    }
  }

  details.sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.roomCode.localeCompare(b.roomCode));

  const roomsRentalFull = round2(details.reduce((s, d) => s + d.netGain, 0));
  const roomsRentalShare = round2(roomsRentalFull * (rules.weeRoomSharePct / 100));

  const salaryFull = t.salaryByDept.JV;
  const salaryShare = round2(salaryFull * (rules.weeSalarySharePct / 100));

  // Uses FIXED energy.jvTotalUnits (kWh only, never Pool Baht!)
  const electricityUnitsFull = energy.jvTotalUnits;
  const electricityUnitsShare = round2(electricityUnitsFull * (rules.weeElectricitySharePct / 100));
  const electricityCost = round2(electricityUnitsShare * config.energyCostPerKwh);

  const waterCostPerUnit = config.waterCostPerUnit > 0 ? config.waterCostPerUnit : 20;
  const waterUnitsFull = round2(t.costsByCode.WATER / waterCostPerUnit);
  const waterUnitsShare = round2(waterUnitsFull * (rules.weeWaterSharePct / 100));
  const waterCost = round2(waterUnitsShare * waterCostPerUnit);

  const ordinaryFull = t.costsByCode["COSTS-JV"];
  const ordinaryShare = round2(ordinaryFull * (rules.weeOrdinarySharePct / 100));

  const constructionFull = t.costsByCode["DEV-JV"];
  const constructionShare = round2(constructionFull * (rules.weeConstructionSharePct / 100));

  const totalCosts = round2(salaryShare + electricityCost + waterCost + ordinaryShare + constructionShare);
  const gainWithoutConstructions = round2(roomsRentalShare - (salaryShare + electricityCost + waterCost + ordinaryShare));
  const totalNetGain = round2(roomsRentalShare - totalCosts);

  const transfersOut = t.costsByCode["TRSFR-OUT-WEE"];
  const transfersIn = t.costsByCode["TRSFR-IN-WEE"];
  const transfersNet = round2(transfersIn - transfersOut);
  const closingCashBalance = round2(openingCashBalance + totalNetGain - transfersOut + transfersIn);

  const monthAbbr = getMonthAbbr(period);
  const costItems: PartnerCostLineItem[] = [
    ...monthlyCosts
      .filter((c) => c.period === period && (c.code === "COSTS-JV" || c.code === "DEV-JV"))
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
      .map((c) => ({
        date: formatDmy(c.entryDate),
        description: c.description,
        amount: round2(c.amount),
      })),
    ...monthlySalaries
      .filter((s) => s.period === period && s.department === "JV")
      .sort((a, b) => a.staffName.localeCompare(b.staffName))
      .map((s) => ({
        date: `Month: ${monthAbbr}`,
        description: `Salary 100% ${s.staffName.toUpperCase()}`,
        amount: round2(s.amount),
      })),
  ];

  const transferItems: PartnerTransferLineItem[] = monthlyCosts
    .filter((c) => c.period === period && (c.code === "TRSFR-OUT-WEE" || c.code === "TRSFR-IN-WEE"))
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
    .map((c) => {
      const direction: "in" | "out" = c.code === "TRSFR-IN-WEE" ? "in" : "out";
      const amt = Math.abs(round2(c.amount));
      return {
        date: formatDmy(c.entryDate),
        description: c.description,
        amount: direction === "out" ? -amt : amt,
        direction,
      };
    });

  return {
    partner: "WEE",
    period,
    season,
    invoiceNumber: formatInvoiceNumber(period),
    buddhistYear: getBuddhistYear(period),
    mode,
    invoiceDiscountPct: effectiveDiscountPct,
    details,
    roomsRentalFull,
    roomsRentalShare,
    costs: {
      salaryFull,
      salaryShare,
      electricityUnitsFull,
      electricityUnitsShare,
      electricityCost,
      waterUnitsFull,
      waterUnitsShare,
      waterCost,
      ordinaryFull,
      ordinaryShare,
      constructionFull,
      constructionShare,
      total: totalCosts,
    },
    gainWithoutConstructions,
    totalNetGain,
    transfersOut,
    transfersIn,
    transfersNet,
    openingCashBalance: round2(openingCashBalance),
    closingCashBalance,
    costItems,
    transferItems,
    adjustments,
  };
}

export function computeSpaInvoice(params: {
  period: string;
  season: string;
  sectionTotals: MonthlySectionTotals;
  energy: EnergyMonthlyComputed;
  config: VillageSeasonConfig;
  openingCashBalance: number;
  monthlyCosts?: VillageCostRecord[];
  monthlySalaries?: VillageSalaryEntry[];
}): SpaInvoiceCalc {
  const {
    period,
    season,
    sectionTotals: t,
    energy,
    config,
    openingCashBalance,
    monthlyCosts = [],
    monthlySalaries = [],
  } = params;
  const rules = config.partnerRules;
  const kwhCost = config.energyCostPerKwh;
  const waterCostPerUnit = config.waterCostPerUnit > 0 ? config.waterCostPerUnit : 20;
  const includeLegacy = Boolean(rules.spaIncludeLegacyItems || config.enabledModules?.spaLegacy);

  const incomes = {
    activities: includeLegacy ? round2(t.activities.total) : 0,
    retreats: 0,
    tukTuk50: includeLegacy ? round2(t.extra.tukTuk * 0.5) : 0,
    total: 0,
  };
  incomes.total = round2(incomes.activities + incomes.retreats + incomes.tukTuk50);

  const salaryFull = t.salaryByDept.SPA;
  const salaryShare = round2(salaryFull * (rules.spaSalarySharePct / 100));

  // FIXED BUG: legacy Excel linked D21 to P24 (Shop kWh) instead of P21 (Water units)!
  const waterUnitsFull = round2(t.costsByCode.WATER / waterCostPerUnit);
  const waterUnitsShare = round2(waterUnitsFull * (rules.spaWaterSharePct / 100));
  const waterCost = round2(waterUnitsShare * waterCostPerUnit);

  const yogaSaunaUnitsFull = includeLegacy ? round2(energy.yogaUnits + energy.saunaUnits) : 0;
  const yogaSaunaUnitsShare = round2(yogaSaunaUnitsFull * 0.5);
  const yogaSaunaCost50 = round2(yogaSaunaUnitsShare * kwhCost);

  const iceUnitsFull = energy.iceUnits;
  const iceUnitsShare = round2(iceUnitsFull * (rules.spaIceSharePct / 100));
  const iceCost50 = round2(iceUnitsShare * kwhCost);

  const shopUnitsFull = energy.shopUnits;
  const shopUnitsShare = round2(shopUnitsFull * (rules.spaShopSharePct / 100));
  const shopCost50 = round2(shopUnitsShare * kwhCost);

  const fridgeUnitsFull = energy.shopFridgeUnits;
  const fridgeUnitsShare = round2(fridgeUnitsFull * (rules.spaFridgeSharePct / 100));
  const fridgeGrossCost = round2(fridgeUnitsShare * kwhCost);
  // Matches INVOICE SPA R25: fridge cost minus 50% Ice Machine
  const fridgeNetCost = round2(fridgeGrossCost - iceCost50);

  const ordinaryFull = t.costsByCode["COSTS-SPA"];
  const ordinaryShare = round2(ordinaryFull * (rules.spaOrdinarySharePct / 100));

  const constructionFull = includeLegacy ? t.costsByCode["DEV-SPA"] : 0;
  const constructionShare = round2(constructionFull * 0.5);

  const foodFull = t.restaurant.foodShop;
  const foodShare = round2(foodFull * (rules.spaFoodSharePct / 100));

  // Matches INVOICE SPA R29: includes optional legacy Yoga/Sauna & Construction when enabled
  const totalCosts = round2(
    salaryShare +
      waterCost +
      yogaSaunaCost50 +
      shopCost50 +
      fridgeNetCost +
      ordinaryShare +
      constructionShare +
      foodShare
  );
  const totalWithoutUtilities = round2(-(salaryShare + waterCost + ordinaryShare));
  const gainWithoutConstructions = round2(incomes.total - (totalCosts - constructionShare));
  const totalNetGain = round2(incomes.total - totalCosts);

  const transfersIn = t.costsByCode["TRSFR-IN-SPA"];
  const transfersOut = t.costsByCode["TRSFR-OUT-SPA"];
  const transfersNet = round2(transfersIn - transfersOut);
  const closingCashBalance = round2(openingCashBalance + totalNetGain + transfersNet);

  const monthAbbr = getMonthAbbr(period);
  const costItems: PartnerCostLineItem[] = [
    ...monthlyCosts
      .filter((c) => c.period === period && (c.code === "COSTS-SPA" || c.code === "DEV-SPA"))
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
      .map((c) => ({
        date: formatDmy(c.entryDate),
        description: c.description,
        amount: round2(c.amount),
      })),
    ...monthlySalaries
      .filter((s) => s.period === period && s.department === "SPA")
      .sort((a, b) => a.staffName.localeCompare(b.staffName))
      .map((s) => ({
        date: `Month: ${monthAbbr}`,
        description: `Salary ${s.staffName.toUpperCase()}`,
        amount: round2(s.amount),
      })),
  ];
  if (energy.iceUnits > 0) {
    costItems.push({
      date: `Month: ${monthAbbr}`,
      description: "ENERGY ICE 50%",
      amount: round2(energy.iceUnits * 0.5),
    });
  }

  const transferItems: PartnerTransferLineItem[] = monthlyCosts
    .filter((c) => c.period === period && (c.code === "TRSFR-OUT-SPA" || c.code === "TRSFR-IN-SPA"))
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
    .map((c) => {
      const direction: "in" | "out" = c.code === "TRSFR-IN-SPA" ? "in" : "out";
      const amt = Math.abs(round2(c.amount));
      return {
        date: formatDmy(c.entryDate),
        description: c.description,
        amount: direction === "out" ? -amt : amt,
        direction,
      };
    });

  return {
    partner: "SPA",
    period,
    season,
    invoiceNumber: formatInvoiceNumber(period),
    buddhistYear: getBuddhistYear(period),
    incomes,
    costs: {
      salaryFull,
      salaryShare,
      waterUnitsFull,
      waterUnitsShare,
      waterCost,
      yogaSaunaUnitsFull,
      yogaSaunaUnitsShare,
      yogaSaunaCost50,
      iceUnitsFull,
      iceUnitsShare,
      iceCost50,
      shopUnitsFull,
      shopUnitsShare,
      shopCost50,
      fridgeUnitsFull,
      fridgeUnitsShare,
      fridgeGrossCost,
      fridgeNetCost,
      ordinaryFull,
      ordinaryShare,
      constructionFull,
      constructionShare,
      foodFull,
      foodShare,
      total: totalCosts,
    },
    totalWithoutUtilities,
    gainWithoutConstructions,
    totalNetGain,
    transfersIn,
    transfersOut,
    transfersNet,
    openingCashBalance: round2(openingCashBalance),
    closingCashBalance,
    costItems,
    transferItems,
  };
}
