import {
  ArrowRight,
  BarChart3,
  CreditCard,
  FileSpreadsheet,
  Hotel,
  Pizza,
} from "lucide-react";
import { PonReminderCard } from "../components/PonReminderCard";
import type { AccountingSubView } from "../AccountingDashboard";

interface AccountingHomeViewProps {
  onNavigate: (sub: AccountingSubView) => void;
  onOpenPayments?: () => void;
}

export function AccountingHomeView({ onNavigate, onOpenPayments }: AccountingHomeViewProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-slate-900">
            Contabilità &amp; Fiscale — Flower Power
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Suite locale integrata: emissione scontrini Village e Pizza (A4 2×2), bilancio mensile pizzeria con sync Telegram/Google Sheet e checklist Monthly Accounting Pon.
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
            Fornitori imponibili, residuo mensile su Supabase, pagamenti Ksher/Omise da Drive, generazione cronologica scontrini A4 2×2 (VAT 7%) ed export Excel.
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
            Import CSV Loyverse &amp; KPSR, riconciliazione bancaria, tagli % Cash (3/1) e Card (1/1), accorpamento ≤ 22 righe e generatore ticket mancanti (Ice 50 ฿/kg).
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Stampa A4 2×2 &amp; Archivio Drive automatico
          </div>
        </button>

        {/* Card 3: Accounting Pizza */}
        <button
          type="button"
          id="acc-card-accounting-pizza"
          onClick={() => onNavigate("accounting-pizza")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-amber-400 hover:shadow-md md:col-span-2 cursor-pointer"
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
            Costi multi-metodo, incassi HotSpring + agenzie (Lineman / Shopee), anagrafica staff &amp; stipendi, storico YoY 2025/2026 su Supabase, archivio piatti e sync bidirezionale con Mini App Telegram / Google Sheet.
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            Sync bidirezionale Telegram &amp; Google Sheet attivo
          </div>
        </button>

        {/* Card 4: Monthly Accounting Pon */}
        <PonReminderCard onOpenPon={() => onNavigate("pon")} />
      </div>
    </div>
  );
}
