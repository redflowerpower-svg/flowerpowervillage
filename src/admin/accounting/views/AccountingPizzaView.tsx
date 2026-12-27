import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { AccountingSubView } from "../AccountingDashboard";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  UploadCloud,
  Coins,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
  Zap,
} from "lucide-react";
import {
  AccountingMonthRecord,
  ACTIVE_COST_PAYMENT_METHODS,
  COST_PAYMENT_METHODS,
  CostEntry,
  CostPaymentMethod,
  DishMonthlyStat,
  MonthlyBalanceSummary,
  SalaryEntry,
  StaffMember,
  round2,
} from "../lib/accounting-pizza/types";

const MONTHS = [
  { value: 1, label: "Gennaio" },
  { value: 2, label: "Febbraio" },
  { value: 3, label: "Marzo" },
  { value: 4, label: "Aprile" },
  { value: 5, label: "Maggio" },
  { value: 6, label: "Giugno" },
  { value: 7, label: "Luglio" },
  { value: 8, label: "Agosto" },
  { value: 9, label: "Settembre" },
  { value: 10, label: "Ottobre" },
  { value: 11, label: "Novembre" },
  { value: 12, label: "Dicembre" },
];

type TabId = "costs" | "incomes" | "salaries" | "balance" | "dishes";

interface AggregatedDishRow extends DishMonthlyStat {
  monthsPresent: number;
}

interface ApiPayload {
  record: AccountingMonthRecord;
  balance: MonthlyBalanceSummary;
  balanceYear: number;
  yearBalances: MonthlyBalanceSummary[];
  prevYearMonthBalance: MonthlyBalanceSummary | null;
  staff: StaffMember[];
  dishAnalytics: {
    periodsWithDishes: string[];
    dishes: AggregatedDishRow[];
    categories: { category: string; quantity: number; netSales: number }[];
  };
  importSummary?: {
    importedCount: number;
    totalRowsRead: number;
    skippedOtherMonth: number;
    skippedInvalid: number;
    detectedPeriods: string[];
  };
  loyverseSummary?: {
    matchedRows: number;
    skippedOtherMonth: number;
    hotSpringTotal: number;
    loyverseLinemanTotal: number;
    loyverseShopeeTotal: number;
    dishesCount: number;
  };
  sheetSyncEnabled?: boolean;
}

function fmtB(n: number): string {
  return n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ฿";
}

function getDefaultPeriod(): { year: number; month: number } {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { year: prev.getFullYear(), month: prev.getMonth() + 1 };
}

