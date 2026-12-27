import { useEffect, useMemo, useState } from "react";
import type { AccountingSubView } from "../AccountingDashboard";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Printer,
  Upload,
  AlertTriangle,
  Sparkles,
  FileText,
  SlidersHorizontal,
  ShieldCheck,
  Pizza,
  FolderOpen,
  DownloadCloud,
  Wand2,
  HardDriveUpload,
  Plus,
  Trash2,
  BookOpen,
  ExternalLink,
  Zap,
} from "lucide-react";
import {
  parseDati1ItemCsv,
  parseDati2Csv,
  parseKpsrCheckCsv,
} from "../lib/pizza/csvParsers";
import {
  applyReduction,
  applySpecialToReceipt,
  buildInitialReceipts,
  finalizeAndSummarize,
  groupReceiptLines,
  reconcileKpsr,
} from "../lib/pizza/pipeline";
import {
  KpsrCheckReport,
  Over22TicketIssue,
  PizzaItemLine,
  PizzaMonthlySummary,
  PizzaReceipt,
  PizzaReceiptHeader,
} from "../lib/pizza/types";
import { PizzaReceiptCard } from "../components/PizzaReceiptCard";
import { PizzaSummaryPrint } from "../components/PizzaSummaryPrint";
import {
  generateMissingPizzaTicketsBatch,
  MissingTicketRequestItem,
  parseStartTicketCode,
} from "../lib/pizza/missingGenerator";

function formatBaht(n: number): string {
  const hasDecimals = Math.abs(n - Math.round(n)) > 0.001;
  return (
    "฿" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0,
    })
  );
}

function formatPctDelta(remaining: number, original: number): string {
  if (original <= 0) return "0.00%";
  const pct = ((remaining - original) / original) * 100;
  return `${pct.toFixed(2)}%`;
}

