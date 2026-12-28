import { useCallback, useState } from "react";
import { LogOut } from "lucide-react";
import { AdminAuth } from "../admin/common/AdminAuth";
import { PizzaMobilePanel } from "../admin/accounting/components/mobile/PizzaMobilePanel";
import "../admin/accounting/components/mobile/accountingMobileTheme.css";

function currentMonthBangkok(): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, "0")}`;
}

function openPicker(el: HTMLInputElement) {
  if (typeof el.showPicker === "function") {
    try {
      el.showPicker();
    } catch {
      // Ignore unsupported browsers
    }
  }
}

function FpPizzaAccountingInner({ onLogout }: { onLogout: () => Promise<void> }) {
  const [period, setPeriod] = useState<string>(() => currentMonthBangkok());
  const [toast, setToast] = useState<{ ok: boolean; text: string; sticky?: boolean } | null>(null);

  const showToast = useCallback((ok: boolean, text: string, sticky = false) => {
    setToast({ ok, text, sticky });
    if (!sticky) {
      window.setTimeout(() => {
        setToast((cur) => (cur?.text === text ? null : cur));
      }, 4500);
    }
  }, []);

  return (
    <div className="fp-acc-app">
      <header className="fp-acc-header">
        <div className="fp-acc-header-inner">
          <div className="fp-acc-brand">
            <img
              src="/flower-power-pizza-logo-256.png"
              alt="Flower Power Pizza"
              className="fp-acc-logo"
            />
            <div style={{ minWidth: 0 }}>
              <h1 className="fp-acc-title">FP Pizza Accounting</h1>
              <div className="fp-acc-header-sub">Ranong · Supabase + Sheet</div>
            </div>
          </div>

          <div className="fp-acc-header-actions">
            <a
              id="fp-pizza-acc-desktop-link"
              href="/admin?dept=accounting&sub=accounting-pizza"
              className="fp-acc-desktop-link"
            >
              Desktop
            </a>
            <input
              id="fp-pizza-acc-period-picker"
              type="month"
              aria-label="Accounting month"
              value={period}
              onClick={(e) => openPicker(e.currentTarget)}
              onChange={(e) => {
                if (e.target.value) setPeriod(e.target.value);
              }}
              className="fp-acc-month-input"
            />
            <button
              id="fp-pizza-acc-logout-btn"
              type="button"
              onClick={() => void onLogout()}
              aria-label="Log out"
              className="fp-acc-icon-btn"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="fp-acc-main">
        {toast && (
          <div
            role="status"
            className={`fp-toast ${toast.ok ? "ok" : "err"}`}
            onClick={() => setToast(null)}
            style={{ cursor: toast.sticky ? "pointer" : "default" }}
          >
            {toast.text}
          </div>
        )}

        <PizzaMobilePanel
          period={period}
          onChangePeriod={setPeriod}
          onToast={showToast}
        />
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
