import type {
  BookingChannel,
  CostShortcut,
  EnergyMetersMap,
  KbankSupplier,
  PartnerCode,
  VillageCostCode,
  VillageSeasonConfig,
  VillageStructure,
} from "./types";

export interface RoomDefinition {
  code: string;
  label: string;
  structure: VillageStructure;
  legacyAliases?: string[];
}

export const FP_ROOMS: RoomDefinition[] = [
  { code: "RED", label: "Red Bungalow", structure: "FP", legacyAliases: ["RED"] },
  { code: "YEL", label: "Yellow Bungalow", structure: "FP", legacyAliases: ["YELLOW", "YEL"] },
  { code: "GRE", label: "Green Bungalow", structure: "FP", legacyAliases: ["GREEN", "GRE"] },
  { code: "LAG", label: "Lagoon Tent", structure: "FP", legacyAliases: ["LAGOON", "LAGON", "LAG"] },
  { code: "CAM", label: "Camel Tent", structure: "FP", legacyAliases: ["CAMEL", "CAM"] },
  { code: "PEN", label: "Villa Penthouse", structure: "FP", legacyAliases: ["PENT", "PENTHOUSE", "PEN"] },
  { code: "INT", label: "Internal Room", structure: "FP", legacyAliases: ["INTER", "INTERNAL", "INT"] },
  { code: "EXT", label: "Extra Room", structure: "FP", legacyAliases: ["EXTRA", "EXT"] },
];

export const GH_ROOMS: RoomDefinition[] = [
  { code: "ROOM 1", label: "Room 1", structure: "GH", legacyAliases: ["ROOM 1", "R1"] },
  { code: "ROOM 2", label: "Room 2", structure: "GH", legacyAliases: ["ROOM 2", "R2"] },
  { code: "ROOM 3", label: "Room 3", structure: "GH", legacyAliases: ["ROOM 3", "R3"] },
  { code: "ROOM 4", label: "Room 4", structure: "GH", legacyAliases: ["ROOM 4", "R4"] },
  { code: "ROOM 5", label: "Room 5", structure: "GH", legacyAliases: ["ROOM 5", "R5"] },
  { code: "LODGE 1", label: "Lodge 1 (Room 6)", structure: "GH", legacyAliases: ["ROOM 6", "R6", "LODGE 1", "LODGE1"] },
  { code: "LODGE 2", label: "Lodge 2", structure: "GH", legacyAliases: ["LODGE 2", "LODGE2"] },
];

export const JV_ROOMS: RoomDefinition[] = [
  { code: "JV", label: "Jungle Villa", structure: "JV", legacyAliases: ["J.VILLA", "JV", "JUNGLE VILLA"] },
  { code: "JVL", label: "Jungle Villa Left", structure: "JV", legacyAliases: ["J.VILLA L", "JVL"] },
  { code: "JVR", label: "Jungle Villa Right", structure: "JV", legacyAliases: ["J.VILLA R", "JVR"] },
  { code: "P&L", label: "Peace & Love Villa", structure: "JV", legacyAliases: ["P & L", "P&L"] },
];

export const ALL_VILLAGE_ROOMS: RoomDefinition[] = [...FP_ROOMS, ...GH_ROOMS, ...JV_ROOMS];

export interface ChannelMeta {
  id: BookingChannel;
  shortCode: string;
  label: string;
  defaultCommissionPct: number;
  octorateProvidesGross: boolean; // Booking sends gross; other OTAs send net/grsGain
  colorHex: string;
}

