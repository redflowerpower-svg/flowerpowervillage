// src/admin/accounting/lib/accounting-village/constants.ts
var FP_ROOMS = [
  { code: "RED", label: "Red Bungalow", structure: "FP", legacyAliases: ["RED"] },
  { code: "YEL", label: "Yellow Bungalow", structure: "FP", legacyAliases: ["YELLOW", "YEL"] },
  { code: "GRE", label: "Green Bungalow", structure: "FP", legacyAliases: ["GREEN", "GRE"] },
  { code: "LAG", label: "Lagoon Tent", structure: "FP", legacyAliases: ["LAGOON", "LAGON", "LAG"] },
  { code: "CAM", label: "Camel Tent", structure: "FP", legacyAliases: ["CAMEL", "CAM"] },
  { code: "PEN", label: "Villa Penthouse", structure: "FP", legacyAliases: ["PENT", "PENTHOUSE", "PEN"] },
  { code: "INT", label: "Internal Room", structure: "FP", legacyAliases: ["INTER", "INTERNAL", "INT"] },
  { code: "EXT", label: "Extra Room", structure: "FP", legacyAliases: ["EXTRA", "EXT"] }
];
var GH_ROOMS = [
  { code: "ROOM 1", label: "Room 1", structure: "GH", legacyAliases: ["ROOM 1", "R1"] },
  { code: "ROOM 2", label: "Room 2", structure: "GH", legacyAliases: ["ROOM 2", "R2"] },
  { code: "ROOM 3", label: "Room 3", structure: "GH", legacyAliases: ["ROOM 3", "R3"] },
  { code: "ROOM 4", label: "Room 4", structure: "GH", legacyAliases: ["ROOM 4", "R4"] },
  { code: "ROOM 5", label: "Room 5", structure: "GH", legacyAliases: ["ROOM 5", "R5"] },
  { code: "LODGE 1", label: "Lodge 1 (Room 6)", structure: "GH", legacyAliases: ["ROOM 6", "R6", "LODGE 1", "LODGE1"] },
  { code: "LODGE 2", label: "Lodge 2", structure: "GH", legacyAliases: ["LODGE 2", "LODGE2"] }
];
var JV_ROOMS = [
  { code: "JV", label: "Jungle Villa", structure: "JV", legacyAliases: ["J.VILLA", "JV", "JUNGLE VILLA"] },
  { code: "JVL", label: "Jungle Villa Left", structure: "JV", legacyAliases: ["J.VILLA L", "JVL"] },
  { code: "JVR", label: "Jungle Villa Right", structure: "JV", legacyAliases: ["J.VILLA R", "JVR"] },
  { code: "P&L", label: "Peace & Love Villa", structure: "JV", legacyAliases: ["P & L", "P&L"] }
];
var ALL_VILLAGE_ROOMS = [...FP_ROOMS, ...GH_ROOMS, ...JV_ROOMS];
var BOOKING_CHANNELS = {
  private: {
    id: "private",
    shortCode: "P",
    label: "0 - PRIVATE [P]",
    defaultCommissionPct: 0,
    octorateProvidesGross: false,
    colorHex: "#34d399"
  },
  booking: {
    id: "booking",
    shortCode: "B",
    label: "1 - BOOKING [B]",
    defaultCommissionPct: 17.2,
    octorateProvidesGross: true,
    colorHex: "#2563eb"
  },
  agoda: {
    id: "agoda",
    shortCode: "G",
    label: "2 - AGODA [G]",
    defaultCommissionPct: 18,
    octorateProvidesGross: false,
    colorHex: "#8b5cf6"
  },
  airbnb: {
    id: "airbnb",
    shortCode: "A",
    label: "3 - AIRBNB [A]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#f43f5e"
  },
  expedia: {
    id: "expedia",
    shortCode: "E",
    label: "4 - EXPEDIA [E]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#f59e0b"
  },
  ctrip: {
    id: "ctrip",
    shortCode: "C",
    label: "5 - C-TRIP [C]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#06b6d4"
  },
  website: {
    id: "website",
    shortCode: "W",
    label: "6 - WEBSITE [W]",
    defaultCommissionPct: 0,
    octorateProvidesGross: false,
    colorHex: "#84cc16"
  }
};
var VILLAGE_COST_CODES = [
  { code: "ORDINARY", label: "ORDINARY", description: "Spese ordinarie (acqua, motorini, oggetti vari)", partnerTag: "PON", legacyCol: "C" },
  { code: "MAINT-FP", label: "MAINTENANCE FP", description: "Riparazioni strutturali Flower Power", partnerTag: "PON", legacyCol: "D" },
  { code: "DEV-FP", label: "DEVELOP FP", description: "Nuove costruzioni Flower Power", partnerTag: null, legacyCol: "E" },
  { code: "MAINT-GH", label: "MAINTENANCE GH", description: "Riparazioni strutturali GuestHouse", partnerTag: null, legacyCol: "F" },
  { code: "DEV-GH", label: "DEVELOP GH", description: "Nuove costruzioni GuestHouse", partnerTag: null, legacyCol: "G" },
  { code: "COSTS-JV", label: "COSTS JV", description: "Spese generali Jungle Villas", partnerTag: "WEE", legacyCol: "M" },
  { code: "DEV-JV", label: "DEVELOP JV", description: "Nuove costruzioni Jungle Villas", partnerTag: "WEE", legacyCol: "N" },
  { code: "COSTS-SPA", label: "COSTS SPA", description: "Spese anticipate SPA / Valerio", partnerTag: "SPA", legacyCol: "Q" },
  { code: "DEV-SPA", label: "DEVELOP SPA", description: "Nuove costruzioni SPA", partnerTag: "SPA", legacyCol: "R" },
  { code: "ACCOUNT", label: "ACCOUNTING", description: "Spese commercialista e tasse", partnerTag: "PON", legacyCol: "P" },
  { code: "WATER", label: "WATER", description: "Acqua pubblica totale", partnerTag: null, legacyCol: "O" },
  { code: "DIESEL", label: "DIESEL", description: "Gasolio generatore", partnerTag: null, legacyCol: "I" },
  { code: "ENERGY-FP", label: "ENERGY FP", description: "PJ Power Flower Power \u2014 Corrente pubblica", partnerTag: "PON", legacyCol: "L" },
  { code: "ENERGY-JV", label: "ENERGY JV", description: "PJ Power Jungle Villas \u2014 Corrente pubblica", partnerTag: "WEE", legacyCol: "U" },
  { code: "TRSFR-OUT-WEE", label: "TRANSFER OUT WEE", description: "Trasferimento bancario verso Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-IN-WEE", label: "TRANSFER IN WEE", description: "Trasferimento bancario da Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-OUT-SPA", label: "TRANSFER OUT SPA", description: "Trasferimento bancario verso Valerio", partnerTag: "SPA", legacyCol: "J" },
  { code: "TRSFR-IN-SPA", label: "TRANSFER IN SPA", description: "Trasferimento bancario da Valerio", partnerTag: "SPA", legacyCol: "K" },
  { code: "NOMINEE-FP", label: "NOMINEE FP", description: "Commissione 10% Nominee (calcolata da Invoice PON)", partnerTag: "PON", legacyCol: "S" },
  { code: "PUBLIC-2", label: "PUBLIC 2", description: "Quota teorica Public 2 FP (esclusa SPA)", partnerTag: null, legacyCol: "V" }
];
var VILLAGE_COST_CODE_MAP = VILLAGE_COST_CODES.reduce((acc, item) => {
  acc[item.code] = item;
  return acc;
}, {});
var ENERGY_METERS = [
  { key: "generator", number: "1", label: "Generator", group: "other" },
  { key: "inverter1", number: "2A", label: "Inverter 1", group: "solar" },
  { key: "inverter2", number: "2B", label: "Inverter 2", group: "solar" },
  { key: "inverter3", number: "2C", label: "Inverter 3", group: "solar" },
  { key: "inverter4", number: "2D", label: "Inverter 4", group: "solar" },
  { key: "public1", number: "3", label: "Public", group: "public" },
  { key: "shopFridge", number: "4", label: "Shop Fridge", group: "spa" },
  { key: "shop", number: "5", label: "Shop", group: "spa" },
  { key: "ghSolar", number: "6", label: "GH Main / Solar", group: "gh" },
  { key: "ghPublic", number: "7", label: "GH Public", group: "gh" },
  { key: "inputInverter", number: "8", label: "Input Inverter", group: "solar" },
  { key: "energyJv", number: "9", label: "Jungle Villas", group: "jv" },
  { key: "gardenJv", number: "10", label: "Garden JV", group: "jv" },
  { key: "pool", number: "11", label: "Pool", group: "jv" },
  { key: "ice", number: "12", label: "Ice Machine", group: "spa" },
  { key: "public2", number: "13", label: "Public 2", group: "public" },
  { key: "yoga", number: "14", label: "Yoga", group: "spa" },
  { key: "sauna", number: "15", label: "Sauna", group: "spa" },
  { key: "houseSpa", number: "16", label: "House SPA", group: "spa" },
  { key: "extra", number: "17", label: "Extra", group: "other" }
];
var DEFAULT_COST_SHORTCUTS = [
  { code: "ORDINARY", description: "Shipment" },
  { code: "ORDINARY", description: "Parcels" },
  { code: "DEV-FP", description: "Materials Koh Phayam shops" },
  { code: "DEV-FP", description: "Freelancers Burmese Workers" },
  { code: "DEV-FP", description: "Materials Ranong with Pee Toy" },
  { code: "ENERGY-FP", description: "Energy Flower Power", defaultAmount: 9993.8 },
  { code: "ENERGY-FP", description: "Energy Flower Power", defaultAmount: 19988 },
  { code: "ENERGY-FP", description: "Energy Sauna", defaultAmount: 9993.8 },
  { code: "ENERGY-JV", description: "Energy Jungle Villa", defaultAmount: 9993.8 },
  { code: "ENERGY-FP", description: "Energy Lodges", defaultAmount: 9993.8 },
  { code: "WATER", description: "Public Water" }
];
var DEFAULT_KBANK_SUPPLIERS = [
  { bankName: "AOUYPORN BOON", label: "Cigarettes Ranong" },
  { bankName: "MR. MANA THONGYOO", label: "Gong" },
  { bankName: "ARPORN LAWARI", label: "Wall Icecream" },
  { bankName: "MR. WANNAPA PRASONBOON", label: "Pang" },
  { bankName: "MS. UTUMPORN PUTTHAMRONG", label: "Taikak" },
  { bankName: "PHAPIPONG", label: "Mr Gao" },
  { bankName: "MISS SUPANICH DETWATTANADET", label: "Pharmacy" }
];
function createEmptyEnergyMeters() {
  return {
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
    extra: 0
  };
}
function createDefaultSeasonConfig(season) {
  return {
    season,
    exchangeRateEur: 37.2,
    energyCostPerKwh: 21.4,
    waterCostPerUnit: 20,
    breakfastCost: 180,
    restaurantBnbRate: 150,
    foodStaffRate: 100,
    acBookingCost: 180,
    acExtraPriceDivisor: 40,
    dieselTanicheDefault: 6,
    otaCommissions: {
      private: 0,
      booking: 17.2,
      agoda: 18,
      airbnb: 15,
      expedia: 15,
      ctrip: 15,
      website: 0
    },
    partnerRules: {
      ponCommissionPct: 10,
      ponSalaryMultiplier: 0.82,
      ponExemptDevInvestments: false,
      weeRoomSharePct: 50,
      weeSalarySharePct: 50,
      weeElectricitySharePct: 50,
      weeWaterSharePct: 20,
      weeOrdinarySharePct: 50,
      weeConstructionSharePct: 50,
      weeBookingMode: "checkin_month",
      weeInvoiceDiscountPct: 0,
      spaSalarySharePct: 25,
      spaWaterSharePct: 10,
      spaIceSharePct: 50,
      spaShopSharePct: 50,
      spaFridgeSharePct: 100,
      spaOrdinarySharePct: 50,
      spaFoodSharePct: 100,
      spaIncludeLegacyItems: false,
      ponPaymentFooterEn: "",
      ponPaymentFooterTh: "",
      weePaymentFooterEn: "",
      weePaymentFooterTh: "",
      spaPaymentFooterEn: "",
      spaPaymentFooterTh: ""
    },
    enabledModules: {
      market: false,
      diesel: false,
      ganja: false,
      tukTuk: false,
      activitiesExtras: false,
      spaLegacy: false
    },
    costShortcuts: [...DEFAULT_COST_SHORTCUTS],
    kbankSuppliers: [...DEFAULT_KBANK_SUPPLIERS]
  };
}
var MONTH_ABBRS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
var MONTH_NAMES_EN = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER"
];
function getSeasonForDate(isoDate) {
  const clean = String(isoDate || "").slice(0, 10);
  const year = Number.parseInt(clean.slice(0, 4), 10);
  const month = Number.parseInt(clean.slice(5, 7), 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    throw new Error(`Invalid ISO date for season calculation: ${isoDate}`);
  }
  const startYear = month >= 11 ? year : year - 1;
  const endYearShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endYearShort}`;
}
function getSeasonForPeriod(period) {
  return getSeasonForDate(`${period.slice(0, 7)}-01`);
}
function parseSeasonStartYear(season) {
  const m = String(season || "").match(/^(\d{4})[-/](\d{2}|\d{4})$/);
  if (!m) throw new Error(`Invalid season format: ${season} (expected YYYY-YY)`);
  return Number.parseInt(m[1], 10);
}
function getSeasonMonths(season) {
  const startYear = parseSeasonStartYear(season);
  const order = [
    { month: 11, offset: 0, half: "high" },
    { month: 12, offset: 0, half: "high" },
    { month: 1, offset: 1, half: "high" },
    { month: 2, offset: 1, half: "high" },
    { month: 3, offset: 1, half: "high" },
    { month: 4, offset: 1, half: "high" },
    { month: 5, offset: 1, half: "low" },
    { month: 6, offset: 1, half: "low" },
    { month: 7, offset: 1, half: "low" },
    { month: 8, offset: 1, half: "low" },
    { month: 9, offset: 1, half: "low" },
    { month: 10, offset: 1, half: "low" }
  ];
  return order.map(({ month, offset, half }) => {
    const year = startYear + offset;
    return {
      period: `${year}-${String(month).padStart(2, "0")}`,
      year,
      month,
      abbr: MONTH_ABBRS[month - 1],
      nameEn: MONTH_NAMES_EN[month - 1],
      half
    };
  });
}
function getPreviousPeriod(period) {
  const m = String(period || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error(`Invalid period format: ${period}`);
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}
function getMonthAbbr(period) {
  const month = Number.parseInt(String(period || "").slice(5, 7), 10);
  return MONTH_ABBRS[month - 1] || "";
}
function formatInvoiceNumber(period) {
  const m = String(period || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return "";
  return `00${m[2]}/${m[1].slice(-2)}`;
}
function getBuddhistYear(period) {
  const year = Number.parseInt(String(period || "").slice(0, 4), 10);
  return Number.isFinite(year) ? year + 543 : 0;
}
function normalizeSeasonLabel(raw) {
  const m = String(raw || "").match(/(\d{4})[-/](\d{2}|\d{4})/);
  if (!m) return raw.trim();
  const startYear = m[1];
  const endShort = m[2].slice(-2);
  return `${startYear}-${endShort}`;
}
function getPreviousSeason(season) {
  const startYear = parseSeasonStartYear(season);
  return `${startYear - 1}-${String(startYear).slice(-2)}`;
}

// server/accounting/supabaseAdmin.ts
import { createClient } from "@supabase/supabase-js";

// server/accounting/envLoader.ts
import fs from "fs";
import path from "path";
var MANAGED_KEYS = [
  "VITE_SUPABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GOOGLE_SHEET_SYNC_URL",
  "GOOGLE_SHEET_SYNC_SECRET",
  "DRIVE_ACCOUNTING_ROOT",
  "DRIVE_PIZZA_ROOT",
  "DRIVE_PON_ROOT",
  "OMISE_SECRET_KEY",
  "OMISE_LIVE_SECRET_KEY",
  "LOYVERSE_API_TOKEN",
  "PIZZERIA_GMAIL_BRIDGE_URL",
  "PIZZERIA_GMAIL_BRIDGE_SECRET",
  "KBANK_GMAIL_BRIDGE_URL",
  "KBANK_GMAIL_BRIDGE_SECRET",
  "TELEGRAM_VILLAGE_BOT_TOKEN",
  "TELEGRAM_VILLAGE_CHAT_ID"
];
var FALLBACK_FROM_RED_UTILITIES = /* @__PURE__ */ new Set([
  "GOOGLE_SHEET_SYNC_URL",
  "GOOGLE_SHEET_SYNC_SECRET",
  "DRIVE_ACCOUNTING_ROOT",
  "DRIVE_PIZZA_ROOT",
  "DRIVE_PON_ROOT"
]);
var cachedEnv = null;
function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"') || val.startsWith("'") && val.endsWith("'")) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}
function loadAccountingEnv() {
  if (cachedEnv) return cachedEnv;
  const projectEnvPath = path.join(process.cwd(), ".env.local");
  const fallbackEnvPath = path.resolve(process.cwd(), "..", "red-utilities-apps", ".env.local");
  const localParsed = parseEnvFile(projectEnvPath);
  const fallbackParsed = parseEnvFile(fallbackEnvPath);
  const resolved = {};
  for (const key of MANAGED_KEYS) {
    const fromProcess = (process.env[key] || "").trim();
    const fromLocal = (localParsed[key] || "").trim();
    const fromFallback = FALLBACK_FROM_RED_UTILITIES.has(key) ? (fallbackParsed[key] || "").trim() : "";
    resolved[key] = fromProcess || fromLocal || fromFallback;
  }
  cachedEnv = resolved;
  return resolved;
}
function getAccountingEnv(key) {
  return loadAccountingEnv()[key] || "";
}

// server/accounting/supabaseAdmin.ts
var cachedClient = null;
function getSupabaseAdmin() {
  if (cachedClient) return cachedClient;
  const url = getAccountingEnv("VITE_SUPABASE_URL") || getAccountingEnv("SUPABASE_URL");
  const key = getAccountingEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error(
      "Credenziali Supabase mancanti per il modulo Contabilit\xE0 locale (VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)."
    );
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return cachedClient;
}

// server/accounting/accounting-village/supabaseStore.ts
function rowToConfig(row, season) {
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
    otaCommissions: { ...def.otaCommissions, ...row.ota_commissions },
    partnerRules: { ...def.partnerRules, ...row.partner_rules },
    enabledModules: { ...def.enabledModules, ...row.enabled_modules },
    costShortcuts: Array.isArray(row.cost_shortcuts) ? row.cost_shortcuts : def.costShortcuts,
    kbankSuppliers: Array.isArray(row.kbank_suppliers) ? row.kbank_suppliers : def.kbankSuppliers,
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToBooking(row) {
  return {
    id: String(row.id),
    season: String(row.season),
    structure: String(row.structure),
    roomCode: String(row.room_code),
    checkIn: String(row.check_in).slice(0, 10),
    checkOut: String(row.check_out).slice(0, 10),
    nights: Number(row.nights) || 1,
    channel: String(row.channel),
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
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToDaily(row) {
  return {
    entryDate: String(row.entry_date).slice(0, 10),
    season: String(row.season),
    period: String(row.period),
    restaurant: row.restaurant || {},
    extra: row.extra || {},
    activities: row.activities || {},
    market: row.market || {},
    notes: row.notes ? String(row.notes) : "",
    source: row.source ? String(row.source) : "manual",
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToCost(row) {
  return {
    id: String(row.id),
    season: String(row.season),
    period: String(row.period),
    entryDate: String(row.entry_date).slice(0, 10),
    code: String(row.code),
    description: String(row.description || ""),
    amount: Number(row.amount) || 0,
    quantity: row.quantity !== null && row.quantity !== void 0 ? Number(row.quantity) : null,
    partnerTag: row.partner_tag ? String(row.partner_tag) : null,
    source: row.source ? String(row.source) : "manual",
    notes: row.notes ? String(row.notes) : "",
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToEnergy(row) {
  return {
    period: String(row.period),
    season: String(row.season),
    readingDate: row.reading_date ? String(row.reading_date).slice(0, 10) : null,
    meters: { ...createEmptyEnergyMeters(), ...row.meters },
    isBaseline: Boolean(row.is_baseline),
    notes: row.notes ? String(row.notes) : "",
    source: row.source ? String(row.source) : "manual",
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToStaff(row) {
  return {
    id: String(row.id),
    name: String(row.name),
    department: String(row.department || "FP"),
    role: String(row.role || ""),
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order) || 0,
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToSalary(row) {
  return {
    period: String(row.period),
    staffId: String(row.staff_id),
    season: String(row.season),
    staffName: String(row.staff_name || ""),
    department: String(row.department || "FP"),
    amount: Number(row.amount) || 0,
    loan: Number(row.loan) || 0,
    statusNote: String(row.status_note || ""),
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToInvoice(row) {
  return {
    partner: String(row.partner),
    period: String(row.period),
    season: String(row.season),
    invoiceNumber: String(row.invoice_number || ""),
    status: String(row.status || "draft"),
    openingCashBalance: Number(row.opening_cash_balance) || 0,
    monthlyNetGain: Number(row.monthly_net_gain) || 0,
    monthlyTransfersNet: Number(row.monthly_transfers_net) || 0,
    closingCashBalance: Number(row.closing_cash_balance) || 0,
    snapshot: row.snapshot || {},
    pdfExportedAt: row.pdf_exported_at ? String(row.pdf_exported_at) : null,
    finalizedAt: row.finalized_at ? String(row.finalized_at) : null,
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToDevInvestment(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category || "DEV-FP"),
    totalCost: Number(row.total_cost) || 0,
    recoveredAmount: Number(row.recovered_amount) || 0,
    startPeriod: String(row.start_period || ""),
    notes: String(row.notes || ""),
    active: Boolean(row.active),
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function rowToHistory(row) {
  return {
    id: String(row.id),
    dataset: String(row.dataset),
    season: String(row.season),
    period: String(row.period || ""),
    payload: row.payload || {},
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
async function getOrCreateSeasonConfig(season) {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_config").select("*").eq("season", season).maybeSingle();
  if (error) throw new Error(`Impossibile leggere acc_village_config (${season}): ${error.message}`);
  if (data) return rowToConfig(data, season);
  return createDefaultSeasonConfig(season);
}
async function saveSeasonConfig(config) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
      updated_at: now
    },
    { onConflict: "season" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_config (${config.season}): ${error.message}`);
  return { ...config, updatedAt: now };
}
async function listBookings(season) {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_bookings").select("*").eq("season", season).order("check_in", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_bookings (${season}): ${error.message}`);
  return (data || []).map((r) => rowToBooking(r));
}
async function upsertBookings(bookings) {
  if (bookings.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
    updated_at: now
  }));
  const { error } = await sb.from("acc_village_bookings").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`Impossibile salvare acc_village_bookings: ${error.message}`);
  return rows.length;
}
async function deleteBooking(id) {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("acc_village_bookings").delete().eq("id", id);
  if (error) throw new Error(`Impossibile eliminare prenotazione ${id}: ${error.message}`);
}
async function listDailyRecords(season, period) {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_daily").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("entry_date", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_daily (${season}): ${error.message}`);
  return (data || []).map((r) => rowToDaily(r));
}
async function upsertDailyRecord(rec) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
      updated_at: now
    },
    { onConflict: "entry_date" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_daily (${rec.entryDate}): ${error.message}`);
  return { ...rec, updatedAt: now };
}
async function listCosts(season, period) {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_costs").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("entry_date", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_costs (${season}): ${error.message}`);
  return (data || []).map((r) => rowToCost(r));
}
async function upsertCost(cost) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
      updated_at: now
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_costs (${cost.id}): ${error.message}`);
  return { ...cost, updatedAt: now };
}
async function deleteCost(id) {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("acc_village_costs").delete().eq("id", id);
  if (error) throw new Error(`Impossibile eliminare spesa ${id}: ${error.message}`);
}
async function listEnergyReadings(season) {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_energy").select("*").eq("season", season).order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_energy (${season}): ${error.message}`);
  return (data || []).map((r) => rowToEnergy(r));
}
async function upsertEnergyReading(reading) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const { error } = await sb.from("acc_village_energy").upsert(
    {
      period: reading.period,
      season: reading.season,
      reading_date: reading.readingDate || null,
      meters: reading.meters,
      is_baseline: Boolean(reading.isBaseline),
      notes: reading.notes || "",
      source: reading.source || "manual",
      updated_at: now
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_energy (${reading.period}): ${error.message}`);
  return { ...reading, updatedAt: now };
}
async function getStaffRoster() {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_staff").select("*").order("sort_order", { ascending: true }).order("name", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_staff: ${error.message}`);
  return (data || []).map((r) => rowToStaff(r));
}
async function saveStaffRoster(roster) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const rows = roster.map((s, idx) => ({
    id: s.id,
    name: s.name,
    department: s.department,
    role: s.role || "",
    active: Boolean(s.active),
    sort_order: s.sortOrder ?? idx,
    updated_at: now
  }));
  if (rows.length > 0) {
    const { error } = await sb.from("acc_village_staff").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(`Impossibile salvare acc_village_staff: ${error.message}`);
  }
  return roster;
}
async function listSalaries(season, period) {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_salaries").select("*").eq("season", season);
  if (period) query = query.eq("period", period);
  const { data, error } = await query.order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_salaries (${season}): ${error.message}`);
  return (data || []).map((r) => rowToSalary(r));
}
async function upsertSalaries(entries) {
  if (entries.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const rows = entries.map((e) => ({
    period: e.period,
    staff_id: e.staffId,
    season: e.season,
    staff_name: e.staffName || "",
    department: e.department,
    amount: e.amount,
    loan: e.loan || 0,
    status_note: e.statusNote || "",
    updated_at: now
  }));
  const { error } = await sb.from("acc_village_salaries").upsert(rows, { onConflict: "period,staff_id" });
  if (error) throw new Error(`Impossibile salvare acc_village_salaries: ${error.message}`);
  return rows.length;
}
async function listPartnerInvoices(season, partner) {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_partner_invoices").select("*").eq("season", season);
  if (partner) query = query.eq("partner", partner);
  const { data, error } = await query.order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_partner_invoices (${season}): ${error.message}`);
  return (data || []).map((r) => rowToInvoice(r));
}
async function listAllPartnerInvoices() {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_partner_invoices").select("*").order("period", { ascending: false });
  if (error) throw new Error(`Impossibile leggere storico acc_village_partner_invoices: ${error.message}`);
  return (data || []).map((r) => rowToInvoice(r));
}
async function upsertPartnerInvoice(inv) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
      updated_at: now
    },
    { onConflict: "partner,period" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_partner_invoices (${inv.partner}/${inv.period}): ${error.message}`);
  return { ...inv, updatedAt: now };
}
async function listDevInvestments() {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("acc_village_dev_investments").select("*").order("start_period", { ascending: false });
  if (error) throw new Error(`Impossibile leggere acc_village_dev_investments: ${error.message}`);
  return (data || []).map((r) => rowToDevInvestment(r));
}
async function upsertDevInvestment(inv) {
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
      updated_at: now
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(`Impossibile salvare acc_village_dev_investments (${inv.id}): ${error.message}`);
  return { ...inv, updatedAt: now };
}
async function listHistory(dataset, season) {
  const sb = getSupabaseAdmin();
  let query = sb.from("acc_village_history").select("*");
  if (dataset) query = query.eq("dataset", dataset);
  if (season) query = query.eq("season", season);
  const { data, error } = await query.order("season", { ascending: false }).order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_history: ${error.message}`);
  return (data || []).map((r) => rowToHistory(r));
}
async function upsertHistoryRows(rows) {
  if (rows.length === 0) return 0;
  const sb = getSupabaseAdmin();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const payload = rows.map((r) => ({
    id: r.id,
    dataset: r.dataset,
    season: r.season,
    period: r.period || "",
    payload: r.payload || {},
    updated_at: now
  }));
  const { error } = await sb.from("acc_village_history").upsert(payload, { onConflict: "id" });
  if (error) throw new Error(`Impossibile salvare acc_village_history: ${error.message}`);
  return payload.length;
}

