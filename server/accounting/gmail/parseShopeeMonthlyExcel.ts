import * as XLSX from "xlsx";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toNum(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const n = Number.parseFloat(String(raw ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

export interface ShopeeInvoiceSummary {
  gross: number;
  commission: number;
  net: number;
  orderCount: number;
  totalAfterVouchers: number;
  gpCommission: number;
  vatOnCommission: number;
  shippingSubsidy: number;
  wht: number;
}

/**
 * Parses ShopeeFood monthly cumulative sales Excel (`03_รายงานยอดขายสะสมประจำเดือน_*.xlsx`).
 * Exact headers verified on real Nov 2026 email attachment (26 columns):
 *   Order Create Time, Order Complete/Cancel Time, Order Amount, Total,
 *   Commission (GP + Package fee or additional fees if any), VAT on Commission,
 *   Merchant Shipping Fee Voucher Subsidy, WHT, Net Income, Order Status
 */
export function parseShopeeMonthlyExcelBuffer(
  buffer: Buffer,
  targetYear: number,
  targetMonth: number
): ShopeeInvoiceSummary {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("Excel ShopeeFood vuoto o non valido.");
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
    header: 1,
    defval: "",
  });
  if (rows.length < 2) {
    return {
      gross: 0,
      commission: 0,
      net: 0,
      orderCount: 0,
      totalAfterVouchers: 0,
      gpCommission: 0,
      vatOnCommission: 0,
      shippingSubsidy: 0,
      wht: 0,
    };
  }

  const header = rows[0].map((h) => String(h ?? "").trim().toLowerCase());
  const findCol = (re: RegExp) => header.findIndex((h) => re.test(h));

  const idxCreateTime = findCol(/^order create time$/);
  const idxCompleteTime = findCol(/^order complete/);
  const idxOrderAmount = findCol(/^order amount$/);
  const idxTotal = findCol(/^total$/);
  const idxComm = findCol(/^commission/);
  const idxVat = findCol(/^vat on commission/);
  const idxShipSub = findCol(/^merchant shipping fee voucher subsidy/);
  const idxWht = findCol(/^wht$/);
  const idxNet = findCol(/^net income$/);
  const idxStatus = findCol(/^order status$/);

  if (idxOrderAmount === -1 || idxNet === -1) {
    throw new Error(
      "Formato Excel ShopeeFood non riconosciuto (colonne 'Order Amount' / 'Net Income' mancanti)."
    );
  }

  const targetPrefix = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;

  let gross = 0;
  let totalAfterVouchers = 0;
  let gpCommission = 0;
  let vatOnCommission = 0;
  let shippingSubsidy = 0;
  let wht = 0;
  let net = 0;
  let orderCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;

    const status = idxStatus >= 0 ? String(r[idxStatus] ?? "").trim().toLowerCase() : "settled";
    if (status.includes("cancel")) continue;

    const dtStr = String(
      (idxCompleteTime >= 0 ? r[idxCompleteTime] : "") ||
        (idxCreateTime >= 0 ? r[idxCreateTime] : "") ||
        ""
    ).trim();
    if (dtStr && !dtStr.startsWith(targetPrefix)) continue;

    const orderAmt = toNum(r[idxOrderAmount]);
    const netAmt = toNum(r[idxNet]);
    if (orderAmt === 0 && netAmt === 0) continue;

    orderCount++;
    gross = round2(gross + orderAmt);
    net = round2(net + netAmt);
    if (idxTotal >= 0) totalAfterVouchers = round2(totalAfterVouchers + toNum(r[idxTotal]));
    if (idxComm >= 0) gpCommission = round2(gpCommission + toNum(r[idxComm]));
    if (idxVat >= 0) vatOnCommission = round2(vatOnCommission + toNum(r[idxVat]));
    if (idxShipSub >= 0) shippingSubsidy = round2(shippingSubsidy + toNum(r[idxShipSub]));
    if (idxWht >= 0) wht = round2(wht + toNum(r[idxWht]));
  }

  const commission = round2(Math.max(0, gross - net));

  return {
    gross,
    commission,
    net,
    orderCount,
    totalAfterVouchers,
    gpCommission,
    vatOnCommission,
    shippingSubsidy,
    wht,
  };
}
