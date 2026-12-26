import { SupplierCalculation, SupplierEntry } from "./types";

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateVat7(grandTotal: number): { beforeVat: number; vat7: number } {
  const vat7 = round2(grandTotal * (7 / 107));
  const beforeVat = round2(grandTotal - vat7);
  return { beforeVat, vat7 };
}

export function calculateSuppliersTarget(
  suppliers: SupplierEntry[],
  appliedPercent: number,
  markupPercent = 45
): SupplierCalculation {
  const taxableTotal = round2(
    suppliers.filter((s) => s.taxable).reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
  );
  const nonTaxableTotal = round2(
    suppliers.filter((s) => !s.taxable).reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
  );

  const clampedPct = Math.max(0, Math.min(100, Number(appliedPercent) || 0));
  const clampedMarkup = Math.max(0, Number(markupPercent) || 0);

  const appliedSupplierValue = round2(taxableTotal * (clampedPct / 100));
  const targetTicketsTotal = Math.round(appliedSupplierValue * (1 + clampedMarkup / 100));
  const residualForNextMonth = round2(taxableTotal - appliedSupplierValue);

  return {
    taxableTotal,
    nonTaxableTotal,
    appliedPercent: clampedPct,
    appliedSupplierValue,
    markupPercent: clampedMarkup,
    targetTicketsTotal,
    residualForNextMonth,
  };
}