// server/accounting/accounting-village/partnerPdf.ts
import fs4 from "fs";
import path4 from "path";

// server/accounting/drive/archiveOutput.ts
import fs3 from "fs";
import path3 from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";

// server/accounting/drive/resolveDriveRoot.ts
import fs2 from "fs";
import path2 from "path";
var DRIVE_NAMES = ["Il mio Drive", "My Drive", "Google Drive"];
var DRIVE_LETTERS = ["G", "H", "I", "F", "E", "D", "C", "J", "K", "L", "M", "N", "O", "P"];
function resolveDriveSubpath(primaryFolder, fallbackFolders = [], envOverride) {
  if (envOverride && fs2.existsSync(envOverride)) {
    return envOverride;
  }
  const candidates = [primaryFolder, ...fallbackFolders];
  const userProfile = process.env.USERPROFILE || "";
  for (const folderName of candidates) {
    const subpath = path2.join("Red-Utilities-Apps", folderName);
    for (const letter of DRIVE_LETTERS) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path2.join(`${letter}:\\`, driveName, subpath);
        if (fs2.existsSync(candidate)) {
          return candidate;
        }
      }
    }
    if (userProfile) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path2.join(userProfile, driveName, subpath);
        if (fs2.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return path2.join("G:\\Il mio Drive", "Red-Utilities-Apps", primaryFolder);
}

