import { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  HardDriveDownload,
  Loader2,
  FolderOpen,
  Zap,
} from "lucide-react";
import { OnlinePayment } from "../lib/accounting/types";
import { parseKsherCsvToPayments } from "../lib/accounting/csvParser";

interface KsherCsvUploaderProps {
  year: number;
  month: number;
  payments: OnlinePayment[];
  onChange: (next: OnlinePayment[]) => void;
}

export function KsherCsvUploader({
  year,
  month,
  payments,
  onChange,
}: KsherCsvUploaderProps) {
  const [status, setStatus] = useState<string>("");
  const [reconciliationBadge, setReconciliationBadge] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [loadingLive, setLoadingLive] = useState(false);
  const [driveCsvFiles, setDriveCsvFiles] = useState<string[]>([]);

  const periodLabel = `${year}-${String(month).padStart(2, "0")}`;

  useEffect(() => {
    fetch(`/api/acc/drive-accounting?year=${year}&month=${month}&action=list-csv`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.csvFiles)) setDriveCsvFiles(d.csvFiles);
        else setDriveCsvFiles([]);
      })
      .catch(() => setDriveCsvFiles([]));
  }, [year, month]);

  async function handleLoadLivePayments() {
    setLoadingLive(true);
    setError("");
    setStatus("");
    setReconciliationBadge("");

    try {
      const res = await fetch(`/api/acc/live-payments?year=${year}&month=${month}`, {
        cache: "no-store",
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || `Errore caricamento pagamenti live per ${periodLabel}.`);
        return;
      }

      const loaded: OnlinePayment[] = data.payments || [];
      onChange(loaded);
      setReconciliationBadge(data.reconciliationStatus || "");
      const kCount = data.counts?.ksher ?? 0;
      const oCount = data.counts?.omise ?? 0;
      const warnSuffix =
        Array.isArray(data.warnings) && data.warnings.length > 0
          ? ` (Nota: ${data.warnings.join(" · ")})`
          : "";
      setStatus(
        `Caricati live ${loaded.length} pagamenti da Pagamenti FP (${periodLabel}): ${kCount} Ksher + ${oCount} Omise.${warnSuffix}`
      );
    } catch (err) {
      setError(`Errore caricamento live: ${String(err)}`);
    } finally {
      setLoadingLive(false);
    }
  }

  async function handleLoadFromDrive() {
    setLoadingDrive(true);
    setError("");
    setStatus("");
    setReconciliationBadge("");

    try {
      const res = await fetch(`/api/acc/drive-accounting?year=${year}&month=${month}`);
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || `Nessun file trovato su Google Drive per ${periodLabel}.`);
        return;
      }

      const loaded: OnlinePayment[] = data.payments || [];
      onChange(loaded);
      setReconciliationBadge(data.reconciliationStatus || "");
      setStatus(
        `Caricati ${loaded.length} pagamenti online da Google Drive (${periodLabel}): Ksher + Omise.`
      );
    } catch (err) {
      setError(`Errore caricamento da Google Drive: ${String(err)}`);
    } finally {
      setLoadingDrive(false);
    }
  }

  async function handleLoadSpecificDriveCsv(fileName: string) {
    setError("");
    setStatus("");
    try {
      const res = await fetch("/api/acc/drive-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "read-csv", year, month, fileName }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Impossibile leggere ${fileName}`);
        return;
      }
      const loaded: OnlinePayment[] = data.payments || [];
      onChange(loaded);
      setStatus(`Caricati ${loaded.length} pagamenti da "${fileName}".`);
    } catch (err) {
      setError(`Errore lettura CSV: ${String(err)}`);
    }
  }

  async function handleOpenDriveFolder() {
    setError("");
    try {
      const res = await fetch("/api/acc/drive-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "open-folder", year, month }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(
          data.error ||
            "Cartella Google Drive non trovata su questo PC. Verifica che Google Drive per Desktop sia avviato e connesso."
        );
      }
    } catch (err) {
      setError(`Impossibile aprire la cartella Google Drive: ${String(err)}`);
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError("");
    setStatus("");

    try {
      const text = await file.text();
      const parsed = parseKsherCsvToPayments(text);

      if (parsed.length > 0) {
        onChange(parsed);
        setStatus(`Caricati ${parsed.length} pagamenti online da "${file.name}".`);
      } else {
        setError(
          "Nessuna riga valida trovata nel CSV. Verifica che ci siano almeno Data e Importo (oppure inserisci le righe manualmente)."
        );
      }
    } catch (err) {
      setError(`Errore nella lettura del file CSV: ${String(err)}`);
    } finally {
      e.target.value = "";
    }
  }

  function addManualRow() {
    onChange([
      ...payments,
      {
        id: `manual-${Date.now()}`,
        date: `${year}-${String(month).padStart(2, "0")}-01`,
        amount: 0,
        description: "Ksher Online Payment",
        source: "Ksher",
      },
    ]);
  }

  function updateRow(id: string, patch: Partial<OnlinePayment>) {
    onChange(payments.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removeRow(id: string) {
    onChange(payments.filter((p) => p.id !== id));
  }

  const totalOnline = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Pagamenti Avvenuti Online (Google Drive / CSV Ksher &amp; Omise)
          </h3>
          <p className="text-sm text-slate-600">
            Carica in 1 clic da <strong>Google Drive ({periodLabel})</strong> oppure scegli uno dei file CSV trovati nella cartella.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="village-load-live-payments-btn"
            type="button"
            onClick={handleLoadLivePayments}
            disabled={loadingLive || loadingDrive}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
            title="Legge in tempo reale Ksher (Supabase / riconciliati) + Omise senza aspettare il cron mensile"
          >
            {loadingLive ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Zap className="h-4 w-4" />
            )}
            <span>Carica Live (Pagamenti FP)</span>
          </button>

          <button
            type="button"
            onClick={handleLoadFromDrive}
            disabled={loadingDrive || loadingLive}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition"
          >
            {loadingDrive ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HardDriveDownload className="h-4 w-4" />
            )}
            <span>Carica da Drive ({periodLabel})</span>
          </button>

          <button
            type="button"
            onClick={handleOpenDriveFolder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            title="Apri la cartella del mese in Esplora File di Windows"
          >
            <FolderOpen className="h-4 w-4 text-amber-600" />
            <span>Apri Cartella</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 transition">
            <FileSpreadsheet className="h-4 w-4" />
            <span>Carica CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Quick clickable CSV files found in the month's Drive folder */}
      {driveCsvFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 border border-slate-200">
          <span className="text-xs font-semibold text-slate-500">
            CSV trovati in {periodLabel}:
          </span>
          {driveCsvFiles.map((fn) => (
            <button
              key={fn}
              type="button"
              onClick={() => handleLoadSpecificDriveCsv(fn)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-amber-400 hover:bg-amber-50 transition"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              {fn}
            </button>
          ))}
        </div>
      )}

      {status && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 border border-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{status}</span>
          </div>
          {reconciliationBadge && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                reconciliationBadge === "bank_reconciled"
                  ? "bg-emerald-200 text-emerald-900"
                  : "bg-amber-200 text-amber-900"
              }`}
            >
              {reconciliationBadge === "bank_reconciled"
                ? "Ksher Riconciliato Banca"
                : "Ksher Provvisorio (solo sito)"}
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 border border-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
              <th className="py-2 pr-2">Canale</th>
              <th className="py-2 pr-2">Data</th>
              <th className="py-2 pr-2">Importo Lordo (฿)</th>
              <th className="py-2 pr-2">Descrizione / Cliente</th>
              <th className="py-2 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="py-2 pr-2">
                  <select
                    value={p.source}
                    onChange={(e) => updateRow(p.id, { source: e.target.value })}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold"
                  >
                    <option value="Ksher">Ksher</option>
                    <option value="Omise">Omise</option>
                  </select>
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="date"
                    value={p.date}
                    onChange={(e) => updateRow(p.id, { date: e.target.value })}
                    className="rounded-md border border-slate-300 px-2 py-1 text-sm"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="number"
                    step="0.01"
                    value={p.amount}
                    onChange={(e) =>
                      updateRow(p.id, { amount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-32 rounded-md border border-slate-300 px-2 py-1 text-sm font-medium"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="text"
                    value={p.description}
                    onChange={(e) => updateRow(p.id, { description: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                  />
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => removeRow(p.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Rimuovi riga"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-slate-400">
                  Nessun pagamento online caricato. Premi &quot;Carica da Drive ({periodLabel})&quot; oppure seleziona un CSV.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={addManualRow}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Aggiungi pagamento online
        </button>

        <div className="text-sm font-semibold text-slate-800">
          Totale Online:{" "}
          <span className="text-amber-600">
            ฿{totalOnline.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>
    </div>
  );
}
