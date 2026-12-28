export type VillageStructure = "FP" | "GH" | "JV";

export type BookingChannel =
  | "private"
  | "booking"
  | "agoda"
  | "airbnb"
  | "expedia"
  | "ctrip"
  | "website";

export type VillageCostCode =
  | "ORDINARY"
  | "MAINT-FP"
  | "DEV-FP"
  | "MAINT-GH"
  | "DEV-GH"
  | "COSTS-JV"
  | "DEV-JV"
  | "COSTS-SPA"
  | "DEV-SPA"
  | "ACCOUNT"
  | "WATER"
  | "DIESEL"
  | "ENERGY-FP"
  | "ENERGY-JV"
  | "TRSFR-OUT-WEE"
  | "TRSFR-IN-WEE"
  | "TRSFR-OUT-SPA"
  | "TRSFR-IN-SPA"
  | "NOMINEE-FP"
  | "PUBLIC-2";

export type PartnerCode = "PON" | "WEE" | "SPA";

export type StaffDepartment = "FP" | "JV" | "SPA";

export type InvoiceStatus = "draft" | "finalized";

export type WeeBookingMode = "checkin_month" | "prorata";

export interface CostShortcut {
  code: VillageCostCode;
  description: string;
  defaultAmount?: number;
}

export interface KbankSupplier {
  bankName: string;
  label: string;
}

export interface VillagePartnerRules {
  ponCommissionPct: number;
  ponSalaryMultiplier: number;
  ponExemptDevInvestments: boolean;
  weeRoomSharePct: number;
  weeSalarySharePct: number;
  weeElectricitySharePct: number;
  weeWaterSharePct: number;
  weeOrdinarySharePct: number;
  weeConstructionSharePct: number;
  weeBookingMode: WeeBookingMode;
  weeInvoiceDiscountPct: number;
  spaSalarySharePct: number;
  spaWaterSharePct: number;
  spaIceSharePct: number;
  spaShopSharePct: number;
  spaFridgeSharePct: number;
  spaOrdinarySharePct: number;
  spaFoodSharePct: number;
  spaIncludeLegacyItems: boolean;
  ponPaymentFooterEn?: string;
  ponPaymentFooterTh?: string;
  weePaymentFooterEn?: string;
  weePaymentFooterTh?: string;
  spaPaymentFooterEn?: string;
  spaPaymentFooterTh?: string;
}

export interface VillageEnabledModules {
  market: boolean;
  diesel: boolean;
  ganja: boolean;
  tukTuk: boolean;
  activitiesExtras: boolean;
  spaLegacy: boolean;
}

export interface VillageSeasonConfig {
  season: string; // e.g. "2025-26"
  exchangeRateEur: number;
  energyCostPerKwh: number;
  waterCostPerUnit: number;
  breakfastCost: number;
  restaurantBnbRate: number;
  foodStaffRate: number;
  acBookingCost: number;
  acExtraPriceDivisor: number;
  dieselTanicheDefault: number;
  otaCommissions: Record<BookingChannel, number>;
  partnerRules: VillagePartnerRules;
  enabledModules: VillageEnabledModules;
  costShortcuts: CostShortcut[];
  kbankSuppliers: KbankSupplier[];
  updatedAt?: string;
}

export interface VillageBookingRecord {
  id: string;
  season: string;
  structure: VillageStructure;
  roomCode: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  nights: number;
  channel: BookingChannel;
  ratePlan: string;
  breakfastPax: number;
  hasAc: boolean;
  extraBed: number;
  pax: number;
  octorateAmount: number;
  grossAmount: number;
  netGain: number;
  commissionPct: number;
  bookingCode: string;
  guestName: string;
  country: string;
  notes: string;
  excludeFromWee: boolean;
  source: string;
  manualOverride: boolean;
  updatedAt?: string;
}

export interface RestaurantDaily {
  incomeFp?: number;
  nBnbFp?: number;
  costs?: number;
  outCosts?: number;
  help?: number;
  nFoodStaff?: number;
  cash?: number;
  wholesale?: number;
  foodShop?: number;
}

export interface ExtraDaily {
  ac?: number;
  laundry?: number;
  motorbike?: number;
  tickets?: number;
  ganjaIn?: number;
  ganjaOut?: number;
  tukTuk?: number;
}