// server/accounting/drive/archiveOutput.ts
var execFileAsync = promisify(execFile);
function findHeadlessBrowser() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  for (const p of candidates) {
    if (fs3.existsSync(p)) return p;
  }
  throw new Error(
    "Nessun browser compatibile (Edge/Chrome) trovato su questo PC per generare PDF."
  );
}
async function renderHtmlToPdfFile(html, outputPdfPath) {
  const browser = findHeadlessBrowser();
  const absOut = path3.resolve(outputPdfPath);
  const dir = path3.dirname(absOut);
  if (!fs3.existsSync(dir)) {
    fs3.mkdirSync(dir, { recursive: true });
  }
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpHtml = path3.join(os.tmpdir(), `red-util-pdf-${stamp}.html`);
  const tmpUserDir = path3.join(os.tmpdir(), `red-util-edge-${stamp}`);
  fs3.writeFileSync(tmpHtml, html, "utf-8");
  try {
    const fileUrl = `file:///${tmpHtml.replace(/\\/g, "/")}`;
    await execFileAsync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        `--user-data-dir=${tmpUserDir}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${absOut}`,
        fileUrl
      ],
      { timeout: 6e4 }
    );
    if (!fs3.existsSync(absOut)) {
      throw new Error(`PDF non generato dal browser headless in ${absOut}`);
    }
  } finally {
    if (fs3.existsSync(tmpHtml)) {
      fs3.unlinkSync(tmpHtml);
    }
    if (fs3.existsSync(tmpUserDir)) {
      fs3.rmSync(tmpUserDir, { recursive: true, force: true });
    }
  }
}

