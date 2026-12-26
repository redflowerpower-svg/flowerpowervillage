import { calculateVat7, round2 } from "./suppliers";
import {
  DailyIncomeInput,
  DailySummaryRow,
  Dish,
  ManualFixedReceipt,
  MonthlyGenerationResult,
  OnlinePayment,
  Ticket,
  TicketLine,
} from "./types";

type ClientProfile = "Veloce" | "Basso" | "Medio" | "Alto";

interface ProfileConfig {
  minSpend: number;
  maxSpend: number;
  afflusso: number;
  allowedTiers: string[];
  categoryWeights: Record<string, number>;
}

// Exact behavioral matrix from DataBase sheet (rows 2-6 & column C)
const PROFILE_CONFIG: Record<ClientProfile, ProfileConfig> = {
  Veloce: {
    minSpend: 20,
    maxSpend: 100,
    afflusso: 0.1,
    allowedTiers: ["Tutti", "Tutti-Veloce", "Veloce/Basso"],
    categoryWeights: {
      BRUSCHETTA: 0.25,
      DESSERT: 0.2,
      CAFFE: 0.2,
      "BEVANDE ALCOOL": 0.2,
      "BEVANDE ANALCOOLICHE": 0.15,
    },
  },
  Basso: {
    minSpend: 100,
    maxSpend: 300,
    afflusso: 0.2,
    allowedTiers: ["Tutti", "Tutti-Veloce", "Veloce/Basso", "Basso"],
    categoryWeights: {
      PIZZA: 0.08,
      PASTA: 0.12,
      ASIA: 0.2,
      BRUSCHETTA: 0.2,
      DESSERT: 0.1,
      CAFFE: 0.1,
      "BEVANDE ALCOOL": 0.1,
      "BEVANDE ANALCOOLICHE": 0.1,
    },
  },
  Medio: {
    minSpend: 300,
    maxSpend: 450,
    afflusso: 0.4,
    allowedTiers: ["Tutti", "Tutti-Veloce", "Alto/Medio"],
    categoryWeights: {
      PIZZA: 0.17,
      PASTA: 0.17,
      ASIA: 0.07,
      BRUSCHETTA: 0.12,
      DESSERT: 0.12,
      CAFFE: 0.07,
      "BEVANDE ALCOOL": 0.17,
      "BEVANDE ANALCOOLICHE": 0.11,
      "SECONDI PIATTI": 0.1,
    },
  },
  Alto: {
    minSpend: 450,
    maxSpend: 600,
    afflusso: 0.3,
    allowedTiers: ["Tutti", "Tutti-Veloce", "Alto/Medio"],
    categoryWeights: {
      PIZZA: 0.17,
      PASTA: 0.17,
      ASIA: 0.07,
      BRUSCHETTA: 0.12,
      DESSERT: 0.12,
      CAFFE: 0.07,
      "BEVANDE ALCOOL": 0.17,
      "BEVANDE ANALCOOLICHE": 0.11,
      "SECONDI PIATTI": 0.15,
    },
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pickClientProfile(rng: () => number): ClientProfile {
  const r = rng();
  if (r < 0.1) return "Veloce";
  if (r < 0.3) return "Basso";
  if (r < 0.7) return "Medio";
  return "Alto";
}

function pickWeightedDish(
  candidates: Dish[],
  profile: ClientProfile,
  rng: () => number
): Dish {
  const weights = PROFILE_CONFIG[profile].categoryWeights;
  let totalWeight = 0;
  const weighted = candidates.map((d) => {
    const w = weights[d.category] ?? 0.05;
    totalWeight += w;
    return { dish: d, w };
  });

  let roll = rng() * totalWeight;
  for (const item of weighted) {
    roll -= item.w;
    if (roll <= 0) return item.dish;
  }
  return candidates[Math.floor(rng() * candidates.length)];
}

/**
 * Builds <= 15 grouped dish lines summing to `targetTotal`.
 * Uses DataBase column C (tier) and category weights.
 * If `targetTotal % 10 !== 0` (online payments), adds `Ice` >= 20 THB for remainder.
 */
export function solveExactTicketLines(
  targetTotal: number,
  dishes: Dish[],
  seed: number,
  isOnline: boolean,
  profilesAtTable: ClientProfile[] = ["Medio"]
): TicketLine[] {
  const rng = mulberry32(seed);
  const cleanTarget = round2(targetTotal);
  if (cleanTarget <= 0) return [];

  const mod10 = round2(cleanTarget % 10);
  let iceAmount = 0;
  if (mod10 > 0) {
    iceAmount = cleanTarget >= 30 ? round2(20 + mod10) : cleanTarget;
  }

  const foodTarget = Math.round(cleanTarget - iceAmount);
  if (foodTarget === 0 && iceAmount > 0) {
    return [{ qty: 1, description: "Ice", total: iceAmount }];
  }

  // Allowed tiers combined from all people at the table (1..4 people)
  const allowedTiersSet = new Set<string>();
  for (const prof of profilesAtTable) {
    for (const t of PROFILE_CONFIG[prof].allowedTiers) {
      allowedTiersSet.add(t);
    }
  }

  const tierDishes = dishes.filter(
    (d) => d.price > 0 && d.price <= foodTarget && allowedTiersSet.has(d.tier)
  );
  const validDishes =
    tierDishes.length >= 4
      ? tierDishes
      : dishes.filter((d) => d.price > 0 && d.price <= foodTarget);

  const maxDishRows = iceAmount > 0 ? 11 : 12;

  for (let attempt = 0; attempt < 350; attempt++) {
    const selected = new Map<string, { qty: number; price: number }>();
    let current = 0;

    // Pick dishes according to each person's profile at the table
    const desiredRows = Math.min(
      maxDishRows,
      foodTarget >= 4000
        ? randInt(rng, 7, 10)
        : foodTarget >= 1200
          ? randInt(rng, 5, 8)
          : Math.max(2, profilesAtTable.length * 2)
    );

    for (let i = 0; i < desiredRows; i++) {
      const prof = profilesAtTable[i % profilesAtTable.length];
      const rem = foodTarget - current;
      const fitting = validDishes.filter(
        (d) =>
          d.price <= rem &&
          (PROFILE_CONFIG[prof].allowedTiers.includes(d.tier) || validDishes.length < 6)
      );
      if (fitting.length === 0) break;
      const chosen = pickWeightedDish(fitting, prof, rng);
      const ex = selected.get(chosen.name);
      if (ex) {
        ex.qty += 1;
        current += chosen.price;
      } else if (selected.size < maxDishRows) {
        selected.set(chosen.name, { qty: 1, price: chosen.price });
        current += chosen.price;
      }
    }

    // Increase quantities on existing items while budget allows
    const keys = Array.from(selected.keys());
    let guard = 0;
    while (foodTarget - current >= 100 && keys.length > 0 && guard < 100) {
      guard++;
      const fittingKeys = keys.filter(
        (k) => current + (selected.get(k)?.price ?? 0) <= foodTarget
      );
      if (fittingKeys.length === 0) break;
      const pick = fittingKeys[Math.floor(rng() * fittingKeys.length)];
      const entry = selected.get(pick)!;
      entry.qty += 1;
      current += entry.price;
    }

    // Close the remaining gap cleanly
    const sortedDesc = [...validDishes].sort((a, b) => b.price - a.price);
    let safety = 0;
    while (current < foodTarget && safety < 100) {
      safety++;
      const rem = foodTarget - current;
      const exact = sortedDesc.filter(
        (d) => d.price === rem && (selected.has(d.name) || selected.size < maxDishRows)
      );
      if (exact.length > 0) {
        const pick = exact[Math.floor(rng() * exact.length)];
        const ex = selected.get(pick.name);
        if (ex) ex.qty += 1;
        else selected.set(pick.name, { qty: 1, price: pick.price });
        current += pick.price;
        break;
      }

      const candidates = sortedDesc.filter(
        (d) => d.price <= rem && (selected.has(d.name) || selected.size < maxDishRows)
      );
      if (candidates.length === 0) break;
      const topN = rem <= 200 ? 1 : Math.min(4, candidates.length);
      const pick = candidates[Math.floor(rng() * topN)];
      const ex = selected.get(pick.name);
      if (ex) ex.qty += 1;
      else selected.set(pick.name, { qty: 1, price: pick.price });
      current += pick.price;
    }

    if (current === foodTarget && selected.size <= 15) {
      const lines: TicketLine[] = Array.from(selected.entries()).map(([description, v]) => ({
        qty: v.qty,
        description,
        total: v.qty * v.price,
      }));
      if (iceAmount > 0) {
        lines.push({ qty: 1, description: "Ice", total: iceAmount });
      }
      if (lines.length <= 15) return lines;
    }
  }

  // Deterministic fallback guaranteed to sum to cleanTarget within <= 15 lines
  const fallback = new Map<string, { qty: number; price: number }>();
  let rem = foodTarget;
  const allDesc = [...dishes].filter((d) => d.price > 0).sort((a, b) => b.price - a.price);
  for (const d of allDesc) {
    if (rem <= 0) break;
    if (d.price <= rem && (fallback.has(d.name) || fallback.size < 14)) {
      const count = Math.floor(rem / d.price);
      if (count > 0) {
        fallback.set(d.name, { qty: count, price: d.price });
        rem -= count * d.price;
      }
    }
  }
  const lines: TicketLine[] = Array.from(fallback.entries()).map(([description, v]) => ({
    qty: v.qty,
    description,
    total: v.qty * v.price,
  }));
  const leftover = round2(cleanTarget - lines.reduce((a, b) => a + b.total, 0));
  if (leftover > 0 || isOnline) {
    if (leftover > 0) lines.push({ qty: 1, description: "Ice", total: leftover });
  }
  return lines;
}

/**
 * Splits a day's cash budget into tables of 1 to 4 people, each with a DataBase profile.
 */
function splitCashBudgetIntoTableTickets(
  dayBudget: number,
  rng: () => number
): Array<{ total: number; profiles: ClientProfile[] }> {
  const result: Array<{ total: number; profiles: ClientProfile[] }> = [];
  let remaining = Math.round(dayBudget / 10) * 10;
  if (remaining <= 0) return result;

  while (remaining > 0) {
    const peopleCount = randInt(rng, 1, 4);
    const profiles: ClientProfile[] = Array.from({ length: peopleCount }, () =>
      pickClientProfile(rng)
    );

    // Sum each person's expected spend
    let tableAmt = 0;
    for (const prof of profiles) {
      const cfg = PROFILE_CONFIG[prof];
      tableAmt += randInt(rng, cfg.minSpend, cfg.maxSpend);
    }
    tableAmt = Math.max(20, Math.round(tableAmt / 10) * 10);

    if (remaining <= 700 || tableAmt >= remaining || remaining - tableAmt < 20) {
      result.push({ total: remaining, profiles });
      remaining = 0;
      break;
    }

    result.push({ total: tableAmt, profiles });
    remaining -= tableAmt;
  }

  return result;
}

function getDaySeasonalBoost(iso: string): { multiplier: number; reason?: string } {
  const [, mmStr, ddStr] = iso.split("-");
  const mm = parseInt(mmStr, 10);
  const dd = parseInt(ddStr, 10);
  const dayOfWeek = new Date(`${iso}T12:00:00`).getDay(); // 0=Sun, 5=Fri, 6=Sat

  let multiplier = 1.0;
  let reason: string | undefined;

  // Weekend boost (Friday & Saturday strong peak, Sunday moderate)
  if (dayOfWeek === 5 || dayOfWeek === 6) {
    multiplier *= 1.55;
    reason = "Ven/Sab";
  } else if (dayOfWeek === 0) {
    multiplier *= 1.25;
  }

  // Christmas & New Year peak (Dec 24 - Jan 3)
  if ((mm === 12 && dd >= 24) || (mm === 1 && dd <= 3)) {
    multiplier *= 1.75;
    reason = mm === 12 && dd <= 26 ? "Natale" : "Capodanno";
  }
  // Songkran Thai New Year (Apr 12 - Apr 16)
  else if (mm === 4 && dd >= 12 && dd <= 16) {
    multiplier *= 1.8;
    reason = "Songkran";
  }
  // Key Thai public holidays & high-season weekends
  else if (
    (mm === 12 && (dd === 5 || dd === 10)) || // Father's Day / Constitution Day
    (mm === 4 && dd === 6) || // Chakri Day
    (mm === 5 && (dd === 1 || dd === 4)) || // Labor Day / Coronation Day
    (mm === 7 && dd === 28) || // King's Birthday
    (mm === 8 && dd === 12) || // Mother's Day
    (mm === 10 && (dd === 13 || dd === 23)) // Memorial / Chulalongkorn Day
  ) {
    multiplier *= 1.45;
    reason = "Festività TH";
  }
  // High season slight curve (mid Dec - Feb)
  else if ((mm === 12 && dd >= 15) || mm === 1 || mm === 2) {
    multiplier *= 1.12;
  }

  return { multiplier, reason };
}

/**
 * Automatically distributes a monthly cash budget across open days,
 * boosting Friday & Saturday, Sunday, Thai holidays (Christmas, New Year, Songkran), and high season,
 * with strong realistic day-to-day variance (quiet weekdays vs busy peak days).
 */
export function distributeCashAcrossDays(
  dates: string[],
  closedDatesSet: Set<string>,
  cashTargetTotal: number,
  seed: number
): Map<string, number> {
  const rng = mulberry32(seed);
  const allocations = new Map<string, number>();
  const openDates = dates.filter((d) => !closedDatesSet.has(d));

  if (openDates.length === 0 || cashTargetTotal <= 0) {
    for (const d of dates) allocations.set(d, 0);
    return allocations;
  }

  const weights = openDates.map((iso) => {
    const { multiplier, reason } = getDaySeasonalBoost(iso);
    // Stronger realistic spread: quiet weekdays can dip to ~0.32x while busy/peak days surge up to ~1.7x
    const isPeak = Boolean(reason);
    const naturalVariation = isPeak
      ? 0.75 + rng() * 0.95 // 0.75 .. 1.70 on weekends/holidays
      : 0.32 + Math.pow(rng(), 1.35) * 1.15; // 0.32 .. 1.47 on weekdays (skewed for realistic quiet days)
    return multiplier * naturalVariation;
  });

  const weightSum = weights.reduce((a, b) => a + b, 0);
  let allocated = 0;

  for (const d of dates) allocations.set(d, 0);

  for (let i = 0; i < openDates.length; i++) {
    const dt = openDates[i];
    const share =
      i === openDates.length - 1
        ? cashTargetTotal - allocated
        : Math.round(((cashTargetTotal * (weights[i] / weightSum)) / 10)) * 10;
    const safeShare = Math.max(0, share);
    allocations.set(dt, safeShare);
    allocated += safeShare;
  }

  return allocations;
}

export function generateMonthlyTickets(params: {
  year: number;
  month: number; // 1..12
  startTicketNumber: number; // e.g. 1 -> "11/1"
  dailyInputs?: DailyIncomeInput[];
  closedDates?: string[];
  targetTotalIncome: number;
  onlinePayments: OnlinePayment[];
  manualReceipts?: ManualFixedReceipt[];
  dishes: Dish[];
  baseSeed?: number;
}): MonthlyGenerationResult {
  const {
    year,
    month,
    startTicketNumber,
    dailyInputs = [],
    closedDates = [],
    targetTotalIncome,
    onlinePayments,
    manualReceipts = [],
    dishes,
    baseSeed = year * 10000 + month * 100,
  } = params;

  const warnings: string[] = [];
  const rng = mulberry32(baseSeed);
  const closedSet = new Set(closedDates);

  // Build full calendar of the month + any online/manual payment dates
  const daysInMonth = new Date(year, month, 0).getDate();
  const dateMap = new Map<
    string,
    { real: number; online: OnlinePayment[]; manual: ManualFixedReceipt[] }
  >();

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    dateMap.set(iso, { real: 0, online: [], manual: [] });
  }

  for (const di of dailyInputs) {
    if (!di.date) continue;
    const existing = dateMap.get(di.date) ?? { real: 0, online: [], manual: [] };
    existing.real = Math.max(0, Number(di.realIncome) || 0);
    dateMap.set(di.date, existing);
  }

  // Sort online payments chronologically and attach to their exact dates
  const sortedOnline = [...onlinePayments]
    .filter((op) => op.date && op.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const op of sortedOnline) {
    const existing = dateMap.get(op.date) ?? { real: 0, online: [], manual: [] };
    existing.online.push(op);
    dateMap.set(op.date, existing);
  }

  // Sort manual fixed receipts chronologically and attach to their exact dates
  const sortedManual = [...manualReceipts]
    .filter((mr) => mr.date && mr.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const mr of sortedManual) {
    const existing = dateMap.get(mr.date) ?? { real: 0, online: [], manual: [] };
    existing.manual.push(mr);
    dateMap.set(mr.date, existing);
  }

  const sortedDates = Array.from(dateMap.keys()).sort();
  const totalRealIncome = round2(
    sortedDates.reduce((acc, dt) => acc + (dateMap.get(dt)?.real ?? 0), 0)
  );
  const totalOnlineIncome = round2(
    sortedOnline.reduce((acc, op) => acc + (Number(op.amount) || 0), 0)
  );
  const totalManualIncome = round2(
    sortedManual.reduce((acc, mr) => acc + (Number(mr.amount) || 0), 0)
  );

  if (totalOnlineIncome + totalManualIncome > targetTotalIncome) {
    warnings.push(
      `Il totale di pagamenti online + scontrini manuali (${(totalOnlineIncome + totalManualIncome).toFixed(2)} ฿) supera il target mensile (${targetTotalIncome.toFixed(2)} ฿).`
    );
  }

  const cashTargetTotal = Math.max(
    0,
    Math.round((targetTotalIncome - totalOnlineIncome - totalManualIncome) / 10) * 10
  );

  // If user provided explicit daily realIncome values (> 0), distribute proportionally; otherwise auto-distribute with Fri/Sat boost
  const activeRealDates = sortedDates.filter(
    (dt) => !closedSet.has(dt) && (dateMap.get(dt)?.real ?? 0) > 0
  );

  let cashAllocations: Map<string, number>;
  if (activeRealDates.length > 0 && totalRealIncome > 0) {
    cashAllocations = new Map<string, number>();
    for (const d of sortedDates) cashAllocations.set(d, 0);
    const sumReal = activeRealDates.reduce((acc, dt) => acc + dateMap.get(dt)!.real, 0);
    let allocated = 0;
    for (let i = 0; i < activeRealDates.length; i++) {
      const dt = activeRealDates[i];
      const real = dateMap.get(dt)!.real;
      const share =
        i === activeRealDates.length - 1
          ? cashTargetTotal - allocated
          : Math.round(((cashTargetTotal * (real / sumReal)) / 10)) * 10;
      const safe = Math.max(0, share);
      cashAllocations.set(dt, safe);
      allocated += safe;
    }
  } else {
    cashAllocations = distributeCashAcrossDays(sortedDates, closedSet, cashTargetTotal, baseSeed);
  }

  let seq = Math.max(1, startTicketNumber || 1);
  const allTickets: Ticket[] = [];
  const dailySummary: DailySummaryRow[] = [];

  for (let dIdx = 0; dIdx < sortedDates.length; dIdx++) {
    const dt = sortedDates[dIdx];
    const info = dateMap.get(dt)!;
    const cashBudget = cashAllocations.get(dt) ?? 0;
    const cashTables = splitCashBudgetIntoTableTickets(cashBudget, rng);

    const dayTickets: Ticket[] = [];
    const firstSeq = seq;

    const onlineItems = info.online;
    const manualItems = info.manual;
    const halfCash = Math.floor(cashTables.length / 2);

    const dayEntries: Array<{
      total: number;
      profiles: ClientProfile[];
      online?: OnlinePayment;
      manual?: ManualFixedReceipt;
    }> = [
      ...cashTables.slice(0, halfCash),
      ...manualItems.map((mr) => ({
        total: mr.amount,
        profiles: ["Medio", "Alto"] as ClientProfile[],
        manual: mr,
      })),
      ...onlineItems.map((op) => ({
        total: op.amount,
        profiles: ["Medio", "Alto"] as ClientProfile[],
        online: op,
      })),
      ...cashTables.slice(halfCash),
    ];

    if (dayEntries.length > 160) {
      warnings.push(`Il giorno ${dt} ha superato i 160 scontrini (${dayEntries.length}).`);
    }

    for (let tIdx = 0; tIdx < dayEntries.length; tIdx++) {
      const item = dayEntries[tIdx];
      const ticketNumber = `${month}/${seq}`;
      seq++;

      const isOnline = Boolean(item.online);
      const lines = solveExactTicketLines(
        item.total,
        dishes,
        baseSeed + dIdx * 1000 + tIdx + 17,
        isOnline,
        item.profiles
      );
      const grandTotal = round2(lines.reduce((acc, l) => acc + l.total, 0));
      const { beforeVat, vat7 } = calculateVat7(grandTotal);

      dayTickets.push({
        number: ticketNumber,
        date: dt,
        table: randInt(rng, 1, 8),
        isOnlinePayment: isOnline,
        paymentNote: isOnline ? `Paid Online: ${item.online?.source || "Ksher"}` : undefined,
        customerLabel: item.online?.description,
        lines,
        foodAndBeverage: grandTotal,
        beforeVat,
        vat7,
        grandTotal,
      });
    }

    if (dayTickets.length > 0) {
      const lastSeq = seq - 1;
      const dayIncome = round2(dayTickets.reduce((acc, t) => acc + t.grandTotal, 0));
      const { beforeVat, vat7 } = calculateVat7(dayIncome);

      dailySummary.push({
        date: dt,
        income: dayIncome,
        ticketsCount: dayTickets.length,
        ticketCodes: `${month}/${firstSeq}-${month}/${lastSeq}`,
        vat7,
        beforeVat,
      });
      allTickets.push(...dayTickets);
    }
  }

  const totalGeneratedIncome = round2(allTickets.reduce((acc, t) => acc + t.grandTotal, 0));
  const totalCashIncome = round2(totalGeneratedIncome - totalOnlineIncome);
  const { beforeVat: totalBeforeVat, vat7: totalVat7 } = calculateVat7(totalGeneratedIncome);

  const ticketRange =
    allTickets.length > 0
      ? `${allTickets[0].number} - ${allTickets[allTickets.length - 1].number}`
      : "-";

  return {
    month,
    year,
    totalRealIncome,
    totalTargetIncome: targetTotalIncome,
    totalGeneratedIncome,
    totalOnlineIncome,
    totalCashIncome,
    totalTickets: allTickets.length,
    totalVat7,
    totalBeforeVat,
    ticketRange,
    tickets: allTickets,
    dailySummary,
    warnings,
  };
}
