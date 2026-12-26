export type PizzaPaymentType = "Cash" | "Card" | "Check" | string;

export interface PizzaItemLine {
  dateTimeStr: string; // e.g. "01/11/2026 14:06"
  dateIso: string; // YYYY-MM-DD
  day: number;
  month: number;
  year: number;
  timestampMs: number;
  receiptNumber: string;
  receiptType: string;
  item: string;
  quantity: number;
  netSales: number;
}

export interface PizzaReceiptHeader {
  receiptNumber: string;
  receiptType: string;
  netSales: number;
  paymentType: PizzaPaymentType;
}

export interface KpsrTransaction {
  index: number;
  dateTimeStr: string;
  dateIso: string; // YYYY-MM-DD
  day: number;
  month: number;
  year: number;
  timestampMs: number;
  transactionId: string;
  transactionType: string;
  amount: number;
  sourceOfFund: string;
}

export interface PizzaReceipt {
  receiptNumber: string; // e.g. "3-7101" or "3-7101a" (inserted from KPSR)
  dateTimeStr: string;
  dateIso: string; // YYYY-MM-DD
  day: number;
  month: number;
  year: number;
  timestampMs: number;
  paymentDati2: number;
  paymentCalcolato: number;
  paymentType: PizzaPaymentType;
  originalPaymentType: PizzaPaymentType;
  ticketCode: string; // e.g. "11/1"
  lines: {
    item: string;
    qty: number;
    netSales: number;
  }[];
  kpsrNote?: string;
  insertedFromKpsr?: boolean;
  amountMismatchWarning?: boolean;
  isDoubleCheck?: boolean;
}

export interface KpsrCheckReport {
  totTkPizzIniziali: number;
  totTkCheckPizzIniziali: number;
  totCheckKpsr: number;
  totKpsrOkConPizz: number;
  totKpsrErrECorr: number;
  totKpsrInseritiVerde: number;
  totTkPizzFinali: number;
  totTkCheckFinali: number;
  totKpsrCheckFinali: number;
  totKpsrModifFinali: number;
  totKpsrDoppi: number;
  warnings: string[];
}

export interface ReductionPreview {
  originalCash: number;
  originalCashCount: number;
  requestedCashRemaining: number;
  achievedCashRemaining: number;
  achievedCashCount: number;
  deletedCashAmount: number;
  deletedCashCount: number;

  originalCard: number;
  originalCardCount: number;
  requestedCardRemaining: number;
  achievedCardRemaining: number;
  achievedCardCount: number;
  deletedCardAmount: number;
  deletedCardCount: number;

  checkTotal: number;
  checkCount: number;
}

export interface SpecialProposal {
  optionNumber: number;
  qty: number;
  item: string;
  amount: number;
}

export interface Over22TicketIssue {
  receiptNumber: string;
  ticketCode: string;
  dateTimeStr: string;
  paymentType: string;
  currentLineCount: number;
  overflowCount: number;
  sumFrom22: number;
  proposals: SpecialProposal[];
  outOfDbRange: boolean;
}

export interface PizzaDailySummary {
  dateIso: string;
  dateLabel: string; // e.g. "01 November 2026"
  income: number;
  tickets: number;
  ticketCodes: string; // e.g. "11/1-11/7"
  vat7: number;
  beforeVat: number;
}

export interface PizzaMonthlySummary {
  monthLabel: string; // e.g. "NOV - 2026"
  monthNumber: number;
  year: number;
  totalIncome: number;
  totalTickets: number;
  ticketCodesRange: string;
  totalVat7: number;
  totalBeforeVat: number;
  days: PizzaDailySummary[];
  colETotal: number;
  reconciliationDiff: number;
}
