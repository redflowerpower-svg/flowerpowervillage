import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BarChart3,
  Building2,
  Database,
  FolderCheck,
  HardDrive,
  Home,
  Hotel,
  Loader2,
  Lock,
  Pizza,
  RefreshCw,
  Zap,
} from "lucide-react";
import "./accounting-print.css";
import { AccountingHomeView } from "./views/AccountingHomeView";
import { VillageTicketsView } from "./views/VillageTicketsView";
import { VillageListinoView } from "./views/VillageListinoView";
import { PizzaTicketsView } from "./views/PizzaTicketsView";
import { AccountingPizzaView } from "./views/AccountingPizzaView";
import { AccountingVillageView } from "./views/AccountingVillageView";
import { PonAccountingView } from "./views/PonAccountingView";

export type AccountingSubView =
  | "home"
  | "village"
  | "listino"
  | "pizza"
  | "accounting-village"
  | "accounting-pizza"
  | "pon";

interface LocalStatus {
  localMode: boolean;
  environment: string;
  driveMounted?: boolean;
  sheetSyncEnabled?: boolean;
  supabaseConnected?: boolean;
  loyverseConfigured?: boolean;
  gmailBridgeConfigured?: boolean;
  message?: string;
}

const VALID_SUBS = new Set<AccountingSubView>([
  "home",
  "village",
  "listino",
  "pizza",
  "accounting-village",
  "accounting-pizza",
  "pon",
]);

interface AccountingDashboardProps {
  onBackToGateway?: () => void;
  onOpenPayments?: () => void;
}

