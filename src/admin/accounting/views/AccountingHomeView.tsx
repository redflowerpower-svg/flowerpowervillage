import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  Hotel,
  Loader2,
  Pizza,
  Send,
  Smartphone,
  Zap,
} from "lucide-react";
import { PonReminderCard } from "../components/PonReminderCard";
import type { AccountingSubView } from "../AccountingDashboard";

interface AutopilotStep {
  id: string;
  label: string;
  status: "done" | "skipped" | "needs_setup" | "error";
  detail: string;
}

interface AutopilotReport {
  period: string;
  year: number;
  month: number;
  force: boolean;
  ranAt: string;
  steps: AutopilotStep[];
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

function getDefaultPrevMonth() {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { year: prev.getFullYear(), month: prev.getMonth() + 1 };
}

interface AccountingHomeViewProps {
  onNavigate: (sub: AccountingSubView) => void;
  onOpenPayments?: () => void;
  gmailBridgeConfigured?: boolean;
}

export function AccountingHomeView({
  onNavigate,
  onOpenPayments,
  gmailBridgeConfigured,
}: AccountingHomeViewProps) {
  const defaults = getDefaultPrevMonth();
  const [apYear, setApYear] = useState<number>(defaults.year);
  const [apMonth, setApMonth] = useState<number>(defaults.month);
  const [running, setRunning] = useState<boolean>(false);
  const [report, setReport] = useState<AutopilotReport | null>(null);
  const [apError, setApError] = useState<string>("");
  const [sendingTg, setSendingTg] = useState<boolean>(false);
  const [tgNotice, setTgNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const periodKey = `${apYear}-${String(apMonth).padStart(2, "0")}`;

  const handleSendTelegramChecklist = useCallback(async () => {
    setSendingTg(true);
    setTgNotice(null);
    try {
      const res = await fetch("/api/acc/monthly-reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: apYear, month: apMonth }),
      });
      const data = (await res.json()) as { ok?: boolean; telegramSent?: boolean; error?: string };
      if (!res.ok || !data.telegramSent) {
        setTgNotice({ ok: false, text: data.error || "Invio Telegram non riuscito." });
        return;
      }
      setTgNotice({ ok: true, text: `Checklist ${periodKey} inviata su Telegram (topic Report).` });
    } catch (err) {
      setTgNotice({
        ok: false,
        text: err instanceof Error ? err.message : "Errore invio Telegram.",
      });
    } finally {
      setSendingTg(false);
    }
  }, [apYear, apMonth, periodKey]);

  const runAutopilot = useCallback(
    async (force: boolean) => {
      setRunning(true);
      setApError("");
      try {
        const res = await fetch("/api/acc/autopilot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ year: apYear, month: apMonth, force }),
        });
        const data = (await res.json()) as AutopilotReport & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Errore Auto-Pilot mensile.");
        }
        setReport(data);
        try {
          sessionStorage.setItem(`fp_acc_autopilot_ran_${periodKey}`, "1");
        } catch {
          // ignore storage errors
        }
      } catch (err) {
        setApError(err instanceof Error ? err.message : "Errore Auto-Pilot.");
      } finally {
        setRunning(false);
      }
    },
    [apYear, apMonth, periodKey]
  );

  // Automatic non-destructive run ONCE per browser session for the selected month
  useEffect(() => {
    let alreadyRan = false;
    try {
      alreadyRan = sessionStorage.getItem(`fp_acc_autopilot_ran_${periodKey}`) === "1";
    } catch {
      alreadyRan = false;
    }
    if (!alreadyRan) {
      void runAutopilot(false);
    }
  }, [periodKey, runAutopilot]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">
            Contabilità &amp; Fiscale — Flower Power
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Suite locale integrata con Auto-Pilot mensile: Ksher, Loyverse API, K-Shop (7820), LINE MAN, ShopeeFood, stampa A4 2×2 e sync Telegram.
          </p>
        </div>

        {onOpenPayments && (
          <button
            type="button"
            id="accounting-synergy-payments-btn"
            onClick={onOpenPayments}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
          >
            <CreditCard className="h-4 w-4 text-amber-600" />
            <span>Apri Centro Pagamenti (Ksher / Omise)</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Auto-Pilot Mensile Card */}
      <section
        id="accounting-autopilot-card"
        className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/60 p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                Auto-Pilot Mensile ({periodKey})
              </h3>
              <p className="text-xs text-slate-600">
                All&apos;apertura completa automaticamente solo i dati mancanti (senza sovrascrivere nulla).
                {!gmailBridgeConfigured && " (Attiva Gmail Bridge per includere K-Shop, LINE MAN e ShopeeFood.)"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Mese Auto-Pilot"
              value={apMonth}
              onChange={(e) => setApMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
            >
              {MONTHS_IT.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Anno Auto-Pilot"
              value={apYear}
              onChange={(e) => setApYear(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
            >
              {[2025, 2026, 2027, 2028].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              id="autopilot-send-telegram-btn"
              type="button"
              disabled={sendingTg}
              onClick={() => void handleSendTelegramChecklist()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {sendingTg ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5 text-sky-600" />
              )}
              <span>{sendingTg ? "Invio..." : "Invia Checklist Telegram"}</span>
            </button>
            <button
              id="autopilot-force-sync-btn"
              type="button"
              disabled={running}
              onClick={() => void runAutopilot(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              <span>{running ? "Sincronizzazione..." : "Forza Sync Mese"}</span>
            </button>
          </div>
        </div>

        {tgNotice && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
              tgNotice.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {tgNotice.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{tgNotice.text}</span>
          </div>
        )}

        {apError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{apError}</span>
          </div>
        )}

        {report && report.steps.length > 0 && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {report.steps.map((st) => {
              const style =
                st.status === "done"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : st.status === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : st.status === "needs_setup"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-slate-200 bg-white text-slate-700";
              return (
                <div key={st.id} className={`rounded-xl border px-3 py-2 text-xs ${style}`}>
                  <div className="flex items-center gap-1.5 font-bold">
                    {st.status === "done" && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                    {st.status === "skipped" && <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                    {(st.status === "error" || st.status === "needs_setup") && (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="truncate">{st.label}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-85">{st.detail}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Card 1: Tickets Flower Power Village */}
        <button
          type="button"
          id="acc-card-village"
          onClick={() => onNavigate("village")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-emerald-400 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Hotel className="h-6 w-6" />
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-emerald-600" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-slate-900">
            Tickets — Flower Power Village
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Fornitori imponibili, residuo mensile su Supabase, pagamenti Ksher/Omise live o da Drive, scontrini A4 2×2 (VAT 7%) ed export Excel.
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Listino 91 piatti &amp; Residui su Supabase
          </div>
        </button>

        {/* Card 2: Tickets Flower Power Pizza */}
        <button
          type="button"
          id="acc-card-pizza-tickets"
          onClick={() => onNavigate("pizza")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-red-400 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-700">
              <Pizza className="h-6 w-6" />
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-red-600" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-slate-900">
            Tickets — Flower Power Pizza
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Download live Loyverse API + KPSR da Gmail, riconciliazione bancaria, tagli % Cash (3/1) e Card (1/1), accorpamento ≤ 22 righe e mancanti (Ice 50 ฿/kg).
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Stampa A4 2×2 &amp; Archivio Drive automatico
          </div>
        </button>

        {/* Card 3: Accounting Village */}
        <button
          type="button"
          id="acc-card-accounting-village"
          onClick={() => onNavigate("accounting-village")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-teal-400 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
              <Building2 className="h-6 w-6" />
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-teal-600" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-slate-900">
            Accounting — Flower Power Village (Koh Phayam)
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Bilancio stagionale (ex File 02), prenotazioni FP/GH/JV (ex File 01), costi, energia 17 contatori, staff e fatture partner PON/WEE/SPA.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
              <Building2 className="h-3.5 w-3.5" />
              Supabase acc_village_* &amp; Storico 2016–2026
            </span>
            <a
              id="acc-home-open-mobile-pwa"
              href="/fp-village-accounting"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 transition"
            >
              <Smartphone className="h-3 w-3" />
              <span>App Mobile (/fp-village-accounting)</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </button>

        {/* Card 4: Accounting Pizza */}
        <button
          type="button"
          id="acc-card-accounting-pizza"
          onClick={() => onNavigate("accounting-pizza")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-amber-400 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <BarChart3 className="h-6 w-6" />
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-amber-600" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-slate-900">
            Accounting — Flower Power Pizza (Ranong)
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Costi multi-metodo, incassi HotSpring live da Loyverse API, agenzie reali da Gmail (LINE MAN &amp; ShopeeFood), staff &amp; stipendi e sync Telegram.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              Sync bidirezionale Telegram &amp; Google Sheet attivo
            </span>
            <a
              id="acc-home-open-pizza-mobile-pwa"
              href="/fp-pizza-accounting"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 transition"
            >
              <Smartphone className="h-3 w-3" />
              <span>App Mobile (/fp-pizza-accounting)</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </button>

        {/* Card 4: Monthly Accounting Pon */}
        <PonReminderCard onOpenPon={() => onNavigate("pon")} />
      </div>
    </div>
  );
}
