export interface BaseSalaryHistoryItem {
  fromPeriod: string; // YYYY-MM
  amount: number;
}

export type BaseSalaryEntry = number | BaseSalaryHistoryItem[];
export type BaseSalaryMap = Record<string, BaseSalaryEntry>;

/**
 * Resolve the active monthly base salary for a given period (YYYY-MM).
 * - Legacy plain number applies to all periods (backward compatible).
 * - History array picks the latest entry with fromPeriod <= period.
 */
export function resolveBaseSalaryForPeriod(
  entry: BaseSalaryEntry | undefined | null,
  period: string
): number {
  if (entry === undefined || entry === null) return 0;
  if (typeof entry === "number") return Number.isFinite(entry) ? entry : 0;
  if (!Array.isArray(entry) || entry.length === 0) return 0;

  let best: BaseSalaryHistoryItem | null = null;
  for (const item of entry) {
    const fp = String(item?.fromPeriod || "").trim();
    if (!fp || fp > period) continue;
    if (!best || fp >= best.fromPeriod) {
      best = { fromPeriod: fp, amount: Number(item.amount) || 0 };
    }
  }
  return best ? best.amount : 0;
}

/**
 * Record a base salary change effective from `period` forward.
 * Past periods before `period` keep their previous value untouched.
 */
export function setBaseSalaryFromPeriod(
  existing: BaseSalaryEntry | undefined | null,
  period: string,
  amount: number,
  fallbackBasePeriod = "2000-01"
): BaseSalaryHistoryItem[] {
  const cleanAmount = Math.round(Math.max(0, Number(amount) || 0) * 100) / 100;
  let list: BaseSalaryHistoryItem[] = [];

  if (typeof existing === "number" && existing > 0) {
    if (period > fallbackBasePeriod) {
      list.push({ fromPeriod: fallbackBasePeriod, amount: existing });
    }
  } else if (Array.isArray(existing)) {
    list = existing
      .filter((it) => it && /^\d{4}-\d{2}$/.test(String(it.fromPeriod || "")))
      .map((it) => ({
        fromPeriod: String(it.fromPeriod),
        amount: Math.round(Math.max(0, Number(it.amount) || 0) * 100) / 100,
      }));
  }

  const idx = list.findIndex((it) => it.fromPeriod === period);
  if (idx >= 0) {
    list[idx] = { fromPeriod: period, amount: cleanAmount };
  } else {
    list.push({ fromPeriod: period, amount: cleanAmount });
  }

  return list.sort((a, b) => a.fromPeriod.localeCompare(b.fromPeriod));
}
