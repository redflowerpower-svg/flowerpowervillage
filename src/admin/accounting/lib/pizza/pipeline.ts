import {
  KpsrCheckReport,
  KpsrTransaction,
  Over22TicketIssue,
  PizzaDailySummary,
  PizzaItemLine,
  PizzaMonthlySummary,
  PizzaReceipt,
  PizzaReceiptHeader,
  ReductionPreview,
  SpecialProposal,
} from "./types";

const MONTH_ABBR_EN = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const MONTH_FULL_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const EXCLUDED_ITEMS = new Set(["shopee", "lineman", "mistake", "shopee food", "line man"]);

// Speciali DB from VBA module Specialis (ranges 10..2250 Baht)
const SPECIAL_DB: { min: number; max: number; qty: number; item: string }[] = [
  { min: 10, max: 150, qty: 1, item: "Pizza 1 speciale" },
  { min: 151, max: 300, qty: 2, item: "Pizza 1 speciale" },
  { min: 301, max: 450, qty: 3, item: "Pizza 1 speciale" },
  { min: 451, max: 600, qty: 4, item: "Pizza 1 speciale" },
  { min: 601, max: 750, qty: 1, item: "Pizza 2 speciale" },
  { min: 751, max: 900, qty: 2, item: "Pizza 2 speciale" },
  { min: 901, max: 1050, qty: 3, item: "Pizza 2 speciale" },
  { min: 1051, max: 1200, qty: 4, item: "Pizza 2 speciale" },
  { min: 1201, max: 1350, qty: 1, item: "Pizza 3 speciale" },
  { min: 1351, max: 1500, qty: 2, item: "Pizza 3 speciale" },
  { min: 1501, max: 1650, qty: 3, item: "Pizza 3 speciale" },
  { min: 1651, max: 1800, qty: 4, item: "Pizza 3 speciale" },
  { min: 1801, max: 1950, qty: 1, item: "Pizza 4 speciale" },
  { min: 1951, max: 2100, qty: 2, item: "Pizza 4 speciale" },
  { min: 2101, max: 2250, qty: 3, item: "Pizza 4 speciale" },
];

/**
 * Step 1: Elab_Master + DelNumNegativi.
 * Sorts items chronologically, removes Refunds / Shopee / Lineman / Mistake / negative rows,
 * groups by Receipt number, and joins with Dati2.csv.
 */
export function buildInitialReceipts(
  rawItems: PizzaItemLine[],
  headers: PizzaReceiptHeader[]
): PizzaReceipt[] {
  // Sort ascending by timestamp
  const sorted = [...rawItems].sort((a, b) => a.timestampMs - b.timestampMs);

  // Filter out Refunds and excluded delivery/mistake items
  const filtered = sorted.filter((line) => {
    if (line.receiptType.toLowerCase() === "refund") return false;
    if (EXCLUDED_ITEMS.has(line.item.toLowerCase())) return false;
    return true;
  });

  // DelNumNegativi: remove negative netSales rows
  const cleaned = filtered.filter((line) => line.netSales >= 0);

  // Index Dati2 headers by receiptNumber
  const headerMap = new Map<string, PizzaReceiptHeader>();
  for (const h of headers) {
    if (!headerMap.has(h.receiptNumber)) {
      headerMap.set(h.receiptNumber, h);
    }
  }

  // Group item lines into receipts in chronological order
  const receiptMap = new Map<string, PizzaReceipt>();
  const orderedReceipts: PizzaReceipt[] = [];

  for (const line of cleaned) {
    let rec = receiptMap.get(line.receiptNumber);
    if (!rec) {
      const h = headerMap.get(line.receiptNumber);
      const paymentType = h?.paymentType || "Cash";
      // Exclude delivery-only payment types if any slipped through
      if (EXCLUDED_ITEMS.has(paymentType.toLowerCase())) continue;

      rec = {
        receiptNumber: line.receiptNumber,
        dateTimeStr: line.dateTimeStr,
        dateIso: line.dateIso,
        day: line.day,
        month: line.month,
        year: line.year,
        timestampMs: line.timestampMs,
        paymentDati2: h ? h.netSales : 0,
        paymentCalcolato: 0,
        paymentType,
        originalPaymentType: paymentType,
        ticketCode: "",
        lines: [],
      };
      receiptMap.set(line.receiptNumber, rec);
      orderedReceipts.push(rec);
    }

    rec.lines.push({
      item: line.item,
      qty: line.quantity,
      netSales: line.netSales,
    });
    rec.paymentCalcolato += line.netSales;
  }

  // Filter out zero/negative total receipts & assign provisional M/N ticketCode
  const validReceipts = orderedReceipts.filter((r) => r.paymentDati2 > 0 && r.lines.length > 0);
  validReceipts.forEach((r, idx) => {
    r.ticketCode = `${r.month}/${idx + 1}`;
  });

  return validReceipts;
}

