export const COST_PAYMENT_METHODS = [
  "CASH",
  "BANK KIT",
  "BANK BSS",
  "RED",
  "SIMO",
  "PON",
  "ANDX/RED",
  "VALE",
] as const;

// Active payment methods shown for new cost entries (ANDX/RED & VALE preserved only for historical months)
export const ACTIVE_COST_PAYMENT_METHODS = [
  "CASH",
  "BANK KIT",
  "BANK BSS",
  "RED",
  "SIMO",
  "PON",
] as const;

export type CostPaymentMethod = (typeof COST_PAYMENT_METHODS)[number];

export interface CostEntry {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  method: CostPaymentMethod;
  source: "manual" | "costi_xlsx" | "seed" | "telegram" | string;
  note?: string;
}

export const LINEMAN_DEFAULT_COMMISSION_RATE = 0.463; // 30% GP (incl. VAT) + ~16.3% Ads & delivery discounts (2026 avg: 45.66%)
export const SHOPEE_DEFAULT_COMMISSION_RATE = 0.396; // Real weighted average across Jan-Aug 2026 Excel invoices (38.79%-41.04%)

export interface AgencyInvoice {
  gross: number;
  commission: number;
  net: number;
}

export function resolveAgencyInvoice(
  invoice: AgencyInvoice | undefined,
  defaultRate: number,
  isSeededHistorical?: boolean
): AgencyInvoice {
  const gross = round2(Number(invoice?.gross) || 0);
  const commission = round2(Number(invoice?.commission) || 0);
  const net = round2(Number(invoice?.net) || 0);

  if (gross <= 0) {
    return { gross: 0, commission: 0, net: 0 };
  }

  // Historical seeded months (Jan-Oct 2026) already store bank net directly with commission=0
  if (isSeededHistorical && commission === 0) {
    return { gross, commission: 0, net: net || gross };
  }

  // Auto-apply default commission rate whenever gross is present and no manual invoice commission was entered
  if (commission === 0 && (net === 0 || Math.abs(net - gross) < 0.01)) {
    const estComm = round2(gross * defaultRate);
    return {
      gross,
      commission: estComm,
      net: round2(Math.max(0, gross - estComm)),
    };
  }

  return {
    gross,
    commission,
    net: net > 0 || commission > 0 ? round2(net || Math.max(0, gross - commission)) : gross,
  };
}

export interface LoyversePaymentSummary {
  paymentType: string;
  netSales: number;
  receiptCount: number;
}

export interface DishMonthlyStat {
  sku: string;
  item: string;
  category: string;
  quantity: number;
  grossSales: number;
  discounts: number;
  netSales: number;
  refundCount: number;
  refundTotal: number;
}

export interface LoyverseMonthImport {
  importedAt: string;
  fileNameItems?: string;
  fileNameReceipts?: string;
  dailyHotSpring: Record<string, number>; // "1".."31" -> net sales excluding Lineman/Shopee/Mistake
  hotSpringTotal: number;
  loyverseLinemanTotal: number;
  loyverseShopeeTotal: number;
  loyverseMistakeTotal: number;
  refundTotal: number;
  refundCount: number;
  paymentBreakdown: LoyversePaymentSummary[];
  dishes: DishMonthlyStat[];
}

export interface StaffMember {
  id: string;
  name: string;
  role?: string;
  active: boolean;
  joinedPeriod?: string; // YYYY-MM
  exitedPeriod?: string; // YYYY-MM
  joinedDate?: string; // YYYY-MM-DD
  exitedDate?: string; // YYYY-MM-DD
}

export interface DailyIncomeDetail {
  registerTotal: number;
  cash: number;
  scan: number;
  card: number;
  lineman: number;
  shopee: number;
  note?: string;
  updatedAt?: string;
}

export interface SalaryEntry {
  staffId: string;
  staffName: string;
  amount: number;
  note?: string;
}