export function AccountingDashboard({
  onBackToGateway,
  onOpenPayments,
}: AccountingDashboardProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const rawSub = searchParams.get("sub") as AccountingSubView | null;
  const activeSub: AccountingSubView = rawSub && VALID_SUBS.has(rawSub) ? rawSub : "home";

  const handleNavigate = (sub: AccountingSubView) => {
    const next = new URLSearchParams(searchParams);
    next.set("dept", "accounting");
    if (sub === "home") next.delete("sub");
    else next.set("sub", sub);
    setSearchParams(next);
  };

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    fetch("/api/acc/status", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return { localMode: false, environment: "online" } as LocalStatus;
        return (await res.json()) as LocalStatus;
      })
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatus({ localMode: false, environment: "offline" });
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (checking) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/70 p-8 text-stone-300">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
          <span className="text-sm font-semibold">Verifica ambiente contabilità locale...</span>
        </div>
      </div>
    );
  }

  if (!status?.localMode) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-amber-700/50 bg-stone-900/90 p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-600/50 bg-amber-950/60 text-amber-400">
          <Lock className="h-8 w-8" />
        </div>
        <h2 className="mt-5 text-2xl font-black text-white">
          Disponibile solo in modalità locale (PC)
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-stone-300">
          Il modulo <strong>Contabilità &amp; Fiscale</strong> utilizza direttamente Google Drive locale
          (<code className="rounded bg-stone-800 px-1.5 py-0.5 text-amber-300">G:\Il mio Drive</code>),
          lo sblocco PDF <code className="rounded bg-stone-800 px-1.5 py-0.5 text-amber-300">mupdf</code> e la
          generazione PDF A4 2×2 sul tuo PC (senza i limiti di 4.5 MB di Vercel).
        </p>
        <p className="mt-3 text-xs text-stone-400">
          Per usarlo, avvia il server locale sul PC (<code className="rounded bg-stone-800 px-1.5 py-0.5 text-emerald-300">npm run dev</code>) e apri{" "}
          <code className="rounded bg-stone-800 px-1.5 py-0.5 text-sky-300">
            http://localhost:3000/admin?dept=accounting
          </code>
          .
        </p>
        {onBackToGateway && (
          <button
            type="button"
            onClick={onBackToGateway}
            className="mt-6 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-stone-950 hover:bg-amber-400 transition cursor-pointer"
          >
            Torna al Pannello Principale
          </button>
        )}
      </div>
    );
  }

  const tabs: Array<{ id: AccountingSubView; label: string; icon: JSX.Element }> = [
    { id: "home", label: "Panoramica", icon: <Home className="h-3.5 w-3.5" /> },
    { id: "village", label: "Tickets Village", icon: <Hotel className="h-3.5 w-3.5" /> },
    { id: "pizza", label: "Tickets Pizza", icon: <Pizza className="h-3.5 w-3.5" /> },
    { id: "accounting-village", label: "Accounting Village", icon: <Building2 className="h-3.5 w-3.5" /> },
    { id: "accounting-pizza", label: "Accounting Pizza", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: "pon", label: "Monthly Pon", icon: <FolderCheck className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-3">
      {/* Compact Sub-Navigation Bar (hidden in print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/90 px-4 py-2.5">
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Sotto-sezioni Contabilità">
          {tabs.map((t) => {
            const active =
              activeSub === t.id || (t.id === "village" && activeSub === "listino");
            return (
              <button
                key={t.id}
                type="button"
                id={`acc-nav-${t.id}`}
                onClick={() => handleNavigate(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-stone-800/80 text-stone-300 hover:bg-stone-700 hover:text-white"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              status.driveMounted
                ? "border-emerald-700/60 bg-emerald-950/60 text-emerald-300"
                : "border-amber-700/60 bg-amber-950/60 text-amber-300"
            }`}
          >
            <HardDrive className="h-3 w-3" />
            {status.driveMounted ? "Drive G:\\ OK" : "Drive G:\\ non rilevato"}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              status.supabaseConnected
                ? "border-sky-700/60 bg-sky-950/60 text-sky-300"
                : "border-rose-700/60 bg-rose-950/60 text-rose-300"
            }`}
          >
            <Database className="h-3 w-3" />
            {status.supabaseConnected ? "Supabase acc_*" : "Supabase offline"}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              status.sheetSyncEnabled
                ? "border-indigo-700/60 bg-indigo-950/60 text-indigo-300"
                : "border-stone-700 bg-stone-800 text-stone-400"
            }`}
          >
            <RefreshCw className="h-3 w-3" />
            {status.sheetSyncEnabled ? "Telegram/Sheet Sync" : "Sync Sheet off"}
          </span>
          {status.loyverseConfigured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-700/60 bg-emerald-950/60 px-2.5 py-0.5 text-emerald-300">
              <Zap className="h-3 w-3" />
              Loyverse API OK
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
              status.gmailBridgeConfigured
                ? "border-emerald-700/60 bg-emerald-950/60 text-emerald-300"
                : "border-stone-700 bg-stone-800 text-stone-400"
            }`}
          >
            {status.gmailBridgeConfigured ? "Gmail Bridge OK" : "Gmail Bridge da attivare"}
          </span>
        </div>
      </div>

      {/* Isolated Light Accounting Surface */}
      <div className="accounting-surface overflow-hidden shadow-xl">
        {activeSub === "home" && (
          <AccountingHomeView
            onNavigate={handleNavigate}
            onOpenPayments={onOpenPayments}
            gmailBridgeConfigured={Boolean(status.gmailBridgeConfigured)}
          />
        )}
        {activeSub === "village" && <VillageTicketsView onNavigate={handleNavigate} />}
        {activeSub === "listino" && <VillageListinoView onNavigate={handleNavigate} />}
        {activeSub === "pizza" && <PizzaTicketsView onNavigate={handleNavigate} />}
        {activeSub === "accounting-village" && <AccountingVillageView onNavigate={handleNavigate} />}
        {activeSub === "accounting-pizza" && <AccountingPizzaView onNavigate={handleNavigate} />}
        {activeSub === "pon" && <PonAccountingView onNavigate={handleNavigate} />}
      </div>
    </div>
  );
}

export default AccountingDashboard;