function nextReceiptSuffix(prevReceiptNumber: string): string {
  const lastChar = prevReceiptNumber.slice(-1);
  if (lastChar >= "a" && lastChar <= "y") {
    return prevReceiptNumber.slice(0, -1) + String.fromCharCode(lastChar.charCodeAt(0) + 1);
  }
  return prevReceiptNumber + "a";
}

function defaultItemForKpsrAmount(amount: number): string {
  if (amount <= 50) return "Ice";
  if (amount <= 150) return "Homade Cake";
  if (amount <= 400) return "Custom Pizza";
  return "Custom Whole Cake";
}

/**
 * Step 2: Controllo_TK_Check.
 * Reconciles Loyverse receipts against KPSR_Check.csv bank transactions.
 */
export function reconcileKpsr(
  initialReceipts: PizzaReceipt[],
  kpsrRaw: KpsrTransaction[]
): { receipts: PizzaReceipt[]; report: KpsrCheckReport } {
  const receipts: PizzaReceipt[] = initialReceipts.map((r) => ({
    ...r,
    lines: r.lines.map((l) => ({ ...l })),
  }));
  const kpsrList = [...kpsrRaw].sort((a, b) => a.timestampMs - b.timestampMs);

  const totTkPizzIniziali = receipts.length;
  const totTkCheckPizzIniziali = receipts.filter((r) => r.paymentType === "Check").length;
  const totCheckKpsr = kpsrList.length;

  let totKpsrOkConPizz = 0;
  let totKpsrErrECorr = 0;
  let totKpsrInseritiVerde = 0;
  const warnings: string[] = [];

  // Pass 1: match each KPSR transaction to a receipt on the same day with same integer amount
  for (const kpsr of kpsrList) {
    const kpsrInt = Math.trunc(kpsr.amount);
    let matchedIdx = -1;
    let insertIdx = receipts.length;

    for (let j = 0; j < receipts.length; j++) {
      const r = receipts[j];
      if (r.dateIso > kpsr.dateIso) {
        insertIdx = j;
        break;
      }
      if (r.dateIso === kpsr.dateIso && Math.trunc(r.paymentDati2) === kpsrInt) {
        matchedIdx = j;
        break;
      }
    }

    if (matchedIdx >= 0) {
      const r = receipts[matchedIdx];
      if (r.paymentType === "Check" && Math.trunc(r.paymentDati2) !== Math.trunc(r.paymentCalcolato)) {
        r.amountMismatchWarning = true;
        warnings.push(
          `Scontrino ${r.receiptNumber} (${r.dateTimeStr}): importo Dati2 (฿${r.paymentDati2}) diverso dalla somma portate (฿${r.paymentCalcolato}).`
        );
      }
      totKpsrOkConPizz++;
      if (r.paymentType !== "Check") {
        r.kpsrNote = `cambio ${r.paymentType} con Check`;
        r.paymentType = "Check";
        totKpsrErrECorr++;
      }
    } else {
      // Missing in Loyverse: insert a new Check receipt at insertIdx
      const prevRec = insertIdx > 0 ? receipts[insertIdx - 1] : null;
      const newReceiptNumber = prevRec
        ? nextReceiptSuffix(prevRec.receiptNumber)
        : `kpsr-${kpsr.index}`;
      const newRec: PizzaReceipt = {
        receiptNumber: newReceiptNumber,
        dateTimeStr: kpsr.dateTimeStr,
        dateIso: kpsr.dateIso,
        day: kpsr.day,
        month: kpsr.month,
        year: kpsr.year,
        timestampMs: kpsr.timestampMs,
        paymentDati2: kpsr.amount,
        paymentCalcolato: kpsr.amount,
        paymentType: "Check",
        originalPaymentType: "Check",
        ticketCode: `${kpsr.month}/new`,
        lines: [
          {
            item: defaultItemForKpsrAmount(kpsr.amount),
            qty: 1,
            netSales: kpsr.amount,
          },
        ],
        insertedFromKpsr: true,
        kpsrNote: "Inserito da KPSR",
      };
      receipts.splice(insertIdx, 0, newRec);
      totKpsrInseritiVerde++;
    }
  }

  const totTkPizzFinali = receipts.length;
  const totTkCheckFinali = receipts.filter((r) => r.paymentType === "Check").length;

  // Pass 2: verify every Check receipt against KPSR matrix, detect doubles & unmatched Checks
  let totKpsrCheckFinali = 0;
  let totKpsrModifFinali = 0;
  let totKpsrDoppi = 0;
  const matchedKpsrFirstTimestamp = new Map<number, number>();

  for (const r of receipts) {
    if (r.paymentType !== "Check") continue;

    const rInt = Math.trunc(r.paymentDati2);
    const kIdx = kpsrList.findIndex(
      (k) => k.dateIso === r.dateIso && Math.trunc(k.amount) === rInt
    );

    if (kIdx >= 0) {
      const firstTs = matchedKpsrFirstTimestamp.get(kIdx);
      if (firstTs === undefined) {
        matchedKpsrFirstTimestamp.set(kIdx, r.timestampMs);
        if (!r.insertedFromKpsr && !r.kpsrNote) {
          r.kpsrNote = `Ok j${kIdx + 1}`;
        }
        totKpsrCheckFinali++;
      } else {
        const diffMin = Math.round(Math.abs(r.timestampMs - firstTs) / 60000);
        const hh = String(Math.floor(diffMin / 60)).padStart(2, "0");
        const mm = String(diffMin % 60).padStart(2, "0");
        r.kpsrNote = `Ok j${kIdx + 1} doppio diff. min: ${hh}:${mm}`;
        r.paymentType = "Card";
        r.isDoubleCheck = true;
        totKpsrDoppi++;
      }
    } else {
      r.paymentType = "Card";
      r.kpsrNote = "cambio Check con Card";
      totKpsrModifFinali++;
    }
  }

  // Renumber provisional ticketCodes after insertions
  receipts.forEach((r, idx) => {
    r.ticketCode = `${r.month}/${idx + 1}`;
  });

  return {
    receipts,
    report: {
      totTkPizzIniziali,
      totTkCheckPizzIniziali,
      totCheckKpsr,
      totKpsrOkConPizz,
      totKpsrErrECorr,
      totKpsrInseritiVerde,
      totTkPizzFinali,
      totTkCheckFinali,
      totKpsrCheckFinali,
      totKpsrModifFinali,
      totKpsrDoppi,
      warnings,
    },
  };
}

