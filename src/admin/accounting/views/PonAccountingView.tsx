import { useCallback, useEffect, useState } from "react";
import type { AccountingSubView } from "../AccountingDashboard";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  FolderOpen,
  FolderSync,
  KeyRound,
  Lock,
  RefreshCw,
  Tag,
  Unlock,
  Upload,
} from "lucide-react";
import type { PonMonthStatus, PonSlotStatus, PonUploadSlot } from "../lib/pon/types";

const MONTHS = [
  { value: 1, label: "Gennaio (JAN)" },
  { value: 2, label: "Febbraio (FEB)" },
  { value: 3, label: "Marzo (MAR)" },
  { value: 4, label: "Aprile (APR)" },
  { value: 5, label: "Maggio (MAY)" },
  { value: 6, label: "Giugno (JUN)" },
  { value: 7, label: "Luglio (JUL)" },
  { value: 8, label: "Agosto (AUG)" },
  { value: 9, label: "Settembre (SEP)" },
  { value: 10, label: "Ottobre (OCT)" },
  { value: 11, label: "Novembre (NOV)" },
  { value: 12, label: "Dicembre (DEC)" },
];

function getDefaultPeriod(): { year: number; month: number } {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { year: prev.getFullYear(), month: prev.getMonth() + 1 };
}

