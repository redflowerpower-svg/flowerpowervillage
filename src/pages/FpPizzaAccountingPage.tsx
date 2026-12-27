import { useCallback, useState } from "react";
import { AlertTriangle, CheckCircle2, LogOut } from "lucide-react";
import { AdminAuth } from "../admin/common/AdminAuth";
import { PizzaMobilePanel } from "../admin/accounting/components/mobile/PizzaMobilePanel";

function currentMonthBangkok(): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, "0")}`;
}

function FpPizzaAccountingInner({ onLogout }: { onLogout: () => Promise<void> }) {
  const [period, setPeriod] = useState<string>(() => currentMonthBangkok());
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  }, []);

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-100 pb-24">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0f172a]/95 backdrop-blur-md px-3 py-2.5">
        <div className="mx-auto max-w-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/flower-power-pizza-logo-256.png"
              alt="Flower Power Pizza"
              className="h-8 w-8 rounded-full border border-amber-500/50 object-cover shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm font-black tracking-tight text-white truncate">
                FP Pizza Accounting
              </h1>
              <p className="text-[10px] font-semibold text-amber-400">
                Ranong · Supabase + Sheet
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <a
              id="fp-pizza-acc-desktop-link"
              href="/admin?dept=accounting&sub=accounting-pizza"
              className="hidden md:inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-900/60 transition"
            >
              Desktop Console
            </a>
            <input
              id="fp-pizza-acc-period-picker"
              type="month"
              aria-label="Accounting month"
              value={period}
              onChange={(e) => {
                if (e.target.value) setPeriod(e.target.value);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white focus:border-amber-500 focus:outline-none"
            />
            <button
              id="fp-pizza-acc-logout-btn"
              type="button"
              onClick={() => void onLogout()}
              aria-label="Log out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className={`fixed top-16 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-2xl max-w-[92vw] ${
            toast.ok
              ? "border-emerald-500/50 bg-emerald-950/95 text-emerald-200"
              : "border-rose-500/50 bg-rose-950/95 text-rose-200"
          }`}
        >
          {toast.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <main className="mx-auto max-w-lg px-3 pt-3">
        <PizzaMobilePanel period={period} onToast={showToast} />
      </main>
    </div>
  );
}

export default function FpPizzaAccountingPage() {
  return (
    <AdminAuth>
      {(_session, handleLogout) => <FpPizzaAccountingInner onLogout={handleLogout} />}
    </AdminAuth>
  );
}
