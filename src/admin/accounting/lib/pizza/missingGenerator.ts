import { PizzaReceipt } from "./types";

export interface PizzaMenuItem {
  item: string;
  price: number;
  weight: number; // higher = more common in realistic orders
}

// Authentic Flower Power Pizza menu extracted from Dati1-item.csv
export const PIZZA_MENU_ITEMS: PizzaMenuItem[] = [
  // Pizzas 12"
  { item: '12" Pizza Margherita', price: 230, weight: 5 },
  { item: '12" Pizza Ham & Cheese', price: 250, weight: 5 },
  { item: '12" Pizza Hawaiian', price: 290, weight: 5 },
  { item: '12" Pizza Salame', price: 250, weight: 4 },
  { item: '12" Pizza Salame Calabrese', price: 250, weight: 4 },
  { item: '12" Pizza 4 Formaggi', price: 330, weight: 4 },
  { item: '12" Pizza Flower Power', price: 350, weight: 4 },
  { item: '12" Pizza Capricciosa', price: 350, weight: 3 },
  { item: '12" Pizza 4 Stagioni', price: 350, weight: 3 },
  { item: '12" Pizza Tuna', price: 280, weight: 3 },
  { item: '12" Pizza Ham & Mushrooms', price: 260, weight: 3 },
  { item: '12" Pizza Puttanesca', price: 350, weight: 2 },
  { item: '12" Pizza Vegetables', price: 230, weight: 3 },
  { item: '12" Calzone Ham & Cheese', price: 250, weight: 3 },
  // Pizzas 8"
  { item: '8" Pizza Margherita', price: 120, weight: 3 },
  { item: '8" Pizza Marinara Vegan', price: 100, weight: 2 },
  { item: '8" Calzone', price: 140, weight: 2 },
  { item: '8" Pizza 4 Stagioni', price: 240, weight: 2 },
  // Pasta & Mains
  { item: "Spaghetti Carbonara", price: 180, weight: 4 },
  { item: "Spaghetti Amatriciana", price: 160, weight: 3 },
  { item: "Spaghetti Aglio Olio e Peperoncino", price: 160, weight: 3 },
  { item: "Spaghetti Pesto", price: 150, weight: 3 },
  { item: "Spaghetti Seafood", price: 290, weight: 2 },
  { item: "Ravioli alla Carbonara", price: 260, weight: 2 },
  { item: "Ravioli Pesto", price: 230, weight: 2 },
  { item: "Gnocchi Flower Power", price: 270, weight: 2 },
  { item: "Beef Cheese Burger", price: 250, weight: 2 },
  // Sides & Salads
  { item: "French Fries", price: 90, weight: 4 },
  { item: "French Toast", price: 90, weight: 2 },
  { item: "Mix Salad", price: 100, weight: 2 },
  { item: "Eggs & Vegetables Salad", price: 130, weight: 2 },
  { item: "Tiramisu", price: 90, weight: 2 },
  // Drinks
  { item: "Small Water", price: 20, weight: 5 },
  { item: "Soda Water", price: 20, weight: 4 },
  { item: "Ice", price: 20, weight: 2 },
  { item: "Soda Manao", price: 25, weight: 4 },
  { item: "Big Water", price: 30, weight: 5 },
  { item: "Coke", price: 30, weight: 5 },
  { item: "Coke Zero", price: 30, weight: 3 },
  { item: "Sprite Can", price: 30, weight: 2 },
  { item: "Espresso Coffee", price: 40, weight: 2 },
  { item: "Hot cappuccino", price: 60, weight: 3 },
  { item: "Small Chang", price: 60, weight: 3 },
  { item: "Shake", price: 70, weight: 2 },
  { item: "Big Chang", price: 90, weight: 4 },
  { item: "Big Singha", price: 100, weight: 3 },
  { item: "Italian Soda", price: 100, weight: 2 },
  { item: "Glass of Red Wine", price: 120, weight: 2 },
  // Extras (helpful for exact amount matching)
  { item: "Onion/Garlic Extra", price: 20, weight: 1 },
  { item: "Pineapple Extra", price: 30, weight: 1 },
  { item: "Mushrooms Extra", price: 30, weight: 1 },
  { item: "Bacon Extra", price: 50, weight: 1 },
  { item: "Salame Extra", price: 50, weight: 1 },
  { item: "Red ViñaToldos", price: 690, weight: 1 },
];