export function PonAccountingView({ onNavigate }: { onNavigate: (sub: AccountingSubView) => void }) {
  const initial = getDefaultPeriod();
  const [year, setYear] = useState<number>(initial.year);
  const [month, setMonth] = useState<number>(initial.month);
  const [status, setStatus] = useState<PonMonthStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [kpsrPassword, setKpsrPassword] = useState<string>("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadStatus = useCallback(async (y: number, m: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/acc/pon-accounting?year=${y}&month=${m}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore nel caricamento stato.");
      }
      setStatus(data as PonMonthStatus);
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore di connessione.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus(year, month);
  }, [year, month, loadStatus]);

  async function handleUpload(slot: PonUploadSlot, file: File) {
    setBusyAction(`upload-${slot}`);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("year", String(year));
      fd.append("month", String(month));
      fd.append("slot", slot);
      if (slot === "kpsr" && kpsrPassword.trim()) {
        fd.append("password", kpsrPassword.trim());
      }
      fd.append("file", file);

      const res = await fetch("/api/acc/pon-accounting", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore durante il salvataggio del file.");
      }
      setStatus(data.status as PonMonthStatus);
      setMessage({
        type: "ok",
        text: data.unlockedPdf
          ? `File "${data.fileName}" salvato e sbloccato (password rimossa)!`
          : `File "${data.fileName}" salvato nella cartella di Pon.`,
      });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore upload.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUnlockExistingPdf(slot: PonUploadSlot, fileName?: string) {
    setBusyAction(`unlock-${slot}`);
    setMessage(null);
    const pwd = slot === "kpsr" ? kpsrPassword.trim() || undefined : undefined;
    try {
      const res = await fetch("/api/acc/pon-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unlock-pdf",
          slot,
          year,
          month,
          fileName,
          password: pwd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossibile rimuovere la password.");
      }
      setStatus(data.status as PonMonthStatus);
      const count = data.unlockResult?.unlockedFiles?.length || 0;
      setMessage({
        type: "ok",
        text:
          count > 0
            ? `Password rimossa con successo su: ${data.unlockResult.unlockedFiles.join(", ")}`
            : "Il file era già sbloccato senza password.",
      });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore sblocco PDF.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportKbankFromGmail(slot: "fpp_bank" | "fpv_bank") {
    setBusyAction(`gmail-${slot}`);
    setMessage(null);
    try {
      const res = await fetch("/api/acc/gmail-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import-kbank",
          year,
          month,
          slot,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore import estratto KBank da Gmail.");
      }
      setStatus(data.status as PonMonthStatus);
      const saved: string[] = data.result?.savedFiles || [];
      const unlocked: string[] = data.result?.unlockedFiles || [];
      if (saved.length > 0) {
        setMessage({
          type: "ok",
          text: `Estratto KBank importato da Gmail: ${saved.join(", ")}${unlocked.length > 0 ? " (sbloccato automaticamente)" : ""}.`,
        });
      } else {
        setMessage({
          type: "err",
          text: `Nessun estratto KBank trovato in Gmail per ${slot === "fpp_bank" ? "FPP (782-0)" : "FPV (786-7)"}. Verifica l'inoltro da redflowerpower@gmail.com o clicca "Send to Email" su K BIZ.`,
        });
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore Gmail Bridge KBank.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportKpsrFromGmail() {
    setBusyAction("gmail-kpsr");
    setMessage(null);
    try {
      const res = await fetch("/api/acc/gmail-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import-kshop",
          year,
          month,
          ...(kpsrPassword.trim() ? { password: kpsrPassword.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore import KPSR da Gmail.");
      }
      setStatus(data.status as PonMonthStatus);
      if (data.result?.found) {
        setMessage({
          type: "ok",
          text: `K-Shop importato da Gmail${data.result.pdfFileName ? `: ${data.result.pdfFileName} (sbloccato)` : ""}${data.result.csvFileName ? ` + CSV ${data.result.csvFileName}` : ""}.`,
        });
      } else {
        setMessage({
          type: "err",
          text: "Nessuna email K-Shop trovata in Gmail per questo mese.",
        });
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore Gmail Bridge.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncKsher() {
    setBusyAction("sync-ksher");
    setMessage(null);
    try {
      const res = await fetch("/api/acc/pon-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync-ksher",
          year,
          month,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore sincronizzazione PDF Ksher.");
      }
      setStatus(data.status as PonMonthStatus);
      const copied = data.syncResult?.copied || [];
      const missing = data.syncResult?.missingInSource || [];
      if (copied.length > 0) {
        setMessage({
          type: "ok",
          text: `PDF Ksher sincronizzato automaticamente da Pagamenti FP: ${copied.join(", ")}`,
        });
      } else {
        setMessage({
          type: "err",
          text: `PDF Ksher non trovato nella cartella Village Drive (${missing.join(", ")}).`,
        });
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore sincronizzazione Ksher.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncTickets(target: "village" | "pizza" | "all") {
    setBusyAction(`sync-${target}`);
    setMessage(null);
    try {
      const res = await fetch("/api/acc/pon-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync-tickets",
          year,
          month,
          target,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore sincronizzazione ticket.");
      }
      setStatus(data.status as PonMonthStatus);
      const copied = data.syncResult?.copied || [];
      const missing = data.syncResult?.missingInSource || [];
      if (copied.length > 0 && missing.length === 0) {
        setMessage({
          type: "ok",
          text: `Copiati ${copied.length} PDF nella cartella di Pon: ${copied.join(", ")}`,
        });
      } else if (copied.length > 0 && missing.length > 0) {
        setMessage({
          type: "ok",
          text: `Copiati ${copied.length} file. Mancano ancora nella cartella di origine: ${missing.join(", ")}`,
        });
      } else {
        setMessage({
          type: "err",
          text: `Nessun PDF trovato nelle cartelle sorgente (${missing.join(", ")}). Genera prima i ticket!`,
        });
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore sincronizzazione.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOpenFolder() {
    setBusyAction("open-folder");
    try {
      await fetch("/api/acc/pon-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "open-folder", year, month }),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenameExisting() {
    setBusyAction("rename-existing");
    setMessage(null);
    try {
      const res = await fetch("/api/acc/pon-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename-existing", year, month }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Errore durante la rinomina.");
      }
      setStatus(data.status as PonMonthStatus);
      const count = data.renameResult?.renamed?.length || 0;
      setMessage({
        type: "ok",
        text:
          count > 0
            ? `Rinominati ${count} file nello standard Pon!`
            : "Tutti i file hanno già il nome standard Pon.",
      });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Errore rinomina.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const progressPct = status ? Math.round((status.completedCount / status.totalCount) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onNavigate("home")} id="pon-back-home-link" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100" aria-label="Torna alla Home">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Monthly Accounting Pon</h1>
              <p className="text-xs text-slate-500">
                Raccolta mensile completa per il commercialista (estratti conto, Ksher, Kshop senza password, Tickets &amp; Summary)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="pon-month-select" className="sr-only">
              Mese di riferimento
            </label>
            <select
              id="pon-month-select"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <label htmlFor="pon-year-select" className="sr-only">
              Anno di riferimento
            </label>
            <select
              id="pon-year-select"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800"
            >
              {[2025, 2026, 2027, 2028].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              id="pon-refresh-btn"
              type="button"
              onClick={() => loadStatus(year, month)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Aggiorna
            </button>

            <button
              id="pon-open-folder-btn"
              type="button"
              onClick={handleOpenFolder}
              disabled={busyAction === "open-folder"}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Apri Cartella Drive
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Stato & Promemoria */}
        {status && (
          <section
            aria-label="Riepilogo avanzamento mensile"
            className={`rounded-2xl border p-5 shadow-sm ${
              status.allReady
                ? "border-emerald-300 bg-emerald-50"
                : "border-amber-300 bg-amber-50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {status.allReady ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-600" />
                  )}
                  <h2 className="text-base font-bold text-slate-900">
                    Cartella: {status.ponFolderName} — {status.completedCount} / {status.totalCount}{" "}
                    documenti pronti
                  </h2>
                </div>
                <p className="text-xs text-slate-700">
                  Percorso Google Drive:{" "}
                  <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                    {status.ponPeriodFolder}
                  </code>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {status.hasLegacyNames && (
                  <button
                    id="pon-rename-existing-btn"
                    type="button"
                    onClick={handleRenameExisting}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
                  >
                    <Tag className="h-4 w-4" />
                    {busyAction === "rename-existing"
                      ? "Rinomina in corso..."
                      : "Rinomina file esistenti"}
                  </button>
                )}

                <button
                  id="pon-sync-all-btn"
                  type="button"
                  onClick={() => handleSyncTickets("all")}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <FolderSync className="h-4 w-4" />
                  {busyAction === "sync-all"
                    ? "Sincronizzazione..."
                    : "Sincronizza Tickets & Summary (Village + Pizza)"}
                </button>
              </div>
            </div>

            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full transition-all duration-300 ${
                  status.allReady ? "bg-emerald-500" : "bg-amber-500"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </section>
        )}

        {message && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
              message.type === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-rose-300 bg-rose-50 text-rose-900"
            }`}
          >
            {message.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{message.text}</span>
          </div>
        )}

        {/* Checklist 6 blocchi */}
        {status && (
          <section aria-label="Checklist documenti mensili" className="grid gap-5 md:grid-cols-2">
            {status.slots.map((slot: PonSlotStatus) => {
              const isKpsr = slot.id === "kpsr";
              const isSync = slot.kind === "sync";

              return (
                <article
                  key={slot.id}
                  id={`pon-slot-${slot.id}`}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm ${
                    slot.ready
                      ? "border-emerald-200"
                      : slot.passwordProtected
                      ? "border-rose-300"
                      : "border-slate-200"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{slot.label}</h3>
                        <p className="mt-1 text-xs text-slate-600">{slot.description}</p>
                      </div>

                      {slot.ready ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pronto
                        </span>
                      ) : slot.passwordProtected ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                          <Lock className="h-3.5 w-3.5" />
                          Protetto
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                          Mancante
                        </span>
                      )}
                    </div>

                    {/* File trovati nella cartella Pon */}
                    {!isSync && (
                      <div className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                        {slot.id === "ksher" && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span
                              className={`rounded px-1.5 py-0.5 font-bold ${
                                slot.sourceSyncExists
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {slot.sourceSyncExists
                                ? `Origine Pagamenti FP OK: ${slot.sourceSyncFileName}`
                                : "PDF cron non ancora presente in Village Drive"}
                            </span>
                          </div>
                        )}
                        {slot.filesInPon.length > 0 ? (
                          <ul className="space-y-1.5 text-xs">
                            {slot.filesInPon.map((fname) => (
                              <li key={fname} className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 font-medium text-slate-800 break-all">
                                  <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  {fname}
                                </span>
                                {(isKpsr || slot.id === "fpp_bank" || slot.id === "fpv_bank") && slot.passwordProtected && (
                                  <button
                                    id={`pon-unlock-existing-${slot.id}-btn`}
                                    type="button"
                                    onClick={() => handleUnlockExistingPdf(slot.id as PonUploadSlot, fname)}
                                    disabled={busyAction !== null}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    <Unlock className="h-3 w-3" />
                                    {isKpsr ? "Rimuovi Password" : "Rimuovi Password"}
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-500">
                            Nessun file presente. Verrà salvato come:{" "}
                            <span className="font-semibold text-slate-700">{slot.targetFileName}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {/* Dettaglio Tickets & Summary */}
                    {isSync && slot.ticketFiles && (
                      <div className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                        {slot.ticketFiles.map((tf) => (
                          <div
                            key={tf.fileName}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-medium text-slate-800 break-all">
                              {tf.ponFileName}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  tf.existsInSource
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {tf.existsInSource ? "Origine OK" : "Non generato"}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  tf.existsInPon
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {tf.existsInPon ? "In Pon ✓" : "Da copiare"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Azioni card */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    {!isSync ? (
                      <>
                        {isKpsr && (
                          <div className="flex items-center gap-1.5">
                            <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                            <label htmlFor="pon-kpsr-password" className="text-xs text-slate-600">
                              Password:
                            </label>
                            <input
                              id="pon-kpsr-password"
                              type="text"
                              value={kpsrPassword}
                              onChange={(e) => setKpsrPassword(e.target.value)}
                              className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs font-mono font-bold text-slate-800"
                            />
                          </div>
                        )}

                        {isKpsr && (
                          <button
                            id="pon-sync-kpsr-gmail-btn"
                            type="button"
                            onClick={handleImportKpsrFromGmail}
                            disabled={busyAction !== null}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <FolderSync className="h-3.5 w-3.5" />
                            {busyAction === "gmail-kpsr"
                              ? "Download & sblocco..."
                              : "Importa & Sblocca da Gmail"}
                          </button>
                        )}

                        {(slot.id === "fpp_bank" || slot.id === "fpv_bank") && (
                          <button
                            id={`pon-sync-${slot.id}-gmail-btn`}
                            type="button"
                            onClick={() => handleImportKbankFromGmail(slot.id as "fpp_bank" | "fpv_bank")}
                            disabled={busyAction !== null}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <FolderSync className="h-3.5 w-3.5" />
                            {busyAction === `gmail-${slot.id}`
                              ? "Download & sblocco..."
                              : "Importa & Sblocca da Gmail"}
                          </button>
                        )}

                        {slot.id === "ksher" && slot.sourceSyncExists && (
                          <button
                            id="pon-sync-ksher-btn"
                            type="button"
                            onClick={handleSyncKsher}
                            disabled={busyAction !== null}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <FolderSync className="h-3.5 w-3.5" />
                            {busyAction === "sync-ksher"
                              ? "Sincronizzazione..."
                              : "Sincronizza da Pagamenti FP"}
                          </button>
                        )}

                        <label
                          htmlFor={`pon-upload-${slot.id}`}
                          className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {busyAction === `upload-${slot.id}`
                            ? "Caricamento..."
                            : slot.filesInPon.length > 0
                            ? "Carica / Sostituisci PDF"
                            : "Carica PDF"}
                          <input
                            id={`pon-upload-${slot.id}`}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="hidden"
                            disabled={busyAction !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleUpload(slot.id as PonUploadSlot, file);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </>
                    ) : (
                      <div className="flex w-full items-center justify-between gap-2">
                        <button type="button" onClick={() => onNavigate(slot.id === "village_tickets" ? "village" : "pizza")} className="text-xs font-semibold text-indigo-600 hover:underline">
                          Apri generatore {slot.id === "village_tickets" ? "Village" : "Pizza"} →
                        </button>
                        <button
                          id={`pon-sync-${slot.id}-btn`}
                          type="button"
                          onClick={() =>
                            handleSyncTickets(slot.id === "village_tickets" ? "village" : "pizza")
                          }
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          <FolderSync className="h-3.5 w-3.5" />
                          Sincronizza PDF
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {status && status.otherFilesInPon.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Altri file presenti nella cartella: </span>
            {status.otherFilesInPon.join(", ")}
          </section>
        )}
      </main>
    </div>
  );
}