/**
 * Step 3: Valutazione.
 * Simulates and applies Cash (3 YES / 1 NO) and Card (1 YES / 1 NO) receipt deletion
 * from the bottom (end of month) to the top (start of month), stopping at minimum error.
 */
export function applyReduction(
  receipts: PizzaReceipt[],
  cashDelPct: number,
  cardDelPct: number
): { surviving: PizzaReceipt[]; preview: ReductionPreview } {
  let originalCash = 0;
  let originalCashCount = 0;
  let originalCard = 0;
  let originalCardCount = 0;
  let checkTotal = 0;
  let checkCount = 0;

  for (const r of receipts) {
    if (r.paymentType === "Cash") {
      originalCash += r.paymentDati2;
      originalCashCount++;
    } else if (r.paymentType === "Card") {
      originalCard += r.paymentDati2;
      originalCardCount++;
    } else if (r.paymentType === "Check") {
      checkTotal += r.paymentDati2;
      checkCount++;
    }
  }

  const targetDelCash = originalCash * (Math.max(0, Math.min(100, cashDelPct)) / 100);
  const targetDelCard = originalCard * (Math.max(0, Math.min(100, cardDelPct)) / 100);

  const deletedIndices = new Set<number>();

  // Cash deletion: bottom-up, 3 YES / 1 NO
  let delCash = 0;
  let deletedCashCount = 0;
  if (cashDelPct > 0 && targetDelCash > 0) {
    let d = 0;
    for (let i = receipts.length - 1; i >= 0; i--) {
      const r = receipts[i];
      if (r.paymentType !== "Cash") continue;
      d++;
      if (delCash + r.paymentDati2 > targetDelCash) {
        const diffOver = delCash + r.paymentDati2 - targetDelCash;
        const diffUnder = targetDelCash - delCash;
        if (diffUnder < diffOver) {
          break;
        } else {
          deletedIndices.add(i);
          delCash += r.paymentDati2;
          deletedCashCount++;
          break;
        }
      }
      if (d === 4) {
        d = 0;
        continue;
      }
      deletedIndices.add(i);
      delCash += r.paymentDati2;
      deletedCashCount++;
    }
  }

  // Card deletion: bottom-up, 1 YES / 1 NO (odd indices deleted)
  let delCard = 0;
  let deletedCardCount = 0;
  if (cardDelPct > 0 && targetDelCard > 0) {
    let d = 0;
    for (let i = receipts.length - 1; i >= 0; i--) {
      const r = receipts[i];
      if (r.paymentType !== "Card") continue;
      d++;
      if (d % 2 !== 0) {
        if (delCard + r.paymentDati2 > targetDelCard) {
          const diffOver = delCard + r.paymentDati2 - targetDelCard;
          const diffUnder = targetDelCard - delCard;
          if (diffUnder < diffOver) {
            break;
          } else {
            deletedIndices.add(i);
            delCard += r.paymentDati2;
            deletedCardCount++;
            break;
          }
        }
        deletedIndices.add(i);
        delCard += r.paymentDati2;
        deletedCardCount++;
      }
    }
  }

  const surviving = receipts
    .filter((_, idx) => !deletedIndices.has(idx))
    .map((r) => ({ ...r, lines: r.lines.map((l) => ({ ...l })) }));

  const preview: ReductionPreview = {
    originalCash,
    originalCashCount,
    requestedCashRemaining: originalCash - targetDelCash,
    achievedCashRemaining: originalCash - delCash,
    achievedCashCount: originalCashCount - deletedCashCount,
    deletedCashAmount: delCash,
    deletedCashCount,

    originalCard,
    originalCardCount,
    requestedCardRemaining: originalCard - targetDelCard,
    achievedCardRemaining: originalCard - delCard,
    achievedCardCount: originalCardCount - deletedCardCount,
    deletedCardAmount: delCard,
    deletedCardCount,

    checkTotal,
    checkCount,
  };

  return { surviving, preview };
}