export const BOOKING_CHANNELS: Record<BookingChannel, ChannelMeta> = {
  private: {
    id: "private",
    shortCode: "P",
    label: "0 - PRIVATE [P]",
    defaultCommissionPct: 0,
    octorateProvidesGross: false,
    colorHex: "#34d399",
  },
  booking: {
    id: "booking",
    shortCode: "B",
    label: "1 - BOOKING [B]",
    defaultCommissionPct: 17.2,
    octorateProvidesGross: true,
    colorHex: "#2563eb",
  },
  agoda: {
    id: "agoda",
    shortCode: "G",
    label: "2 - AGODA [G]",
    defaultCommissionPct: 18,
    octorateProvidesGross: false,
    colorHex: "#8b5cf6",
  },
  airbnb: {
    id: "airbnb",
    shortCode: "A",
    label: "3 - AIRBNB [A]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#f43f5e",
  },
  expedia: {
    id: "expedia",
    shortCode: "E",
    label: "4 - EXPEDIA [E]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#f59e0b",
  },
  ctrip: {
    id: "ctrip",
    shortCode: "C",
    label: "5 - C-TRIP [C]",
    defaultCommissionPct: 15,
    octorateProvidesGross: false,
    colorHex: "#06b6d4",
  },
  website: {
    id: "website",
    shortCode: "W",
    label: "6 - WEBSITE [W]",
    defaultCommissionPct: 0,
    octorateProvidesGross: false,
    colorHex: "#84cc16",
  },
};

export interface CostCodeMeta {
  code: VillageCostCode;
  label: string;
  description: string;
  partnerTag: PartnerCode | null;
  legacyCol: string;
}

export const VILLAGE_COST_CODES: CostCodeMeta[] = [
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
  { code: "ENERGY-FP", label: "ENERGY FP", description: "PJ Power Flower Power — Corrente pubblica", partnerTag: "PON", legacyCol: "L" },
  { code: "ENERGY-JV", label: "ENERGY JV", description: "PJ Power Jungle Villas — Corrente pubblica", partnerTag: "WEE", legacyCol: "U" },
  { code: "TRSFR-OUT-WEE", label: "TRANSFER OUT WEE", description: "Trasferimento bancario verso Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-IN-WEE", label: "TRANSFER IN WEE", description: "Trasferimento bancario da Wee", partnerTag: "WEE", legacyCol: "T" },
  { code: "TRSFR-OUT-SPA", label: "TRANSFER OUT SPA", description: "Trasferimento bancario verso Valerio", partnerTag: "SPA", legacyCol: "J" },
  { code: "TRSFR-IN-SPA", label: "TRANSFER IN SPA", description: "Trasferimento bancario da Valerio", partnerTag: "SPA", legacyCol: "K" },
  { code: "NOMINEE-FP", label: "NOMINEE FP", description: "Commissione 10% Nominee (calcolata da Invoice PON)", partnerTag: "PON", legacyCol: "S" },
  { code: "PUBLIC-2", label: "PUBLIC 2", description: "Quota teorica Public 2 FP (esclusa SPA)", partnerTag: null, legacyCol: "V" },
];

export const VILLAGE_COST_CODE_MAP: Record<VillageCostCode, CostCodeMeta> =
  VILLAGE_COST_CODES.reduce((acc, item) => {
    acc[item.code] = item;
    return acc;
  }, {} as Record<VillageCostCode, CostCodeMeta>);

export interface EnergyMeterMeta {
  key: keyof EnergyMetersMap;
  number: string;
  label: string;
  group: "solar" | "public" | "gh" | "jv" | "spa" | "other";
}

export const ENERGY_METERS: EnergyMeterMeta[] = [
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
  { key: "extra", number: "17", label: "Extra", group: "other" },
];

export const DEFAULT_COST_SHORTCUTS: CostShortcut[] = [
  { code: "ORDINARY", description: "Shipment" },
  { code: "ORDINARY", description: "Parcels" },
  { code: "DEV-SPA", description: "Materials Koh Phayam shops" },
  { code: "DEV-FP", description: "Materials Koh Phayam shops" },
  { code: "MAINT-FP", description: "Materials Koh Phayam shops" },
  { code: "DEV-SPA", description: "Freelancers Burmese Workers" },
  { code: "DEV-FP", description: "Freelancers Burmese Workers" },
  { code: "DEV-SPA", description: "Materials Ranong with Pee Toy" },
  { code: "DEV-FP", description: "Materials Ranong with Pee Toy" },
  { code: "ENERGY-FP", description: "PJ Power", defaultAmount: 9993.8 },
  { code: "ENERGY-FP", description: "PJ Power", defaultAmount: 19988 },
  { code: "ENERGY-FP", description: "PJ Power 2", defaultAmount: 9993.8 },
  { code: "ENERGY-FP", description: "PJ Power Lodges", defaultAmount: 9993.8 },
  { code: "ENERGY-JV", description: "PJ Power", defaultAmount: 9993.8 },
  { code: "COSTS-SPA", description: "PJ Power", defaultAmount: 9993.8 },
  { code: "WATER", description: "Public Water" },
];

