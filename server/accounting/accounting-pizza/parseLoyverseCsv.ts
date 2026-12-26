import { DishMonthlyStat, LoyverseMonthImport, LoyversePaymentSummary, round2 } from "../../../src/admin/accounting/lib/accounting-pizza/types";

function parseCsvLine(line: string): string[] {
  const res: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === "," && !inQuotes) {
      res.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  res.push(cur);
  return res;
}

function parseCsvTable(rawText: string): { headers: string[]; rows: string[][] } {
  const clean = rawText.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = lines.slice(1).map(parseCsvLine);
  return { headers, rows };
}

/**
 * Parse Loyverse Date string ("DD/MM/YYYY HH:mm" or "YYYY-MM-DD HH:mm") into { year, month, day }.
 */
function parseLoyverseDate(raw: string): { year: number; month: number; day: number } | null {
  const s = raw.trim();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (dmy) {
    return {
      day: Number.parseInt(dmy[1], 10),
      month: Number.parseInt(dmy[2], 10),
      year: Number.parseInt(dmy[3], 10),
    };
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) {
    return {
      year: Number.parseInt(iso[1], 10),
      month: Number.parseInt(iso[2], 10),
      day: Number.parseInt(iso[3], 10),
    };
  }
  return null;
}

function toNum(val: string | undefined): number {
  if (!val) return 0;
  const n = Number.parseFloat(val.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function normalizeItemName(item: string): string {
  return item.replace(/^"+|"+$/g, "").replace(/""/g, '"').trim();
}

export interface ParsedLoyverseItemsResult {
  dailyHotSpring: Record<string, number>;
  hotSpringTotal: number;
  loyverseLinemanTotal: number;
  loyverseShopeeTotal: number;
  loyverseMistakeTotal: number;
  refundTotal: number;
  refundCount: number;
  dishes: DishMonthlyStat[];
  matchedRows: number;
  skippedOtherMonth: number;
}

/**
 * Replicates and upgrades Confronto_3e2.xlsm for single active branch (FPP - HotSpring):
 * - Excludes Lineman, Shopee, and Mistake from HotSpring daily totals (no double-counting with Pon invoices)
 * - Includes Refunds (negative Net sales) on their respective day
 * - Aggregates monthly dish & category stats for long-term menu analytics
 */
export function parseLoyverseItemsCsv(
  csvText: string,
  targetYear: number,
  targetMonth: number
): ParsedLoyverseItemsResult {
  const { headers, rows } = parseCsvTable(csvText);

  const idxDate = headers.indexOf("Date");
  const idxType = headers.indexOf("Receipt type");
  const idxCategory = headers.indexOf("Category");
  const idxSku = headers.indexOf("SKU");
  const idxItem = headers.indexOf("Item");
  const idxQty = headers.indexOf("Quantity");
  const idxGross = headers.indexOf("Gross sales");
  const idxDiscounts = headers.indexOf("Discounts");
  const idxNet = headers.indexOf("Net sales");
  const idxPos = headers.indexOf("POS");
  const idxStatus = headers.indexOf("Status");

  if (idxDate === -1 || idxItem === -1 || idxNet === -1) {
    throw new Error(
      "Formato CSV non riconosciuto: assicurati di caricare 'receipts-by-item-*.csv' scaricato da Loyverse."
    );
  }

  const dailyHotSpring: Record<string, number> = {};
  for (let d = 1; d <= 31; d++) dailyHotSpring[String(d)] = 0;

  let hotSpringTotal = 0;
  let loyverseLinemanTotal = 0;
  let loyverseShopeeTotal = 0;
  let loyverseMistakeTotal = 0;
  let refundTotal = 0;
  let refundCount = 0;
  let matchedRows = 0;
  let skippedOtherMonth = 0;

  const dishMap = new Map<string, DishMonthlyStat>();

  for (const cols of rows) {
    const parsedDate = parseLoyverseDate(cols[idxDate] || "");
    if (!parsedDate) continue;

    if (parsedDate.year !== targetYear || parsedDate.month !== targetMonth) {
      skippedOtherMonth++;
      continue;
    }

    const status = idxStatus !== -1 ? (cols[idxStatus] || "").trim().toLowerCase() : "closed";
    if (status && status !== "closed") continue;

    const pos = idxPos !== -1 ? (cols[idxPos] || "").trim().toLowerCase() : "";
    if (pos.includes("walking street")) {
      // Walking Street is closed; ignore if present in legacy exports
      continue;
    }

    matchedRows++;
    const itemName = normalizeItemName(cols[idxItem] || "");
    const itemLower = itemName.toLowerCase();
    const net = toNum(cols[idxNet]);
    const gross = idxGross !== -1 ? toNum(cols[idxGross]) : net;
    const discounts = idxDiscounts !== -1 ? toNum(cols[idxDiscounts]) : 0;
    const qty = idxQty !== -1 ? toNum(cols[idxQty]) : 1;
    const receiptType = idxType !== -1 ? (cols[idxType] || "").trim().toLowerCase() : "sale";
    const isRefund = receiptType === "refund" || net < 0;

    if (isRefund) {
      refundCount++;
      refundTotal = round2(refundTotal + Math.abs(net));
    }

    if (itemLower === "lineman") {
      loyverseLinemanTotal = round2(loyverseLinemanTotal + net);
      continue;
    }
    if (itemLower === "shopee") {
      loyverseShopeeTotal = round2(loyverseShopeeTotal + net);
      continue;
    }
    if (itemLower === "mistake") {
      loyverseMistakeTotal = round2(loyverseMistakeTotal + net);
      continue;
    }

    const dayKey = String(parsedDate.day);
    dailyHotSpring[dayKey] = round2((dailyHotSpring[dayKey] || 0) + net);
    hotSpringTotal = round2(hotSpringTotal + net);

    const sku = idxSku !== -1 ? (cols[idxSku] || "").trim() : "";
    const category = idxCategory !== -1 ? (cols[idxCategory] || "").trim() || "Altro" : "Altro";
    const dishKey = `${sku}::${itemLower}::${category.toLowerCase()}`;

    const existing = dishMap.get(dishKey);
    if (existing) {
      existing.quantity = round2(existing.quantity + qty);
      existing.grossSales = round2(existing.grossSales + gross);
      existing.discounts = round2(existing.discounts + discounts);
      existing.netSales = round2(existing.netSales + net);
      if (isRefund) {
        existing.refundCount += 1;
        existing.refundTotal = round2(existing.refundTotal + Math.abs(net));
      }
    } else {
      dishMap.set(dishKey, {
        sku,
        item: itemName,
        category,
        quantity: round2(qty),
        grossSales: round2(gross),
        discounts: round2(discounts),
        netSales: round2(net),
        refundCount: isRefund ? 1 : 0,
        refundTotal: isRefund ? round2(Math.abs(net)) : 0,
      });
    }
  }

  const dishes = Array.from(dishMap.values()).sort((a, b) => b.netSales - a.netSales);

  return {
    dailyHotSpring,
    hotSpringTotal,
    loyverseLinemanTotal,
    loyverseShopeeTotal,
    loyverseMistakeTotal,
    refundTotal,
    refundCount,
    dishes,
    matchedRows,
    skippedOtherMonth,
  };
}

/**
 * Parses Loyverse receipts-*.csv to extract exact payment method totals (Cash, Check, Card, Line Man, Shopee Food).
 */
export function parseLoyverseReceiptsCsv(
  csvText: string,
  targetYear: number,
  targetMonth: number
): LoyversePaymentSummary[] {
  const { headers, rows } = parseCsvTable(csvText);

  const idxDate = headers.indexOf("Date");
  const idxPay = headers.indexOf("Payment type");
  const idxNet = headers.indexOf("Net sales");
  const idxPos = headers.indexOf("POS");
  const idxStatus = headers.indexOf("Status");

  if (idxDate === -1 || idxPay === -1 || idxNet === -1) {
    throw new Error(
      "Formato CSV non riconosciuto: assicurati di caricare 'receipts-*.csv' scaricato da Loyverse."
    );
  }

  const map = new Map<string, LoyversePaymentSummary>();

  for (const cols of rows) {
    const parsedDate = parseLoyverseDate(cols[idxDate] || "");
    if (!parsedDate) continue;
    if (parsedDate.year !== targetYear || parsedDate.month !== targetMonth) continue;

    const status = idxStatus !== -1 ? (cols[idxStatus] || "").trim().toLowerCase() : "closed";
    if (status && status !== "closed") continue;

    const pos = idxPos !== -1 ? (cols[idxPos] || "").trim().toLowerCase() : "";
    if (pos.includes("walking street")) continue;

    const pay = (cols[idxPay] || "").trim() || "Altro";
    const net = toNum(cols[idxNet]);

    const cur = map.get(pay);
    if (cur) {
      cur.netSales = round2(cur.netSales + net);
      cur.receiptCount += 1;
    } else {
      map.set(pay, {
        paymentType: pay,
        netSales: round2(net),
        receiptCount: 1,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.netSales - a.netSales);
}

export function buildLoyverseImportSnapshot(
  itemsResult?: ParsedLoyverseItemsResult,
  paymentBreakdown?: LoyversePaymentSummary[],
  prev?: LoyverseMonthImport,
  fileNameItems?: string,
  fileNameReceipts?: string
): LoyverseMonthImport {
  return {
    importedAt: new Date().toISOString(),
    fileNameItems: fileNameItems ?? prev?.fileNameItems,
    fileNameReceipts: fileNameReceipts ?? prev?.fileNameReceipts,
    dailyHotSpring: itemsResult ? itemsResult.dailyHotSpring : prev?.dailyHotSpring || {},
    hotSpringTotal: itemsResult ? itemsResult.hotSpringTotal : prev?.hotSpringTotal || 0,
    loyverseLinemanTotal: itemsResult
      ? itemsResult.loyverseLinemanTotal
      : prev?.loyverseLinemanTotal || 0,
    loyverseShopeeTotal: itemsResult
      ? itemsResult.loyverseShopeeTotal
      : prev?.loyverseShopeeTotal || 0,
    loyverseMistakeTotal: itemsResult
      ? itemsResult.loyverseMistakeTotal
      : prev?.loyverseMistakeTotal || 0,
    refundTotal: itemsResult ? itemsResult.refundTotal : prev?.refundTotal || 0,
    refundCount: itemsResult ? itemsResult.refundCount : prev?.refundCount || 0,
    paymentBreakdown: paymentBreakdown ?? prev?.paymentBreakdown ?? [],
    dishes: itemsResult ? itemsResult.dishes : prev?.dishes ?? [],
  };
}
