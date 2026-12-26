export type DishCategory =
  | "PIZZA"
  | "PASTA"
  | "BRUSCHETTA"
  | "ASIA"
  | "SECONDI PIATTI"
  | "DESSERT"
  | "CAFFE"
  | "BEVANDE ALCOOL"
  | "BEVANDE ANALCOOLICHE"
  | string;

export interface Dish {
  id: number;
  name: string;
  price: number;
  category: DishCategory;
  tier: string;
}

export interface SupplierEntry {
  id: string;
  name: string;
  amount: number;
  taxable: boolean; // TAX = 'X' vs 'NO'
}

export interface SupplierCalculation {
  taxableTotal: number;
  nonTaxableTotal: number;
  appliedPercent: number;
  appliedSupplierValue: number;
  markupPercent: number;
  targetTicketsTotal: number;
  residualForNextMonth: number;
}

export interface OnlinePayment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // Exact THB (e.g. 1504, 4725, 731, 6658)
  description: string; // e.g. "Andrea Selig (Card)"
  source: "Ksher" | string;
}

export interface ManualFixedReceipt {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // Exact THB
  note?: string;
}

export interface DailyIncomeInput {
  date: string; // YYYY-MM-DD
  realIncome: number; // Imp.Giorno
}

export interface TicketLine {
  qty: number;
  description: string;
  total: number;
}

export interface Ticket {
  number: string; // e.g. "11/1"
  date: string; // YYYY-MM-DD
  table: number; // 1..8
  isOnlinePayment: boolean;
  paymentNote?: string; // e.g. "Paid Online: Ksher"
  customerLabel?: string;
  lines: TicketLine[]; // <= 15 lines (leaving >= 1 blank row before Food and beverage)
  foodAndBeverage: number;
  beforeVat: number;
  vat7: number;
  grandTotal: number;
}

export interface DailySummaryRow {
  date: string;
  income: number;
  ticketsCount: number;
  ticketCodes: string; // e.g. "11/1-11/4"
  vat7: number;
  beforeVat: number;
}

export interface MonthlyResidualRecord {
  period: string; // YYYY-MM (source month)
  taxableTotal: number;
  appliedPercent: number;
  appliedSupplierValue: number;
  residualForNextMonth: number;
  updatedAt: string;
}

export interface MonthlyGenerationResult {
  month: number;
  year: number;
  totalRealIncome: number;
  totalTargetIncome: number;
  totalGeneratedIncome: number;
  totalOnlineIncome: number;
  totalCashIncome: number;
  totalTickets: number;
  totalVat7: number;
  totalBeforeVat: number;
  ticketRange: string;
  tickets: Ticket[];
  dailySummary: DailySummaryRow[];
  warnings: string[];
  supplierSummary?: SupplierCalculation;
}