export interface ActivitiesDaily {
  massage?: number;
  sauna?: number;
  iceBath?: number;
  gym?: number;
  yoga?: number;
  pilates?: number;
  qiGong?: number;
  x1?: number;
  x2?: number;
  x3?: number;
}

export interface MarketDaily {
  income?: number;
  home?: number;
  tickets?: number;
  rents?: number;
  xtr20?: number;
  costs?: number;
  outCost?: number;
  cash?: number;
}

export interface VillageDailyRecord {
  entryDate: string; // YYYY-MM-DD
  season: string;
  period: string; // YYYY-MM
  restaurant: RestaurantDaily;
  extra: ExtraDaily;
  activities: ActivitiesDaily;
  market: MarketDaily;
  notes?: string;
  source?: string;
  updatedAt?: string;
}

export interface VillageCostRecord {
  id: string;
  season: string;
  period: string; // YYYY-MM
  entryDate: string; // YYYY-MM-DD
  code: VillageCostCode;
  description: string;
  amount: number;
  quantity?: number | null;
  partnerTag?: PartnerCode | null;
  source?: string;
  notes?: string;
  updatedAt?: string;
}

export interface EnergyMetersMap {
  generator: number;
  inverter1: number;
  inverter2: number;
  inverter3: number;
  inverter4: number;
  public1: number;
  shopFridge: number;
  shop: number;
  ghSolar: number;
  ghPublic: number;
  inputInverter: number;
  energyJv: number;
  gardenJv: number;
  pool: number;
  ice: number;
  public2: number;
  yoga: number;
  sauna: number;
  houseSpa: number;
  extra?: number;
}

export interface EnergyMetersReading {
  period: string; // YYYY-MM
  season: string;
  readingDate: string | null;
  meters: EnergyMetersMap;
  isBaseline: boolean;
  notes?: string;
  source?: string;
  updatedAt?: string;
}

export interface VillageStaffMember {
  id: string;
  name: string;
  department: StaffDepartment;
  role: string;
  active: boolean;
  sortOrder: number;
  updatedAt?: string;
}

export interface VillageSalaryEntry {
  period: string; // YYYY-MM
  staffId: string;
  season: string;
  staffName: string;
  department: StaffDepartment;
  amount: number;
  loan: number;
  statusNote: string;
  updatedAt?: string;
}

export interface PartnerInvoiceRecord {
  partner: PartnerCode;
  period: string; // YYYY-MM
  season: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  openingCashBalance: number;
  monthlyNetGain: number;
  monthlyTransfersNet: number;
  closingCashBalance: number;
  snapshot: Record<string, unknown>;
  pdfExportedAt?: string | null;
  finalizedAt?: string | null;
  updatedAt?: string;
}

export interface DevInvestmentRecord {
  id: string;
  title: string;
  category: string;
  totalCost: number;
  recoveredAmount: number;
  startPeriod: string;
  notes: string;
  active: boolean;
  updatedAt?: string;
}

export interface HistoricalRecord {
  id: string;
  dataset: "room_monthly" | "confr_rest" | "confr_extra" | "partner_opening_balance" | string;
  season: string;
  period: string;
  payload: Record<string, unknown>;
  updatedAt?: string;
}

// ============================================================
// COMPUTED OUTPUT TYPES
// ============================================================

export interface ParsedRoomInfo {
  structure: VillageStructure;
  roomCode: string;
  ratePlan: string;
  hasAc: boolean;
  breakfastPax: number;
  recognized: boolean;
}

export interface ComputedBookingFinancials {
  nights: number;
  commissionPct: number;
  grossAmount: number;
  grsGain: number;
  breakfastGross: number;
  acGross: number;
  roomDailyRate: number;
  netGain: number;
  excludeFromWee: boolean;
}

export interface BookingMonthlyAllocation {
  bookingId: string;
  period: string;
  season: string;
  structure: VillageStructure;
  roomCode: string;
  channel: BookingChannel;
  nightsInMonth: number;
  totalNights: number;
  proRataNetGain: number;
  proRataGross: number;
}

export interface RoomMonthlyKpi {
  period: string;
  structure: VillageStructure | "ALL";
  roomCode: string; // or "TOTAL"
  days: number;
  netGain: number;
  adr: number;
}