export const DEFAULT_KBANK_SUPPLIERS: KbankSupplier[] = [
  { bankName: "AOUYPORN BOON", label: "Cigarettes Ranong" },
  { bankName: "MR. MANA THONGYOO", label: "Gong" },
  { bankName: "ARPORN LAWARI", label: "Wall Icecream" },
  { bankName: "MR. WANNAPA PRASONBOON", label: "Pang" },
  { bankName: "MS. UTUMPORN PUTTHAMRONG", label: "Taikak" },
  { bankName: "PHAPIPONG", label: "Mr Gao" },
  { bankName: "MISS SUPANICH DETWATTANADET", label: "Pharmacy" },
];

export function createEmptyEnergyMeters(): EnergyMetersMap {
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
    extra: 0,
  };
}

export function createDefaultSeasonConfig(season: string): VillageSeasonConfig {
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
      website: 0,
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
    },
    enabledModules: {
      market: false,
      diesel: false,
      ganja: false,
      tukTuk: false,
      activitiesExtras: false,
      spaLegacy: false,
    },
    costShortcuts: [...DEFAULT_COST_SHORTCUTS],
    kbankSuppliers: [...DEFAULT_KBANK_SUPPLIERS],
  };
}

const MONTH_ABBRS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH_NAMES_EN = [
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
  "DECEMBER",
];

/**
 * Business season runs NOV..OCT:
 * - "2025-11-01" -> "2025-26"
 * - "2026-04-15" -> "2025-26"
 * - "2026-10-31" -> "2025-26"
 * - "2026-11-01" -> "2026-27"
 */
export function getSeasonForDate(isoDate: string): string {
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

export function getSeasonForPeriod(period: string): string {
  return getSeasonForDate(`${period.slice(0, 7)}-01`);
}

export interface SeasonMonthInfo {
  period: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  abbr: string; // NOV..OCT
  nameEn: string; // NOVEMBER..OCTOBER
  half: "high" | "low";
}

export function parseSeasonStartYear(season: string): number {
  const m = String(season || "").match(/^(\d{4})[-/](\d{2}|\d{4})$/);
  if (!m) throw new Error(`Invalid season format: ${season} (expected YYYY-YY)`);
  return Number.parseInt(m[1], 10);
}

export function getSeasonMonths(season: string): SeasonMonthInfo[] {
  const startYear = parseSeasonStartYear(season);
  const order: Array<{ month: number; offset: number; half: "high" | "low" }> = [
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
    { month: 10, offset: 1, half: "low" },
  ];
  return order.map(({ month, offset, half }) => {
    const year = startYear + offset;
    return {
      period: `${year}-${String(month).padStart(2, "0")}`,
      year,
      month,
      abbr: MONTH_ABBRS[month - 1],
      nameEn: MONTH_NAMES_EN[month - 1],
      half,
    };
  });
}

export function getPreviousPeriod(period: string): string {
  const m = String(period || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error(`Invalid period format: ${period}`);
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function getMonthAbbr(period: string): string {
  const month = Number.parseInt(String(period || "").slice(5, 7), 10);
  return MONTH_ABBRS[month - 1] || "";
}

export function formatInvoiceNumber(period: string): string {
  const m = String(period || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return "";
  return `00${m[2]}/${m[1].slice(-2)}`;
}

export function getBuddhistYear(period: string): number {
  const year = Number.parseInt(String(period || "").slice(0, 4), 10);
  return Number.isFinite(year) ? year + 543 : 0;
}

export function normalizeSeasonLabel(raw: string): string {
  const m = String(raw || "").match(/(\d{4})[-/](\d{2}|\d{4})/);
  if (!m) return raw.trim();
  const startYear = m[1];
  const endShort = m[2].slice(-2);
  return `${startYear}-${endShort}`;
}

export function getPreviousSeason(season: string): string {
  const startYear = parseSeasonStartYear(season);
  return `${startYear - 1}-${String(startYear).slice(-2)}`;
}