const MONTHS_IT = [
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

function getDefaultPeriod(): { year: number; month: number } {
  const now = new Date();
  return now.getMonth() === 0
    ? { year: now.getFullYear() - 1, month: 12 }
    : { year: now.getFullYear(), month: now.getMonth() };
}

export function PizzaTicketsView({ onNavigate }: { onNavigate: (sub: AccountingSubView) => void }) {
  const defaultPeriod = useMemo(() => getDefaultPeriod(), []);
  const [appMode, setAppMode] = useState<"monthly" | "missing">("monthly");
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Missing tickets generator state
  const [missingYear, setMissingYear] = useState<number>(defaultPeriod.year);
  const [missingMonth, setMissingMonth] = useState<number>(defaultPeriod.month);
  const [missingRows, setMissingRows] = useState<MissingTicketRequestItem[]>([
    {
      id: "row-1",
      dateIso: `${defaultPeriod.year}-${String(defaultPeriod.month).padStart(2, "0")}-15`,
      amount: 1500,
    },
  ]);
  const [missingStartCode, setMissingStartCode] = useState<string>(
    `${defaultPeriod.month}/1`
  );
  const [missingArchiveHint, setMissingArchiveHint] = useState<string>("");
  const [generatedMissing, setGeneratedMissing] = useState<PizzaReceipt[]>([]);

  // Period & Google Drive state
  const [driveYear, setDriveYear] = useState<number>(defaultPeriod.year);
  const [driveMonth, setDriveMonth] = useState<number>(defaultPeriod.month);
  const [driveStatus, setDriveStatus] = useState<{
    period: string;
    driveMounted: boolean;
    exists: boolean;
    allPresent: boolean;
    csvFiles: string[];
    files: { key: string; label: string; found: boolean; fileName: string | null }[];
  } | null>(null);
  const [driveLoading, setDriveLoading] = useState<boolean>(false);

  // Step 1: Uploaded files
  const [dati1Name, setDati1Name] = useState<string>("");
  const [dati2Name, setDati2Name] = useState<string>("");
  const [kpsrName, setKpsrName] = useState<string>("");
  const [dati1Raw, setDati1Raw] = useState<string>("");
  const [dati2Raw, setDati2Raw] = useState<string>("");
  const [apiDati1Items, setApiDati1Items] = useState<PizzaItemLine[] | null>(null);
  const [apiDati2Headers, setApiDati2Headers] = useState<PizzaReceiptHeader[] | null>(null);
  const [loyverseApiLoading, setLoyverseApiLoading] = useState<boolean>(false);
  const [kpsrGmailLoading, setKpsrGmailLoading] = useState<boolean>(false);
  const [fastPreparing, setFastPreparing] = useState<boolean>(false);
  const [fastPrepBanner, setFastPrepBanner] = useState<string>("");
  const [loyverseApiBanner, setLoyverseApiBanner] = useState<string>("");
  const [kpsrRaw, setKpsrRaw] = useState<string>("");
  const [parseError, setParseError] = useState<string>("");

  // Step 2: Reconciled receipts & KPSR report
  const [reconciledReceipts, setReconciledReceipts] = useState<PizzaReceipt[]>([]);
  const [kpsrReport, setKpsrReport] = useState<KpsrCheckReport | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "kpsr" | "modified">("all");

  // Step 3: Reduction percentages & Speciali
  const [cashDelPct, setCashDelPct] = useState<number>(0);
  const [cardDelPct, setCardDelPct] = useState<number>(0);
  const [groupedDraft, setGroupedDraft] = useState<PizzaReceipt[]>([]);
  const [over22Issues, setOver22Issues] = useState<Over22TicketIssue[]>([]);
  const [customSpecialName, setCustomSpecialName] = useState<Record<string, string>>({});

  // Step 4: Final tickets, summary & print mode
  const [finalTickets, setFinalTickets] = useState<PizzaReceipt[]>([]);
  const [monthlySummary, setMonthlySummary] = useState<PizzaMonthlySummary | null>(null);
  const [printMode, setPrintMode] = useState<"tickets" | "summary">("tickets");
  const [ticketLayout, setTicketLayout] = useState<"4perPage" | "1perPage">("4perPage");
  const [selectedDayIso, setSelectedDayIso] = useState<string>("ALL");
  const [archiveSaving, setArchiveSaving] = useState<boolean>(false);
  const [archiveResult, setArchiveResult] = useState<{
    period: string;
    periodFolder: string;
    savedCount: number;
    source: "monthly" | "missing";
  } | null>(null);
  const [showInstructions, setShowInstructions] = useState<boolean>(false);

  const handleLoadFromDrive = async (y = driveYear, m = driveMonth) => {
    setParseError("");
    setDriveLoading(true);
    try {
      const res = await fetch(`/api/acc/drive-pizza?year=${y}&month=${m}&action=load`);
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Impossibile caricare i file da Google Drive.");
        return;
      }
      setDati1Name(`Drive (${data.period}) / ${data.dati1Name}`);
      setDati2Name(`Drive (${data.period}) / ${data.dati2Name}`);
      setKpsrName(`Drive (${data.period}) / ${data.kpsrName}`);
      setDati1Raw(data.dati1Raw);
      setDati2Raw(data.dati2Raw);
      setApiDati1Items(null);
      setApiDati2Headers(null);
      setLoyverseApiBanner("");
      setKpsrRaw(data.kpsrRaw);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore connessione Google Drive.");
    } finally {
      setDriveLoading(false);
    }
  };

  const refreshDriveStatus = async (y: number, m: number) => {
    try {
      const res = await fetch(`/api/acc/drive-pizza?year=${y}&month=${m}&action=status`);
      if (res.ok) {
        const data = await res.json();
        setDriveStatus(data);
        if (data.allPresent) {
          await handleLoadFromDrive(y, m);
        }
      }
    } catch {
      // Ignore silent status check errors
    }
  };

  useEffect(() => {
    refreshDriveStatus(driveYear, driveMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveYear, driveMonth]);

  useEffect(() => {
    // Keep missingRows dates aligned when switching missingYear / missingMonth if they were in another month
    const expectedPrefix = `${missingYear}-${String(missingMonth).padStart(2, "0")}`;
    setMissingRows((prev) =>
      prev.map((row) =>
        row.dateIso.startsWith(expectedPrefix)
          ? row
          : { ...row, dateIso: `${expectedPrefix}-${row.dateIso.slice(8, 10) || "15"}` }
      )
    );

    // Check in-memory monthlySummary first, otherwise query Drive archive
    if (
      monthlySummary &&
      monthlySummary.year === missingYear &&
      monthlySummary.monthNumber === missingMonth &&
      monthlySummary.totalTickets > 0
    ) {
      const lastCode = `${missingMonth}/${monthlySummary.totalTickets}`;
      const nextCode = `${missingMonth}/${monthlySummary.totalTickets + 1}`;
      setMissingStartCode(nextCode);
      setMissingArchiveHint(`In memoria (${expectedPrefix}): ultimo scontrino ${lastCode} → proposto ${nextCode}`);
      return;
    }

    let cancelled = false;
    fetch(`/api/acc/drive-pizza?year=${missingYear}&month=${missingMonth}&action=last-ticket`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.found && data.nextTicketCode) {
          setMissingStartCode(data.nextTicketCode);
          setMissingArchiveHint(
            `Archivio Drive (${data.period}): ultimo scontrino ${data.lastTicketCode} → proposto ${data.nextTicketCode}`
          );
        } else {
          const fallback = `${missingMonth}/1`;
          setMissingStartCode(fallback);
          setMissingArchiveHint(
            `Nessun archivio salvato per ${expectedPrefix} → proposto ${fallback}`
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMissingStartCode(`${missingMonth}/1`);
          setMissingArchiveHint("");
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingYear, missingMonth, appMode, monthlySummary]);

  const handleOpenDriveFolder = async () => {
    setParseError("");
    try {
      const res = await fetch("/api/acc/drive-pizza", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "open-folder", year: driveYear, month: driveMonth }),
      });
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Errore apertura cartella Google Drive.");
        return;
      }
      refreshDriveStatus(driveYear, driveMonth);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore apertura cartella Drive.");
    }
  };

  const handleLoadFromLoyverseApi = async () => {
    setParseError("");
    setLoyverseApiBanner("");
    setLoyverseApiLoading(true);
    try {
      const res = await fetch(
        `/api/acc/loyverse?year=${driveYear}&month=${driveMonth}&action=tickets`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Errore durante la lettura live da Loyverse API.");
        return;
      }
      const items: PizzaItemLine[] = data.dati1Items || [];
      const headers: PizzaReceiptHeader[] = data.dati2Headers || [];
      setApiDati1Items(items);
      setApiDati2Headers(headers);
      setDati1Raw("");
      setDati2Raw("");
      setDati1Name(`Loyverse API (${data.period}) — ${data.lineCount} righe`);
      setDati2Name(`Loyverse API (${data.period}) — ${data.receiptCount} scontrini`);
      if (data.kpsrRaw && data.kpsrName) {
        setKpsrName(`Drive (${data.period}) / ${data.kpsrName}`);
        setKpsrRaw(data.kpsrRaw);
        setLoyverseApiBanner(
          `Scaricati live ${data.receiptCount} scontrini (${data.lineCount} righe) da Loyverse API + ${data.kpsrName} da Drive.`
        );
      } else {
        setLoyverseApiBanner(
          `Scaricati live ${data.receiptCount} scontrini (${data.lineCount} righe) da Loyverse API. Carica KPSR_Check.csv per avviare il controllo.`
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore connessione Loyverse API.");
    } finally {
      setLoyverseApiLoading(false);
    }
  };

  const handleLoadKpsrFromGmail = async () => {
    setParseError("");
    setKpsrGmailLoading(true);
    try {
      const res = await fetch("/api/acc/gmail-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import-kshop", year: driveYear, month: driveMonth }),
      });
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Errore lettura K-Shop da Gmail.");
        return;
      }
      if (!data.result?.found || !data.result?.csvText) {
        setParseError("Nessun CSV KPSR trovato in Gmail per questo mese.");
        return;
      }
      setKpsrName(`Gmail (${data.result.csvFileName || "KPSR.csv"})`);
      setKpsrRaw(data.result.csvText);
      setLoyverseApiBanner(
        `KPSR caricato da Gmail (${data.result.csvFileName})${data.result.pdfSavedPath ? " + PDF sbloccato (7820) salvato in Monthly Pon" : ""}.`
      );
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore Gmail Bridge.");
    } finally {
      setKpsrGmailLoading(false);
    }
  };

  const handleOneClickPrepareMonth = async () => {
    setParseError("");
    setFastPrepBanner("");
    setLoyverseApiBanner("");
    setFastPreparing(true);
    try {
      // Step A: Fetch live Loyverse receipts + items (+ KPSR from Drive if already saved)
      const res = await fetch(
        `/api/acc/loyverse?year=${driveYear}&month=${driveMonth}&action=tickets`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore durante la lettura live da Loyverse API.");
      }

      const items: PizzaItemLine[] = data.dati1Items || [];
      const headers: PizzaReceiptHeader[] = data.dati2Headers || [];
      if (items.length === 0 || headers.length === 0) {
        throw new Error("Loyverse API non ha restituito scontrini per il mese selezionato.");
      }

      setApiDati1Items(items);
      setApiDati2Headers(headers);
      setDati1Raw("");
      setDati2Raw("");
      setDati1Name(`Loyverse API (${data.period}) — ${data.lineCount} righe`);
      setDati2Name(`Loyverse API (${data.period}) — ${data.receiptCount} scontrini`);

      // Step B: Resolve KPSR (Drive -> current state -> Gmail Bridge)
      let resolvedKpsrRaw = "";
      if (data.kpsrRaw && data.kpsrName) {
        resolvedKpsrRaw = data.kpsrRaw;
        setKpsrName(`Drive (${data.period}) / ${data.kpsrName}`);
        setKpsrRaw(data.kpsrRaw);
      } else if (kpsrRaw) {
        resolvedKpsrRaw = kpsrRaw;
      } else {
        try {
          const gRes = await fetch("/api/acc/gmail-bridge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "import-kshop", year: driveYear, month: driveMonth }),
          });
          if (gRes.ok) {
            const gData = await gRes.json();
            if (gData.result?.found && gData.result?.csvText) {
              resolvedKpsrRaw = gData.result.csvText;
              setKpsrName(`Gmail (${gData.result.csvFileName || "KPSR.csv"})`);
              setKpsrRaw(gData.result.csvText);
            }
          }
        } catch {
          // Non-blocking fallback: stay on Step 1 and inform user
        }
      }

      if (!resolvedKpsrRaw) {
        setLoyverseApiBanner(
          `Loyverse API pronto (${data.receiptCount} scontrini, ${data.lineCount} righe)! Manca solo KPSR_Check.csv: fai 1 tap su K-Shop per riceverlo in Gmail oppure caricalo qui sotto.`
        );
        return;
      }

      // Step C: Reconcile KPSR and jump straight to Step 3 (cut % & preview)
      const kpsr = parseKpsrCheckCsv(resolvedKpsrRaw);
      const initial = buildInitialReceipts(items, headers);
      const { receipts, report } = reconcileKpsr(initial, kpsr);
      setReconciledReceipts(receipts);
      setKpsrReport(report);
      setFastPrepBanner(
        `Mese ${data.period} pronto! Loyverse (${data.receiptCount} scontrini) + KPSR riconciliati (${report.totTkPizzFinali} scontrini, ${report.totKpsrInseritiVerde} inseriti da KPSR, ${report.totKpsrErrECorr} corretti).`
      );
      setStep(3);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore durante la preparazione rapida del mese.");
    } finally {
      setFastPreparing(false);
    }
  };

  const handleFileUpload = async (
    file: File | undefined,
    kind: "dati1" | "dati2" | "kpsr"
  ) => {
    if (!file) return;
    setParseError("");
    const text = await file.text();
    if (kind === "dati1") {
      setDati1Name(file.name);
      setDati1Raw(text);
      setApiDati1Items(null);
    } else if (kind === "dati2") {
      setDati2Name(file.name);
      setDati2Raw(text);
      setApiDati2Headers(null);
    } else {
      setKpsrName(file.name);
      setKpsrRaw(text);
    }
  };

  const handleRunKpsrCheck = () => {
    setParseError("");
    try {
      const items = apiDati1Items ?? parseDati1ItemCsv(dati1Raw);
      const headers = apiDati2Headers ?? parseDati2Csv(dati2Raw);
      const kpsr = parseKpsrCheckCsv(kpsrRaw);

      if (items.length === 0) {
        setParseError("Dati1-item.csv non contiene righe valide.");
        return;
      }
      if (headers.length === 0) {
        setParseError("Dati2.csv non contiene scontrini validi.");
        return;
      }

      const initial = buildInitialReceipts(items, headers);
      const { receipts, report } = reconcileKpsr(initial, kpsr);
      setReconciledReceipts(receipts);
      setKpsrReport(report);
      setStep(2);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore durante la lettura dei CSV.");
    }
  };

  // Live preview of Step 3 reduction
  const reductionResult = useMemo(() => {
    if (reconciledReceipts.length === 0) return null;
    return applyReduction(reconciledReceipts, cashDelPct, cardDelPct);
  }, [reconciledReceipts, cashDelPct, cardDelPct]);

  const handleApplyGrouping = () => {
    if (!reductionResult) return;
    const { grouped, over22Issues: issues } = groupReceiptLines(reductionResult.surviving);
    if (issues.length > 0) {
      setGroupedDraft(grouped);
      setOver22Issues(issues);
      return;
    }
    const { tickets, summary } = finalizeAndSummarize(grouped);
    setFinalTickets(tickets);
    setMonthlySummary(summary);
    setSelectedDayIso("ALL");
    setStep(4);
  };

  const handleResolveSpecial = (
    receiptNumber: string,
    qty: number,
    item: string
  ) => {
    const updated = groupedDraft.map((r) =>
      r.receiptNumber === receiptNumber ? applySpecialToReceipt(r, qty, item) : r
    );
    const remainingIssues = over22Issues.filter((i) => i.receiptNumber !== receiptNumber);
    setGroupedDraft(updated);
    setOver22Issues(remainingIssues);

    if (remainingIssues.length === 0) {
      const { tickets, summary } = finalizeAndSummarize(updated);
      setFinalTickets(tickets);
      setMonthlySummary(summary);
      setSelectedDayIso("ALL");
      setStep(4);
    }
  };

  const buildPizzaWorkbook = (summary: PizzaMonthlySummary, tickets: PizzaReceipt[]) => {
    const wb = XLSX.utils.book_new();

    const riepRows: (string | number)[][] = [
      ["ONLY PON", summary.monthLabel],
      [
        "Total month :",
        Math.round(summary.totalIncome),
        summary.totalTickets,
        summary.ticketCodesRange,
        Math.round(summary.totalVat7),
        Math.round(summary.totalBeforeVat),
      ],
      ["Date", "Income", "Tickets", "Ticket Codes", "Vat 7%", "Before Vat"],
      ...summary.days.map((d) => [
        d.dateLabel,
        Math.round(d.income),
        d.tickets,
        d.ticketCodes,
        Math.round(d.vat7),
        Math.round(d.beforeVat),
      ]),
    ];
    const wsRiep = XLSX.utils.aoa_to_sheet(riepRows);
    XLSX.utils.book_append_sheet(wb, wsRiep, "Riep.Mese");

    const ticketRows: (string | number)[][] = [
      ["Date", "Receipt number", "N. Ticket", "Payment Type", "Qty", "Item", "Net sales"],
    ];
    for (const t of tickets) {
      t.lines.forEach((l, idx) => {
        ticketRows.push([
          t.dateTimeStr,
          t.receiptNumber,
          idx === 0 ? t.ticketCode : "",
          idx === 0 ? t.paymentType : "",
          l.qty,
          l.item,
          l.netSales,
        ]);
      });
    }
    const wsTk = XLSX.utils.aoa_to_sheet(ticketRows);
    XLSX.utils.book_append_sheet(wb, wsTk, "Tickets");
    return wb;
  };

  const handleExportExcel = () => {
    if (!monthlySummary) return;
    const wb = buildPizzaWorkbook(monthlySummary, finalTickets);
    const monthYearSlug = monthlySummary.monthLabel.replace(/\s*-\s*/, "-");
    XLSX.writeFile(wb, `Tickets Flower Power Pizza ${monthYearSlug} - Summary.xlsx`);
  };

  const handleSaveArchiveToDrive = async (source: "monthly" | "missing") => {
    setParseError("");
    setArchiveResult(null);
    setArchiveSaving(true);
    try {
      const ticketsToSave = source === "missing" ? generatedMissing : printableTickets;
      if (ticketsToSave.length === 0) return;

      const missingPeriod = `${missingYear}-${String(missingMonth).padStart(2, "0")}`;
      const period =
        source === "missing"
          ? missingPeriod
          : monthlySummary
            ? `${monthlySummary.year}-${String(monthlySummary.monthNumber).padStart(2, "0")}`
            : `${driveYear}-${String(driveMonth).padStart(2, "0")}`;

      const monthAbbrEn = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][
        Number.parseInt(period.split("-")[1] || "1", 10) - 1
      ] || "JAN";
      const monthYearEn = `${monthAbbrEn}-${period.split("-")[0]}`;

      const firstCodeSlug = (generatedMissing[0]?.ticketCode || "1").replace(/\//g, "-");
      const lastCodeSlug = (generatedMissing[generatedMissing.length - 1]?.ticketCode || firstCodeSlug).replace(/\//g, "-");
      const missingRangeSlug =
        firstCodeSlug === lastCodeSlug ? firstCodeSlug : `${firstCodeSlug}_to_${lastCodeSlug}`;
      const ticketsFileName =
        source === "missing"
          ? `Tickets Flower Power Pizza ${monthYearEn} - Missing ${missingRangeSlug}.pdf`
          : selectedDayIso === "ALL"
            ? `Tickets Flower Power Pizza ${monthYearEn}.pdf`
            : `Tickets Flower Power Pizza ${monthYearEn} - Day ${selectedDayIso.slice(8, 10)}.pdf`;

      let summaryExcelBase64: string | undefined;
      let summaryPayload:
        | {
            titleLeft: string;
            monthLabel: string;
            totalIncome: number;
            totalTickets: number;
            ticketCodesRange: string;
            totalVat7: number;
            totalBeforeVat: number;
            days: {
              dateLabel: string;
              income: number;
              ticketsCount: number;
              ticketCodes: string;
              vat7: number;
              beforeVat: number;
            }[];
          }
        | undefined;

      if (source === "monthly" && monthlySummary) {
        const wb = buildPizzaWorkbook(monthlySummary, finalTickets);
        summaryExcelBase64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" });
        summaryPayload = {
          titleLeft: "ONLY PON — Flower Power Pizza",
          monthLabel: monthlySummary.monthLabel,
          totalIncome: monthlySummary.totalIncome,
          totalTickets: monthlySummary.totalTickets,
          ticketCodesRange: monthlySummary.ticketCodesRange,
          totalVat7: monthlySummary.totalVat7,
          totalBeforeVat: monthlySummary.totalBeforeVat,
          days: monthlySummary.days.map((d) => ({
            dateLabel: d.dateLabel,
            income: d.income,
            ticketsCount: d.tickets,
            ticketCodes: d.ticketCodes,
            vat7: d.vat7,
            beforeVat: d.beforeVat,
          })),
        };
      }

      const res = await fetch("/api/acc/save-archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app: "pizza",
          period,
          ticketsFileName,
          isMissingTickets: source === "missing",
          tickets: ticketsToSave.map((t) => ({
            number: t.ticketCode,
            dateIso: t.dateIso,
            total: t.paymentCalcolato,
            lines: t.lines.map((l) => ({
              qty: l.qty,
              description: l.item,
              total: l.netSales,
            })),
          })),
          summary: summaryPayload,
          summaryExcelBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Errore durante il salvataggio su Google Drive.");
        return;
      }
      setArchiveResult({
        period,
        periodFolder: data.periodFolder,
        savedCount: Array.isArray(data.savedFiles) ? data.savedFiles.length : 1,
        source,
      });

      if (source === "missing" && data.updatedLastTicketCode) {
        const parsedNext = parseStartTicketCode(data.updatedLastTicketCode, missingMonth);
        const nextCode = `${parsedNext.prefix}${parsedNext.startNum + 1}`;
        setMissingStartCode(nextCode);
        setMissingArchiveHint(
          `Archivio aggiornato (${period}): ultimo scontrino ${data.updatedLastTicketCode} → prossimo ${nextCode}`
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Errore salvataggio Drive.");
    } finally {
      setArchiveSaving(false);
    }
  };

  const handleResetMissingAfterSave = (mode: "addMore" | "finish") => {
    setGeneratedMissing([]);
    setArchiveResult(null);
    setParseError("");
    setMissingRows([
      {
        id: `row-${Date.now()}`,
        dateIso: `${missingYear}-${String(missingMonth).padStart(2, "0")}-15`,
        amount: 500,
      },
    ]);
    if (mode === "finish") {
      setAppMode("monthly");
      setStep(1);
    }
  };

  const handleOpenArchiveFolder = async (period: string) => {
    await fetch("/api/acc/save-archive", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app: "pizza", period }),
    });
  };

  const triggerPrint = (mode: "tickets" | "summary" | "missing") => {
    setPrintMode(mode === "missing" ? "tickets" : mode);
    if (mode === "missing") {
      setAppMode("missing");
    }
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleGenerateMissing = () => {
    const list = generateMissingPizzaTicketsBatch(missingRows, missingStartCode);
    setGeneratedMissing(list);
  };

  const handleAddMissingRow = () => {
    const lastDate =
      missingRows[missingRows.length - 1]?.dateIso ||
      `${missingYear}-${String(missingMonth).padStart(2, "0")}-15`;
    setMissingRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dateIso: lastDate,
        amount: 500,
      },
    ]);
  };

  const handleRemoveMissingRow = (id: string) => {
    setMissingRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleUpdateMissingRow = (
    id: string,
    patch: Partial<Pick<MissingTicketRequestItem, "dateIso" | "amount">>
  ) => {
    setMissingRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const visibleReceiptsInStep2 = useMemo(() => {
    if (filterMode === "kpsr") {
      return reconciledReceipts.filter((r) => r.insertedFromKpsr);
    }
    if (filterMode === "modified") {
      return reconciledReceipts.filter(
        (r) => r.kpsrNote && (r.kpsrNote.includes("cambio") || r.kpsrNote.includes("doppio"))
      );
    }
    return reconciledReceipts;
  }, [reconciledReceipts, filterMode]);

  const printableTickets = useMemo(() => {
    if (appMode === "missing") return generatedMissing;
    if (selectedDayIso === "ALL") return finalTickets;
    return finalTickets.filter((t) => t.dateIso === selectedDayIso);
  }, [appMode, generatedMissing, finalTickets, selectedDayIso]);

  const ticketPages = useMemo(() => {
    const perPage = ticketLayout === "1perPage" ? 1 : 4;
    const pages: PizzaReceipt[][] = [];
    for (let i = 0; i < printableTickets.length; i += perPage) {
      pages.push(printableTickets.slice(i, i + perPage));
    }
    return pages;
  }, [printableTickets, ticketLayout]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="no-print border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onNavigate("home")} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100" title="Torna al portale">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Pizza className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">
                  Tickets — Flower Power Pizza
                </h1>
                <p className="text-xs text-slate-500">
                  Branch 1 Ranong · Riconciliazione KPSR, Taglio % e PDF (max 22 portate)
                </p>
              </div>
            </div>
          </div>

          {/* Mode Switcher + Stepper */}
          <div className="flex items-center gap-3">
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                id="pizza-mode-monthly-btn"
                type="button"
                onClick={() => setAppMode("monthly")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  appMode === "monthly"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Elaborazione Mensile
              </button>
              <button
                id="pizza-mode-missing-btn"
                type="button"
                onClick={() => setAppMode("missing")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  appMode === "missing"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                Genera Ticket Mancanti
              </button>
            </div>

            {appMode === "monthly" && (
              <nav aria-label="Fasi elaborazione" className="hidden lg:flex items-center gap-2 text-xs font-semibold">
                {[
                  { id: 1, label: "1. Carica CSV" },
                  { id: 2, label: "2. Controllo KPSR" },
                  { id: 3, label: "3. Riduzione %" },
                  { id: 4, label: "4. Riepilogo & PDF" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={
                      (s.id === 2 && reconciledReceipts.length === 0) ||
                      (s.id === 3 && reconciledReceipts.length === 0) ||
                      (s.id === 4 && finalTickets.length === 0)
                    }
                    onClick={() => setStep(s.id as 1 | 2 | 3 | 4)}
                    className={`rounded-full px-3 py-1.5 transition ${
                      step === s.id
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </nav>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="no-print mx-auto max-w-7xl px-6 py-8">
        {appMode === "missing" && (
          <section className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2.5">
                <Wand2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  Generatore Ticket Mancanti (Richiesta Commercialista)
                </h2>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Seleziona il mese di partenza: se esiste già un archivio per quel mese, il primo numero cronologico viene impostato automaticamente al successivo dell&apos;ultimo registrato.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-slate-700">Mese di partenza:</span>
                  <select
                    aria-label="Mese di partenza ticket mancanti"
                    value={missingMonth}
                    onChange={(e) => setMissingMonth(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    {MONTHS_IT.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Anno di partenza ticket mancanti"
                    value={missingYear}
                    onChange={(e) => setMissingYear(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    {[2025, 2026, 2027, 2028].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  {missingArchiveHint && (
                    <span className="text-xs font-semibold text-emerald-700">
                      {missingArchiveHint}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="missing-start-code" className="text-xs font-bold text-slate-700">
                    Primo numero cronologico:
                  </label>
                  <input
                    id="missing-start-code"
                    name="ticket-start-code"
                    type="text"
                    autoComplete="off"
                    placeholder="es. 11/113"
                    value={missingStartCode}
                    onChange={(e) => setMissingStartCode(e.target.value)}
                    className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-center"
                  />
                </div>
              </div>

              {/* Multi-ticket rows */}
              <div className="mt-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Elenco Ticket da Generare ({missingRows.length} · Totale:{" "}
                    {formatBaht(missingRows.reduce((a, r) => a + (Number(r.amount) || 0), 0))})
                  </h3>
                  <button
                    id="missing-add-row-btn"
                    type="button"
                    onClick={handleAddMissingRow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Aggiungi altro ticket
                  </button>
                </div>

                {(() => {
                  const { prefix, startNum } = parseStartTicketCode(missingStartCode, missingMonth);
                  return missingRows.map((row, idx) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5"
                    >
                      <span className="w-20 text-xs font-bold text-emerald-700">
                        {prefix}{startNum + idx}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-600">Data:</label>
                        <input
                          type="date"
                          value={row.dateIso}
                          onChange={(e) =>
                            handleUpdateMissingRow(row.id, { dateIso: e.target.value })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-600">Importo (฿):</label>
                        <input
                          type="number"
                          autoComplete="off"
                          min={0.01}
                          step="0.01"
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateMissingRow(row.id, {
                              amount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-right"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={missingRows.length <= 1}
                        onClick={() => handleRemoveMissingRow(row.id)}
                        title="Rimuovi riga"
                        className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ));
                })()}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="text-slate-500">Layout stampa A4:</span>
                  <button
                    type="button"
                    onClick={() => setTicketLayout("4perPage")}
                    className={`rounded-lg px-3 py-1.5 ${
                      ticketLayout === "4perPage"
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    4 Ticket per A4 (2×2)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketLayout("1perPage")}
                    className={`rounded-lg px-3 py-1.5 ${
                      ticketLayout === "1perPage"
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    1 Ticket per A4
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    id="missing-generate-btn"
                    type="button"
                    disabled={missingRows.every((r) => !r.dateIso || r.amount <= 0)}
                    onClick={handleGenerateMissing}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <Sparkles className="h-4 w-4" />
                    {generatedMissing.length > 0 ? "Rigenera Ticket" : "Genera Ticket"}
                  </button>
                  {generatedMissing.length > 0 && (
                    <>
                      <button
                        id="missing-save-drive-btn"
                        type="button"
                        disabled={archiveSaving}
                        onClick={() => handleSaveArchiveToDrive("missing")}
                        className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
                      >
                        <HardDriveUpload className="h-4 w-4" />
                        {archiveSaving ? "Salvataggio..." : "Salva PDF su Drive"}
                      </button>
                      <button
                        id="missing-print-btn"
                        type="button"
                        onClick={() => triggerPrint("missing")}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800"
                      >
                        <Printer className="h-4 w-4" />
                        Stampa / Salva PDF ({generatedMissing.length})
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {generatedMissing.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Ticket Generati ({generatedMissing.length}) — Totale:{" "}
                    {formatBaht(generatedMissing.reduce((a, t) => a + t.paymentCalcolato, 0))}
                  </h3>
                  <span className="text-xs font-semibold text-emerald-700">
                    Numerazione: {generatedMissing[0].ticketCode}
                    {generatedMissing.length > 1
                      ? ` → ${generatedMissing[generatedMissing.length - 1].ticketCode}`
                      : ""}
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {generatedMissing.map((t) => (
                    <PizzaReceiptCard key={t.ticketCode} ticket={t} layout="4perPage" />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {parseError && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
            <span>{parseError}</span>
          </div>
        )}

        {archiveResult && (
          <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Salvati <strong>{archiveResult.savedCount} file</strong> nella cartella su Google Drive:{" "}
                  <code className="rounded bg-white px-1.5 py-0.5">{archiveResult.periodFolder}</code>
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleOpenArchiveFolder(archiveResult.period)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-white px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Apri Cartella Drive
              </button>
              <button type="button" onClick={() => onNavigate("pon")} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700">
                Completa Monthly Accounting Pon →
              </button>
            </div>

            {archiveResult.source === "missing" && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-200 pt-3">
                <span className="font-bold text-emerald-950">
                  Vuoi aggiungere altri ticket mancanti (partendo da {missingStartCode}) o hai finito?
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    id="missing-add-more-after-save-btn"
                    type="button"
                    onClick={() => handleResetMissingAfterSave("addMore")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Sì, aggiungi altri ticket ({missingStartCode})
                  </button>
                  <button
                    id="missing-finish-after-save-btn"
                    type="button"
                    onClick={() => handleResetMissingAfterSave("finish")}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                  >
                    No, archivia e riparti da zero
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 1: Upload 3 CSVs */}
        {appMode === "monthly" && step === 1 && (
          <section className="space-y-6">
            {/* Promemoria Istruzioni Recupero File */}
            <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sky-950">
                  <BookOpen className="h-5 w-5 text-sky-600 shrink-0" />
                  <div>
                    <h2 className="text-sm font-bold">
                      Promemoria: Come e dove scaricare i 3 file CSV (Loyverse &amp; K-Shop)
                    </h2>
                    <p className="text-xs text-sky-800">
                      Guida rapida ai passaggi manuali per recuperare <strong>Dati1-item.csv</strong>, <strong>Dati2.csv</strong> e <strong>KPSR_Check.csv</strong>.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="https://r.loyverse.com/dashboard/#/report/sales"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                  >
                    Apri Loyverse Back Office
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    id="pizza-toggle-guide-btn"
                    type="button"
                    onClick={() => setShowInstructions((v) => !v)}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                  >
                    {showInstructions ? "Nascondi guida" : "Mostra passaggi"}
                  </button>
                </div>
              </div>

              {showInstructions && (
                <div className="mt-4 grid gap-4 border-t border-sky-200 pt-4 text-xs text-slate-800 md:grid-cols-2">
                  <div className="rounded-xl border border-sky-200 bg-white p-4 space-y-2">
                    <div className="font-bold text-sky-900">1. Back Office Loyverse (2 file)</div>
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-700">
                      <li>
                        Apri il Back Office di Loyverse e seleziona nel calendario <strong>data di inizio e fine del mese</strong> desiderato.
                      </li>
                      <li>
                        Nel menù a sinistra clicca su <strong>REPORT</strong> → <strong>RECEIPTS</strong> → <strong>Export</strong> e salva come <code className="rounded bg-slate-100 px-1">Dati2.csv</code>.
                      </li>
                      <li>
                        Seleziona <strong>RECEIPTS BY ITEM</strong> → <strong>Export</strong> e salva come <code className="rounded bg-slate-100 px-1">Dati1-item.csv</code>.
                      </li>
                    </ol>
                    <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                      Nota: se li copi nella cartella Google Drive del mese, l&apos;app riconosce automaticamente anche i nomi originali esportati da Loyverse.
                    </p>
                  </div>

                  <div className="rounded-xl border border-sky-200 bg-white p-4 space-y-2">
                    <div className="font-bold text-sky-900">2. Applicazione K-Shop (1 file bancario)</div>
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-700">
                      <li>
                        Apri l&apos;app <strong>K-Shop</strong> dal 1° del mese successivo e scarica il file <code className="rounded bg-slate-100 px-1">KPSR_YYYYMMDD.csv</code> (es. <code className="rounded bg-slate-100 px-1">KPSR_20261102.csv</code>).
                      </li>
                      <li>
                        Salvalo in <strong>2 posti</strong>:
                        <ul className="list-disc pl-4 mt-1 space-y-0.5">
                          <li>Nella cartella di <strong>PON per la contabilità</strong>.</li>
                          <li>Nella cartella Google Drive del mese (<code className="rounded bg-slate-100 px-1">Tickets Flower Power Pizza / YYYY-MM</code>) come <code className="rounded bg-slate-100 px-1">KPSR_Check.csv</code> (o col nome originale <code className="rounded bg-slate-100 px-1">KPSR_*.csv</code>).</li>
                        </ul>
                      </li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            {/* Google Drive Period Box */}
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Cartella Google Drive — Tickets Flower Power Pizza
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Percorso: <code className="rounded bg-slate-100 px-1.5 py-0.5">Red-Utilities-Apps / Tickets Flower Power Pizza / {driveYear}-{String(driveMonth).padStart(2, "0")}</code>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Mese riferimento"
                    value={driveMonth}
                    onChange={(e) => setDriveMonth(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    {MONTHS_IT.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Anno riferimento"
                    value={driveYear}
                    onChange={(e) => setDriveYear(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    {[2025, 2026, 2027, 2028].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button
                    id="pizza-open-drive-btn"
                    type="button"
                    onClick={handleOpenDriveFolder}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <FolderOpen className="h-4 w-4 text-amber-600" />
                    Apri / Crea Cartella
                  </button>
                  <button
                    id="pizza-one-click-prepare-btn"
                    type="button"
                    disabled={fastPreparing || loyverseApiLoading || driveLoading || kpsrGmailLoading}
                    onClick={() => void handleOneClickPrepareMonth()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-emerald-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                    title="Scarica Loyverse API + KPSR (Drive o Gmail), esegue la riconciliazione e passa subito allo Step 3"
                  >
                    <Sparkles className="h-4 w-4" />
                    {fastPreparing ? "Preparazione mese..." : "Prepara Mese in 1 Clic"}
                  </button>
                  <button
                    id="pizza-load-loyverse-api-btn"
                    type="button"
                    disabled={loyverseApiLoading || driveLoading}
                    onClick={handleLoadFromLoyverseApi}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                    title="Scarica in tempo reale scontrini e righe piatti direttamente da Loyverse API (senza esportare CSV)"
                  >
                    <Zap className="h-4 w-4" />
                    {loyverseApiLoading ? "Lettura Loyverse..." : "Scarica Live da Loyverse API"}
                  </button>
                  <button
                    id="pizza-load-kpsr-gmail-btn"
                    type="button"
                    disabled={kpsrGmailLoading || driveLoading}
                    onClick={handleLoadKpsrFromGmail}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
                    title="Scarica KPSR CSV da Gmail e sblocca automaticamente il PDF (7820) per Monthly Pon"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    {kpsrGmailLoading ? "Lettura KPSR..." : "Scarica KPSR da Gmail"}
                  </button>
                  <button
                    id="pizza-load-drive-btn"
                    type="button"
                    disabled={driveLoading || !driveStatus?.allPresent}
                    onClick={() => handleLoadFromDrive()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    {driveLoading ? "Caricamento..." : "Carica da Google Drive"}
                  </button>
                </div>
              </div>

              {loyverseApiBanner && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>{loyverseApiBanner}</span>
                </div>
              )}

              {driveStatus && !driveStatus.driveMounted && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      <strong>Google Drive per Desktop non rilevato</strong> (disco <code>G:\</code> non montato). Avvia Google Drive sul PC e poi premi Riprova.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => refreshDriveStatus(driveYear, driveMonth)}
                    className="rounded-lg border border-amber-400 bg-white px-3 py-1 font-bold text-amber-900 hover:bg-amber-100"
                  >
                    Riprova
                  </button>
                </div>
              )}

              {driveStatus && driveStatus.driveMounted && (
                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-600">Stato file in {driveStatus.period}:</span>
                    {driveStatus.files.map((f) => (
                      <span
                        key={f.key}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                          f.found
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {f.found ? <CheckCircle2 className="h-3 w-3" /> : null}
                        {f.label}
                        {f.fileName && f.fileName !== f.label ? ` (${f.fileName})` : ""}
                      </span>
                    ))}
                  </div>
                  {driveStatus.csvFiles.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>File nella cartella Drive:</span>
                      {driveStatus.csvFiles.map((name) => (
                        <span key={name} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                          {name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Oppure carica manualmente i 3 file CSV
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Seleziona i due export di Loyverse (<em>Receipts by item</em> e <em>Receipts</em>) e il report bancario di K-Shop (<em>KPSR_Check.csv</em>).
              </p>

              <div className="mt-6 grid gap-5 md:grid-cols-3">
                {/* Dati1-item.csv */}
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-emerald-500 hover:bg-emerald-50/40">
                  <Upload className="h-8 w-8 text-emerald-600" />
                  <span className="mt-2 text-sm font-bold text-slate-800">
                    1. Dati1-item.csv
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Loyverse → Receipts by item
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0], "dati1")}
                  />
                  {dati1Name && (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {dati1Name}
                    </span>
                  )}
                </label>

                {/* Dati2.csv */}
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-emerald-500 hover:bg-emerald-50/40">
                  <Upload className="h-8 w-8 text-emerald-600" />
                  <span className="mt-2 text-sm font-bold text-slate-800">
                    2. Dati2.csv
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Loyverse → Receipts (totali e pagamenti)
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0], "dati2")}
                  />
                  {dati2Name && (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {dati2Name}
                    </span>
                  )}
                </label>

                {/* KPSR_Check.csv */}
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-emerald-500 hover:bg-emerald-50/40">
                  <Upload className="h-8 w-8 text-emerald-600" />
                  <span className="mt-2 text-sm font-bold text-slate-800">
                    3. KPSR_Check.csv
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    K-Shop → Report pagamenti QR banca
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0], "kpsr")}
                  />
                  {kpsrName && (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {kpsrName}
                    </span>
                  )}
                </label>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  id="pizza-start-kpsr-btn"
                  type="button"
                  disabled={(!dati1Raw && !apiDati1Items) || (!dati2Raw && !apiDati2Headers) || !kpsrRaw}
                  onClick={handleRunKpsrCheck}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Avvia Elaborazione e Controllo KPSR
                </button>
              </div>
            </div>
          </section>
        )}

        {/* STEP 2: KPSR Check2 Report */}
        {appMode === "monthly" && step === 2 && kpsrReport && (
          <section className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Report Check2 — Confronto KPSR con Pizzeria
                  </h2>
                  <p className="text-sm text-slate-600">
                    Verifica automatica degli incassi bancari rispetto agli scontrini registrati su Loyverse.
                  </p>
                </div>
                <button
                  id="pizza-goto-step3-btn"
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Vai alla Riduzione % Cash/Card
                </button>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-xs text-slate-500">Tk Pizzeria Iniziali / Finali</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {kpsrReport.totTkPizzIniziali} → {kpsrReport.totTkPizzFinali}
                  </div>
                  <div className="text-xs text-slate-500">
                    Check iniziali: {kpsrReport.totTkCheckPizzIniziali} · finali: {kpsrReport.totTkCheckFinali}
                  </div>
                </div>

                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5">
                  <div className="text-xs text-sky-700">Check su file KPSR</div>
                  <div className="mt-1 text-lg font-bold text-sky-900">
                    {kpsrReport.totCheckKpsr}
                  </div>
                  <div className="text-xs text-sky-700">
                    OK con Pizzeria: {kpsrReport.totKpsrOkConPizz} · Corretti a Check: {kpsrReport.totKpsrErrECorr}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="text-xs text-emerald-700">Inseriti da KPSR (Verdino)</div>
                  <div className="mt-1 text-lg font-bold text-emerald-900">
                    {kpsrReport.totKpsrInseritiVerde}
                  </div>
                  <div className="text-xs text-emerald-700">
                    Scontrini mancanti in cassa aggiunti automaticamente
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="text-xs text-amber-800">Modifiche &amp; Doppi</div>
                  <div className="mt-1 text-lg font-bold text-amber-900">
                    {kpsrReport.totKpsrModifFinali} mod. / {kpsrReport.totKpsrDoppi} doppi
                  </div>
                  <div className="text-xs text-amber-800">
                    Check Finali OK: {kpsrReport.totKpsrCheckFinali}
                  </div>
                </div>
              </div>

              {kpsrReport.warnings.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                  <div className="font-bold">Segnalazioni di controllo importi:</div>
                  {kpsrReport.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Table of reconciled receipts */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-bold text-slate-900">
                  Elenco Scontrini dopo Controllo KPSR ({visibleReceiptsInStep2.length})
                </h3>
                <div className="flex gap-2 text-xs font-semibold">
                  {[
                    { id: "all", label: "Tutti" },
                    { id: "kpsr", label: "Solo Inseriti Verde" },
                    { id: "modified", label: "Solo Modificati / Doppi" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterMode(f.id as "all" | "kpsr" | "modified")}
                      className={`rounded-lg px-3 py-1.5 ${
                        filterMode === f.id
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Ticket</th>
                      <th className="px-3 py-2">Data / Ora</th>
                      <th className="px-3 py-2">Receipt RdC</th>
                      <th className="px-3 py-2">Pagamento</th>
                      <th className="px-3 py-2 text-right">Importo</th>
                      <th className="px-3 py-2 text-center">Righe</th>
                      <th className="px-3 py-2">Note KPSR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleReceiptsInStep2.map((r) => (
                      <tr
                        key={r.receiptNumber + r.ticketCode}
                        className={
                          r.insertedFromKpsr
                            ? "bg-emerald-50/90"
                            : r.isDoubleCheck
                              ? "bg-amber-50/70"
                              : "hover:bg-slate-50"
                        }
                      >
                        <td className="px-3 py-2 font-semibold">{r.ticketCode}</td>
                        <td className="px-3 py-2 text-slate-600">{r.dateTimeStr}</td>
                        <td className="px-3 py-2 font-mono">{r.receiptNumber}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              r.paymentType === "Check"
                                ? "bg-sky-100 text-sky-800"
                                : r.paymentType === "Card"
                                  ? "bg-purple-100 text-purple-800"
                                  : "bg-slate-100 text-slate-800"
                            }`}
                          >
                            {r.paymentType}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {formatBaht(r.paymentDati2)}
                        </td>
                        <td className="px-3 py-2 text-center">{r.lines.length}</td>
                        <td className="px-3 py-2 text-slate-600">{r.kpsrNote || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* STEP 3: Reduction % Cash/Card & Speciali */}
        {appMode === "monthly" && step === 3 && reductionResult && (
          <section className="space-y-6">
            {kpsrReport && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="font-semibold">
                    {fastPrepBanner ||
                      `Controllo KPSR completato: ${kpsrReport.totTkPizzFinali} scontrini finali · ${kpsrReport.totKpsrInseritiVerde} inseriti da KPSR · ${kpsrReport.totKpsrErrECorr} corretti · ${kpsrReport.totKpsrDoppi} doppi.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-1 font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  Ispeziona dettaglio KPSR (Step 2)
                </button>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Valutazione &amp; Taglio Percentuale (Cash e Card)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Gli scontrini vengono tolti dalla fine del mese verso l&apos;inizio (Cash: 3 sì / 1 no; Card: 1 sì / 1 no). I pagamenti <strong>Check</strong> non vengono mai toccati.
              </p>

              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="cash-pct-input" className="text-sm font-bold text-slate-800">
                      % Riduzione Cash
                    </label>
                    <span className="text-sm font-black text-emerald-700">{cashDelPct}%</span>
                  </div>
                  <input
                    id="cash-pct-input"
                    type="range"
                    min={0}
                    max={75}
                    step={1}
                    value={cashDelPct}
                    onChange={(e) => setCashDelPct(Number(e.target.value))}
                    className="mt-3 w-full accent-emerald-600"
                  />
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cashDelPct}
                      onChange={(e) => setCashDelPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                      className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold"
                    />
                    <span className="text-xs text-slate-500">
                      Originale: {formatBaht(reductionResult.preview.originalCash)} ({reductionResult.preview.originalCashCount} scontrini)
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="card-pct-input" className="text-sm font-bold text-slate-800">
                      % Riduzione Card (consigliato ≤ 40%)
                    </label>
                    <span className="text-sm font-black text-purple-700">{cardDelPct}%</span>
                  </div>
                  <input
                    id="card-pct-input"
                    type="range"
                    min={0}
                    max={60}
                    step={1}
                    value={cardDelPct}
                    onChange={(e) => setCardDelPct(Number(e.target.value))}
                    className="mt-3 w-full accent-purple-600"
                  />
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cardDelPct}
                      onChange={(e) => setCardDelPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                      className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold"
                    />
                    <span className="text-xs text-slate-500">
                      Originale: {formatBaht(reductionResult.preview.originalCard)} ({reductionResult.preview.originalCardCount} scontrini)
                    </span>
                  </div>
                </div>
              </div>

              {/* Riepilogo VALUTAZIONE table */}
              <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-100 text-xs font-bold text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Tipologia</th>
                      <th className="px-4 py-2.5 text-right">Originale</th>
                      <th className="px-4 py-2.5 text-right">Chiesto (rimanente)</th>
                      <th className="px-4 py-2.5 text-right">Ottenuto (reale)</th>
                      <th className="px-4 py-2.5 text-right">% Chiesta</th>
                      <th className="px-4 py-2.5 text-right">% Ottenuta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 font-bold">Cash ({reductionResult.preview.originalCashCount} → {reductionResult.preview.achievedCashCount} tk)</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.originalCash)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.requestedCashRemaining)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-emerald-700">{formatBaht(reductionResult.preview.achievedCashRemaining)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">-{cashDelPct.toFixed(2)}%</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                        {formatPctDelta(reductionResult.preview.achievedCashRemaining, reductionResult.preview.originalCash)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-bold">Card ({reductionResult.preview.originalCardCount} → {reductionResult.preview.achievedCardCount} tk)</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.originalCard)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.requestedCardRemaining)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-purple-700">{formatBaht(reductionResult.preview.achievedCardRemaining)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">-{cardDelPct.toFixed(2)}%</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                        {formatPctDelta(reductionResult.preview.achievedCardRemaining, reductionResult.preview.originalCard)}
                      </td>
                    </tr>
                    <tr className="bg-sky-50/50">
                      <td className="px-4 py-2.5 font-bold">Check ({reductionResult.preview.checkCount} tk — intatti)</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.checkTotal)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBaht(reductionResult.preview.checkTotal)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-sky-700">{formatBaht(reductionResult.preview.checkTotal)}</td>
                      <td className="px-4 py-2.5 text-right">0.00%</td>
                      <td className="px-4 py-2.5 text-right">0.00%</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-6 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Indietro
                </button>
                <button
                  id="pizza-confirm-reduction-btn"
                  type="button"
                  onClick={handleApplyGrouping}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Sparkles className="h-4 w-4" />
                  Conferma ed Elabora Ticket (≤ 22 portate)
                </button>
              </div>
            </div>

            {/* Over 22 items Speciali modal/panel if needed */}
            {over22Issues.length > 0 && (
              <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2 text-amber-900">
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                  <h3 className="text-base font-bold">
                    Scontrini con più di 22 portate — Scegli Portata Speciale
                  </h3>
                </div>
                <p className="text-sm text-amber-800">
                  Nonostante l&apos;accorpamento automatico per nome e pari prezzo, questi scontrini superano ancora le 22 righe. Scegli la proposta da inserire alla riga 22 (mantenendo invariato il totale):
                </p>

                {over22Issues.map((issue) => (
                  <div
                    key={issue.receiptNumber}
                    className="rounded-xl border border-amber-300 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <span className="font-bold">
                        Scontrino RdC {issue.receiptNumber} ({issue.dateTimeStr}) — {issue.paymentType}
                      </span>
                      <span className="font-semibold text-amber-700">
                        {issue.currentLineCount} righe → somma dalla 22ª: {formatBaht(issue.sumFrom22)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {issue.proposals.map((p) => (
                        <button
                          key={p.optionNumber}
                          type="button"
                          onClick={() => handleResolveSpecial(issue.receiptNumber, p.qty, p.item)}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                        >
                          Proposta {p.optionNumber}: {p.qty} × {p.item} ({formatBaht(p.amount)})
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Oppure nome portata personalizzata..."
                        value={customSpecialName[issue.receiptNumber] || ""}
                        onChange={(e) =>
                          setCustomSpecialName((prev) => ({
                            ...prev,
                            [issue.receiptNumber]: e.target.value,
                          }))
                        }
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleResolveSpecial(
                            issue.receiptNumber,
                            1,
                            customSpecialName[issue.receiptNumber] || "Pizza Speciale"
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        Applica Manuale
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* STEP 4: Riepilogo Mensile & Stampa PDF */}
        {appMode === "monthly" && step === 4 && monthlySummary && (
          <section className="space-y-6">
            {/* Quadratura banner */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                <div>
                  <h2 className="text-base font-bold text-emerald-950">
                    Elaborazione Completata — {monthlySummary.monthLabel}
                  </h2>
                  <p className="text-xs text-emerald-800">
                    {monthlySummary.totalTickets} ticket generati ({monthlySummary.ticketCodesRange}) · Totale: {formatBaht(monthlySummary.totalIncome)} · Differenza quadratura: {monthlySummary.reconciliationDiff.toFixed(2)} ฿
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  id="pizza-save-archive-btn"
                  type="button"
                  disabled={archiveSaving}
                  onClick={() => handleSaveArchiveToDrive("monthly")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
                >
                  <HardDriveUpload className="h-4 w-4" />
                  {archiveSaving ? "Salvataggio su Drive..." : "Salva PDF & Riepilogo su Drive"}
                </button>
                <button
                  id="pizza-export-xlsx-btn"
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Esporta Excel (.xlsx)
                </button>
                <button
                  id="pizza-print-summary-btn"
                  type="button"
                  onClick={() => triggerPrint("summary")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <FileText className="h-4 w-4" />
                  Stampa / PDF Riepilogo Mese
                </button>
                <button
                  id="pizza-print-tickets-btn"
                  type="button"
                  onClick={() => triggerPrint("tickets")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Printer className="h-4 w-4" />
                  Stampa / PDF Scontrini ({printableTickets.length})
                </button>
              </div>
            </div>

            {/* Print filters */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <label htmlFor="pizza-day-filter" className="text-xs font-bold text-slate-700">
                  Filtra giorno per stampa PDF:
                </label>
                <select
                  id="pizza-day-filter"
                  value={selectedDayIso}
                  onChange={(e) => setSelectedDayIso(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="ALL">Tutto il mese ({finalTickets.length} ticket)</option>
                  {monthlySummary.days.map((d) => (
                    <option key={d.dateIso} value={d.dateIso}>
                      {d.dateLabel} ({d.tickets} tk — {d.ticketCodes})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="text-slate-500">Layout pagina A4:</span>
                <button
                  type="button"
                  onClick={() => setTicketLayout("4perPage")}
                  className={`rounded-lg px-3 py-1.5 ${
                    ticketLayout === "4perPage"
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  4 Ticket per A4 (2×2)
                </button>
                <button
                  type="button"
                  onClick={() => setTicketLayout("1perPage")}
                  className={`rounded-lg px-3 py-1.5 ${
                    ticketLayout === "1perPage"
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  1 Ticket per A4 (come VBA)
                </button>
              </div>
            </div>

            {/* Summary preview */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 text-base font-bold text-slate-900">
                Riepilogo Mensile (Riep.Mese)
              </h3>
              <PizzaSummaryPrint summary={monthlySummary} />
            </div>

            {/* Ticket preview (first 8) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 text-base font-bold text-slate-900">
                Anteprima Scontrini ({printableTickets.length} selezionati)
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {printableTickets.slice(0, 8).map((t) => (
                  <PizzaReceiptCard key={t.ticketCode} ticket={t} layout="4perPage" />
                ))}
              </div>
              {printableTickets.length > 8 && (
                <p className="mt-4 text-center text-xs text-slate-500">
                  Visualizzati i primi 8 scontrini in anteprima; cliccando &quot;Stampa / PDF Scontrini&quot; verranno stampati tutti i {printableTickets.length} scontrini selezionati.
                </p>
              )}
            </div>
          </section>
        )}
      </main>

      {/* PRINT-ONLY AREA */}
      <div className="hidden print-only">
        {printMode === "summary" && monthlySummary && (
          <PizzaSummaryPrint summary={monthlySummary} />
        )}

        {printMode === "tickets" &&
          ticketPages.map((page, pageIdx) => (
            <div
              key={pageIdx}
              className={`${
                ticketLayout === "4perPage"
                  ? "grid grid-cols-2 gap-3"
                  : "flex justify-center"
              } ${pageIdx < ticketPages.length - 1 ? "page-break" : ""}`}
            >
              {page.map((t) => (
                <PizzaReceiptCard
                  key={t.ticketCode}
                  ticket={t}
                  layout={ticketLayout}
                />
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