export interface EnergyMonthlyComputed {
  period: string;
  kwhCost: number;
  totSolarCurrent: number;
  genUnits: number;
  genCost: number;
  solarUnits: number;
  shopFridgeUnits: number;
  shopUnits: number;
  inputInverterUnits: number;
  realSolarUnits: number;
  solarSavedBaht: number;
  public1Units: number;
  public1Cost: number;
  ghSolarPublicUnits: number;
  jvBaseUnits: number;
  gardenJvUnits: number;
  poolUnits: number;
  jvTotalUnits: number;
  jvTotalCost: number;
  iceUnits: number;
  iceCost: number;
  public2Units: number;
  public2Cost: number;
  yogaUnits: number;
  yogaCost: number;
  saunaUnits: number;
  saunaCost: number;
  houseSpaUnits: number;
  houseSpaCost: number;
  public2FpNetCost: number;
  totalUnitsForPon: number;
  totalCostForPon: number;
  warnings: string[];
}

export interface RestaurantTotals {
  incomeFp: number;
  nBnbFp: number;
  bnbFpBaht: number;
  costs: number;
  outCosts: number;
  help: number;
  nFoodStaff: number;
  foodStaffBaht: number;
  cash: number;
  wholesale: number;
  foodShop: number;
  workedDays: number;
  netGain: number;
  incomeForPon: number;
}

export interface ExtraTotals {
  acGross: number;
  acNetGain: number;
  laundry: number;
  motorbike: number;
  tickets: number;
  ganjaIn: number;
  ganjaOut: number;
  ganjaGain: number;
  tukTuk: number;
  activitiesTotal: number;
}

export interface ActivitiesTotals {
  massage: number;
  sauna: number;
  iceBath: number;
  gym: number;
  yoga: number;
  pilates: number;
  qiGong: number;
  x1: number;
  x2: number;
  x3: number;
  total: number;
}

export interface MarketTotals {
  income: number;
  home: number;
  tickets: number;
  rents: number;
  xtr20: number;
  costs: number;
  outCost: number;
  cash: number;
  workedDays: number;
  gain: number;
}

export interface MonthlySectionTotals {
  period: string;
  restaurant: RestaurantTotals;
  extra: ExtraTotals;
  activities: ActivitiesTotals;
  market: MarketTotals;
  costsByCode: Record<VillageCostCode, number>;
  salaryByDept: Record<StaffDepartment, number>;
  salaryTotal: number;
}

export interface SeasonBalanceHalf {
  label: "high" | "low" | "year";
  workedDays: number;
  accommodations: {
    fp: number;
    gh: number;
    jvFull: number;
    jvHalf: number;
    total: number;
  };
  restaurant: RestaurantTotals;
  extra: ExtraTotals;
  activities: ActivitiesTotals;
  market: MarketTotals;
  grossIncomeAll: number;
  grossIncomeAllEur: number;
  grossIncomeFpOnly: number;
  grossIncomeFpOnlyEur: number;
  costs: {
    ordinary: number;
    maintFp: number;
    devFp: number;
    maintGh: number;
    devGh: number;
    costsJvFull: number;
    costsJvHalf: number;
    devJvFull: number;
    devJvHalf: number;
    foodStaff: number;
    diesel: number;
    energyFp: number;
    public2Fp: number;
    energyJvHalf: number;
    water: number;
    accounting: number;
    nomineeFp: number;
    salaryFp: number;
    salaryJv: number;
    salarySpa: number;
    salaryTotal: number;
    totalAllCosts: number;
    totalNoDev: number;
  };
  netGainAll: number;
  netGainAllEur: number;
  netGainNoDev: number;
  netGainNoDevEur: number;
}

export interface SeasonBalanceReport {
  season: string;
  exchangeRateEur: number;
  high: SeasonBalanceHalf;
  low: SeasonBalanceHalf;
  year: SeasonBalanceHalf;
}

export interface PonInvoiceAdjustments {
  bungalowsCutPct?: number; // 0..100 (legacy F14)
  restaurantCutPct?: number; // 0..100 (legacy F16)
  marketCutPct?: number; // 0..100 (legacy F18)
  extraCutPct?: number; // 0..100 (legacy F19)
  extraCostAmount?: number; // invoice-only extra cost (legacy "Lazada Various Stuff")
  extraCostLabel?: string;
}