/**
 * Step 4: Accorpamento + Speciali lookup.
 * Merges identical item names, then equal-price items if > 22 lines.
 * Returns grouped receipts and any remaining > 22 line issues with Speciali proposals.
 */
export function groupReceiptLines(receipts: PizzaReceipt[]): {
  grouped: PizzaReceipt[];
  over22Issues: Over22TicketIssue[];
} {
  const over22Issues: Over22TicketIssue[] = [];

  const grouped = receipts.map((r) => {
    // 1. Merge identical item names
    const byName: { item: string; qty: number; netSales: number }[] = [];
    for (const l of r.lines) {
      const existing = byName.find((x) => x.item === l.item);
      if (existing) {
        existing.qty += l.qty;
        existing.netSales += l.netSales;
      } else {
        byName.push({ ...l });
      }
    }

    // 2. If > 22 lines, merge lines with identical netSales (keeping first item name)
    let finalLines = byName;
    if (finalLines.length > 22) {
      const mergedByPrice: { item: string; qty: number; netSales: number }[] = [];
      for (let i = 0; i < finalLines.length; i++) {
        const cur = finalLines[i];
        // Check if we already can stop at 22
        const existingSamePrice = mergedByPrice.find(
          (x) => Math.abs(x.netSales - cur.netSales) < 0.001
        );
        if (existingSamePrice && mergedByPrice.length + (finalLines.length - i) > 22) {
          existingSamePrice.qty += cur.qty;
          existingSamePrice.netSales += cur.netSales;
        } else {
          mergedByPrice.push({ ...cur });
        }
      }
      finalLines = mergedByPrice;
    }

    // 3. If still > 22, build Speciali proposals for rows 22..end
    if (finalLines.length > 22) {
      const sumFrom22 = finalLines
        .slice(21)
        .reduce((acc, l) => acc + l.netSales, 0);

      const dbIdx = SPECIAL_DB.findIndex(
        (s) => sumFrom22 > s.min && sumFrom22 <= s.max
      );

      const proposals: SpecialProposal[] = [];
      if (dbIdx !== -1) {
        if (dbIdx > 0) {
          proposals.push({
            optionNumber: 1,
            qty: SPECIAL_DB[dbIdx - 1].qty,
            item: SPECIAL_DB[dbIdx - 1].item,
            amount: sumFrom22,
          });
        }
        proposals.push({
          optionNumber: 2,
          qty: SPECIAL_DB[dbIdx].qty,
          item: SPECIAL_DB[dbIdx].item,
          amount: sumFrom22,
        });
        if (dbIdx < SPECIAL_DB.length - 1) {
          proposals.push({
            optionNumber: 3,
            qty: SPECIAL_DB[dbIdx + 1].qty,
            item: SPECIAL_DB[dbIdx + 1].item,
            amount: sumFrom22,
          });
        }
      }

      over22Issues.push({
        receiptNumber: r.receiptNumber,
        ticketCode: r.ticketCode,
        dateTimeStr: r.dateTimeStr,
        paymentType: r.paymentType,
        currentLineCount: finalLines.length,
        overflowCount: finalLines.length - 22,
        sumFrom22,
        proposals,
        outOfDbRange: dbIdx === -1,
      });
    }

    const paymentCalcolato = finalLines.reduce((acc, l) => acc + l.netSales, 0);
    return {
      ...r,
      lines: finalLines,
      paymentCalcolato,
    };
  });

  return { grouped, over22Issues };
}