export function AccountingPizzaView({ onNavigate }: { onNavigate: (sub: AccountingSubView) => void }) {
  const initial = getDefaultPeriod();
  const [year, setYear] = useState<number>(initial.year);
  const [month, setMonth] = useState<number>(initial.month);
  const [balanceYear, setBalanceYear] = useState<number>(initial.year);
  const [activeTab, setActiveTab] = useState<TabId>("costs");

  const [data, setData] = useState<ApiPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Costs tab state
  const [newCostDate, setNewCostDate] = useState<string>(
    `${initial.year}-${String(initial.month).padStart(2, "0")}-01`
  );
  const [newCostDesc, setNewCostDesc] = useState<string>("");
  const [newCostAmount, setNewCostAmount] = useState<string>("");
  const [newCostMethod, setNewCostMethod] = useState<CostPaymentMethod>("CASH");
  const [costFilterMethod, setCostFilterMethod] = useState<string>("ALL");
  const [costSearch, setCostSearch] = useState<string>("");

  // Incomes tab state
  const [itemsCsvFile, setItemsCsvFile] = useState<File | null>(null);
  const [receiptsCsvFile, setReceiptsCsvFile] = useState<File | null>(null);
  const [dailyDraft, setDailyDraft] = useState<Record<string, number>>({});
  const [lmGross, setLmGross] = useState<string>("0");
  const [lmComm, setLmComm] = useState<string>("0");
  const [spGross, setSpGross] = useState<string>("0");
  const [spComm, setSpComm] = useState<string>("0");

  // Salaries & Staff state
  const [salaryDraft, setSalaryDraft] = useState<SalaryEntry[]>([]);
  const [newStaffName, setNewStaffName] = useState<string>("");
  const [newStaffRole, setNewStaffRole] = useState<string>("");

  // Dish analytics filter state
  const [dishPeriod, setDishPeriod] = useState<string>("all");
  const [dishQuery, setDishQuery] = useState<string>("");
  const [dishSort, setDishSort] = useState<"netSales" | "quantity" | "ascNet">("netSales");

  const loadData = useCallback(
    async (y: number, m: number, bYear: number, dPeriod: string, dQuery: string) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          year: String(y),
          month: String(m),
          balanceYear: String(bYear),
          dishPeriod: dPeriod,
          dishQuery: dQuery,
        });
        const res = await fetch(`/api/acc/accounting-pizza?${qs.toString()}`, { cache: "no-store" });
        const json = (await res.json()) as ApiPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || "Errore caricamento dati.");
        setData(json);
        setDailyDraft(json.record.dailyHotSpring || {});
        setLmGross(String(json.record.lineman.gross || 0));
        setLmComm(String(json.record.lineman.commission || 0));
        setSpGross(String(json.record.shopee.gross || 0));
        setSpComm(String(json.record.shopee.commission || 0));
        setSalaryDraft(json.record.salaries || []);
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore di rete.",
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setNewCostDate(`${year}-${String(month).padStart(2, "0")}-01`);
    void loadData(year, month, balanceYear, dishPeriod, dishQuery);
  }, [year, month, balanceYear, dishPeriod, dishQuery, loadData]);

  function applyPayload(json: ApiPayload, okMessage?: string) {
    setData(json);
    setDailyDraft(json.record.dailyHotSpring || {});
    setLmGross(String(json.record.lineman.gross || 0));
    setLmComm(String(json.record.lineman.commission || 0));
    setSpGross(String(json.record.shopee.gross || 0));
    setSpComm(String(json.record.shopee.commission || 0));
    setSalaryDraft(json.record.salaries || []);
    if (okMessage) setBanner({ type: "ok", text: okMessage });
  }

  async function postJson(payload: Record<string, unknown>, okMessage: string) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/acc/accounting-pizza", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year, month, ...payload }),
      });
      const json = (await res.json()) as ApiPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Errore salvataggio.");
      applyPayload(json, okMessage);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Errore salvataggio.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadCostiXlsx(file: File) {
    setBusy(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("action", "upload_costi_xlsx");
      fd.append("year", String(year));
      fd.append("month", String(month));
      fd.append("file", file);
      const res = await fetch("/api/acc/accounting-pizza", { method: "POST", body: fd });
      const json = (await res.json()) as ApiPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Errore import Costi.xlsx.");
      const s = json.importSummary;
      applyPayload(
        json,
        `Importati ${s?.importedCount ?? 0} costi CASH per ${MONTHS[month - 1].label} ${year}` +
          (s && s.skippedOtherMonth > 0
            ? ` (saltate ${s.skippedOtherMonth} righe di altri mesi: ${s.detectedPeriods.join(", ")})`
            : ".")
      );
    } catch (err) {
      setBanner({ type: "err", text: err instanceof Error ? err.message : "Errore upload." });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadLoyverse() {
    if (!itemsCsvFile && !receiptsCsvFile) {
      setBanner({ type: "err", text: "Seleziona almeno uno dei due file CSV Loyverse." });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("action", "upload_loyverse");
      fd.append("year", String(year));
      fd.append("month", String(month));
      if (itemsCsvFile) fd.append("itemsFile", itemsCsvFile);
      if (receiptsCsvFile) fd.append("receiptsFile", receiptsCsvFile);

      const res = await fetch("/api/acc/accounting-pizza", { method: "POST", body: fd });
      const json = (await res.json()) as ApiPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Errore import Loyverse.");
      const ls = json.loyverseSummary;
      applyPayload(
        json,
        `Loyverse elaborato: HotSpring ${fmtB(ls?.hotSpringTotal ?? 0)} · Archiviati ${ls?.dishesCount ?? 0} piatti.`
      );
      setItemsCsvFile(null);
      setReceiptsCsvFile(null);
    } catch (err) {
      setBanner({ type: "err", text: err instanceof Error ? err.message : "Errore Loyverse." });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportAgenciesFromGmail() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/acc/gmail-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import-agencies", year, month, force: true }),
      });
      const json = (await res.json()) as ApiPayload & {
        error?: string;
        result?: {
          updatedLineman?: boolean;
          updatedShopee?: boolean;
          lineman?: { gross: number; net: number; mode: string } | null;
          shopee?: { gross: number; net: number; orderCount: number } | null;
        };
      };
      if (!res.ok) throw new Error(json.error || "Errore import agenzie da Gmail.");
      const parts: string[] = [];
      if (json.result?.lineman) {
        parts.push(`LINE MAN ${fmtB(json.result.lineman.gross)} → netto ${fmtB(json.result.lineman.net)} (${json.result.lineman.mode})`);
      }
      if (json.result?.shopee) {
        parts.push(`ShopeeFood ${fmtB(json.result.shopee.gross)} → netto ${fmtB(json.result.shopee.net)} (${json.result.shopee.orderCount} ordini)`);
      }
      applyPayload(
        json,
        parts.length > 0
          ? `Importati da Gmail: ${parts.join(" · ")}`
          : "Nessuna email LINE MAN / ShopeeFood trovata per questo mese."
      );
    } catch (err) {
      setBanner({ type: "err", text: err instanceof Error ? err.message : "Errore Gmail Bridge." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCost(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const amt = Number.parseFloat(newCostAmount.replace(",", "."));
    if (!newCostDesc.trim() || !Number.isFinite(amt) || amt === 0) {
      setBanner({ type: "err", text: "Inserisci descrizione e importo valido." });
      return;
    }
    const entry: CostEntry = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: newCostDate,
      description: newCostDesc.trim(),
      amount: round2(amt),
      method: newCostMethod,
      source: "manual",
    };
    const nextCosts = [...data.record.costs, entry];
    setNewCostDesc("");
    setNewCostAmount("");
    await postJson({ action: "save_costs", costs: nextCosts }, "Spesa aggiunta.");
  }

  async function handleDeleteCost(id: string) {
    if (!data) return;
    const nextCosts = data.record.costs.filter((c) => c.id !== id);
    await postJson({ action: "save_costs", costs: nextCosts }, "Spesa rimossa.");
  }

  async function handleChangeCostMethod(id: string, method: CostPaymentMethod) {
    if (!data) return;
    const nextCosts = data.record.costs.map((c) => (c.id === id ? { ...c, method } : c));
    await postJson({ action: "save_costs", costs: nextCosts }, "Metodo di pagamento aggiornato.");
  }

  async function handleSaveIncomes() {
    const lmG = round2(Number.parseFloat(lmGross) || 0);
    const lmC = round2(Number.parseFloat(lmComm) || 0);
    const spG = round2(Number.parseFloat(spGross) || 0);
    const spC = round2(Number.parseFloat(spComm) || 0);

    await postJson(
      {
        action: "save_incomes",
        dailyHotSpring: dailyDraft,
        lineman: { gross: lmG, commission: lmC, net: round2(lmG - lmC) },
        shopee: { gross: spG, commission: spC, net: round2(spG - spC) },
      },
      "Incassi e fatture agenzie salvati."
    );
  }

  async function handleSaveSalaries() {
    await postJson({ action: "save_salaries", salaries: salaryDraft }, "Stipendi del mese salvati.");
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !newStaffName.trim()) return;
    const newMember: StaffMember = {
      id: `staff-${newStaffName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`,
      name: newStaffName.trim().toUpperCase(),
      role: newStaffRole.trim() || undefined,
      active: true,
      joinedPeriod: `${year}-${String(month).padStart(2, "0")}`,
    };
    const nextStaff = [...data.staff, newMember];
    setNewStaffName("");
    setNewStaffRole("");
    await postJson(
      { action: "save_staff", staff: nextStaff, syncActiveToMonth: true },
      `Dipendente ${newMember.name} aggiunto e attivato nel mese.`
    );
  }

  async function handleToggleStaffActive(staffId: string) {
    if (!data) return;
    const period = `${year}-${String(month).padStart(2, "0")}`;
    const nextStaff = data.staff.map((s) =>
      s.id === staffId
        ? {
            ...s,
            active: !s.active,
            exitedPeriod: s.active ? period : undefined,
          }
        : s
    );
    await postJson(
      { action: "save_staff", staff: nextStaff, syncActiveToMonth: true },
      "Anagrafica dipendenti aggiornata."
    );
  }

  const filteredCosts = useMemo(() => {
    if (!data) return [];
    const q = costSearch.trim().toLowerCase();
    return data.record.costs.filter((c) => {
      if (costFilterMethod !== "ALL" && c.method !== costFilterMethod) return false;
      if (q && !c.description.toLowerCase().includes(q) && !c.date.includes(q)) return false;
      return true;
    });
  }, [data, costFilterMethod, costSearch]);

  const sortedDishes = useMemo(() => {
    if (!data) return [];
    const list = [...data.dishAnalytics.dishes];
    if (dishSort === "quantity") list.sort((a, b) => b.quantity - a.quantity);
    else if (dishSort === "ascNet") list.sort((a, b) => a.netSales - b.netSales);
    else list.sort((a, b) => b.netSales - a.netSales);
    return list;
  }, [data, dishSort]);

  const balance = data?.balance;
  const loyverse = data?.record.loyverseImport;
  const prevYoY = data?.prevYearMonthBalance;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onNavigate("home")} id="btn-back-home" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100" aria-label="Torna alla home">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Accounting — Flower Power Pizza
              </h1>
              <p className="text-xs text-slate-500">
                Filiale unica HotSpring · Costi multi-metodo · Loyverse · Stipendi &amp; Storico
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.sheetSyncEnabled ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  Google Sheet: Connesso
                </span>
                <button
                  id="btn-sheet-pull"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void postJson(
                      { action: "sync_pull" },
                      "Dati aggiornati dal Google Sheet."
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Aggiorna da Sheet
                </button>
                <button
                  id="btn-sheet-push-all"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void postJson(
                      { action: "sync_push_all" },
                      "Storico e mese corrente inviati al Google Sheet."
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  Invia Storico su Sheet
                </button>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                Google Sheet: Solo Locale
              </span>
            )}

            <label htmlFor="select-month" className="text-xs font-semibold text-slate-500">
              Periodo:
            </label>
            <select
              id="select-month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              id="select-year"
              value={year}
              onChange={(e) => {
                const y = Number(e.target.value);
                setYear(y);
                setBalanceYear(y);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
            >
              {[2025, 2026, 2027, 2028].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6">
        {banner && (
          <div
            role="status"
            className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {banner.text}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs underline opacity-75 hover:opacity-100"
            >
              Chiudi
            </button>
          </div>
        )}

        {/* KPI Bar */}
        <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Incassi Totali
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {balance ? fmtB(balance.totalIncomes) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              HotSpring {balance ? fmtB(balance.incomesHotSpring) : "—"} · App{" "}
              {balance ? fmtB(balance.linemanNet + balance.shopeeNet) : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Costi Totali
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700">
              {balance ? fmtB(balance.totalCosts) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cash {balance ? fmtB(balance.costsByMethod.CASH) : "—"} · Altri metodi{" "}
              {balance ? fmtB(balance.totalCosts - balance.costsByMethod.CASH) : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Stipendi
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-800">
              {balance ? fmtB(balance.totalSalary) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data ? `${data.record.salaries.length} dipendenti nel mese` : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Risultato Mese (Gain)
            </p>
            <p
              className={`mt-1 flex items-center gap-1.5 text-2xl font-bold ${
                (balance?.gain ?? 0) >= 0 ? "text-emerald-700" : "text-rose-600"
              }`}
            >
              {(balance?.gain ?? 0) >= 0 ? (
                <TrendingUp className="h-5 w-5" />
              ) : (
                <TrendingDown className="h-5 w-5" />
              )}
              {balance ? fmtB(balance.gain) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {prevYoY && prevYoY.totalIncomes > 0
                ? `${year - 1}: ${fmtB(prevYoY.gain)}`
                : `Nessun dato ${year - 1}`}
            </p>
          </div>
        </section>

        {/* Navigation Tabs */}
        <nav
          aria-label="Sezioni contabilità"
          className="mb-6 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5"
        >
          {(
            [
              { id: "costs", label: "1. Costi", icon: Wallet },
              { id: "incomes", label: "2. Incassi & Agenzie", icon: Receipt },
              { id: "salaries", label: "3. Stipendi & Staff", icon: Users },
              { id: "balance", label: "4. Bilancio & Storico", icon: BarChart3 },
              { id: "dishes", label: "5. Archivio Piatti", icon: UtensilsCrossed },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                id={`tab-${t.id}`}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </nav>

        {loading && !data ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Caricamento contabilità in corso...
          </div>
        ) : (
          <>
            {/* TAB 1: COSTI */}
            {activeTab === "costs" && data && (
              <div className="space-y-6">
                {/* Method totals strip */}
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {COST_PAYMENT_METHODS.filter(
                    (m) =>
                      (ACTIVE_COST_PAYMENT_METHODS as readonly string[]).includes(m) ||
                      (data.balance.costsByMethod[m] || 0) !== 0
                  ).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setCostFilterMethod((prev) => (prev === m ? "ALL" : m))
                      }
                      className={`rounded-xl border p-3 text-left transition ${
                        costFilterMethod === m
                          ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <p className="text-[11px] font-bold uppercase text-slate-500">{m}</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {fmtB(data.balance.costsByMethod[m] || 0)}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Upload Costi.xlsx + Manual entry */}
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-sm font-bold text-slate-900">
                      Importa File Manager (`Costi.xlsx`)
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Riempie automaticamente le date vuote, pulisce gli importi, filtra{" "}
                      <strong>
                        {MONTHS[month - 1].label} {year}
                      </strong>{" "}
                      e assegna tutto sotto <strong>CASH</strong>.
                    </p>
                    <label
                      htmlFor="input-costi-xlsx"
                      className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-700 hover:border-amber-400 hover:bg-amber-50"
                    >
                      <Upload className="h-4 w-4" />
                      {busy ? "Elaborazione..." : "Carica Costi.xlsx"}
                      <input
                        id="input-costi-xlsx"
                        type="file"
                        accept=".xlsx,.xls"
                        disabled={busy}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadCostiXlsx(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  <form
                    onSubmit={handleAddCost}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2"
                  >
                    <h2 className="text-sm font-bold text-slate-900">
                      Inserimento Rapido Spesa Giornaliera
                    </h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                      <div>
                        <label
                          htmlFor="cost-date"
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Data
                        </label>
                        <input
                          id="cost-date"
                          type="date"
                          value={newCostDate}
                          onChange={(e) => setNewCostDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cost-desc"
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Descrizione
                        </label>
                        <input
                          id="cost-desc"
                          type="text"
                          list="pizza-cost-presets"
                          placeholder="Es. Makro, Makro Invoice, Zaino, Gas, Ice..."
                          value={newCostDesc}
                          onChange={(e) => setNewCostDesc(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          required
                        />
                        <datalist id="pizza-cost-presets">
                          <option value="Makro Invoice" />
                          <option value="Zaino" />
                          <option value="Makro" />
                          <option value="Market" />
                          <option value="Gasoline" />
                          <option value="Public Water" />
                          <option value="Egg" />
                          <option value="Gas" />
                          <option value="Ice" />
                          <option value="PEA Electricity" />
                          <option value="7-Eleven" />
                        </datalist>
                      </div>
                      <div>
                        <label
                          htmlFor="cost-amount"
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Importo (฿)
                        </label>
                        <input
                          id="cost-amount"
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={newCostAmount}
                          onChange={(e) => setNewCostAmount(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          required
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs font-semibold text-slate-600">
                          Chi paga:
                        </span>
                        {ACTIVE_COST_PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setNewCostMethod(m)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                              newCostMethod === m
                                ? "bg-amber-500 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>

                      <button
                        id="btn-add-cost"
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Aggiungi Spesa
                      </button>
                    </div>
                  </form>
                </div>

                {/* Costs Table */}
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Elenco Costi ({filteredCosts.length})
                      </h3>
                      {costFilterMethod !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => setCostFilterMethod("ALL")}
                          className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                        >
                          Filtro: {costFilterMethod} ✕
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        id="search-costs"
                        type="text"
                        placeholder="Cerca descrizione o data..."
                        value={costSearch}
                        onChange={(e) => setCostSearch(e.target.value)}
                        className="rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm"
                      />
                    </div>
                  </div>

                  <div className="max-h-[460px] overflow-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Data</th>
                          <th className="px-4 py-2.5">Descrizione</th>
                          <th className="px-4 py-2.5">Metodo</th>
                          <th className="px-4 py-2.5 text-right">Importo</th>
                          <th className="px-4 py-2.5 text-right">Azioni</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCosts.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                              Nessun costo registrato per questo filtro.
                            </td>
                          </tr>
                        ) : (
                          filteredCosts.map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50">
                              <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-600">
                                {c.date}
                              </td>
                              <td className="px-4 py-2 font-medium text-slate-900">
                                {c.description}
                                {c.source === "costi_xlsx" && (
                                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                    Costi.xlsx
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2">
                                <select
                                  value={c.method}
                                  onChange={(e) =>
                                    void handleChangeCostMethod(
                                      c.id,
                                      e.target.value as CostPaymentMethod
                                    )
                                  }
                                  className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                                >
                                  {ACTIVE_COST_PAYMENT_METHODS.map((m) => (
                                    <option key={m} value={m}>
                                      {m}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="whitespace-nowrap px-4 py-2 text-right font-semibold">
                                {fmtB(c.amount)}
                              </td>
                              <td className="px-4 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCost(c.id)}
                                  className="inline-flex rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  aria-label={`Elimina ${c.description}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INCASSI & AGENZIE */}
            {activeTab === "incomes" && data && (
              <div className="space-y-6">
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Loyverse Upload Card */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-sm font-bold text-slate-900">
                      Importa CSV Loyverse (Filiale Unica HotSpring)
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Sostituisce al 100% la macro Confronto_3e2: esclude Lineman/Shopee/Mistake
                      dal totale locale, applica i Refund e archivia i piatti venduti.
                    </p>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="flex cursor-pointer flex-col rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs hover:border-emerald-400">
                        <span className="font-bold text-slate-700">1. receipts-by-item-*.csv</span>
                        <span className="mt-1 truncate text-slate-500">
                          {itemsCsvFile
                            ? itemsCsvFile.name
                            : loyverse?.fileNameItems || "Seleziona file articoli..."}
                        </span>
                        <input
                          id="input-loyverse-items"
                          type="file"
                          accept=".csv"
                          className="hidden"
                          onChange={(e) => setItemsCsvFile(e.target.files?.[0] || null)}
                        />
                      </label>

                      <label className="flex cursor-pointer flex-col rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs hover:border-emerald-400">
                        <span className="font-bold text-slate-700">
                          2. receipts-*.csv (Opzionale)
                        </span>
                        <span className="mt-1 truncate text-slate-500">
                          {receiptsCsvFile
                            ? receiptsCsvFile.name
                            : loyverse?.fileNameReceipts || "Per Cash / Check / Card..."}
                        </span>
                        <input
                          id="input-loyverse-receipts"
                          type="file"
                          accept=".csv"
                          className="hidden"
                          onChange={(e) => setReceiptsCsvFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        id="btn-upload-loyverse"
                        type="button"
                        disabled={busy || (!itemsCsvFile && !receiptsCsvFile)}
                        onClick={() => void handleUploadLoyverse()}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Upload className="h-4 w-4" />
                        Elabora &amp; Archivia Loyverse
                      </button>
                      <button
                        id="accounting-pizza-loyverse-api-btn"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postJson(
                            { action: "import_loyverse_from_api" },
                            "Dati Loyverse importati in tempo reale via API (HotSpring + pagamenti + piatti)."
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        title="Legge in tempo reale da Loyverse API senza esportare CSV"
                      >
                        <Zap className="h-4 w-4" />
                        Importa Live da Loyverse API
                      </button>
                      <button
                        id="btn-import-loyverse-drive"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postJson(
                            { action: "import_loyverse_from_drive" },
                            "CSV Loyverse caricati automaticamente da Google Drive (cartella Tickets Pizza / Accounting)."
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Coins className="h-4 w-4" />
                        Carica in 1 clic da Drive (Tickets Pizza)
                      </button>
                    </div>

                    {loyverse && (
                      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                        <div className="flex flex-wrap gap-4">
                          <span>
                            Locale HotSpring: <strong>{fmtB(loyverse.hotSpringTotal)}</strong>
                          </span>
                          <span>
                            Cassa LineMan (controllo):{" "}
                            <strong>{fmtB(loyverse.loyverseLinemanTotal)}</strong>
                          </span>
                          <span>
                            Cassa Shopee (controllo):{" "}
                            <strong>{fmtB(loyverse.loyverseShopeeTotal)}</strong>
                          </span>
                          {loyverse.refundCount > 0 && (
                            <span>
                              Refunds: <strong>{loyverse.refundCount}</strong> (
                              {fmtB(loyverse.refundTotal)})
                            </span>
                          )}
                        </div>
                        {loyverse.paymentBreakdown.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-200 pt-2">
                            {loyverse.paymentBreakdown.map((p) => (
                              <span
                                key={p.paymentType}
                                className="rounded-md bg-white px-2 py-1 font-medium shadow-sm"
                              >
                                {p.paymentType}: <strong>{fmtB(p.netSales)}</strong> ({p.receiptCount})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Agency Invoices (Pon) */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Fatture Agenzie Pon (LineMan &amp; Shopee)
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Inserisci Lordo e Commissioni dall&apos;estratto conto oppure importali reali al centesimo da Gmail.
                        </p>
                      </div>
                      <button
                        id="btn-import-agencies-gmail"
                        type="button"
                        disabled={busy}
                        onClick={() => void handleImportAgenciesFromGmail()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        Importa da Gmail
                      </button>
                    </div>

                    <div className="mt-4 space-y-4">
                      <div className="rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-emerald-700">
                            LineMan Invoice
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            Netto: {fmtB((Number(lmGross) || 0) - (Number(lmComm) || 0))}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] text-slate-500">Lordo (Gross)</label>
                            <input
                              id="lm-gross"
                              type="number"
                              step="0.01"
                              value={lmGross}
                              onChange={(e) => setLmGross(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-500">Commissioni</label>
                            <input
                              id="lm-comm"
                              type="number"
                              step="0.01"
                              value={lmComm}
                              onChange={(e) => setLmComm(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-orange-600">
                            Shopee Invoice
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            Netto: {fmtB((Number(spGross) || 0) - (Number(spComm) || 0))}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] text-slate-500">Lordo (Gross)</label>
                            <input
                              id="sp-gross"
                              type="number"
                              step="0.01"
                              value={spGross}
                              onChange={(e) => setSpGross(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-500">Commissioni</label>
                            <input
                              id="sp-comm"
                              type="number"
                              step="0.01"
                              value={spComm}
                              onChange={(e) => setSpComm(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        id="btn-save-incomes"
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveIncomes()}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                      >
                        <Save className="h-4 w-4" />
                        Salva Incassi &amp; Agenzie
                      </button>
                    </div>
                  </div>
                </div>

                {/* Daily 1..31 HotSpring Grid */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Incassi Giornalieri HotSpring (Giorni 1–31)
                    </h3>
                    <span className="text-sm font-bold text-emerald-700">
                      Totale:{" "}
                      {fmtB(
                        Object.values(dailyDraft).reduce((a, b) => a + (Number(b) || 0), 0)
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8 lg:grid-cols-11">
                    {Array.from({ length: 31 }, (_, idx) => String(idx + 1)).map((day) => (
                      <div key={day} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <label className="block text-[10px] font-bold text-slate-500">
                          Giorno {day}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={dailyDraft[day] ?? 0}
                          onChange={(e) =>
                            setDailyDraft((prev) => ({
                              ...prev,
                              [day]: Number.parseFloat(e.target.value) || 0,
                            }))
                          }
                          className="mt-1 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-semibold"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: STIPENDI & STAFF */}
            {activeTab === "salaries" && data && (
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Stipendi — {MONTHS[month - 1].label} {year}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Vengono pre-caricati solo i dipendenti attivi. I vecchi mesi restano intatti.
                      </p>
                    </div>
                    <button
                      id="btn-save-salaries"
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveSalaries()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      <Save className="h-4 w-4" />
                      Salva Stipendi
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {salaryDraft.length === 0 ? (
                      <p className="py-8 text-center text-sm text-slate-400">
                        Nessun dipendente assegnato a questo mese. Aggiungili dall&apos;anagrafica a destra.
                      </p>
                    ) : (
                      salaryDraft.map((s, idx) => (
                        <div
                          key={s.staffId}
                          className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                        >
                          <span className="font-semibold text-slate-900">{s.staffName}</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              step="0.01"
                              value={s.amount}
                              onChange={(e) => {
                                const val = Number.parseFloat(e.target.value) || 0;
                                setSalaryDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, amount: val } : item
                                  )
                                );
                              }}
                              className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 text-right text-sm font-semibold"
                            />
                            <span className="text-xs text-slate-500">฿</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Staff Roster Management */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-bold text-slate-900">Anagrafica Dipendenti</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Segna come <strong>Uscito</strong> chi se ne va (non apparirà nei nuovi mesi) o
                    aggiungi nuovi ingressi.
                  </p>

                  <form onSubmit={handleAddStaff} className="mt-3 flex gap-2">
                    <input
                      id="input-new-staff"
                      type="text"
                      placeholder="Nome dipendente..."
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      required
                    />
                    <button
                      id="btn-add-staff"
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <UserPlus className="h-4 w-4" />
                      Aggiungi
                    </button>
                  </form>

                  <div className="mt-4 max-h-[380px] space-y-2 overflow-auto">
                    {data.staff.map((m) => (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          m.active
                            ? "border-emerald-200 bg-emerald-50/50"
                            : "border-rose-200 bg-rose-50/50 opacity-80"
                        }`}
                      >
                        <div>
                          <span className="font-bold text-slate-900">{m.name}</span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {m.active ? "Attivo" : `Uscito (${m.exitedPeriod || "—"})`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleStaffActive(m.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
                            m.active
                              ? "bg-white text-rose-700 hover:bg-rose-100"
                              : "bg-white text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {m.active ? (
                            <>
                              <UserMinus className="h-3.5 w-3.5" /> Segna Uscito
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" /> Riattiva
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: BILANCIO & STORICO */}
            {activeTab === "balance" && data && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Riepilogo Annuale — Bilancio {balanceYear}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Include automaticamente lo storico importato da 2025 e 2026.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">Anno tabella:</span>
                    {[2025, 2026, 2027].map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setBalanceYear(y)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                          balanceYear === y
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Mese</th>
                        <th className="px-4 py-3 text-right">HotSpring</th>
                        <th className="px-4 py-3 text-right">Walking St.</th>
                        <th className="px-4 py-3 text-right">LineMan</th>
                        <th className="px-4 py-3 text-right">Shopee</th>
                        <th className="px-4 py-3 text-right">Tot. Incassi</th>
                        <th className="px-4 py-3 text-right">Stipendi</th>
                        <th className="px-4 py-3 text-right">Costi</th>
                        <th className="px-4 py-3 text-right">Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.yearBalances.map((row) => (
                        <tr
                          key={row.period}
                          onClick={() => {
                            setYear(row.year);
                            setMonth(row.month);
                          }}
                          className="cursor-pointer hover:bg-amber-50/40"
                        >
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {MONTHS[row.month - 1].label}
                          </td>
                          <td className="px-4 py-2.5 text-right">{fmtB(row.incomesHotSpring)}</td>
                          <td className="px-4 py-2.5 text-right text-slate-400">
                            {row.incomesWalkingStreet > 0 ? fmtB(row.incomesWalkingStreet) : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right">{fmtB(row.linemanNet)}</td>
                          <td className="px-4 py-2.5 text-right">{fmtB(row.shopeeNet)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                            {fmtB(row.totalIncomes)}
                          </td>
                          <td className="px-4 py-2.5 text-right">{fmtB(row.totalSalary)}</td>
                          <td className="px-4 py-2.5 text-right">{fmtB(row.totalCosts)}</td>
                          <td
                            className={`px-4 py-2.5 text-right font-bold ${
                              row.gain >= 0 ? "text-emerald-700" : "text-rose-600"
                            }`}
                          >
                            {fmtB(row.gain)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: ARCHIVIO PIATTI */}
            {activeTab === "dishes" && data && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      id="dish-period-select"
                      value={dishPeriod}
                      onChange={(e) => setDishPeriod(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium"
                    >
                      <option value="all">Tutti i mesi archiviati</option>
                      {data.dishAnalytics.periodsWithDishes.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>

                    <select
                      id="dish-sort-select"
                      value={dishSort}
                      onChange={(e) =>
                        setDishSort(e.target.value as "netSales" | "quantity" | "ascNet")
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium"
                    >
                      <option value="netSales">Più redditizi (Incasso ↓)</option>
                      <option value="quantity">Più venduti (Quantità ↓)</option>
                      <option value="ascNet">Meno venduti (Incasso ↑)</option>
                    </select>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      id="dish-search"
                      type="text"
                      placeholder="Cerca piatto o categoria..."
                      value={dishQuery}
                      onChange={(e) => setDishQuery(e.target.value)}
                      className="rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>

                {/* Category chips */}
                {data.dishAnalytics.categories.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {data.dishAnalytics.categories.map((cat) => (
                      <div
                        key={cat.category}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm"
                      >
                        <span className="font-bold text-slate-800">{cat.category}</span>
                        <span className="ml-2 text-slate-500">
                          {cat.quantity} pz · <strong>{fmtB(cat.netSales)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Piatto</th>
                        <th className="px-4 py-3">Categoria</th>
                        <th className="px-4 py-3 text-right">Quantità</th>
                        <th className="px-4 py-3 text-right">Sconti</th>
                        <th className="px-4 py-3 text-right">Incasso Netto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedDishes.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                            Nessun dato piatti archiviato. Carica un file{" "}
                            <code>receipts-by-item-*.csv</code> nella scheda Incassi &amp; Agenzie.
                          </td>
                        </tr>
                      ) : (
                        sortedDishes.map((d) => (
                          <tr key={`${d.sku}-${d.item}-${d.category}`} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{d.item}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">{d.category}</td>
                            <td className="px-4 py-2.5 text-right font-medium">{d.quantity}</td>
                            <td className="px-4 py-2.5 text-right text-slate-500">
                              {d.discounts > 0 ? fmtB(d.discounts) : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                              {fmtB(d.netSales)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