// server/accounting/accounting-village/partnerPdf.ts
var MONTH_NAMES_EN2 = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER"
];
function esc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function getMonthFullEn(period) {
  const m = Number.parseInt(String(period || "").slice(5, 7), 10);
  return MONTH_NAMES_EN2[m - 1] || "JANUARY";
}
function getYearStr(period) {
  return String(period || "").slice(0, 4);
}
function thbInt(n) {
  const num = Number(n || 0);
  const rounded = Math.round(num);
  const abs = Math.abs(rounded).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });
  return rounded < 0 ? `-\u0E3F${abs}` : `\u0E3F${abs}`;
}
function thbSmart(n) {
  const num = Number(n || 0);
  const hasCents = Math.abs(num - Math.round(num)) >= 5e-3;
  if (!hasCents) return thbInt(num);
  const abs = Math.abs(num).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return num < 0 ? `-\u0E3F${abs}` : `\u0E3F${abs}`;
}
function numUnits(n) {
  const num = Number(n || 0);
  if (Math.abs(num) < 5e-3) return "0";
  const isInt = Math.abs(num - Math.round(num)) < 5e-3;
  return isInt ? Math.round(num).toLocaleString("en-US", { maximumFractionDigits: 0 }) : num.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
function formatDmyShort(iso) {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
}
function lastDayOfMonthDmy(period) {
  const [yStr, mStr] = period.split("-");
  const y = Number.parseInt(yStr || "2026", 10);
  const m = Number.parseInt(mStr || "1", 10);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(lastDay).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}
function legacyRoomLabel(code) {
  const upper = String(code || "").trim().toUpperCase();
  if (upper === "JVL") return "J.VILLA L";
  if (upper === "JVR") return "J.VILLA R";
  if (upper === "JV") return "J.VILLA";
  if (upper === "P&L") return "P & L";
  return upper;
}
function invoiceStyles() {
  return `
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Verdana", "Tahoma", "Leelawadee UI", "Noto Sans Thai", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { width: 100%; }
    .inv-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 4px 10px 14px 10px;
    }
    .inv-title {
      font-size: 27px;
      font-weight: 700;
      letter-spacing: 0.01em;
      line-height: 1.1;
    }
    .inv-partner {
      font-size: 27px;
      font-weight: 700;
      padding-right: 18px;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 24px;
    }
    .meta-box {
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .meta-box td {
      border: 1px solid #000;
      padding: 3px 8px;
      vertical-align: top;
      font-size: 11px;
      line-height: 1.25;
    }
    .meta-label {
      background: #D9E2F3;
      font-weight: 700;
      white-space: nowrap;
    }
    .meta-val {
      background: #fff;
      min-width: 104px;
    }
    .sec-title {
      text-align: center;
      font-size: 20px;
      font-weight: 700;
      margin: 22px 0 12px;
      letter-spacing: 0.01em;
    }
    .inv-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .inv-table th {
      background: #D9E2F3;
      border: 1px solid #000;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 700;
      text-align: center;
    }
    .inv-table td {
      border: 1px solid #000;
      padding: 4px 8px;
      font-size: 11px;
      line-height: 1.28;
      vertical-align: middle;
    }
    .inv-table td.num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      width: 22%;
      padding-right: 12px;
    }
    .inv-table td.unit {
      text-align: center;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      width: 14%;
    }
    .inv-table tr.total-row td {
      font-weight: 700;
    }
    .inv-table tr.tall td {
      padding-top: 8px;
      padding-bottom: 8px;
    }
    .th-sub {
      display: block;
      font-size: 10.5px;
      font-weight: 400;
      color: #000;
      margin-top: 1px;
    }
    .inv-footer {
      margin-top: 22px;
      font-size: 9.8px;
      line-height: 1.45;
      color: #000;
      padding-left: 2px;
    }
    .dev-note {
      margin-top: 12px;
      font-size: 9px;
      color: #334155;
      border-top: 1px dashed #94a3b8;
      padding-top: 6px;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }
  `;
}
function accountingStyles() {
  return `
    @page { size: A4 portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Verdana", "Tahoma", "Leelawadee UI", "Noto Sans Thai", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 9.5px;
      line-height: 1.25;
    }
    .acc-sheet { width: 100%; }
    .acc-table {
      border-collapse: collapse;
      border: 1.5px solid #000;
    }
    .acc-table th, .acc-table td {
      border: 1px solid #000;
      padding: 3px 6px;
      vertical-align: middle;
    }
    .green { background: #D8E4BC; }
    .blue { background: #D9E2F3; }
    .yellow { background: #FFFF00; }
    .bold { font-weight: 700; }
    .ctr { text-align: center; }
    .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .top-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 14px;
    }
    .sec-label {
      font-size: 10px;
      font-weight: 700;
      margin: 12px 0 3px;
      text-transform: uppercase;
    }
    .rent-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.5px solid #000;
      font-size: 8.8px;
    }
    .rent-table th {
      background: #D8E4BC;
      border: 1px solid #000;
      padding: 4px 4px;
      text-align: center;
      font-weight: 700;
      line-height: 1.15;
    }
    .rent-table td {
      border: 1px solid #000;
      padding: 2.5px 4px;
      vertical-align: middle;
      white-space: nowrap;
    }
    .rent-table td.guest-col {
      white-space: normal;
      word-break: break-word;
      max-width: 145px;
    }
    .total-inline td {
      border: 1px solid #000;
      padding: 2.5px 6px;
    }
    .no-border { border: none !important; }
    .note-arrow {
      font-size: 9px;
      margin-top: 3px;
      text-align: right;
      padding-right: 4px;
    }
    .spa-top-left-head {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      margin-bottom: 0;
    }
    .spa-acc-title {
      font-size: 13px;
      font-weight: 700;
      padding-bottom: 6px;
      white-space: nowrap;
    }
  `;
}
function renderMetaBoxes(period, buddhistYear, invoiceNumber) {
  const yearStr = getYearStr(period);
  const monthEn = getMonthFullEn(period);
  return `
    <div class="meta-row">
      <table class="meta-box" style="width: 34%;">
        <tr>
          <td class="meta-label" style="width: 44%;">YEAR<span class="th-sub">\u0E1B\u0E23\u0E30\u0E08\u0E33\u0E1B\u0E35</span></td>
          <td class="meta-val">${esc(yearStr)}<br/>${esc(buddhistYear)}</td>
        </tr>
        <tr>
          <td class="meta-label">MONTH<span class="th-sub">\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
          <td class="meta-val">${esc(monthEn)}</td>
        </tr>
      </table>
      <table class="meta-box" style="width: 38%; margin-right: 12px;">
        <tr>
          <td class="meta-label" style="width: 48%;">INVOICE N\xB0<span class="th-sub">\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E25\u0E02\u0E43\u0E1A\u0E01\u0E33\u0E01\u0E31\u0E1A</span></td>
          <td class="meta-val">${esc(invoiceNumber)}</td>
        </tr>
      </table>
    </div>
  `;
}
function renderPaymentFooter(en, th) {
  const cleanEn = String(en || "").trim();
  const cleanTh = String(th || "").trim();
  if (!cleanEn && !cleanTh) return "";
  return `
    <div class="inv-footer">
      ${cleanEn ? `<div>${esc(cleanEn)}</div>` : ""}
      ${cleanTh ? `<div>${esc(cleanTh)}</div>` : ""}
    </div>
  `;
}
function wrapHtml(title, styles, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>${styles}</style>
</head>
<body>${body}</body>
</html>`;
}
function renderPonBody(calc, config, activeDevInvestments = []) {
  const rules = config?.partnerRules;
  const activeDevs = activeDevInvestments.filter(
    (i) => i.active && i.recoveredAmount < i.totalCost
  );
  const devSummary = calc.exemptDevAmount > 0 && activeDevs.length > 0 ? `<div class="dev-note"><strong>Exempt DEV Investments:</strong> ${activeDevs.map((d) => `${esc(d.title)} (Residual ${thbInt(Math.max(0, d.totalCost - d.recoveredAmount))})`).join(" \xB7 ")}</div>` : "";
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">PON</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Gross Income Bungalows<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E1A\u0E31\u0E07\u0E01\u0E30\u0E42\u0E25</span></td>
            <td class="num">${thbInt(calc.incomes.bungalowsFp)}</td>
          </tr>
          <tr>
            <td>Income Restaurant<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E23\u0E49\u0E32\u0E19\u0E2D\u0E32\u0E2B\u0E32\u0E23</span></td>
            <td class="num">${thbInt(calc.incomes.restaurant)}</td>
          </tr>
          <tr>
            <td>Income Market<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E23\u0E49\u0E32\u0E19\u0E04\u0E49\u0E32</span></td>
            <td class="num">${thbInt(calc.incomes.market)}</td>
          </tr>
          <tr>
            <td>Income SPA<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E2A\u0E1B\u0E32</span></td>
            <td class="num">${thbInt(calc.incomes.extra)}</td>
          </tr>
          <tr class="total-row">
            <td>Total incomes<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.incomes.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryNet)}</td>
          </tr>
          <tr>
            <td>Electricity Units<span class="th-sub">\u0E04\u0E48\u0E32\u0E44\u0E1F\u0E1F\u0E49\u0E32</span></td>
            <td class="unit">${numUnits(calc.costs.electricityUnits)}</td>
            <td class="num">${thbInt(calc.costs.electricityCost)}</td>
          </tr>
          <tr>
            <td>Ordinary Costs<span class="th-sub">\u0E04\u0E48\u0E32\u0E43\u0E0A\u0E49\u0E08\u0E48\u0E32\u0E22\u0E17\u0E31\u0E48\u0E27\u0E44\u0E1B</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryPlusFoodStaff)}</td>
          </tr>
          <tr>
            <td>Maintenance and Extra Costs<span class="th-sub">\u0E04\u0E48\u0E32\u0E1A\u0E33\u0E23\u0E38\u0E07\u0E23\u0E31\u0E01\u0E29\u0E32\u0E15\u0E48\u0E32\u0E07\u0E46</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.maintenanceFp)}</td>
          </tr>
          <tr>
            <td>Accounting Costs<span class="th-sub">\u0E15\u0E49\u0E19\u0E17\u0E38\u0E19\u0E17\u0E32\u0E07\u0E1A\u0E31\u0E0D\u0E0A\u0E35</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.accountingCosts)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs<span class="th-sub">\u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Flower Power Village income<span class="th-sub">\u0E23\u0E32\u0E22\u0E44\u0E14\u0E49\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14\u0E02\u0E2D\u0E07 Flower Power</span></td>
            <td class="num">${thbInt(calc.netVillageIncome)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Commission ${esc(calc.commissionPct)}%<span class="th-sub">\u0E04\u0E2D\u0E21\u0E21\u0E34\u0E2A\u0E0A\u0E31\u0E48\u0E19 ${esc(calc.commissionPct)}%</span></td>
            <td class="num">${thbInt(calc.commissionAmount)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.ponPaymentFooterEn, rules?.ponPaymentFooterTh)}
      ${devSummary}
    </div>
  `;
}
function buildPonInvoiceHtml(calc, activeDevInvestments = [], config) {
  return wrapHtml(
    `InvoicePon ${calc.period}`,
    invoiceStyles(),
    renderPonBody(calc, config, activeDevInvestments)
  );
}
function renderWeeInvoiceBody(calc, config) {
  const rules = config?.partnerRules;
  const roomPct = rules?.weeRoomSharePct ?? 50;
  const elecPct = rules?.weeElectricitySharePct ?? 50;
  const waterPct = rules?.weeWaterSharePct ?? 20;
  const ordPct = rules?.weeOrdinarySharePct ?? 50;
  const constPct = rules?.weeConstructionSharePct ?? 50;
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">WEE</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Rooms Rental ${esc(roomPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E40\u0E0A\u0E48\u0E32\u0E2B\u0E49\u0E2D\u0E07\u0E1E\u0E31\u0E01</span></td>
            <td class="num">${thbInt(calc.roomsRentalShare)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryShare)}</td>
          </tr>
          <tr>
            <td>Electricity ${esc(elecPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E44\u0E1F\u0E1F\u0E49\u0E32 ${esc(elecPct)}%</span></td>
            <td class="unit">${numUnits(calc.costs.electricityUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.electricityCost)}</td>
          </tr>
          <tr>
            <td>Water ${esc(waterPct)}%<span class="th-sub">\u0E04\u0E48\u0E32\u0E19\u0E49\u0E33 ${esc(waterPct)}%</span></td>
            <td class="unit">${numUnits(calc.costs.waterUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.waterCost)}</td>
          </tr>
          <tr class="tall">
            <td>Ordinary Costs ${esc(ordPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryShare)}</td>
          </tr>
          <tr class="tall">
            <td>Construction Costs ${esc(constPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.constructionShare)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs<span class="th-sub">\u0E23\u0E27\u0E21\u0E15\u0E49\u0E19\u0E17\u0E38\u0E19\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Cash Available<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E17\u0E35\u0E48\u0E21\u0E35\u0E2D\u0E22\u0E39\u0E48\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.closingCashBalance)}</td>
          </tr>
          <tr class="tall">
            <td>Total Gain without Constructions</td>
            <td class="num">${thbInt(calc.gainWithoutConstructions)}</td>
          </tr>
          <tr class="tall total-row">
            <td>Total Net Gain</td>
            <td class="num">${thbInt(calc.totalNetGain)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.weePaymentFooterEn, rules?.weePaymentFooterTh)}
    </div>
  `;
}
function buildWeeInvoiceHtml(calc, config) {
  return wrapHtml(`InvoiceWee ${calc.period}a`, invoiceStyles(), renderWeeInvoiceBody(calc, config));
}
function renderWeeAccountingBody(calc) {
  const yearStr = getYearStr(calc.period);
  const monthAbbr = getMonthAbbr(calc.period);
  const costItems = calc.costItems || [];
  const costTotal100 = costItems.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const costTotal50 = costTotal100 * 0.5;
  const totalDeposit = calc.totalNetGain - calc.transfersOut + calc.transfersIn;
  const summaryDate = lastDayOfMonthDmy(calc.period);
  const costRows = costItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No JV cost entries for this month</td></tr>` : costItems.map(
    (r) => `
          <tr>
            <td class="ctr" style="width: 22%;">${esc(r.date)}</td>
            <td style="width: 56%;">${esc(r.description)}</td>
            <td class="num" style="width: 22%;">${r.amount > 0 ? thbInt(r.amount) : ""}</td>
          </tr>`
  ).join("");
  const transferRows = (calc.transferItems || []).map(
    (t) => `
        <tr>
          <td class="ctr">${esc(t.date)}</td>
          <td class="num">${t.direction === "in" ? thbInt(Math.abs(t.amount)) : ""}</td>
          <td class="num">${t.direction === "out" ? thbInt(-Math.abs(t.amount)) : ""}</td>
          <td class="num">${thbInt(t.amount)}</td>
        </tr>`
  ).join("");
  const rentRows = calc.details.length === 0 ? `<tr><td colspan="9" class="ctr" style="color:#64748b;">No Jungle Villas bookings in ${esc(getMonthFullEn(calc.period))}</td></tr>` : calc.details.map(
    (d) => `
          <tr>
            <td>${esc(d.channelLabel)}</td>
            <td class="ctr">${esc(formatDmyShort(d.checkIn))}</td>
            <td class="ctr">${esc(formatDmyShort(d.checkOut))}</td>
            <td>${esc(legacyRoomLabel(d.roomCode))}</td>
            <td>${esc(d.bookingCode)}</td>
            <td class="guest-col">${esc(d.guestName)}</td>
            <td class="ctr">${d.days}</td>
            <td class="num">${thbInt(d.dailyGross)}</td>
            <td class="num">${thbInt(d.netGain)}</td>
          </tr>`
  ).join("");
  return `
    <div class="acc-sheet">
      <div class="top-grid">
        <table class="acc-table" style="width: 49%;">
          <thead>
            <tr class="green">
              <th style="width: 24%;">DATE</th>
              <th style="width: 26%;">MONTLY<br/>INCOME</th>
              <th style="width: 25%;">MONEY<br/>TRANSF OUT</th>
              <th style="width: 25%;">TOTAL<br/>DEPOSIT</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="ctr">${esc(summaryDate)}</td>
              <td class="num">${thbInt(calc.totalNetGain)}</td>
              <td class="num">${calc.transfersOut > 0 ? thbInt(calc.transfersOut) : ""}</td>
              <td class="num">${thbInt(totalDeposit)}</td>
            </tr>
            ${transferRows}
          </tbody>
        </table>

        <table class="acc-table" style="width: 11%; margin-top: 0;">
          <tr>
            <td class="yellow ctr bold" style="padding: 5px 4px; font-size: 11px;">
              ${esc(yearStr)}<br/><span style="font-size: 9px;">${esc(monthAbbr)}</span>
            </td>
          </tr>
        </table>

        <div style="width: 37%;">
          <table class="acc-table" style="width: 100%;">
            <tr>
              <td class="green" style="width: 68%; font-size: 8.8px;">TOTAL CASH AVAILABLE BEFORE</td>
              <td class="num" style="width: 32%;">${thbInt(calc.openingCashBalance)}</td>
            </tr>
            <tr>
              <td class="green bold" style="font-size: 8.8px;">TOTAL CASH AVAILABLE NOW</td>
              <td class="yellow num bold">${thbInt(calc.closingCashBalance)}</td>
            </tr>
          </table>
          <div class="note-arrow">&lt;-- Disponibilit\xE0 contanti di questo mese</div>
        </div>
      </div>

      <div class="sec-label">COSTS OF THE MONTH:</div>
      <table class="acc-table" style="width: 50%;">
        <thead>
          <tr class="green">
            <th style="width: 22%;">DATE</th>
            <th style="width: 56%;">DESCRIPTION</th>
            <th style="width: 22%;">COST</th>
          </tr>
        </thead>
        <tbody>
          ${costRows}
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL:</td>
            <td class="num bold">${thbInt(costTotal100)}</td>
          </tr>
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL 50% :</td>
            <td class="num bold">${thbInt(costTotal50)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-label">RENTS OF THE MONTH:</div>
      <table class="rent-table">
        <thead>
          <tr>
            <th style="width: 15%;">ONLINE<br/>AGENCY</th>
            <th style="width: 9%;">CHECK<br/>IN</th>
            <th style="width: 9%;">CHECK<br/>OUT</th>
            <th style="width: 10%;">LOCATION<br/>NAME</th>
            <th style="width: 11%;">GUEST<br/>CODE</th>
            <th style="width: 23%;">GUEST<br/>NAME</th>
            <th style="width: 5%;">TOT<br/>DAYS</th>
            <th style="width: 9%;">DAILY<br/>GROSS</th>
            <th style="width: 9%;">NET<br/>GAIN</th>
          </tr>
        </thead>
        <tbody>
          ${rentRows}
        </tbody>
      </table>
    </div>
  `;
}
function buildWeeAccountingHtml(calc) {
  return wrapHtml(`InvoiceWee ${calc.period}b`, accountingStyles(), renderWeeAccountingBody(calc));
}
function renderSpaInvoiceBody(calc, config) {
  const rules = config?.partnerRules;
  const waterPct = rules?.spaWaterSharePct ?? 10;
  const icePct = rules?.spaIceSharePct ?? 50;
  const shopPct = rules?.spaShopSharePct ?? 50;
  const fridgePct = rules?.spaFridgeSharePct ?? 100;
  const ordPct = rules?.spaOrdinarySharePct ?? 50;
  const foodPct = rules?.spaFoodSharePct ?? 100;
  return `
    <div class="sheet">
      <div class="inv-top">
        <div class="inv-title">INVOICE - \u0E43\u0E1A\u0E41\u0E08\u0E49\u0E07\u0E2B\u0E19\u0E35\u0E49</div>
        <div class="inv-partner">SPA</div>
      </div>
      ${renderMetaBoxes(calc.period, calc.buddhistYear, calc.invoiceNumber)}

      <div class="sec-title">INCOMES - \u0E23\u0E32\u0E22\u0E23\u0E31\u0E1A</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Income Activities</td>
            <td class="num">${thbInt(calc.incomes.activities)}</td>
          </tr>
          <tr>
            <td>Income Retreats</td>
            <td class="num">${thbInt(calc.incomes.retreats)}</td>
          </tr>
          <tr>
            <td>Income Tuk Tuk 50%</td>
            <td class="num">${thbInt(calc.incomes.tukTuk50)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">COSTS - \u0E15\u0E49\u0E19\u0E17\u0E38\u0E19</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 64%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 14%;">N - \u0E2B\u0E19\u0E48\u0E27\u0E22</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Salary</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.salaryShare)}</td>
          </tr>
          <tr>
            <td>Water ${esc(waterPct)}%</td>
            <td class="unit">${numUnits(calc.costs.waterUnitsFull)}</td>
            <td class="num">${thbInt(calc.costs.waterCost)}</td>
          </tr>
          <tr>
            <td>Electricity Yoga and Sauna 50%</td>
            <td class="unit">${numUnits(calc.costs.yogaSaunaUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.yogaSaunaCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Ice Machine ${esc(icePct)}%</td>
            <td class="unit">${numUnits(calc.costs.iceUnitsShare)}</td>
            <td class="num">${thbInt(calc.costs.iceCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Shop ${esc(shopPct)}%</td>
            <td class="unit">${numUnits(calc.costs.shopUnitsFull)}</td>
            <td class="num">${thbSmart(calc.costs.shopCost50)}</td>
          </tr>
          <tr>
            <td>Electricity Fridge Shop ${esc(fridgePct)}%</td>
            <td class="unit">${numUnits(calc.costs.fridgeUnitsFull)}</td>
            <td class="num">${thbSmart(calc.costs.fridgeNetCost)}</td>
          </tr>
          <tr class="tall">
            <td>Ordinary Costs ${esc(ordPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.ordinaryShare)}</td>
          </tr>
          <tr class="tall">
            <td>Construction Costs 50%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.constructionShare)}</td>
          </tr>
          <tr>
            <td>Food ${esc(foodPct)}%</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.foodShare)}</td>
          </tr>
          <tr class="total-row">
            <td>Total Costs</td>
            <td class="unit"></td>
            <td class="num">${thbInt(calc.costs.total)}</td>
          </tr>
        </tbody>
      </table>

      <div class="sec-title">BALANCE - \u0E22\u0E2D\u0E14 \u0E14\u0E38\u0E25</div>
      <table class="inv-table">
        <thead>
          <tr>
            <th style="width: 78%;">DESCRIPTION - \u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14</th>
            <th style="width: 22%;">TOTAL- \u0E22\u0E2D\u0E14\u0E23\u0E27\u0E21</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total Cash Available<span class="th-sub">\u0E40\u0E07\u0E34\u0E19\u0E17\u0E35\u0E48\u0E21\u0E35\u0E2D\u0E22\u0E39\u0E48\u0E17\u0E31\u0E49\u0E07\u0E2B\u0E21\u0E14</span></td>
            <td class="num">${thbInt(calc.closingCashBalance)}</td>
          </tr>
          <tr class="tall">
            <td>Total Gain without Constructions</td>
            <td class="num">${thbInt(calc.gainWithoutConstructions)}</td>
          </tr>
          <tr class="tall total-row">
            <td>Total Net Gain</td>
            <td class="num">${thbInt(calc.totalNetGain)}</td>
          </tr>
        </tbody>
      </table>

      ${renderPaymentFooter(rules?.spaPaymentFooterEn, rules?.spaPaymentFooterTh)}
    </div>
  `;
}
function buildSpaInvoiceHtml(calc, config) {
  return wrapHtml(`InvoiceSpa ${calc.period}a`, invoiceStyles(), renderSpaInvoiceBody(calc, config));
}
function renderSpaAccountingBody(calc) {
  const yearStr = getYearStr(calc.period);
  const monthEn = getMonthFullEn(calc.period);
  const costItems = calc.costItems || [];
  const transferItems = calc.transferItems || [];
  const costTotal100 = costItems.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const costTotal50 = costTotal100 * 0.5;
  const transferRows = transferItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No transfers recorded</td></tr>` : transferItems.map(
    (t) => `
          <tr>
            <td class="ctr" style="width: 28%;">${esc(t.date)}</td>
            <td style="width: 48%;">${esc(t.description)}</td>
            <td class="num" style="width: 24%;">${thbInt(t.amount)}</td>
          </tr>`
  ).join("");
  const costRows = costItems.length === 0 ? `<tr><td colspan="3" class="ctr" style="color:#64748b;">No SPA cost entries for this month</td></tr>` : costItems.map(
    (r) => `
          <tr>
            <td class="ctr" style="width: 26%;">${esc(r.date)}</td>
            <td style="width: 52%;">${esc(r.description)}</td>
            <td class="num" style="width: 22%;">${thbSmart(r.amount)}</td>
          </tr>`
  ).join("");
  return `
    <div class="acc-sheet">
      <div class="top-grid" style="align-items: flex-start;">
        <div style="width: 54%;">
          <div class="spa-top-left-head">
            <table class="acc-table" style="width: 54%;">
              <tr>
                <td class="blue bold" style="width: 48%;">YEAR</td>
                <td class="ctr" style="width: 52%;">${esc(yearStr)}</td>
              </tr>
              <tr>
                <td class="blue bold">MONTH</td>
                <td class="ctr">${esc(monthEn)}</td>
              </tr>
            </table>
            <div class="spa-acc-title">ACCOUNTING SPA</div>
          </div>

          <table class="acc-table" style="width: 100%; border-top: none;">
            <thead>
              <tr class="green">
                <th style="width: 28%; border-top: none;">DATE</th>
                <th style="width: 48%; border-top: none;">DESCRIPTION</th>
                <th style="width: 24%; border-top: none;">MONEY<br/>TRANSFERS</th>
              </tr>
            </thead>
            <tbody>
              ${transferRows}
            </tbody>
          </table>
        </div>

        <table class="acc-table" style="width: 43%; margin-top: 14px;">
          <tr>
            <td class="green" style="width: 68%;">INCOME OF THE MONTH</td>
            <td class="num" style="width: 32%;">${thbInt(calc.totalNetGain)}</td>
          </tr>
          <tr>
            <td class="green">TOTAL CASH AVAILABLE BEFORE</td>
            <td class="num">${thbInt(calc.openingCashBalance)}</td>
          </tr>
          <tr>
            <td class="green bold">TOTAL CASH AVAILABLE NOW</td>
            <td class="num bold">${thbInt(calc.closingCashBalance)}</td>
          </tr>
        </table>
      </div>

      <div class="sec-label" style="margin-top: 16px;">COSTS OF THE MONTH:</div>
      <table class="acc-table" style="width: 54%;">
        <thead>
          <tr class="green">
            <th style="width: 26%;">DATE</th>
            <th style="width: 52%;">DESCRIPTION</th>
            <th style="width: 22%;">COST</th>
          </tr>
        </thead>
        <tbody>
          ${costRows}
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL:</td>
            <td class="num bold">${thbSmart(costTotal100)}</td>
          </tr>
          <tr class="total-inline">
            <td class="no-border" colspan="2" style="text-align: right; font-weight: 700;">TOTAL 50%:</td>
            <td class="num bold">${thbSmart(costTotal50)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}
function buildSpaAccountingHtml(calc) {
  return wrapHtml(`InvoiceSpa ${calc.period}b`, accountingStyles(), renderSpaAccountingBody(calc));
}
function buildPartnerPreviewHtml(params) {
  if (params.partner === "PON" && params.ponInvoice) {
    return buildPonInvoiceHtml(
      params.ponInvoice,
      params.activeDevInvestments || [],
      params.config
    );
  }
  if (params.partner === "WEE" && params.weeInvoice) {
    const combinedStyles = `${invoiceStyles()}
${accountingStyles().replace(/@page\s*\{[^}]*\}/g, "")}`;
    return wrapHtml(
      `InvoiceWee ${params.weeInvoice.period} (Preview a + b)`,
      combinedStyles,
      `${renderWeeInvoiceBody(params.weeInvoice, params.config)}
       <div class="page-break"></div>
       ${renderWeeAccountingBody(params.weeInvoice)}`
    );
  }
  if (params.partner === "SPA" && params.spaInvoice) {
    const combinedStyles = `${invoiceStyles()}
${accountingStyles().replace(/@page\s*\{[^}]*\}/g, "")}`;
    return wrapHtml(
      `InvoiceSpa ${params.spaInvoice.period} (Preview a + b)`,
      combinedStyles,
      `${renderSpaInvoiceBody(params.spaInvoice, params.config)}
       <div class="page-break"></div>
       ${renderSpaAccountingBody(params.spaInvoice)}`
    );
  }
  throw new Error(`Dati fattura mancanti per preview partner ${params.partner}.`);
}
function buildSavedInvoicePreviewHtml(params) {
  const snap = params.snapshot || {};
  if (params.partner === "PON" && snap.incomes && snap.costs) {
    return buildPonInvoiceHtml(snap, [], params.config);
  }
  if (params.partner === "WEE" && Array.isArray(snap.details) && snap.costs) {
    return buildPartnerPreviewHtml({
      partner: "WEE",
      weeInvoice: snap,
      config: params.config
    });
  }
  if (params.partner === "SPA" && snap.incomes && snap.costs) {
    return buildPartnerPreviewHtml({
      partner: "SPA",
      spaInvoice: snap,
      config: params.config
    });
  }
  const pv = snap.pdfValues || snap;
  const buddhistYear = Number.parseInt(params.period.slice(0, 4), 10) + 543;
  const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  if (params.partner === "PON") {
    const calc2 = {
      partner: "PON",
      period: params.period,
      season: params.season,
      invoiceNumber: params.invoiceNumber,
      buddhistYear,
      incomes: {
        bungalowsFp: num(pv.bungalows),
        restaurant: num(pv.restaurant),
        market: num(pv.market),
        extra: num(pv.spa),
        total: num(pv.totIncomes)
      },
      costs: {
        salaryRaw: 0,
        salaryMultiplier: 0.82,
        salaryNet: num(pv.salary),
        electricityUnits: num(pv.elecUnits),
        electricityCost: num(pv.elec),
        ordinaryCosts: num(pv.ordinary),
        foodStaff: 0,
        ordinaryPlusFoodStaff: num(pv.ordinary),
        maintenanceFp: num(pv.maint),
        accountingCosts: num(pv.accounting),
        total: num(pv.totCosts)
      },
      exemptDevAmount: 0,
      netVillageIncome: num(pv.netIncome ?? params.monthlyNetGain),
      commissionPct: 10,
      commissionAmount: num(pv.commission ?? params.closingCashBalance)
    };
    return buildPonInvoiceHtml(calc2, [], params.config);
  }
  if (params.partner === "WEE") {
    const calc2 = {
      partner: "WEE",
      period: params.period,
      season: params.season,
      invoiceNumber: params.invoiceNumber,
      buddhistYear,
      mode: "checkin_month",
      invoiceDiscountPct: 0,
      details: [],
      roomsRentalFull: num(pv.rooms50) * 2,
      roomsRentalShare: num(pv.rooms50),
      costs: {
        salaryFull: 0,
        salaryShare: num(pv.salary),
        electricityUnitsFull: 0,
        electricityUnitsShare: num(pv.elecUnits),
        electricityCost: num(pv.elec),
        waterUnitsFull: 0,
        waterUnitsShare: num(pv.waterUnits),
        waterCost: num(pv.water),
        ordinaryFull: 0,
        ordinaryShare: num(pv.ordinary),
        constructionFull: 0,
        constructionShare: num(pv.construction),
        total: num(pv.totCosts)
      },
      gainWithoutConstructions: num(pv.gainNoConst ?? params.monthlyNetGain),
      totalNetGain: num(pv.netGain ?? params.monthlyNetGain),
      transfersOut: 0,
      transfersIn: 0,
      transfersNet: params.monthlyTransfersNet,
      openingCashBalance: params.openingCashBalance,
      closingCashBalance: num(pv.cashAvail ?? params.closingCashBalance)
    };
    return buildWeeInvoiceHtml(calc2, params.config);
  }
  const calc = {
    partner: "SPA",
    period: params.period,
    season: params.season,
    invoiceNumber: params.invoiceNumber,
    buddhistYear,
    incomes: {
      activities: num(pv.act),
      retreats: num(pv.retreats),
      tukTuk50: num(pv.tukTuk50),
      total: num(pv.act) + num(pv.retreats) + num(pv.tukTuk50)
    },
    costs: {
      salaryFull: 0,
      salaryShare: num(pv.salary),
      waterUnitsFull: num(pv.waterUnits),
      waterUnitsShare: 0,
      waterCost: num(pv.water),
      yogaSaunaUnitsFull: 0,
      yogaSaunaUnitsShare: num(pv.yogaUnits),
      yogaSaunaCost50: num(pv.yogaSauna),
      iceUnitsFull: 0,
      iceUnitsShare: num(pv.iceUnits),
      iceCost50: num(pv.ice),
      shopUnitsFull: num(pv.shopUnits),
      shopUnitsShare: 0,
      shopCost50: num(pv.shop),
      fridgeUnitsFull: num(pv.fridgeUnits),
      fridgeUnitsShare: 0,
      fridgeGrossCost: num(pv.fridge),
      fridgeNetCost: num(pv.fridge),
      ordinaryFull: 0,
      ordinaryShare: num(pv.ordinary),
      constructionFull: 0,
      constructionShare: num(pv.construction),
      foodFull: 0,
      foodShare: num(pv.food),
      total: num(pv.totCosts)
    },
    totalWithoutUtilities: 0,
    gainWithoutConstructions: num(pv.gainNoConst ?? params.monthlyNetGain),
    totalNetGain: num(pv.netGain ?? params.monthlyNetGain),
    transfersIn: 0,
    transfersOut: 0,
    transfersNet: params.monthlyTransfersNet,
    openingCashBalance: params.openingCashBalance,
    closingCashBalance: num(pv.cashAvail ?? params.closingCashBalance)
  };
  return buildSpaInvoiceHtml(calc, params.config);
}
function resolveVillageInvoicesBaseFolder() {
  return resolveDriveSubpath("Accounting-Village-Invoices", ["Accounting Flower Power Village"]);
}
async function exportPartnerInvoicePdf(params) {
  const folderPath = params.outputFolderOverride || path4.join(resolveVillageInvoicesBaseFolder(), params.season, params.period);
  if (!fs4.existsSync(folderPath)) {
    fs4.mkdirSync(folderPath, { recursive: true });
  }
  const jobs = [];
  if (params.partner === "PON" && params.ponInvoice) {
    jobs.push({
      fileName: `InvoicePon ${params.period}.pdf`,
      html: buildPonInvoiceHtml(
        params.ponInvoice,
        params.activeDevInvestments || [],
        params.config
      )
    });
  } else if (params.partner === "WEE" && params.weeInvoice) {
    jobs.push({
      fileName: `InvoiceWee ${params.period}a.pdf`,
      html: buildWeeInvoiceHtml(params.weeInvoice, params.config)
    });
    jobs.push({
      fileName: `InvoiceWee ${params.period}b.pdf`,
      html: buildWeeAccountingHtml(params.weeInvoice)
    });
  } else if (params.partner === "SPA" && params.spaInvoice) {
    jobs.push({
      fileName: `InvoiceSpa ${params.period}a.pdf`,
      html: buildSpaInvoiceHtml(params.spaInvoice, params.config)
    });
    jobs.push({
      fileName: `InvoiceSpa ${params.period}b.pdf`,
      html: buildSpaAccountingHtml(params.spaInvoice)
    });
  } else {
    throw new Error(`Dati fattura mancanti per partner ${params.partner}.`);
  }
  const files = [];
  for (const job of jobs) {
    const filePath = path4.join(folderPath, job.fileName);
    await renderHtmlToPdfFile(job.html, filePath);
    files.push({ fileName: job.fileName, filePath });
  }
  return {
    fileName: files[0].fileName,
    filePath: files[0].filePath,
    files,
    folderPath
  };
}
async function exportAllPartnerInvoicesPdf(params) {
  const allFiles = [];
  let folderPath = "";
  for (const partner of ["PON", "WEE", "SPA"]) {
    const res = await exportPartnerInvoicePdf({
      partner,
      season: params.season,
      period: params.period,
      ponInvoice: params.ponInvoice,
      weeInvoice: params.weeInvoice,
      spaInvoice: params.spaInvoice,
      config: params.config,
      activeDevInvestments: params.activeDevInvestments,
      outputFolderOverride: params.outputFolderOverride
    });
    folderPath = res.folderPath;
    allFiles.push(...res.files);
  }
  return { files: allFiles, folderPath };
}

// src/admin/accounting/lib/accounting-village/engine.ts
function round2(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}
export {
  ALL_VILLAGE_ROOMS,
  BOOKING_CHANNELS,
  DEFAULT_COST_SHORTCUTS,
  DEFAULT_KBANK_SUPPLIERS,
  ENERGY_METERS,
  FP_ROOMS,
  GH_ROOMS,
  JV_ROOMS,
  VILLAGE_COST_CODES,
  VILLAGE_COST_CODE_MAP,
  buildPartnerPreviewHtml,
  buildPonInvoiceHtml,
  buildSavedInvoicePreviewHtml,
  buildSpaAccountingHtml,
  buildSpaInvoiceHtml,
  buildWeeAccountingHtml,
  buildWeeInvoiceHtml,
  createDefaultSeasonConfig,
  createEmptyEnergyMeters,
  deleteBooking,
  deleteCost,
  exportAllPartnerInvoicesPdf,
  exportPartnerInvoicePdf,
  formatInvoiceNumber,
  getBuddhistYear,
  getMonthAbbr,
  getOrCreateSeasonConfig,
  getPreviousPeriod,
  getPreviousSeason,
  getSeasonForDate,
  getSeasonForPeriod,
  getSeasonMonths,
  getStaffRoster,
  listAllPartnerInvoices,
  listBookings,
  listCosts,
  listDailyRecords,
  listDevInvestments,
  listEnergyReadings,
  listHistory,
  listPartnerInvoices,
  listSalaries,
  normalizeSeasonLabel,
  parseSeasonStartYear,
  resolveVillageInvoicesBaseFolder,
  round2,
  saveSeasonConfig,
  saveStaffRoster,
  upsertBookings,
  upsertCost,
  upsertDailyRecord,
  upsertDevInvestment,
  upsertEnergyReading,
  upsertHistoryRows,
  upsertPartnerInvoice,
  upsertSalaries
};