/**
 * Applies a chosen Speciali proposal (or custom item) to collapse rows 22..end into row 22.
 */
export function applySpecialToReceipt(
  receipt: PizzaReceipt,
  qty: number,
  item: string
): PizzaReceipt {
  if (receipt.lines.length <= 22) return receipt;
  const head = receipt.lines.slice(0, 21).map((l) => ({ ...l }));
  const sumFrom22 = receipt.lines.slice(21).reduce((acc, l) => acc + l.netSales, 0);
  head.push({
    item,
    qty,
    netSales: sumFrom22,
  });
  return {
    ...receipt,
    lines: head,
    paymentCalcolato: head.reduce((acc, l) => acc + l.netSales, 0),
  };
}

/**
 * Step 5: Renumbers surviving tickets M/1..M/N and builds Riep.Mese summary.
 */
export function finalizeAndSummarize(receipts: PizzaReceipt[]): {
  tickets: PizzaReceipt[];
  summary: PizzaMonthlySummary;
} {
  const sorted = [...receipts].sort((a, b) => a.timestampMs - b.timestampMs);
  const first = sorted[0];
  const monthNumber = first ? first.month : new Date().getMonth() + 1;
  const year = first ? first.year : new Date().getFullYear();

  const tickets = sorted.map((r, idx) => ({
    ...r,
    ticketCode: `${r.month}/${idx + 1}`,
  }));

  const dayMap = new Map<string, PizzaReceipt[]>();
  for (const t of tickets) {
    const arr = dayMap.get(t.dateIso) || [];
    arr.push(t);
    dayMap.set(t.dateIso, arr);
  }

  const days: PizzaDailySummary[] = [];
  let totalIncome = 0;
  let totalVat7 = 0;
  let totalBeforeVat = 0;
  let colETotal = 0;

  for (const [dateIso, dayTickets] of Array.from(dayMap.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const income = dayTickets.reduce((acc, t) => acc + t.paymentCalcolato, 0);
    const vat7 = income * (7 / 107);
    const beforeVat = income - vat7;
    const firstCode = dayTickets[0].ticketCode;
    const lastCode = dayTickets[dayTickets.length - 1].ticketCode;
    const sample = dayTickets[0];
    const dateLabel = `${String(sample.day).padStart(2, "0")} ${MONTH_FULL_EN[sample.month - 1]} ${sample.year}`;

    days.push({
      dateIso,
      dateLabel,
      income,
      tickets: dayTickets.length,
      ticketCodes: `${firstCode}-${lastCode}`,
      vat7,
      beforeVat,
    });

    totalIncome += income;
    totalVat7 += vat7;
    totalBeforeVat += beforeVat;
  }

  for (const t of tickets) {
    for (const l of t.lines) {
      colETotal += l.netSales;
    }
  }

  const ticketCodesRange =
    tickets.length > 0
      ? `${tickets[0].ticketCode}-${tickets[tickets.length - 1].ticketCode}`
      : "";

  return {
    tickets,
    summary: {
      monthLabel: `${MONTH_ABBR_EN[monthNumber - 1]} - ${year}`,
      monthNumber,
      year,
      totalIncome,
      totalTickets: tickets.length,
      ticketCodesRange,
      totalVat7,
      totalBeforeVat,
      days,
      colETotal,
      reconciliationDiff: colETotal - totalIncome,
    },
  };
}