export interface WeeInvoiceAdjustments {
  roomsDiscountPct?: number; // 0..100 per-month override for weeInvoiceDiscountPct
}

export interface PonInvoiceCalc {
  partner: "PON";
  period: string;
  season: string;
  invoiceNumber: string;
  buddhistYear: number;
  incomes: {
    bungalowsFp: number;
    restaurant: number;
    market: number;
    extra: number;
    total: number;
  };
  rawIncomes?: {
    bungalowsFp: number;
    restaurant: number;
    market: number;
    extra: number;
    total: number;
  };
  adjustments?: PonInvoiceAdjustments;
  costs: {
    salaryRaw: number;
    salaryMultiplier: number;
    salaryNet: number;
    electricityUnits: number;
    electricityCost: number;
    ordinaryCosts: number;
    foodStaff: number;
    ordinaryPlusFoodStaff: number;
    maintenanceFp: number;
    accountingCosts: number;
    total: number;
  };
  exemptDevAmount: number;
  netVillageIncome: number;
  commissionPct: number;
  commissionAmount: number;
}

export interface WeeBookingDetailRow {
  bookingId: string;
  channel: BookingChannel;
  channelLabel: string;
  checkIn: string;
  checkOut: string;
  roomCode: string;
  bookingCode: string;
  guestName: string;
  days: number;
  dailyGross: number;
  netGain: number;
}

export interface PartnerCostLineItem {
  date: string; // e.g. "25/05/2024" or "Month: MAY"
  description: string;
  amount: number; // 100% amount in THB
}

export interface PartnerTransferLineItem {
  date: string; // DD/MM/YYYY
  description: string;
  amount: number; // signed: negative for OUT, positive for IN
  direction: "in" | "out";
}

export interface WeeInvoiceCalc {
  partner: "WEE";
  period: string;
  season: string;
  invoiceNumber: string;
  buddhistYear: number;
  mode: WeeBookingMode;
  invoiceDiscountPct: number;
  details: WeeBookingDetailRow[];
  roomsRentalFull: number;
  roomsRentalShare: number;
  costs: {
    salaryFull: number;
    salaryShare: number;
    electricityUnitsFull: number;
    electricityUnitsShare: number;
    electricityCost: number;
    waterUnitsFull: number;
    waterUnitsShare: number;
    waterCost: number;
    ordinaryFull: number;
    ordinaryShare: number;
    constructionFull: number;
    constructionShare: number;
    total: number;
  };
  gainWithoutConstructions: number;
  totalNetGain: number;
  transfersOut: number;
  transfersIn: number;
  transfersNet: number;
  openingCashBalance: number;
  closingCashBalance: number;
  costItems?: PartnerCostLineItem[];
  transferItems?: PartnerTransferLineItem[];
  adjustments?: WeeInvoiceAdjustments;
}

export interface SpaInvoiceCalc {
  partner: "SPA";
  period: string;
  season: string;
  invoiceNumber: string;
  buddhistYear: number;
  incomes: {
    activities: number;
    retreats: number;
    tukTuk50: number;
    total: number;
  };
  costs: {
    salaryFull: number;
    salaryShare: number;
    waterUnitsFull: number;
    waterUnitsShare: number;
    waterCost: number;
    yogaSaunaUnitsFull: number;
    yogaSaunaUnitsShare: number;
    yogaSaunaCost50: number;
    iceUnitsFull: number;
    iceUnitsShare: number;
    iceCost50: number;
    shopUnitsFull: number;
    shopUnitsShare: number;
    shopCost50: number;
    fridgeUnitsFull: number;
    fridgeUnitsShare: number;
    fridgeGrossCost: number;
    fridgeNetCost: number;
    ordinaryFull: number;
    ordinaryShare: number;
    constructionFull: number;
    constructionShare: number;
    foodFull: number;
    foodShare: number;
    total: number;
  };
  totalWithoutUtilities: number;
  gainWithoutConstructions: number;
  totalNetGain: number;
  transfersIn: number;
  transfersOut: number;
  transfersNet: number;
  openingCashBalance: number;
  closingCashBalance: number;
  costItems?: PartnerCostLineItem[];
  transferItems?: PartnerTransferLineItem[];
}