export function parseStartTicketCode(
  raw: string,
  fallbackMonth: number
): { prefix: string; startNum: number } {
  const trimmed = raw.trim();
  const slashIdx = trimmed.lastIndexOf("/");
  if (slashIdx !== -1) {
    const prefix = trimmed.slice(0, slashIdx + 1);
    const num = Number.parseInt(trimmed.slice(slashIdx + 1), 10);
    return {
      prefix,
      startNum: Number.isFinite(num) && num > 0 ? num : 1,
    };
  }
  const num = Number.parseInt(trimmed, 10);
  return {
    prefix: `${fallbackMonth}/`,
    startNum: Number.isFinite(num) && num > 0 ? num : 1,
  };
}

function pickWeightedItem(candidates: PizzaMenuItem[]): PizzaMenuItem {
  const totalWeight = candidates.reduce((acc, c) => acc + c.weight, 0);
  let r = Math.random() * totalWeight;
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) return c;
  }
  return candidates[candidates.length - 1];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildLinesForAmount(targetAmount: number): { item: string; qty: number; netSales: number }[] {
  let remaining = round2(targetAmount);
  if (remaining <= 0) return [];

  const lineMap = new Map<string, { item: string; qty: number; netSales: number }>();
  const addLine = (item: string, price: number) => {
    const existing = lineMap.get(item);
    if (existing) {
      existing.qty += 1;
      existing.netSales = round2(existing.netSales + price);
    } else {
      lineMap.set(item, { item, qty: 1, netSales: round2(price) });
    }
  };

  // Reserve a realistic Ice bag remainder (10..55 THB) when target >= 80 THB
  const reserveIceMin = remaining >= 80 ? 10 : 0;

  // Fill with realistic menu items while keeping <= 20 distinct lines
  let guard = 0;
  while (remaining >= 20 + reserveIceMin && guard < 40) {
    guard++;
    const distinctCount = lineMap.size;
    const candidates = PIZZA_MENU_ITEMS.filter((m) => {
      if (m.item === "Ice") return false; // Ice is added at the end by weight (50 THB/kg)
      if (m.price > remaining - reserveIceMin) return false;
      if (distinctCount >= 20 && !lineMap.has(m.item)) return false;
      if (remaining > 350 && m.price < 60 && Math.random() < 0.7) return false;
      return true;
    });

    if (candidates.length === 0) break;
    const chosen = pickWeightedItem(candidates);
    addLine(chosen.item, chosen.price);
    remaining = round2(remaining - chosen.price);
  }

  // Cover exact remaining amount (including decimals) with Ice at 50 THB/kg
  if (remaining > 0) {
    const kg = remaining / 50;
    const kgLabel = Number.isInteger(kg * 100) ? kg.toFixed(2) : kg.toFixed(3);
    addLine(`Ice (${kgLabel} kg)`, remaining);
  }

  return Array.from(lineMap.values());
}

function splitTotalIntoTicketAmounts(totalAmount: number, count: number): number[] {
  const total = Math.round(totalAmount);
  if (count <= 1 || total <= 150) return [total];

  const amounts: number[] = [];
  let remaining = total;

  for (let i = 0; i < count - 1; i++) {
    const leftCount = count - i;
    const avg = remaining / leftCount;
    // Vary around avg by +-30%, rounded to nearest 5 or 10 Baht for realism
    const minVal = Math.max(80, Math.floor((avg * 0.7) / 10) * 10);
    const maxVal = Math.max(minVal, Math.floor((avg * 1.3) / 10) * 10);
    const maxAllowed = remaining - (leftCount - 1) * 80;
    const rawPick = minVal + Math.random() * (Math.min(maxVal, maxAllowed) - minVal);
    const rounded = Math.max(50, Math.round(rawPick / 5) * 5);
    amounts.push(rounded);
    remaining -= rounded;
  }
  amounts.push(remaining);
  return amounts;
}