export interface MonthlyBalanceSummary {
  period: string; // YYYY-MM
  year: number;
  month: number;
  incomesHotSpring: number;
  incomesWalkingStreet: number;
  linemanNet: number;
  shopeeNet: number;
  totalIncomes: number;
  totalSalary: number;
  totalCosts: number;
  gain: number;
  costsByMethod: Record<CostPaymentMethod, number>;
  isSeededHistorical?: boolean;
}

export interface AccountingMonthRecord {
  period: string; // YYYY-MM
  year: number;
  month: number;
  updatedAt: string;
  isSeededHistorical?: boolean;
  costs: CostEntry[];
  /** Optional historical total when detailed rows aren't present (e.g. 2025 summary) */
  historicalCostsByMethod?: Partial<Record<CostPaymentMethod, number>>;
  /** Days "1".."31" -> amount */
  dailyHotSpring: Record<string, number>;
  /** Optional evening closing breakdown from Telegram / manager notebook */
  dailyBreakdown?: Record<string, DailyIncomeDetail>;
  /** Historical Walking Street total (2025 - Mar 2026) */
  historicalWalkingStreetTotal: number;
  lineman: AgencyInvoice;
  shopee: AgencyInvoice;
  loyverseImport?: LoyverseMonthImport;
  salaries: SalaryEntry[];
  /** Optional historical total when individual staff rows aren't present */
  historicalSalaryTotal?: number;
  notes?: string;
}

export function formatPeriod(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function emptyCostsByMethod(): Record<CostPaymentMethod, number> {
  return {
    CASH: 0,
    "BANK KIT": 0,
    "BANK BSS": 0,
    RED: 0,
    SIMO: 0,
    PON: 0,
    "ANDX/RED": 0,
    VALE: 0,
  };
}

export function computeMonthlyBalance(record: AccountingMonthRecord): MonthlyBalanceSummary {
  const costsByMethod = emptyCostsByMethod();

  if (record.costs.length > 0) {
    for (const c of record.costs) {
      if (c.method in costsByMethod) {
        costsByMethod[c.method] = round2(costsByMethod[c.method] + (Number(c.amount) || 0));
      }
    }
  } else if (record.historicalCostsByMethod) {
    for (const m of COST_PAYMENT_METHODS) {
      costsByMethod[m] = round2(Number(record.historicalCostsByMethod[m]) || 0);
    }
  }

  const totalCosts = round2(
    Object.values(costsByMethod).reduce((acc, n) => acc + n, 0)
  );

  const incomesHotSpring = round2(
    Object.values(record.dailyHotSpring || {}).reduce((acc, n) => acc + (Number(n) || 0), 0)
  );
  const incomesWalkingStreet = round2(Number(record.historicalWalkingStreetTotal) || 0);
  const lineman = resolveAgencyInvoice(
    record.lineman,
    LINEMAN_DEFAULT_COMMISSION_RATE,
    record.isSeededHistorical
  );
  const shopee = resolveAgencyInvoice(
    record.shopee,
    SHOPEE_DEFAULT_COMMISSION_RATE,
    record.isSeededHistorical
  );
  const linemanNet = lineman.net;
  const shopeeNet = shopee.net;
  const totalIncomes = round2(
    incomesHotSpring + incomesWalkingStreet + linemanNet + shopeeNet
  );

  const totalSalary =
    record.salaries.length > 0
      ? round2(record.salaries.reduce((acc, s) => acc + (Number(s.amount) || 0), 0))
      : round2(Number(record.historicalSalaryTotal) || 0);

  const gain = round2(totalIncomes - totalSalary - totalCosts);

  return {
    period: record.period,
    year: record.year,
    month: record.month,
    incomesHotSpring,
    incomesWalkingStreet,
    linemanNet,
    shopeeNet,
    totalIncomes,
    totalSalary,
    totalCosts,
    gain,
    costsByMethod,
    isSeededHistorical: record.isSeededHistorical,
  };
}
