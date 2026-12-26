import type {
  PizzaItemLine,
  PizzaReceiptHeader,
} from "../../../src/admin/accounting/lib/pizza/types";
import type {
  DishMonthlyStat,
  LoyversePaymentSummary,
} from "../../../src/admin/accounting/lib/accounting-pizza/types";
import type { ParsedLoyverseItemsResult } from "../accounting-pizza/parseLoyverseCsv";
import { getAccountingEnv } from "../envLoader";

const LOYVERSE_BASE_URL = "https://api.loyverse.com/v1.0";
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isLoyverseConfigured(): boolean {
  return getAccountingEnv("LOYVERSE_API_TOKEN").trim().length > 0;
}

function getToken(): string {
  const token = getAccountingEnv("LOYVERSE_API_TOKEN").trim();
  if (!token) {
    throw new Error("LOYVERSE_API_TOKEN non configurato in .env.local.");
  }
  return token;
}

async function loyverseGet<T>(
  pathWithQuery: string,
  attempt = 0
): Promise<T> {
  const token = getToken();
  const res = await fetch(`${LOYVERSE_BASE_URL}${pathWithQuery}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (res.status === 429 && attempt < 4) {
    const waitMs = 1500 * Math.pow(2, attempt);
    await new Promise((r) => setTimeout(r, waitMs));
    return loyverseGet<T>(pathWithQuery, attempt + 1);
  }

  if (!res.ok) {
    throw new Error(`Loyverse API HTTP ${res.status} su ${pathWithQuery.split("?")[0]}`);
  }

  return (await res.json()) as T;
}

async function fetchAllCursorPages<T>(
  endpoint: string,
  listKey: string,
  baseParams: Record<string, string> = {}
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 100; page++) {
    const params = new URLSearchParams({ limit: "250", ...baseParams });
    if (cursor) params.set("cursor", cursor);
    const data = await loyverseGet<Record<string, unknown>>(`${endpoint}?${params.toString()}`);
    const batch = Array.isArray(data[listKey]) ? (data[listKey] as T[]) : [];
    items.push(...batch);
    const nextCursor = typeof data.cursor === "string" ? data.cursor : "";
    if (!nextCursor || batch.length === 0) break;
    cursor = nextCursor;
  }

  return items;
}

export async function verifyLoyverseToken(): Promise<{
  ok: boolean;
  stores: Array<{ id: string; name: string }>;
  posDevices: Array<{ id: string; name: string }>;
}> {
  const [storesRes, posRes] = await Promise.all([
    loyverseGet<{ stores?: Array<{ id: string; name: string }> }>("/stores"),
    loyverseGet<{ pos_devices?: Array<{ id: string; name: string }> }>("/pos_devices"),
  ]);

  return {
    ok: true,
    stores: (storesRes.stores || []).map((s) => ({ id: s.id, name: s.name })),
    posDevices: (posRes.pos_devices || []).map((p) => ({ id: p.id, name: p.name })),
  };
}

function toBangkokParts(isoUtc: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  min: number;
  sec: number;
  dateIso: string;
  dateTimeStr: string;
  timestampMs: number;
} | null {
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) return null;
  const bkk = new Date(ms + BANGKOK_OFFSET_MS);
  const year = bkk.getUTCFullYear();
  const month = bkk.getUTCMonth() + 1;
  const day = bkk.getUTCDate();
  const hour = bkk.getUTCHours();
  const min = bkk.getUTCMinutes();
  const sec = bkk.getUTCSeconds();

  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mi = String(min).padStart(2, "0");

  return {
    year,
    month,
    day,
    hour,
    min,
    sec,
    dateIso: `${year}-${mm}-${dd}`,
    dateTimeStr: `${dd}/${mm}/${year} ${hh}:${mi}`,
    timestampMs: Date.UTC(year, month - 1, day, hour, min, sec),
  };
}

interface LoyverseRawLineItem {
  item_id?: string;
  variant_id?: string;
  sku?: string;
  item_name?: string;
  variant_name?: string | null;
  quantity?: number;
  price?: number;
  gross_total_money?: number;
  total_money?: number;
  total_discount?: number;
}

interface LoyverseRawPayment {
  payment_type_id?: string;
  name?: string;
  money_amount?: number;
}

interface LoyverseRawReceipt {
  receipt_number: string;
  receipt_type: "SALE" | "REFUND" | string;
  receipt_date: string;
  created_at: string;
  cancelled_at?: string | null;
  pos_device_id?: string;
  total_money?: number;
  total_tax?: number;
  line_items?: LoyverseRawLineItem[];
  payments?: LoyverseRawPayment[];
}

export interface LoyverseMonthFetchResult {
  period: string;
  receiptCount: number;
  lineCount: number;
  // For Tickets Pizza (1:1 shape with parseDati1ItemCsv + parseDati2Csv)
  dati1Items: PizzaItemLine[];
  dati2Headers: PizzaReceiptHeader[];
  // For Accounting Pizza (1:1 shape with parseLoyverseItemsCsv + parseLoyverseReceiptsCsv)
  accountingItems: ParsedLoyverseItemsResult;
  paymentBreakdown: LoyversePaymentSummary[];
}

/**
 * Fetches all closed receipts for a Bangkok calendar month directly from Loyverse REST API v1.0
 * and maps them identically for both Tickets Pizza and Accounting Pizza.
 */
export async function fetchLoyverseMonthData(
  year: number,
  month: number
): Promise<LoyverseMonthFetchResult> {
  const mm = String(month).padStart(2, "0");
  const period = `${year}-${mm}`;
  const lastDay = new Date(year, month, 0).getDate();

  // ±1 day buffer in UTC to avoid timezone edge-case omissions, then strictly filter by Bangkok receipt_date
  const minUtcMs = Date.UTC(year, month - 1, 1, 0, 0, 0) - BANGKOK_OFFSET_MS - 86400000;
  const maxUtcMs = Date.UTC(year, month - 1, lastDay, 23, 59, 59) - BANGKOK_OFFSET_MS + 86400000;

  const [posDevices, categories, items, paymentTypes, rawReceipts] = await Promise.all([
    loyverseGet<{ pos_devices?: Array<{ id: string; name: string }> }>("/pos_devices").then(
      (r) => r.pos_devices || []
    ),
    loyverseGet<{ categories?: Array<{ id: string; name: string }> }>("/categories").then(
      (r) => r.categories || []
    ),
    fetchAllCursorPages<{
      id: string;
      item_name?: string;
      category_id?: string;
      variants?: Array<{ variant_id: string; sku?: string }>;
    }>("/items", "items"),
    loyverseGet<{ payment_types?: Array<{ id: string; name: string }> }>("/payment_types").then(
      (r) => r.payment_types || []
    ),
    fetchAllCursorPages<LoyverseRawReceipt>("/receipts", "receipts", {
      created_at_min: new Date(minUtcMs).toISOString(),
      created_at_max: new Date(maxUtcMs).toISOString(),
    }),
  ]);

  const posMap = new Map(posDevices.map((p) => [p.id, p.name || ""]));
  const catMap = new Map(categories.map((c) => [c.id, c.name || ""]));
  const payMap = new Map(paymentTypes.map((p) => [p.id, p.name || ""]));
  const itemCatMap = new Map<string, string>();
  const variantSkuMap = new Map<string, string>();
  for (const it of items) {
    if (it.id && it.category_id && catMap.has(it.category_id)) {
      itemCatMap.set(it.id, catMap.get(it.category_id)!);
    }
    for (const v of it.variants || []) {
      if (v.variant_id && v.sku) variantSkuMap.set(v.variant_id, v.sku);
    }
  }

  const dati1Items: PizzaItemLine[] = [];
  const dati2Headers: PizzaReceiptHeader[] = [];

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
  const paySummaryMap = new Map<string, LoyversePaymentSummary>();
  let receiptCount = 0;

  for (const r of rawReceipts) {
    if (r.cancelled_at) continue;
    const parts = toBangkokParts(r.receipt_date || r.created_at);
    if (!parts) continue;
    if (parts.year !== year || parts.month !== month) {
      skippedOtherMonth++;
      continue;
    }

    const posName = (r.pos_device_id ? posMap.get(r.pos_device_id) || "" : "").toLowerCase();
    if (posName.includes("walking street")) continue;

    receiptCount++;
    const isRefund = String(r.receipt_type || "").toUpperCase() === "REFUND";
    const receiptTypeLabel = isRefund ? "Refund" : "Sale";
    const sign = isRefund ? -1 : 1;

    const paymentNames = (r.payments || [])
      .map((p) => (p.name || (p.payment_type_id ? payMap.get(p.payment_type_id) : "") || "").trim())
      .filter(Boolean);
    const primaryPaymentType = paymentNames[0] || "Cash";
    const receiptNet = round2(sign * Math.abs(Number(r.total_money) || 0));

    dati2Headers.push({
      receiptNumber: String(r.receipt_number || "").trim(),
      receiptType: receiptTypeLabel,
      netSales: receiptNet,
      paymentType: primaryPaymentType,
    });

    const payCur = paySummaryMap.get(primaryPaymentType);
    if (payCur) {
      payCur.netSales = round2(payCur.netSales + receiptNet);
      payCur.receiptCount += 1;
    } else {
      paySummaryMap.set(primaryPaymentType, {
        paymentType: primaryPaymentType,
        netSales: receiptNet,
        receiptCount: 1,
      });
    }

    for (const li of r.line_items || []) {
      matchedRows++;
      const itemName = String(li.item_name || "").trim();
      const itemLower = itemName.toLowerCase();
      const qty = round2(Number(li.quantity) || 0);
      const lineTotal = round2(sign * Math.abs(Number(li.total_money) || 0));
      const lineGross = round2(sign * Math.abs(Number(li.gross_total_money ?? li.total_money) || 0));
      const lineDiscount = round2(Number(li.total_discount) || 0);

      dati1Items.push({
        dateTimeStr: parts.dateTimeStr,
        dateIso: parts.dateIso,
        day: parts.day,
        month: parts.month,
        year: parts.year,
        timestampMs: parts.timestampMs,
        receiptNumber: String(r.receipt_number || "").trim(),
        receiptType: receiptTypeLabel,
        item: itemName,
        quantity: qty,
        netSales: lineTotal,
      });

      if (isRefund || lineTotal < 0) {
        refundCount++;
        refundTotal = round2(refundTotal + Math.abs(lineTotal));
      }

      if (itemLower === "lineman") {
        loyverseLinemanTotal = round2(loyverseLinemanTotal + lineTotal);
        continue;
      }
      if (itemLower === "shopee") {
        loyverseShopeeTotal = round2(loyverseShopeeTotal + lineTotal);
        continue;
      }
      if (itemLower === "mistake") {
        loyverseMistakeTotal = round2(loyverseMistakeTotal + lineTotal);
        continue;
      }

      const dayKey = String(parts.day);
      dailyHotSpring[dayKey] = round2((dailyHotSpring[dayKey] || 0) + lineTotal);
      hotSpringTotal = round2(hotSpringTotal + lineTotal);

      const sku = (li.sku || (li.variant_id ? variantSkuMap.get(li.variant_id) : "") || "").trim();
      const category = (li.item_id ? itemCatMap.get(li.item_id) : "") || "Altro";
      const dishKey = `${sku}::${itemLower}::${category.toLowerCase()}`;
      const existing = dishMap.get(dishKey);
      if (existing) {
        existing.quantity = round2(existing.quantity + qty);
        existing.grossSales = round2(existing.grossSales + lineGross);
        existing.discounts = round2(existing.discounts + lineDiscount);
        existing.netSales = round2(existing.netSales + lineTotal);
        if (isRefund || lineTotal < 0) {
          existing.refundCount += 1;
          existing.refundTotal = round2(existing.refundTotal + Math.abs(lineTotal));
        }
      } else {
        dishMap.set(dishKey, {
          sku,
          item: itemName,
          category,
          quantity: qty,
          grossSales: lineGross,
          discounts: lineDiscount,
          netSales: lineTotal,
          refundCount: isRefund || lineTotal < 0 ? 1 : 0,
          refundTotal: isRefund || lineTotal < 0 ? round2(Math.abs(lineTotal)) : 0,
        });
      }
    }
  }

  return {
    period,
    receiptCount,
    lineCount: dati1Items.length,
    dati1Items,
    dati2Headers,
    accountingItems: {
      dailyHotSpring,
      hotSpringTotal,
      loyverseLinemanTotal,
      loyverseShopeeTotal,
      loyverseMistakeTotal,
      refundTotal,
      refundCount,
      dishes: Array.from(dishMap.values()).sort((a, b) => b.netSales - a.netSales),
      matchedRows,
      skippedOtherMonth,
    },
    paymentBreakdown: Array.from(paySummaryMap.values()).sort((a, b) => b.netSales - a.netSales),
  };
}