export interface MissingTicketRequestItem {
  id: string;
  dateIso: string;
  amount: number;
}

/**
 * Generates one realistic Flower Power Pizza ticket per requested (dateIso, amount) row,
 * ordered chronologically by dateIso and numbered sequentially from startTicketCode.
 */
export function generateMissingPizzaTicketsBatch(
  items: MissingTicketRequestItem[],
  startTicketCode: string
): PizzaReceipt[] {
  const valid = items
    .filter((it) => it.dateIso && round2(it.amount) > 0)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  if (valid.length === 0) return [];

  const firstMonth = Number.parseInt(valid[0].dateIso.split("-")[1] || "1", 10) || 1;
  const { prefix, startNum } = parseStartTicketCode(startTicketCode, firstMonth);

  return valid.map((it, idx) => {
    const [yearStr, monthStr, dayStr] = it.dateIso.split("-");
    const year = Number.parseInt(yearStr, 10) || new Date().getFullYear();
    const month = Number.parseInt(monthStr, 10) || 1;
    const day = Number.parseInt(dayStr, 10) || 1;

    const code = `${prefix}${startNum + idx}`;
    const lines = buildLinesForAmount(round2(it.amount));
    const sum = round2(lines.reduce((acc, l) => acc + l.netSales, 0));
    const hour = 12 + (idx % 10);
    const minute = String((idx * 17) % 60).padStart(2, "0");
    const dateTimeStr = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year} ${hour}:${minute}`;

    return {
      receiptNumber: `gen-${startNum + idx}`,
      dateTimeStr,
      dateIso: it.dateIso,
      day,
      month,
      year,
      timestampMs: Date.UTC(year, month - 1, day, hour, Number.parseInt(minute, 10)),
      paymentDati2: sum,
      paymentCalcolato: sum,
      paymentType: "Cash",
      originalPaymentType: "Cash",
      ticketCode: code,
      lines,
    };
  });
}

export function generateMissingPizzaTickets(params: {
  dateIso: string;
  totalAmount: number;
  startTicketCode: string;
  ticketCountMode: "auto" | "fixed";
  fixedCount?: number;
}): PizzaReceipt[] {
  const { dateIso, totalAmount, startTicketCode, ticketCountMode, fixedCount = 1 } = params;
  const total = Math.round(totalAmount);
  if (total <= 0) return [];

  const [yearStr, monthStr, dayStr] = dateIso.split("-");
  const year = Number.parseInt(yearStr, 10) || new Date().getFullYear();
  const month = Number.parseInt(monthStr, 10) || new Date().getMonth() + 1;
  const day = Number.parseInt(dayStr, 10) || 1;

  const { prefix, startNum } = parseStartTicketCode(startTicketCode, month);

  let count = 1;
  if (ticketCountMode === "fixed") {
    count = Math.max(1, Math.min(50, Math.round(fixedCount)));
  } else {
    // Auto: ~650 Baht average per ticket when total > 1000
    count = total <= 1000 ? 1 : Math.max(2, Math.min(30, Math.round(total / 650)));
  }

  const ticketAmounts = splitTotalIntoTicketAmounts(total, count);

  return ticketAmounts.map((amt, idx) => {
    const code = `${prefix}${startNum + idx}`;
    const lines = buildLinesForAmount(amt);
    const sum = lines.reduce((acc, l) => acc + l.netSales, 0);
    const hour = 12 + (idx % 10);
    const minute = String((idx * 17) % 60).padStart(2, "0");
    const dateTimeStr = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year} ${hour}:${minute}`;

    return {
      receiptNumber: `gen-${startNum + idx}`,
      dateTimeStr,
      dateIso,
      day,
      month,
      year,
      timestampMs: Date.UTC(year, month - 1, day, hour, Number.parseInt(minute, 10)),
      paymentDati2: sum,
      paymentCalcolato: sum,
      paymentType: "Cash",
      originalPaymentType: "Cash",
      ticketCode: code,
      lines,
    };
  });
}
