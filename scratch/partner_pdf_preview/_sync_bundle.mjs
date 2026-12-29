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

// src/admin/accounting/lib/accounting-village/engine.ts
function round2(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}
function parseUtcDate(iso) {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-").map((x) => Number.parseInt(x, 10));
  if (parts.length !== 3 || parts.some((x) => !Number.isFinite(x))) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}
function toIsoDate(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function daysBetween(checkIn, checkOut) {
  const a = parseUtcDate(checkIn);
  const b = parseUtcDate(checkOut);
  const diff = Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1e3));
  return Math.max(1, diff);
}
function normalizeOctorateChannel(rawSource) {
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
function parseOctorateRoomInfo(rawRoomName, pax = 2) {
  const raw = String(rawRoomName || "").trim();
  const lower = raw.toLowerCase();
  const ratePlan = /\b14d\b/i.test(raw) || lower.endsWith("14d") ? "14d" : "";
  const hasAc = /\bAC\b/.test(raw) || /\ba\/c\b/i.test(raw) || /\bair\s*con/i.test(raw);
  const hasBnb = /\bbnb\b/i.test(raw) || /\bbreakfast\b/i.test(raw) || /\bbf\b/i.test(raw);
  const safePax = Number.isFinite(Number(pax)) && Number(pax) > 0 ? Number(pax) : 2;
  const breakfastPax = hasBnb ? safePax : 0;
  let structure = "FP";
  let roomCode = raw.toUpperCase().slice(0, 10);
  let recognized = false;
  if (/^jvr\b/i.test(raw) || lower.startsWith("jungle") && (/\bright\b/i.test(raw) || lower.includes(" r") || raw[13] === "R")) {
    structure = "JV";
    roomCode = "JVR";
    recognized = true;
  } else if (/^jvl\b/i.test(raw) || lower.startsWith("jungle") && (/\bleft\b/i.test(raw) || lower.includes(" l") || raw[13] === "L")) {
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
  } else if (/^lodge\s*1\b/i.test(raw) || /^room\s*6\b/i.test(raw) || /^r6\b/i.test(raw)) {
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
    roomCode = `ROOM ${m[1]}`;
    recognized = true;
  } else if (lower.startsWith("inter")) {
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
    recognized
  };
}
function normalizeLegacyRoomCode(rawRoom) {
  const upper = String(rawRoom || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!upper) return null;
  for (const r of ALL_VILLAGE_ROOMS) {
    if (r.code === upper) return { structure: r.structure, roomCode: r.code };
    if (r.legacyAliases?.includes(upper)) return { structure: r.structure, roomCode: r.code };
  }
  return null;
}
function computeBookingFinancials(input, config) {
  const nights = daysBetween(input.checkIn, input.checkOut);
  const commPct = Number(config.otaCommissions[input.channel] ?? BOOKING_CHANNELS[input.channel].defaultCommissionPct) || 0;
  const commRate = commPct / 100;
  const amount = Number(input.octorateAmount) || 0;
  const bkfPax = Math.max(0, Number(input.breakfastPax) || 0);
  const hasAc = Boolean(input.hasAc);
  const breakfastGross = round2(nights * bkfPax * config.breakfastCost);
  const acGross = round2(nights * (hasAc ? 1 : 0) * config.acBookingCost);
  const excludeFromWee = input.structure === "JV" && input.channel === "private" && String(input.notes || "").trim().toUpperCase().startsWith("FPV");
  if (input.channel === "private") {
    const netGain2 = round2(amount);
    return {
      nights,
      commissionPct: 0,
      grossAmount: netGain2,
      grsGain: netGain2,
      breakfastGross,
      acGross,
      roomDailyRate: round2(netGain2 / nights),
      netGain: netGain2,
      excludeFromWee
    };
  }
  const channelMeta = BOOKING_CHANNELS[input.channel];
  let grossAmount;
  let grsGain;
  if (channelMeta.octorateProvidesGross) {
    grossAmount = round2(amount);
    grsGain = round2(grossAmount * (1 - commRate));
  } else {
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
    excludeFromWee
  };
}
function splitBookingAcrossMonths(booking) {
  const start = parseUtcDate(booking.checkIn);
  const end = parseUtcDate(booking.checkOut);
  const totalNights = Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1e3)));
  const nightsByPeriod = /* @__PURE__ */ new Map();
  const cursor = new Date(start.getTime());
  for (let i = 0; i < totalNights; i++) {
    const period = toIsoDate(cursor).slice(0, 7);
    nightsByPeriod.set(period, (nightsByPeriod.get(period) || 0) + 1);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const periods = Array.from(nightsByPeriod.keys()).sort();
  const allocations = [];
  let allocatedNet = 0;
  let allocatedGross = 0;
  for (let i = 0; i < periods.length; i++) {
    const period = periods[i];
    const nightsInMonth = nightsByPeriod.get(period);
    const isLast = i === periods.length - 1;
    const proRataNetGain = isLast ? round2(booking.netGain - allocatedNet) : round2(booking.netGain / totalNights * nightsInMonth);
    const proRataGross = isLast ? round2(booking.grossAmount - allocatedGross) : round2(booking.grossAmount / totalNights * nightsInMonth);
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
      proRataGross
    });
  }
  return allocations;
}
function computeRoomMonthlyKpis(bookings, season) {
  const seasonPeriods = new Set(getSeasonMonths(season).map((m) => m.period));
  const map = /* @__PURE__ */ new Map();
  const add = (period, structure, roomCode, days, netGain) => {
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
  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period) || a.structure.localeCompare(b.structure) || a.roomCode.localeCompare(b.roomCode)).map((x) => ({
    ...x,
    adr: x.days > 0 ? round2(x.netGain / x.days) : 0
  }));
}
function computeEnergyMonth(current, previous, config) {
  const kwhCost = Number(config.energyCostPerKwh) || 21.4;
  const c = current.meters;
  const p = previous?.meters;
  const warnings = [];
  const safeDelta = (label, currVal, prevVal) => {
    const cv = Number(currVal) || 0;
    const pv = Number(prevVal) || 0;
    if (previous && cv > 0 && cv < pv) {
      warnings.push(`${label}: lettura (${cv}) inferiore al mese precedente (${pv})`);
      return 0;
    }
    return previous ? round2(Math.max(0, cv - pv)) : 0;
  };
  const totSolarCurrent = round2(
    (Number(c.inverter1) || 0) + (Number(c.inverter2) || 0) + (Number(c.inverter3) || 0) + (Number(c.inverter4) || 0)
  );
  const totSolarPrev = p ? round2(
    (Number(p.inverter1) || 0) + (Number(p.inverter2) || 0) + (Number(p.inverter3) || 0) + (Number(p.inverter4) || 0)
  ) : 0;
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
  const jvBaseUnits = safeDelta("9 Jungle Villas", c.energyJv, p?.energyJv);
  const gardenJvUnits = safeDelta("10 Garden JV", c.gardenJv, p?.gardenJv);
  const poolUnits = safeDelta("11 Pool", c.pool, p?.pool);
  const jvTotalUnits = round2(jvBaseUnits + gardenJvUnits + poolUnits);
  const jvTotalCost = round2(jvTotalUnits * kwhCost);
  const iceUnits = safeDelta("12 Ice Machine", c.ice, p?.ice);
  const public2Units = safeDelta("13 Public 2", c.public2, p?.public2);
  const yogaUnits = previous && (Number(c.yoga) || 0) >= (Number(p?.yoga) || 0) ? round2((Number(c.yoga) || 0) - (Number(p?.yoga) || 0)) : round2(Math.max(0, Number(c.yoga) || 0));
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
    warnings
  };
}
function createEmptyCostsByCode() {
  const out = {};
  for (const item of VILLAGE_COST_CODES) out[item.code] = 0;
  return out;
}
function computeMonthlySectionTotals(period, dailyRecords, costs, salaries, config) {
  const monthDaily = dailyRecords.filter((d) => d.period === period);
  const monthCosts = costs.filter((c) => c.period === period);
  const monthSalaries = salaries.filter((s) => s.period === period);
  const rest = {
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
    incomeForPon: 0
  };
  const act = {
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
    total: 0
  };
  const extra = {
    acGross: 0,
    acNetGain: 0,
    laundry: 0,
    motorbike: 0,
    tickets: 0,
    ganjaIn: 0,
    ganjaOut: 0,
    ganjaGain: 0,
    tukTuk: 0,
    activitiesTotal: 0
  };
  const mkt = {
    income: 0,
    home: 0,
    tickets: 0,
    rents: 0,
    xtr20: 0,
    costs: 0,
    outCost: 0,
    cash: 0,
    workedDays: 0,
    gain: 0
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
    extra.acGross - extra.acGross / (config.acExtraPriceDivisor || 40) * config.energyCostPerKwh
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
    if (costsByCode[c.code] !== void 0) {
      costsByCode[c.code] = round2(costsByCode[c.code] + (Number(c.amount) || 0));
    }
  }
  const salaryByDept = { FP: 0, JV: 0, SPA: 0 };
  for (const s of monthSalaries) {
    const dept = s.department === "JV" || s.department === "SPA" ? s.department : "FP";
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
    salaryTotal
  };
}
function emptyHalf(label) {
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
      incomeForPon: 0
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
      activitiesTotal: 0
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
      total: 0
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
      gain: 0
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
      totalNoDev: 0
    },
    netGainAll: 0,
    netGainAllEur: 0,
    netGainNoDev: 0,
    netGainNoDevEur: 0
  };
}
function finalizeHalf(h, fx) {
  const rate = fx > 0 ? fx : 37.2;
  h.accommodations.fp = round2(h.accommodations.fp);
  h.accommodations.gh = round2(h.accommodations.gh);
  h.accommodations.jvFull = round2(h.accommodations.jvFull);
  h.accommodations.jvHalf = round2(h.accommodations.jvFull * 0.5);
  h.accommodations.total = round2(h.accommodations.fp + h.accommodations.gh + h.accommodations.jvHalf);
  h.grossIncomeAll = round2(
    h.market.income + h.restaurant.incomeFp + h.restaurant.bnbFpBaht + h.accommodations.fp + h.accommodations.gh + h.accommodations.jvHalf + h.extra.acNetGain + h.extra.laundry + h.extra.motorbike + h.extra.tickets + h.extra.ganjaGain + h.extra.tukTuk + h.activities.total
  );
  h.grossIncomeAllEur = round2(h.grossIncomeAll / rate);
  h.grossIncomeFpOnly = round2(
    h.market.income + h.restaurant.incomeFp + h.restaurant.bnbFpBaht + h.extra.acNetGain + h.extra.laundry + h.extra.motorbike + h.extra.tickets + h.extra.ganjaGain + h.extra.tukTuk + h.activities.total
  );
  h.grossIncomeFpOnlyEur = round2(h.grossIncomeFpOnly / rate);
  h.costs.costsJvHalf = round2(h.costs.costsJvFull * 0.5);
  h.costs.devJvHalf = round2(h.costs.devJvFull * 0.5);
  h.costs.salaryTotal = round2(h.costs.salaryFp + h.costs.salaryJv + h.costs.salarySpa);
  h.costs.totalAllCosts = round2(
    h.market.costs + h.market.outCost + h.restaurant.costs + h.restaurant.outCosts + h.restaurant.help + h.costs.ordinary + h.costs.maintFp + h.costs.devFp + h.costs.maintGh + h.costs.devGh + h.costs.costsJvHalf + h.costs.devJvHalf + h.costs.foodStaff + h.costs.diesel + h.costs.energyFp + h.costs.public2Fp + h.costs.energyJvHalf + h.costs.water + h.costs.accounting + h.costs.nomineeFp + h.costs.salaryTotal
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
function computeSeasonBalance(season, bookings, dailyRecords, costs, salaries, config) {
  const months = getSeasonMonths(season);
  const kpis = computeRoomMonthlyKpis(bookings, season);
  const high = emptyHalf("high");
  const low = emptyHalf("low");
  const accumulate = (target, mPeriod) => {
    const t = computeMonthlySectionTotals(mPeriod, dailyRecords, costs, salaries, config);
    target.workedDays += t.restaurant.workedDays;
    for (const k of kpis) {
      if (k.period !== mPeriod || k.roomCode !== "TOTAL") continue;
      if (k.structure === "FP") target.accommodations.fp += k.netGain;
      if (k.structure === "GH") target.accommodations.gh += k.netGain;
      if (k.structure === "JV") target.accommodations.jvFull += k.netGain;
    }
    Object.keys(target.restaurant).forEach((k) => {
      target.restaurant[k] = round2(target.restaurant[k] + t.restaurant[k]);
    });
    Object.keys(target.extra).forEach((k) => {
      target.extra[k] = round2(target.extra[k] + t.extra[k]);
    });
    Object.keys(target.activities).forEach((k) => {
      target.activities[k] = round2(target.activities[k] + t.activities[k]);
    });
    Object.keys(target.market).forEach((k) => {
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
  Object.keys(year.restaurant).forEach((k) => {
    year.restaurant[k] = round2(high.restaurant[k] + low.restaurant[k]);
  });
  Object.keys(year.extra).forEach((k) => {
    year.extra[k] = round2(high.extra[k] + low.extra[k]);
  });
  Object.keys(year.activities).forEach((k) => {
    year.activities[k] = round2(high.activities[k] + low.activities[k]);
  });
  Object.keys(year.market).forEach((k) => {
    year.market[k] = round2(high.market[k] + low.market[k]);
  });
  Object.keys(year.costs).forEach((k) => {
    year.costs[k] = round2(high.costs[k] + low.costs[k]);
  });
  return {
    season,
    exchangeRateEur: config.exchangeRateEur,
    high: finalizeHalf(high, config.exchangeRateEur),
    low: finalizeHalf(low, config.exchangeRateEur),
    year: finalizeHalf(year, config.exchangeRateEur)
  };
}
function computePonInvoice(params) {
  const {
    period,
    season,
    sectionTotals: t,
    fpRoomNetGain,
    energy,
    config,
    activeDevInvestments = [],
    adjustments
  } = params;
  const rules = config.partnerRules;
  const incomeExtra = round2(
    t.extra.laundry + t.extra.motorbike + t.extra.tukTuk + t.extra.tickets + t.extra.ganjaGain
  );
  const rawIncomes = {
    bungalowsFp: round2(fpRoomNetGain),
    restaurant: t.restaurant.incomeForPon,
    market: t.market.gain,
    extra: incomeExtra,
    total: 0
  };
  rawIncomes.total = round2(
    rawIncomes.bungalowsFp + rawIncomes.restaurant + rawIncomes.market + rawIncomes.extra
  );
  const cut = (val, pct) => {
    const p = Number(pct) || 0;
    if (p === 0) return round2(val);
    return round2(val * (1 - p / 100));
  };
  const incomes = {
    bungalowsFp: cut(rawIncomes.bungalowsFp, adjustments?.bungalowsCutPct),
    restaurant: cut(rawIncomes.restaurant, adjustments?.restaurantCutPct),
    market: cut(rawIncomes.market, adjustments?.marketCutPct),
    extra: cut(rawIncomes.extra, adjustments?.extraCutPct),
    total: 0
  };
  incomes.total = round2(incomes.bungalowsFp + incomes.restaurant + incomes.market + incomes.extra);
  const salaryNet = round2(t.salaryTotal * rules.ponSalaryMultiplier);
  const electricityCost = round2(energy.totalUnitsForPon * config.energyCostPerKwh);
  const ordinaryCosts = t.costsByCode.ORDINARY;
  const foodStaff = t.restaurant.foodStaffBaht;
  const extraCost = round2(Math.max(0, Number(adjustments?.extraCostAmount) || 0));
  const ordinaryPlusFoodStaff = round2(ordinaryCosts + foodStaff + extraCost);
  const maintenanceFp = t.costsByCode["MAINT-FP"];
  const accountingCosts = t.costsByCode.ACCOUNT;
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
    total: round2(salaryNet + electricityCost + ordinaryPlusFoodStaff + maintenanceFp + accountingCosts)
  };
  const exemptDevAmount = rules.ponExemptDevInvestments ? round2(
    activeDevInvestments.filter((inv) => inv.active && inv.recoveredAmount < inv.totalCost).reduce((s, inv) => s + Math.max(0, inv.totalCost - inv.recoveredAmount), 0)
  ) : 0;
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
    commissionAmount
  };
}
function formatDmy(iso) {
  const clean = String(iso || "").slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
function computeWeeInvoice(params) {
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
    adjustments
  } = params;
  const rules = config.partnerRules;
  const mode = modeOverride || rules.weeBookingMode;
  const effectiveDiscountPct = adjustments?.roomsDiscountPct !== void 0 ? Number(adjustments.roomsDiscountPct) || 0 : Number(rules.weeInvoiceDiscountPct) || 0;
  const discountFactor = (100 - effectiveDiscountPct) / 100;
  const details = [];
  for (const b of bookings) {
    if (b.structure !== "JV") continue;
    if (b.excludeFromWee) continue;
    if (mode === "checkin_month") {
      if (b.checkIn.slice(0, 7) !== period) continue;
      const days = b.nights;
      const dailyGross = days > 0 ? round2(b.netGain / days * discountFactor) : 0;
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
        netGain
      });
    } else {
      const alloc = splitBookingAcrossMonths(b).find((a) => a.period === period);
      if (!alloc) continue;
      const dailyGross = alloc.nightsInMonth > 0 ? round2(alloc.proRataNetGain / alloc.nightsInMonth * discountFactor) : 0;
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
        netGain
      });
    }
  }
  details.sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.roomCode.localeCompare(b.roomCode));
  const roomsRentalFull = round2(details.reduce((s, d) => s + d.netGain, 0));
  const roomsRentalShare = round2(roomsRentalFull * (rules.weeRoomSharePct / 100));
  const salaryFull = t.salaryByDept.JV;
  const salaryShare = round2(salaryFull * (rules.weeSalarySharePct / 100));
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
  const costItems = [
    ...monthlyCosts.filter((c) => c.period === period && (c.code === "COSTS-JV" || c.code === "DEV-JV")).sort((a, b) => a.entryDate.localeCompare(b.entryDate)).map((c) => ({
      date: formatDmy(c.entryDate),
      description: c.description,
      amount: round2(c.amount)
    })),
    ...monthlySalaries.filter((s) => s.period === period && s.department === "JV").sort((a, b) => a.staffName.localeCompare(b.staffName)).map((s) => ({
      date: `Month: ${monthAbbr}`,
      description: `Salary 100% ${s.staffName.toUpperCase()}`,
      amount: round2(s.amount)
    }))
  ];
  const transferItems = monthlyCosts.filter((c) => c.period === period && (c.code === "TRSFR-OUT-WEE" || c.code === "TRSFR-IN-WEE")).sort((a, b) => a.entryDate.localeCompare(b.entryDate)).map((c) => {
    const direction = c.code === "TRSFR-IN-WEE" ? "in" : "out";
    const amt = Math.abs(round2(c.amount));
    return {
      date: formatDmy(c.entryDate),
      description: c.description,
      amount: direction === "out" ? -amt : amt,
      direction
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
      total: totalCosts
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
    adjustments
  };
}
function computeSpaInvoice(params) {
  const {
    period,
    season,
    sectionTotals: t,
    energy,
    config,
    openingCashBalance,
    monthlyCosts = [],
    monthlySalaries = []
  } = params;
  const rules = config.partnerRules;
  const kwhCost = config.energyCostPerKwh;
  const waterCostPerUnit = config.waterCostPerUnit > 0 ? config.waterCostPerUnit : 20;
  const includeLegacy = Boolean(rules.spaIncludeLegacyItems || config.enabledModules?.spaLegacy);
  const incomes = {
    activities: includeLegacy ? round2(t.activities.total) : 0,
    retreats: 0,
    tukTuk50: includeLegacy ? round2(t.extra.tukTuk * 0.5) : 0,
    total: 0
  };
  incomes.total = round2(incomes.activities + incomes.retreats + incomes.tukTuk50);
  const salaryFull = t.salaryByDept.SPA;
  const salaryShare = round2(salaryFull * (rules.spaSalarySharePct / 100));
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
  const fridgeNetCost = round2(fridgeGrossCost - iceCost50);
  const ordinaryFull = t.costsByCode["COSTS-SPA"];
  const ordinaryShare = round2(ordinaryFull * (rules.spaOrdinarySharePct / 100));
  const constructionFull = includeLegacy ? t.costsByCode["DEV-SPA"] : 0;
  const constructionShare = round2(constructionFull * 0.5);
  const foodFull = t.restaurant.foodShop;
  const foodShare = round2(foodFull * (rules.spaFoodSharePct / 100));
  const totalCosts = round2(
    salaryShare + waterCost + yogaSaunaCost50 + shopCost50 + fridgeNetCost + ordinaryShare + constructionShare + foodShare
  );
  const totalWithoutUtilities = round2(-(salaryShare + waterCost + ordinaryShare));
  const gainWithoutConstructions = round2(incomes.total - (totalCosts - constructionShare));
  const totalNetGain = round2(incomes.total - totalCosts);
  const transfersIn = t.costsByCode["TRSFR-IN-SPA"];
  const transfersOut = t.costsByCode["TRSFR-OUT-SPA"];
  const transfersNet = round2(transfersIn - transfersOut);
  const closingCashBalance = round2(openingCashBalance + totalNetGain + transfersNet);
  const monthAbbr = getMonthAbbr(period);
  const costItems = [
    ...monthlyCosts.filter((c) => c.period === period && (c.code === "COSTS-SPA" || c.code === "DEV-SPA")).sort((a, b) => a.entryDate.localeCompare(b.entryDate)).map((c) => ({
      date: formatDmy(c.entryDate),
      description: c.description,
      amount: round2(c.amount)
    })),
    ...monthlySalaries.filter((s) => s.period === period && s.department === "SPA").sort((a, b) => a.staffName.localeCompare(b.staffName)).map((s) => ({
      date: `Month: ${monthAbbr}`,
      description: `Salary ${s.staffName.toUpperCase()}`,
      amount: round2(s.amount)
    }))
  ];
  if (energy.iceUnits > 0) {
    costItems.push({
      date: `Month: ${monthAbbr}`,
      description: "ENERGY ICE 50%",
      amount: round2(energy.iceUnits * 0.5)
    });
  }
  const transferItems = monthlyCosts.filter((c) => c.period === period && (c.code === "TRSFR-OUT-SPA" || c.code === "TRSFR-IN-SPA")).sort((a, b) => a.entryDate.localeCompare(b.entryDate)).map((c) => {
    const direction = c.code === "TRSFR-IN-SPA" ? "in" : "out";
    const amt = Math.abs(round2(c.amount));
    return {
      date: formatDmy(c.entryDate),
      description: c.description,
      amount: direction === "out" ? -amt : amt,
      direction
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
      total: totalCosts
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
    transferItems
  };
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
  computeBookingFinancials,
  computeEnergyMonth,
  computeMonthlySectionTotals,
  computePonInvoice,
  computeRoomMonthlyKpis,
  computeSeasonBalance,
  computeSpaInvoice,
  computeWeeInvoice,
  createDefaultSeasonConfig,
  createEmptyCostsByCode,
  createEmptyEnergyMeters,
  daysBetween,
  deleteBooking,
  deleteCost,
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
  normalizeLegacyRoomCode,
  normalizeOctorateChannel,
  normalizeSeasonLabel,
  parseOctorateRoomInfo,
  parseSeasonStartYear,
  round2,
  saveSeasonConfig,
  saveStaffRoster,
  splitBookingAcrossMonths,
  upsertBookings,
  upsertCost,
  upsertDailyRecord,
  upsertDevInvestment,
  upsertEnergyReading,
  upsertHistoryRows,
  upsertPartnerInvoice,
  upsertSalaries
};
