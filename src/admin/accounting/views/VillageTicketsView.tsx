import { useEffect, useMemo, useState } from "react";
import type { AccountingSubView } from "../AccountingDashboard";
import {
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Save,
  UtensilsCrossed,
  Plus,
  Trash2,
  AlertTriangle,
  Sparkles,
  FileText,
  HardDriveUpload,
  FolderOpen,
  DownloadCloud,
  RotateCcw,
  X,
} from "lucide-react";
import { calculateSuppliersTarget } from "../lib/accounting/suppliers";
import {
  DailyIncomeInput,
  ManualFixedReceipt,
  MonthlyGenerationResult,
  MonthlyResidualRecord,
  OnlinePayment,
  SupplierEntry,
} from "../lib/accounting/types";
import { KsherCsvUploader } from "../components/KsherCsvUploader";
import { ManualReceiptsCard } from "../components/ManualReceiptsCard";
import { ReceiptCard } from "../components/ReceiptCard";

const MONTHS = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
];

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

function buildMonthDays(year: number, month: number): DailyIncomeInput[] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const list: DailyIncomeInput[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    list.push({ date: iso, realIncome: 0 });
  }
  return list;
}

function formatBaht(n: number): string {
  return (
    "฿" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatPeriod(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function getPreviousPeriod(year: number, month: number): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

function getNextPeriod(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

function formatPeriodLabel(year: number, month: number): string {
  return `${MONTHS[month - 1]} ${year}`;
}

function formatIsoToDmy(iso: string): string {
  const parts = String(iso || "").slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

interface TelegramSupplierInvoice {
  id: string;
  date: string;
  supplier: "Makro Invoice" | "Zaino";
  description: string;
  amount: number;
  method?: string;
  source?: string;
  note?: string;
}

export function VillageTicketsView({ onNavigate }: { onNavigate: (sub: AccountingSubView) => void }) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(11);
  const [startTicketNumber, setStartTicketNumber] = useState(1);

  // Step 1: Suppliers + Ksher PDF
  const [suppliers, setSuppliers] = useState<SupplierEntry[]>([
    { id: "sup-1", name: "Residual suppliers old months", amount: 0, taxable: true },
    { id: "sup-2", name: "Makro Invoice", amount: 0, taxable: true },
    { id: "sup-3", name: "Zaino", amount: 0, taxable: true },
    { id: "sup-4", name: "David Salumi", amount: 0, taxable: true },
    { id: "sup-5", name: "Cigarettes Shop", amount: 0, taxable: false },
  ]);
  const [appliedPercent, setAppliedPercent] = useState(100);
  const [markupPercent, setMarkupPercent] = useState(45);
  const [onlinePayments, setOnlinePayments] = useState<OnlinePayment[]>([]);
  const [manualReceipts, setManualReceipts] = useState<ManualFixedReceipt[]>([]);

  // Step 2: Automatic Monthly Distribution (optional closed days)
  const [closedDates, setClosedDates] = useState<string[]>([]);
  const [customTargetOverride, setCustomTargetOverride] = useState<number | null>(null);

  // Step 3 & 4: Results & Print mode
  const [result, setResult] = useState<MonthlyGenerationResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [filterMode, setFilterMode] = useState<"ALL" | "ONLINE">("ALL");
  const [printMode, setPrintMode] = useState<"TICKETS_4UP" | "SUMMARY">("TICKETS_4UP");
  const [seedOffset, setSeedOffset] = useState(0);

  // Persistent residual memory across months (saved ONLY on explicit conclusion in Step 4)
  const [prevResidualRecord, setPrevResidualRecord] = useState<MonthlyResidualRecord | null>(null);
  const [currentSavedResidual, setCurrentSavedResidual] = useState<MonthlyResidualRecord | null>(
    null
  );
  const [savingResidual, setSavingResidual] = useState(false);
  const [residualSaveMessage, setResidualSaveMessage] = useState<string | null>(null);

  // Telegram/Supabase auto-loaded Makro & Zaino invoices (with reversible X removal)
  const [tgLoading, setTgLoading] = useState(false);
  const [tgBanner, setTgBanner] = useState<string | null>(null);
  const [excludedTgInvoices, setExcludedTgInvoices] = useState<SupplierEntry[]>([]);

  async function loadTelegramSuppliers(
    targetYear: number,
    targetMonth: number,
    opts?: { syncSheet?: boolean; forceReplace?: boolean }
  ) {
    setTgLoading(true);
    if (opts?.forceReplace) setTgBanner(null);
    try {
      const syncFlag = opts?.syncSheet !== false ? "1" : "0";
      const res = await fetch(
        `/api/acc/village-suppliers?year=${targetYear}&month=${targetMonth}&syncSheet=${syncFlag}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        if (opts?.forceReplace) {
          setTgBanner("Errore durante il caricamento delle fatture Makro Invoice / Zaino da Telegram.");
        }
        return;
      }
      const data = (await res.json()) as {
        invoices?: TelegramSupplierInvoice[];
        totalAll?: number;
      };
      const invoices = Array.isArray(data.invoices) ? data.invoices : [];
      const mapped: SupplierEntry[] = invoices.map((inv) => {
        const suffixNote = inv.note ? ` — ${inv.note}` : "";
        const methodTag = inv.method ? ` (${inv.method})` : "";
        return {
          id: `tg-inv-${inv.id}`,
          name: `${inv.supplier} · ${formatIsoToDmy(inv.date)}${methodTag}${suffixNote}`,
          amount: inv.amount,
          taxable: true,
        };
      });

      const force = Boolean(opts?.forceReplace);
      if (mapped.length === 0) {
        if (force) {
          setExcludedTgInvoices([]);
          setSuppliers((prev) => prev.filter((s) => !s.id.startsWith("tg-inv-")));
        }
        setTgBanner(
          `Nessuna fattura "Makro Invoice" o "Zaino" trovata su Telegram per ${formatPeriodLabel(targetYear, targetMonth)} (le voci "Makro" semplici vengono escluse automaticamente).`
        );
        return;
      }

      setSuppliers((prev) => {
        const hasTgRows = prev.some((s) => s.id.startsWith("tg-inv-"));
        const sup2 = prev.find((s) => s.id === "sup-2");
        const sup3 = prev.find((s) => s.id === "sup-3");
        const placeholdersUntouched =
          (!sup2 || sup2.amount === 0) && (!sup3 || sup3.amount === 0);

        if (!force && (hasTgRows || !placeholdersUntouched)) {
          return prev;
        }

        const cleaned = prev.filter((s) => {
          if (s.id.startsWith("tg-inv-")) return false;
          if ((s.id === "sup-2" || s.id === "sup-3") && s.amount === 0) return false;
          return true;
        });

        const sup1Idx = cleaned.findIndex((s) => s.id === "sup-1");
        if (sup1Idx >= 0) {
          return [
            ...cleaned.slice(0, sup1Idx + 1),
            ...mapped,
            ...cleaned.slice(sup1Idx + 1),
          ];
        }
        return [...mapped, ...cleaned];
      });

      if (force) setExcludedTgInvoices([]);
      const total = data.totalAll ?? mapped.reduce((acc, r) => acc + r.amount, 0);
      setTgBanner(
        `Caricate ${mapped.length} fatture Makro Invoice / Zaino da Telegram (Totale ${formatBaht(total)}) — le voci "Makro" semplici sono già escluse; usa X per scartare eventuali altre righe.`
      );
    } catch {
      if (opts?.forceReplace) {
        setTgBanner("Impossibile contattare il server locale per le fatture Telegram.");
      }
    } finally {
      setTgLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const prev = getPreviousPeriod(year, month);
    const prevKey = formatPeriod(prev.year, prev.month);
    const currKey = formatPeriod(year, month);

    setExcludedTgInvoices([]);
    setTgBanner(null);
    setSuppliers((prevSuppliers) => {
      const withoutTg = prevSuppliers.filter((s) => !s.id.startsWith("tg-inv-"));
      const hasSup2 = withoutTg.some((s) => s.id === "sup-2");
      const hasSup3 = withoutTg.some((s) => s.id === "sup-3");
      const sup1Idx = withoutTg.findIndex((s) => s.id === "sup-1");
      const placeholders: SupplierEntry[] = [];
      if (!hasSup2) placeholders.push({ id: "sup-2", name: "Makro Invoice", amount: 0, taxable: true });
      if (!hasSup3) placeholders.push({ id: "sup-3", name: "Zaino", amount: 0, taxable: true });
      if (placeholders.length === 0) return withoutTg;
      if (sup1Idx >= 0) {
        return [
          ...withoutTg.slice(0, sup1Idx + 1),
          ...placeholders,
          ...withoutTg.slice(sup1Idx + 1),
        ];
      }
      return [...placeholders, ...withoutTg];
    });

    async function loadResidualsForPeriod() {
      try {
        const res = await fetch("/api/acc/residuals");
        if (!res.ok) return;
        const data = (await res.json()) as {
          residuals?: Record<string, MonthlyResidualRecord>;
        };
        if (cancelled) return;
        const store = data.residuals ?? {};
        const prevRec = store[prevKey] ?? null;
        const currRec = store[currKey] ?? null;

        setPrevResidualRecord(prevRec);
        setCurrentSavedResidual(currRec);
        setResidualSaveMessage(null);
        setSuppliers((prevSuppliers) =>
          prevSuppliers.map((s) =>
            s.id === "sup-1"
              ? { ...s, amount: prevRec ? prevRec.residualForNextMonth : 0 }
              : s
          )
        );
      } catch {
        // Ignore network errors on initial load
      }
    }

    void loadResidualsForPeriod();
    void loadTelegramSuppliers(year, month, { syncSheet: true, forceReplace: false });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month]);

  const supplierCalc = useMemo(
    () => calculateSuppliersTarget(suppliers, appliedPercent, markupPercent),
    [suppliers, appliedPercent, markupPercent]
  );

  const monthDays = useMemo(() => buildMonthDays(year, month), [year, month]);

  const totalOnlineIncome = useMemo(
    () => onlinePayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0),
    [onlinePayments]
  );

  const totalManualIncome = useMemo(
    () => manualReceipts.reduce((acc, r) => acc + (Number(r.amount) || 0), 0),
    [manualReceipts]
  );

  const effectiveTarget =
    customTargetOverride !== null ? customTargetOverride : supplierCalc.targetTicketsTotal;

  const cashToDistribute = Math.max(0, effectiveTarget - totalOnlineIncome - totalManualIncome);

  function handleMonthYearChange(nextYear: number, nextMonth: number) {
    setYear(nextYear);
    setMonth(nextMonth);
    setClosedDates([]);
  }

  function toggleClosedDate(iso: string) {
    setClosedDates((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso]
    );
  }

  function addSupplier() {
    setSuppliers((prev) => [
      ...prev,
      { id: `sup-${Date.now()}`, name: "Nuovo Fornitore", amount: 0, taxable: true },
    ]);
  }

  function updateSupplier(id: string, patch: Partial<SupplierEntry>) {
    setSuppliers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function removeSupplier(id: string) {
    setSuppliers((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target && target.id.startsWith("tg-inv-")) {
        setExcludedTgInvoices((exPrev) =>
          exPrev.some((e) => e.id === target.id) ? exPrev : [...exPrev, target]
        );
      }
      return prev.filter((s) => s.id !== id);
    });
  }

  function restoreExcludedInvoice(entry: SupplierEntry) {
    setExcludedTgInvoices((prev) => prev.filter((e) => e.id !== entry.id));
    setSuppliers((prev) => {
      if (prev.some((s) => s.id === entry.id)) return prev;
      const sup1Idx = prev.findIndex((s) => s.id === "sup-1");
      if (sup1Idx >= 0) {
        return [...prev.slice(0, sup1Idx + 1), entry, ...prev.slice(sup1Idx + 1)];
      }
      return [entry, ...prev];
    });
  }

  async function runGeneration(nextSeedOffset = seedOffset) {
    setGenerating(true);
    try {
      const targetToUse =
        effectiveTarget > 0 ? effectiveTarget : totalOnlineIncome + totalManualIncome;

      const res = await fetch("/api/acc/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          month,
          startTicketNumber,
          closedDates,
          targetTotalIncome: targetToUse,
          onlinePayments,
          manualReceipts,
          baseSeed: year * 10000 + month * 100 + nextSeedOffset,
        }),
      });
      const data = (await res.json()) as MonthlyGenerationResult;
      setResult({ ...data, supplierSummary: supplierCalc });
      setResidualSaveMessage(null);
      setStep(3);
    } finally {
      setGenerating(false);
    }
  }

  async function concludeMonthAndSaveResidual() {
    const summary = result?.supplierSummary ?? supplierCalc;
    const currKey = formatPeriod(year, month);
    const next = getNextPeriod(year, month);
    setSavingResidual(true);
    setResidualSaveMessage(null);
    try {
      const res = await fetch("/api/acc/residuals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          period: currKey,
          taxableTotal: summary.taxableTotal,
          appliedPercent: summary.appliedPercent,
          appliedSupplierValue: summary.appliedSupplierValue,
          residualForNextMonth: summary.residualForNextMonth,
        }),
      });
      if (!res.ok) {
        setResidualSaveMessage("Errore durante il salvataggio del residuo.");
        return;
      }
      const data = (await res.json()) as { record: MonthlyResidualRecord };
      setCurrentSavedResidual(data.record);
      setResidualSaveMessage(
        `Mese concluso: residuo di ${formatBaht(data.record.residualForNextMonth)} salvato per ${formatPeriodLabel(next.year, next.month)}.`
      );
    } finally {
      setSavingResidual(false);
    }
  }

  const [savingArchive, setSavingArchive] = useState(false);
  const [archiveResult, setArchiveResult] = useState<{
    period: string;
    periodFolder: string;
    savedCount: number;
  } | null>(null);
  const [archiveError, setArchiveError] = useState<string>("");

  async function saveArchiveToDrive() {
    if (!result) return;
    setArchiveError("");
    setArchiveResult(null);
    setSavingArchive(true);
    try {
      const period = formatPeriod(result.year, result.month);
      const monthYearEn = `${MONTH_ABBR_EN[result.month - 1]}-${result.year}`;
      let summaryExcelBase64: string | undefined;
      try {
        const xlRes = await fetch("/api/acc/export-excel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(result),
        });
        if (xlRes.ok) {
          const buf = await xlRes.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = "";
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          summaryExcelBase64 = btoa(binary);
        }
      } catch {
        // Excel optional if export-excel fails
      }

      const res = await fetch("/api/acc/save-archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app: "village",
          period,
          ticketsFileName: `Tickets Flower Power Village ${monthYearEn}.pdf`,
          tickets: result.tickets.map((tk) => ({
            number: tk.number,
            dateIso: tk.date,
            total: tk.grandTotal,
            paidOnlineLabel: tk.paymentNote || undefined,
            lines: tk.lines.map((l) => ({
              qty: l.qty,
              description: l.description,
              total: l.total,
            })),
          })),
          summary: {
            titleLeft: "ONLY PON CO., LTD. — Flower Power Village",
            monthLabel: `${MONTH_ABBR_EN[result.month - 1]} - ${result.year}`,
            totalIncome: result.totalGeneratedIncome,
            totalTickets: result.totalTickets,
            ticketCodesRange: result.ticketRange,
            totalVat7: result.totalVat7,
            totalBeforeVat: result.totalBeforeVat,
            days: result.dailySummary.map((r) => ({
              dateLabel: r.date,
              income: r.income,
              ticketsCount: r.ticketsCount,
              ticketCodes: r.ticketCodes,
              vat7: r.vat7,
              beforeVat: r.beforeVat,
            })),
          },
          summaryExcelBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setArchiveError(data.error || "Errore salvataggio archivio su Google Drive.");
        return;
      }
      setArchiveResult({
        period,
        periodFolder: data.periodFolder,
        savedCount: Array.isArray(data.savedFiles) ? data.savedFiles.length : 1,
      });
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : "Errore salvataggio Drive.");
    } finally {
      setSavingArchive(false);
    }
  }

  async function openArchiveFolder(period: string) {
    await fetch("/api/acc/save-archive", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app: "village", period }),
    });
  }

  async function downloadExcel() {
    if (!result) return;
    const res = await fetch("/api/acc/export-excel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Contabilita_${year}_${String(month).padStart(2, "0")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function triggerPrint(mode: "TICKETS_4UP" | "SUMMARY") {
    const targetYear = result?.year ?? year;
    const targetMonth = result?.month ?? month;
    const abbr = MONTH_ABBR_EN[targetMonth - 1] ?? String(targetMonth).padStart(2, "0");
    const pdfTitle =
      mode === "TICKETS_4UP"
        ? `Tickets Flower Power Village ${abbr}-${targetYear}`
        : `Tickets Flower Power Village ${abbr}-${targetYear} - Summary`;

    const previousTitle = document.title;
    document.title = pdfTitle;
    setPrintMode(mode);

    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);

    setTimeout(() => {
      window.print();
    }, 100);
  }

  const filteredTickets = useMemo(() => {
    if (!result) return [];
    if (filterMode === "ONLINE") return result.tickets.filter((t) => t.isOnlinePayment);
    return result.tickets;
  }, [result, filterMode]);

  // Chunk tickets strictly in groups of 4 per A4 page
  const ticketPages4Up = useMemo(() => {
    if (!result) return [];
    const pages = [];
    for (let i = 0; i < result.tickets.length; i += 4) {
      pages.push(result.tickets.slice(i, i + 4));
    }
    return pages;
  }, [result]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar (hidden on print) */}
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onNavigate("home")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <ArrowLeft className="h-4 w-4" />
              Portale
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Tickets - Flower Power Village
              </h1>
              <p className="text-xs text-slate-500">
                Fornitori, CSV Pagamenti Online (Ksher), Generazione Cronologica &amp; PDF 4-per-A4
              </p>
            </div>
          </div>

          <button type="button" onClick={() => onNavigate("listino")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <UtensilsCrossed className="h-4 w-4 text-amber-600" />
            Gestisci Listino Piatti
          </button>
        </div>

        {/* Stepper */}
        <div className="mx-auto max-w-6xl px-6 pb-3 flex flex-wrap gap-2">
          {[
            { id: 1, label: "1. Fornitori & CSV Ksher" },
            { id: 2, label: "2. Distribuzione Automatica" },
            { id: 3, label: "3. Anteprima Scontrini" },
            { id: 4, label: "4. Stampa 4/A4 & Riepilogo" },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id as 1 | 2 | 3 | 4)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                step === s.id
                  ? "bg-amber-500 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content (hidden on print) */}
      <main className="no-print mx-auto max-w-6xl px-6 py-8 space-y-6">
        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Periodo */}
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Mese
                </label>
                <select
                  value={month}
                  onChange={(e) => handleMonthYearChange(year, parseInt(e.target.value, 10))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                >
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {idx + 1} — {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Anno
                </label>
                <input
                  type="number"
                  value={year}
                  onChange={(e) =>
                    handleMonthYearChange(parseInt(e.target.value, 10) || 2026, month)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Numero Primo Scontrino
                </label>
                <input
                  type="number"
                  min={1}
                  value={startTicketNumber}
                  onChange={(e) => setStartTicketNumber(parseInt(e.target.value, 10) || 1)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Inizierà da {month}/{startTicketNumber}
                </p>
              </div>
            </div>

            {/* Suppliers */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Costo Fornitori del Mese (Suppliers)
                  </h2>
                  <p className="text-sm text-slate-600">
                    Inserisci i costi dei fornitori per calcolare l&apos;obiettivo di incasso mensile con ricarico.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    id="village-sync-telegram-suppliers-btn"
                    type="button"
                    disabled={tgLoading}
                    onClick={() =>
                      void loadTelegramSuppliers(year, month, {
                        syncSheet: true,
                        forceReplace: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    <DownloadCloud className="h-3.5 w-3.5" />
                    {tgLoading ? "Caricamento..." : "Carica Makro Invoice & Zaino da Telegram"}
                  </button>
                  <button
                    type="button"
                    onClick={addSupplier}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Aggiungi fornitore
                  </button>
                </div>
              </div>

              {tgBanner && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-900">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span>{tgBanner}</span>
                  </div>
                </div>
              )}

              {prevResidualRecord && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      Residuo riportato in automatico da{" "}
                      <strong>
                        {(() => {
                          const prev = getPreviousPeriod(year, month);
                          return formatPeriodLabel(prev.year, prev.month);
                        })()}
                      </strong>
                      : <strong>{formatBaht(prevResidualRecord.residualForNextMonth)}</strong>{" "}
                      (inserito in &ldquo;Residual suppliers old months&rdquo;).
                    </span>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                      <th className="py-2 pr-2">TAX</th>
                      <th className="py-2 pr-2">Fornitore</th>
                      <th className="py-2 pr-2">Importo (฿)</th>
                      <th className="py-2 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {suppliers.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-2">
                          <input
                            type="checkbox"
                            checked={s.taxable}
                            onChange={(e) => updateSupplier(s.id, { taxable: e.target.checked })}
                            className="h-4 w-4 accent-amber-500"
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={s.name}
                              onChange={(e) => updateSupplier(s.id, { name: e.target.value })}
                              className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                            />
                            {s.id.startsWith("tg-inv-") && (
                              <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                Telegram
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="number"
                            step="0.01"
                            value={s.amount}
                            onChange={(e) =>
                              updateSupplier(s.id, { amount: parseFloat(e.target.value) || 0 })
                            }
                            className="w-36 rounded-md border border-slate-300 px-2 py-1 text-sm font-medium"
                          />
                        </td>
                        <td className="py-2 text-right">
                          {s.id.startsWith("tg-inv-") ? (
                            <button
                              type="button"
                              onClick={() => removeSupplier(s.id)}
                              aria-label="Rimuovi fattura dal ricarico"
                              title="Escludi questa fattura (es. cibo staff — non applica ricarico)"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => removeSupplier(s.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {excludedTgInvoices.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 space-y-1.5">
                  <div className="font-semibold">
                    Fatture Telegram escluse (es. cibo staff — nessun ricarico):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {excludedTgInvoices.map((ex) => (
                      <span
                        key={ex.id}
                        className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
                      >
                        <span className="truncate max-w-[260px]">{ex.name}</span>
                        <span className="font-bold text-slate-900">{formatBaht(ex.amount)}</span>
                        <button
                          type="button"
                          onClick={() => restoreExcludedInvoice(ex)}
                          className="inline-flex items-center gap-0.5 font-bold text-emerald-700 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Ripristina
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-4 border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-500">
                    TOT % Usata Questo Mese
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={appliedPercent}
                    onChange={(e) => setAppliedPercent(parseFloat(e.target.value) || 0)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500">
                    Ricarico Ristorante (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={markupPercent}
                    onChange={(e) => setMarkupPercent(parseFloat(e.target.value) || 0)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    Target Scontrini Suggerito
                  </div>
                  <div className="mt-1.5 text-lg font-extrabold text-amber-600">
                    {formatBaht(supplierCalc.targetTicketsTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    Residuo Mese Successivo (se &lt; 100%)
                  </div>
                  <div className="mt-1.5 text-base font-bold text-slate-700">
                    {formatBaht(supplierCalc.residualForNextMonth)}
                  </div>
                </div>
              </div>
            </div>

            {/* Drive / CSV Uploader for Online Payments */}
            <KsherCsvUploader
              year={year}
              month={month}
              payments={onlinePayments}
              onChange={setOnlinePayments}
            />

            {/* Manual Fixed Receipts (Date + Amount) */}
            <ManualReceiptsCard
              year={year}
              month={month}
              receipts={manualReceipts}
              onChange={setManualReceipts}
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-600"
              >
                Avanti: Distribuzione Automatica →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500">
                  Target Mensile Finale (฿)
                </label>
                <input
                  type="number"
                  value={effectiveTarget}
                  onChange={(e) => setCustomTargetOverride(parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-amber-400 bg-amber-50/40 px-3 py-1.5 text-lg font-bold text-amber-700"
                />
                {customTargetOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomTargetOverride(null)}
                    className="mt-1 text-xs text-slate-500 underline"
                  >
                    Ripristina da Fornitori ({formatBaht(supplierCalc.targetTicketsTotal)})
                  </button>
                )}
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Pagamenti Online (CSV Ksher)
                </div>
                <div className="mt-1.5 text-xl font-bold text-amber-600">
                  {formatBaht(totalOnlineIncome)}
                </div>
                <p className="text-xs text-slate-500">
                  Inseriti cronologicamente nelle date esatte
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Contanti da Distribuire
                </div>
                <div className="mt-1.5 text-xl font-bold text-slate-900">
                  {formatBaht(cashToDistribute)}
                </div>
                <p className="text-xs text-slate-500">
                  Picco automatico su Ven/Sab &amp; festività TH
                </p>
              </div>
            </div>

            {/* Calendar preview with optional Closed toggle */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Calendario del Mese — {MONTHS[month - 1]} {year}
                </h3>
                <p className="text-xs text-slate-500">
                  L&apos;app distribuisce automaticamente gli incassi dando più peso a <strong>Venerdì, Sabato, Natale, Capodanno, Songkran e festività thailandesi</strong>. Spunta &quot;Chiuso&quot; solo se il ristorante era chiuso in qualche giorno.
                </p>
              </div>
              <div className="max-h-[420px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Giorno / Stagionalità</th>
                      <th className="py-2 pr-3">Chiuso</th>
                      <th className="py-2">Pagamenti CSV in Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthDays.map((row) => {
                      const onlineForDay = onlinePayments.filter((p) => p.date === row.date);
                      const isClosed = closedDates.includes(row.date);
                      const dt = new Date(`${row.date}T12:00:00`);
                      const dayName = dt.toLocaleDateString("it-IT", { weekday: "short" });
                      const dow = dt.getDay();
                      const [, mmStr, ddStr] = row.date.split("-");
                      const mm = parseInt(mmStr, 10);
                      const dd = parseInt(ddStr, 10);
                      const isHoliday =
                        (mm === 12 && dd >= 24) ||
                        (mm === 1 && dd <= 3) ||
                        (mm === 4 && dd >= 12 && dd <= 16) ||
                        (mm === 12 && (dd === 5 || dd === 10)) ||
                        (mm === 7 && dd === 28) ||
                        (mm === 8 && dd === 12) ||
                        (mm === 10 && (dd === 13 || dd === 23));
                      const isPeak = dow === 5 || dow === 6 || isHoliday;

                      return (
                        <tr key={row.date} className={isClosed ? "bg-slate-100 opacity-60" : ""}>
                          <td className="py-1.5 pr-3 font-medium text-slate-700">{row.date}</td>
                          <td className="py-1.5 pr-3">
                            <span className="capitalize text-slate-700 mr-2">{dayName}</span>
                            {isHoliday ? (
                              <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                Festività / Alta Stagione
                              </span>
                            ) : isPeak ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Picco Ven/Sab
                              </span>
                            ) : null}
                          </td>
                          <td className="py-1.5 pr-3">
                            <input
                              type="checkbox"
                              checked={isClosed}
                              onChange={() => toggleClosedDate(row.date)}
                              className="h-4 w-4 accent-slate-600"
                            />
                          </td>
                          <td className="py-1.5 text-xs text-slate-600">
                            {onlineForDay.length > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                                {onlineForDay.length} Ksher (
                                {formatBaht(
                                  onlineForDay.reduce((a, b) => a + (Number(b.amount) || 0), 0)
                                )}
                                )
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← Indietro
              </button>
              <button
                type="button"
                onClick={() => runGeneration()}
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {generating ? "Generazione in corso..." : "Genera Scontrini del Mese"}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="space-y-6">
            {!result ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
                Nessuno scontrino generato ancora. Torna allo Step 2 e premi &quot;Genera Scontrini del Mese&quot;.
              </div>
            ) : (
              <>
                {result.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-1">
                    {result.warnings.map((w, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-5">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Totale Generato</div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {formatBaht(result.totalGeneratedIncome)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Online (Ksher)</div>
                    <div className="mt-1 text-lg font-bold text-amber-600">
                      {formatBaht(result.totalOnlineIncome)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Contanti / Ordinari</div>
                    <div className="mt-1 text-lg font-bold text-slate-800">
                      {formatBaht(result.totalCashIncome)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">VAT 7% Totale</div>
                    <div className="mt-1 text-lg font-bold text-slate-800">
                      {formatBaht(result.totalVat7)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Scontrini</div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {result.totalTickets} ({result.ticketRange})
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFilterMode("ALL")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        filterMode === "ALL"
                          ? "bg-slate-900 text-white"
                          : "bg-white border border-slate-300 text-slate-700"
                      }`}
                    >
                      Tutti ({result.tickets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterMode("ONLINE")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        filterMode === "ONLINE"
                          ? "bg-amber-500 text-white"
                          : "bg-white border border-slate-300 text-slate-700"
                      }`}
                    >
                      Solo Paid Online: Ksher (
                      {result.tickets.filter((t) => t.isOnlinePayment).length})
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = seedOffset + 1;
                        setSeedOffset(next);
                        runGeneration(next);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Rigenera assortimento
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                    >
                      Vai a Stampa 4/A4 &amp; Riepilogo →
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {filteredTickets.map((tk) => (
                    <div key={tk.number} className="space-y-1">
                      {tk.isOnlinePayment && (
                        <div className="text-xs font-semibold text-amber-700 px-1">
                          ★ Ksher: {tk.customerLabel || "Pagamento Online"}
                        </div>
                      )}
                      <ReceiptCard ticket={tk} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 4 */}
        {step === 4 && (
          <div className="space-y-6">
            {!result ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
                Genera prima gli scontrini nello Step 2/3.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Esportazione e Stampa Ufficiale
                    </h2>
                    <p className="text-sm text-slate-600">
                      Il PDF degli scontrini viene sempre impaginato con <strong>4 scontrini per pagina A4</strong> ({ticketPages4Up.length} pagine totali).
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      id="btn-village-save-archive"
                      type="button"
                      disabled={savingArchive}
                      onClick={saveArchiveToDrive}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <HardDriveUpload className="h-4 w-4" />
                      {savingArchive ? "Salvataggio su Drive..." : "Salva PDF & Riepilogo su Drive"}
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrint("TICKETS_4UP")}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-white hover:bg-amber-600"
                    >
                      <Printer className="h-4 w-4" />
                      Stampa / Salva PDF (4 per A4)
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrint("SUMMARY")}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
                    >
                      <FileText className="h-4 w-4" />
                      Stampa / Salva PDF Riepilogo
                    </button>
                    <button
                      type="button"
                      onClick={downloadExcel}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                      Scarica Excel (.xlsx)
                    </button>
                  </div>
                </div>

                {archiveError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                    <span>{archiveError}</span>
                  </div>
                )}

                {archiveResult && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        Salvati <strong>{archiveResult.savedCount} file</strong> nella cartella su Google Drive:{" "}
                        <code className="rounded bg-white px-1.5 py-0.5">{archiveResult.periodFolder}</code>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openArchiveFolder(archiveResult.period)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-white px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Apri Cartella Drive
                    </button>
                    <button type="button" onClick={() => onNavigate("pon")} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700">
                      Completa Monthly Accounting Pon →
                    </button>
                  </div>
                )}

                {/* Conclusione Mese & Salvataggio Esplicito Residuo */}
                {(() => {
                  const summary = result.supplierSummary ?? supplierCalc;
                  const next = getNextPeriod(result.year, result.month);
                  const nextLabel = formatPeriodLabel(next.year, next.month);
                  const hasSavedDiff =
                    currentSavedResidual !== null &&
                    Math.abs(
                      currentSavedResidual.residualForNextMonth - summary.residualForNextMonth
                    ) > 0.01;

                  return (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            Conclusione Mese &amp; Residuo per {nextLabel}
                          </h3>
                          <p className="text-sm text-slate-600">
                            Il residuo non viene salvato durante le prove: conferma qui sotto solo quando gli scontrini sono definitivi.
                          </p>
                        </div>
                        <button
                          id="btn-concludi-salva-residuo"
                          type="button"
                          disabled={savingResidual}
                          onClick={concludeMonthAndSaveResidual}
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Save className="h-4 w-4" />
                          {savingResidual
                            ? "Salvataggio..."
                            : currentSavedResidual
                              ? `Aggiorna Residuo per ${nextLabel}`
                              : `Concludi Mese e Salva Residuo`}
                        </button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <div className="text-xs font-semibold text-slate-500">
                            Fornitori Imponibili
                          </div>
                          <div className="mt-1 text-base font-bold text-slate-900">
                            {formatBaht(summary.taxableTotal)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <div className="text-xs font-semibold text-slate-500">
                            % Usata Questo Mese
                          </div>
                          <div className="mt-1 text-base font-bold text-slate-900">
                            {summary.appliedPercent}% ({formatBaht(summary.appliedSupplierValue)})
                          </div>
                        </div>
                        <div className="rounded-lg border border-amber-300 bg-white p-3">
                          <div className="text-xs font-semibold text-amber-700">
                            Residuo per {nextLabel}
                          </div>
                          <div className="mt-1 text-lg font-extrabold text-amber-700">
                            {formatBaht(summary.residualForNextMonth)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <div className="text-xs font-semibold text-slate-500">
                            Stato Memoria
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-700">
                            {currentSavedResidual ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Salvato: {formatBaht(currentSavedResidual.residualForNextMonth)}
                              </span>
                            ) : (
                              <span className="text-slate-500">Bozza (non ancora salvato)</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {hasSavedDiff && (
                        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-100/70 px-3 py-2 text-xs font-medium text-amber-900">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                          <span>
                            Attenzione: in memoria per {nextLabel} risulta salvato{" "}
                            <strong>{formatBaht(currentSavedResidual.residualForNextMonth)}</strong>,
                            diverso dalla bozza corrente ({formatBaht(summary.residualForNextMonth)}).
                            Premi &ldquo;Aggiorna Residuo&rdquo; se vuoi sostituirlo.
                          </span>
                        </div>
                      )}

                      {residualSaveMessage && (
                        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{residualSaveMessage}</span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Riepilogo Mensile Table preview */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm overflow-x-auto">
                  <h3 className="text-base font-bold text-slate-900 mb-3">
                    Riepilogo Mensile — {MONTHS[result.month - 1]} {result.year}
                  </h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-3">Data</th>
                        <th className="py-2 pr-3">Income</th>
                        <th className="py-2 pr-3">Tickets</th>
                        <th className="py-2 pr-3">Ticket Codes</th>
                        <th className="py-2 pr-3">Vat 7%</th>
                        <th className="py-2">Before Vat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.dailySummary.map((row) => (
                        <tr key={row.date}>
                          <td className="py-1.5 pr-3">{row.date}</td>
                          <td className="py-1.5 pr-3 font-medium">{formatBaht(row.income)}</td>
                          <td className="py-1.5 pr-3">{row.ticketsCount}</td>
                          <td className="py-1.5 pr-3">{row.ticketCodes}</td>
                          <td className="py-1.5 pr-3">{formatBaht(row.vat7)}</td>
                          <td className="py-1.5">{formatBaht(row.beforeVat)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-300 font-bold">
                      <tr>
                        <td className="py-2 pr-3">TOTALE</td>
                        <td className="py-2 pr-3">{formatBaht(result.totalGeneratedIncome)}</td>
                        <td className="py-2 pr-3">{result.totalTickets}</td>
                        <td className="py-2 pr-3">{result.ticketRange}</td>
                        <td className="py-2 pr-3">{formatBaht(result.totalVat7)}</td>
                        <td className="py-2">{formatBaht(result.totalBeforeVat)}</td>
                      </tr>
                    </tfoot>
                  </table>
                  {(() => {
                    const summary = result.supplierSummary ?? supplierCalc;
                    const next = getNextPeriod(result.year, result.month);
                    return (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
                        <span className="font-semibold text-slate-700">
                          Residuo Fornitori per Elaborazione {formatPeriodLabel(next.year, next.month)} ({summary.appliedPercent}% usato su {formatBaht(summary.taxableTotal)})
                        </span>
                        <span className="font-bold text-amber-700">
                          {formatBaht(summary.residualForNextMonth)}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* PRINT-ONLY AREA (Always 4 tickets per A4 page OR Monthly Summary) */}
      {result && (
        <div className="hidden print-only">
          {printMode === "TICKETS_4UP" &&
            ticketPages4Up.map((group, pIdx) => (
              <div
                key={pIdx}
                className={`grid grid-cols-2 justify-items-center gap-x-[12mm] gap-y-[8mm] pt-[4mm] ${
                  pIdx < ticketPages4Up.length - 1 ? "page-break" : ""
                }`}
              >
                {group.map((tk) => (
                  <ReceiptCard key={tk.number} ticket={tk} />
                ))}
              </div>
            ))}

          {printMode === "SUMMARY" && (
            <div className="p-4 text-xs text-black">
              <div className="mb-4 border-b border-black pb-2 flex justify-between items-end">
                <div>
                  <div className="text-base font-bold">ONLY PON CO., LTD.</div>
                  <div>Riepilogo Mensile — {MONTHS[result.month - 1]} {result.year}</div>
                </div>
                <div className="text-right">
                  <div>Ticket Range: {result.ticketRange}</div>
                  <div className="font-bold">Totale: {formatBaht(result.totalGeneratedIncome)}</div>
                </div>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-black text-left">
                    <th className="py-1">Date</th>
                    <th className="py-1 text-right">Income</th>
                    <th className="py-1 text-center">Tickets</th>
                    <th className="py-1">Ticket Codes</th>
                    <th className="py-1 text-right">Vat 7%</th>
                    <th className="py-1 text-right">Before Vat</th>
                  </tr>
                </thead>
                <tbody>
                  {result.dailySummary.map((r) => (
                    <tr key={r.date} className="border-b border-slate-200">
                      <td className="py-1">{r.date}</td>
                      <td className="py-1 text-right">{formatBaht(r.income)}</td>
                      <td className="py-1 text-center">{r.ticketsCount}</td>
                      <td className="py-1">{r.ticketCodes}</td>
                      <td className="py-1 text-right">{formatBaht(r.vat7)}</td>
                      <td className="py-1 text-right">{formatBaht(r.beforeVat)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-black font-bold">
                    <td className="py-1.5">TOTALE MESE</td>
                    <td className="py-1.5 text-right">{formatBaht(result.totalGeneratedIncome)}</td>
                    <td className="py-1.5 text-center">{result.totalTickets}</td>
                    <td className="py-1.5">{result.ticketRange}</td>
                    <td className="py-1.5 text-right">{formatBaht(result.totalVat7)}</td>
                    <td className="py-1.5 text-right">{formatBaht(result.totalBeforeVat)}</td>
                  </tr>
                </tfoot>
              </table>
              {(() => {
                const summary = result.supplierSummary ?? supplierCalc;
                const next = getNextPeriod(result.year, result.month);
                return (
                  <div className="mt-3 border-t border-black pt-2 flex justify-between text-xs font-bold">
                    <span>
                      Residuo Fornitori per {formatPeriodLabel(next.year, next.month)} ({summary.appliedPercent}% usato su {formatBaht(summary.taxableTotal)}):
                    </span>
                    <span>{formatBaht(summary.residualForNextMonth)}</span>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
