import { OnlinePayment } from "./types";

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeDateToISO(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }

  // Range DD-DD/MM/YYYY or DD–DD/MM/YYYY -> take end day
  const rangeMatch = s.match(/(\d{1,2})\s*[–\-—]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (rangeMatch) {
    return `${rangeMatch[4]}-${rangeMatch[3].padStart(2, "0")}-${rangeMatch[2].padStart(2, "0")}`;
  }

  // DD/MM/YYYY (optionally with time)
  const dmy = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }

  return null;
}

function parseMoneyValue(raw: string): number {
  const cleaned = raw.replace(/[฿B\s]/g, "").replace(/,/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parses a CSV file containing online payments (Ksher).
 * Auto-detects delimiter (, ; \t) and header columns (Date, Gross/Amount, Description).
 */
export function parseKsherCsvToPayments(csvText: string): OnlinePayment[] {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Detect delimiter from first line
  const first = lines[0];
  const delimiter =
    (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
      ? ";"
      : (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
        ? "\t"
        : ",";

  const rows = lines.map((l) => splitCsvLine(l, delimiter));
  const header = rows[0].map((h) => h.toLowerCase());

  const hasHeader = header.some((h) =>
    /date|data|amount|gross|totale|importo|customer|desc/i.test(h)
  );

  let dateCol = -1;
  let amountCol = -1;
  let descCol = -1;
  let statusCol = -1;
  const isOmise = header.some((h) => /charge\s*id/i.test(h));

  if (hasHeader) {
    // Prefer Customer Payment Date if present, otherwise Bank Credit Day / Date
    dateCol = header.findIndex((h) => /customer.*date|payment.*date/i.test(h));
    if (dateCol === -1) dateCol = header.findIndex((h) => /date|data|credit\s*day/i.test(h));

    amountCol = header.findIndex((h) => /gross|amount|importo|totale|paid/i.test(h));
    descCol = header.findIndex((h) => /customer|desc|nota|note|detail/i.test(h));
    statusCol = header.findIndex((h) => /status/i.test(h));
  }

  const startRow = hasHeader ? 1 : 0;
  const payments: OnlinePayment[] = [];

  for (let i = startRow; i < rows.length; i++) {
    const cols = rows[i];
    if (cols.join(" ").match(/^total\b/i)) continue;
    if (statusCol >= 0 && cols[statusCol] && !/success/i.test(cols[statusCol])) continue;

    let isoDate: string | null = null;
    if (dateCol >= 0 && cols[dateCol]) {
      isoDate = normalizeDateToISO(cols[dateCol]);
    } else {
      for (const c of cols) {
        const d = normalizeDateToISO(c);
        if (d) {
          isoDate = d;
          break;
        }
      }
    }

    let amount = 0;
    if (amountCol >= 0 && cols[amountCol]) {
      amount = parseMoneyValue(cols[amountCol]);
    } else {
      for (const c of cols) {
        if (/\d+\.\d{2}|\d{3,}/.test(c) && !normalizeDateToISO(c)) {
          const val = parseMoneyValue(c);
          if (val > 0) {
            amount = val;
            break;
          }
        }
      }
    }

    const description =
      (descCol >= 0 && cols[descCol] ? cols[descCol] : "") ||
      cols.find((c, idx) => idx !== dateCol && idx !== amountCol && c.length > 2) ||
      "Ksher Online Payment";

    if (isoDate && amount > 0) {
      payments.push({
        id: `csv-${isOmise ? "omise" : "ksher"}-${i}-${Date.now()}`,
        date: isoDate,
        amount,
        description: description.slice(0, 60),
        source: isOmise ? "Omise" : "Ksher",
      });
    }
  }

  return payments;
}
