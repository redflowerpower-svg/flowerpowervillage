import { parseCsvRows } from "../../../src/admin/accounting/lib/pizza/csvParsers";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toNum(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Number.parseFloat(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

export interface LinemanInvoiceSummary {
  mode: "monthly" | "daily";
  gross: number;
  commission: number;
  net: number;
  gpFeeWithVat: number;
  adServiceFee: number;
  deliveryFeeDiscount: number;
  bankPayout: number;
  activeDays: number;
  rowsMatched: number;
}

/**
 * Parses LINE MAN Wongnai monthly summary CSV (`REPORT_<MMM><YY>.csv`, e.g. `REPORT_NOV26.csv`).
 * Exact columns verified on real Nov 2026 email attachment:
 *   summary_date (DD/MM/YYYY), total_revenue, gp_fee_with_vat, ad_service_fee,
 *   delivery_fee_discount, paid_amount, payout
 */
export function parseLinemanMonthlyReportCsv(
  csvText: string,
  targetYear: number,
  targetMonth: number
): LinemanInvoiceSummary {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error("REPORT LINE MAN vuoto o non valido.");
  }

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const idxDate = header.indexOf("summary_date");
  const idxGross = header.indexOf("total_revenue");
  const idxGp = header.indexOf("gp_fee_with_vat");
  const idxAds = header.indexOf("ad_service_fee");
  const idxDelivDisc = header.indexOf("delivery_fee_discount");
  const idxPaid = header.indexOf("paid_amount");
  const idxPayout = header.indexOf("payout");

  if (idxDate === -1 || idxGross === -1 || idxPaid === -1) {
    throw new Error(
      "Formato REPORT LINE MAN non riconosciuto (colonne summary_date / total_revenue / paid_amount mancanti)."
    );
  }

  let gross = 0;
  let commission = 0;
  let gpFeeWithVat = 0;
  let adServiceFee = 0;
  let deliveryFeeDiscount = 0;
  let bankPayout = 0;
  let activeDays = 0;
  let rowsMatched = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateRaw = (r[idxDate] || "").trim();
    const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(dateRaw);
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(dateRaw);
    let y = 0;
    let m = 0;
    if (dmy) {
      m = Number.parseInt(dmy[2], 10);
      y = Number.parseInt(dmy[3], 10);
    } else if (iso) {
      y = Number.parseInt(iso[1], 10);
      m = Number.parseInt(iso[2], 10);
    } else {
      continue;
    }

    if (y !== targetYear || m !== targetMonth) continue;

    rowsMatched++;
    const dayGross = toNum(r[idxGross]);
    const dayPaid = toNum(r[idxPaid]);
    if (dayGross > 0 || dayPaid > 0) activeDays++;

    gross = round2(gross + dayGross);
    commission = round2(commission + dayPaid);
    if (idxGp >= 0) gpFeeWithVat = round2(gpFeeWithVat + toNum(r[idxGp]));
    if (idxAds >= 0) adServiceFee = round2(adServiceFee + toNum(r[idxAds]));
    if (idxDelivDisc >= 0) deliveryFeeDiscount = round2(deliveryFeeDiscount + toNum(r[idxDelivDisc]));
    if (idxPayout >= 0) bankPayout = round2(bankPayout + toNum(r[idxPayout]));
  }

  const net = round2(Math.max(0, gross - commission));

  return {
    mode: "monthly",
    gross,
    commission,
    net,
    gpFeeWithVat,
    adServiceFee,
    deliveryFeeDiscount,
    bankPayout,
    activeDays,
    rowsMatched,
  };
}

/**
 * Fallback parser for in-progress months from daily `Balance-Report-YYYY-MM-DD.csv` files.
 * Deduplicates by `order_id`.
 */
export function parseLinemanDailyBalanceCsvs(
  files: Array<{ fileName: string; csvText: string }>,
  targetYear: number,
  targetMonth: number
): LinemanInvoiceSummary {
  const targetPrefix = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
  const seenOrders = new Set<string>();
  const activeDaySet = new Set<string>();

  let gross = 0;
  let gpFeeWithVat = 0;
  let adServiceFee = 0;
  let deliveryFeeDiscount = 0;
  let commission = 0;
  let bankPayout = 0;
  let rowsMatched = 0;

  for (const file of files) {
    const rows = parseCsvRows(file.csvText);
    if (rows.length < 2) continue;
    const header = rows[0].map((h) => h.toLowerCase().trim());
    const idxOrder = header.indexOf("order_id");
    const idxTime = header.indexOf("capture_time");
    const idxDetail = header.indexOf("detail");
    const idxCash = header.indexOf("cash_amount");
    const idxEpay = header.indexOf("e_payment_amount");
    const idxFee = header.indexOf("fee");
    const idxOther = header.indexOf("other_cost");
    const idxVat = header.indexOf("vat");
    const idxNet = header.indexOf("net_amount");

    if (idxDetail === -1 || idxTime === -1) continue;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const timeStr = (r[idxTime] || "").trim();
      if (!timeStr.startsWith(targetPrefix)) continue;

      const orderId = idxOrder >= 0 ? (r[idxOrder] || "").trim() : `${file.fileName}:${i}`;
      const detail = (r[idxDetail] || "").trim().toLowerCase();
      const dedupeKey = `${detail}::${orderId}`;
      if (seenOrders.has(dedupeKey)) continue;
      seenOrders.add(dedupeKey);

      rowsMatched++;
      const day = timeStr.slice(0, 10);

      const feeAbs = Math.abs(idxFee >= 0 ? toNum(r[idxFee]) : 0);
      const otherAbs = Math.abs(idxOther >= 0 ? toNum(r[idxOther]) : 0);
      const vatAbs = Math.abs(idxVat >= 0 ? toNum(r[idxVat]) : 0);

      if (detail === "delivery order") {
        const ordGross = (idxCash >= 0 ? toNum(r[idxCash]) : 0) + (idxEpay >= 0 ? toNum(r[idxEpay]) : 0);
        gross = round2(gross + ordGross);
        gpFeeWithVat = round2(gpFeeWithVat + feeAbs + vatAbs);
        deliveryFeeDiscount = round2(deliveryFeeDiscount + otherAbs);
        commission = round2(commission + feeAbs + otherAbs + vatAbs);
        activeDaySet.add(day);
      } else if (detail.includes("ads")) {
        adServiceFee = round2(adServiceFee + feeAbs + vatAbs);
        commission = round2(commission + feeAbs + otherAbs + vatAbs);
      } else if (detail === "payout") {
        const payoutVal = idxNet >= 0 ? Math.abs(toNum(r[idxNet])) : 0;
        bankPayout = round2(bankPayout + payoutVal);
      }
    }
  }

  return {
    mode: "daily",
    gross,
    commission,
    net: round2(Math.max(0, gross - commission)),
    gpFeeWithVat,
    adServiceFee,
    deliveryFeeDiscount,
    bankPayout,
    activeDays: activeDaySet.size,
    rowsMatched,
  };
}
