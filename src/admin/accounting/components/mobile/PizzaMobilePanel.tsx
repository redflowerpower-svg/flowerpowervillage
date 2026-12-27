import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Coins,
  Edit3,
  Loader2,
  Plus,
  Receipt,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../../../../lib/supabase";
import {
  ACTIVE_COST_PAYMENT_METHODS,
  CostEntry,
  CostPaymentMethod,
  DailyIncomeDetail,
  SalaryEntry,
  StaffMember,
  round2,
} from "../../lib/accounting-pizza/types";

type PizzaTab = "expenses" | "income" | "salaries" | "summary";

const PIZZA_QUICK_ITEMS = [
  "Market",
  "Gasoline",
  "Makro",
  "Makro Invoice",
  "Public Water",
  "Egg",
  "Gas",
  "Ice",
  "Zaino",
  "PEA Electricity",
  "River House",
  "7-Eleven",
  "Jum Jim",
  "Accounting",
  "THAI ORGA",
] as const;

interface PizzaMobilePayload {
  ok: boolean;
  period: string;
  year: number;
  month: number;
  costs: CostEntry[];
  dailyHotSpring: Record<string, number>;
  dailyBreakdown: Record<string, DailyIncomeDetail>;
  lineman: { gross: number; commission: number; net: number };
  shopee: { gross: number; commission: number; net: number };
  salaries: SalaryEntry[];
  staff: StaffMember[];
  dailySummary: {
    daysCount: number;
    cash: number;
    scan: number;
    card: number;
    registerTotal: number;
    lineman: number;
    shopee: number;
  };
  sheetSynced: boolean;
}

function fmtBaht(n: number): string {
  return `${round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`;
}

function todayIso(): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, "0")}-${String(bkk.getUTCDate()).padStart(2, "0")}`;
}

function getTapCounts(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem("fpp_quick_item_counts") || "{}") || {};
  } catch {
    return {};
  }
}

function bumpTapCount(name: string) {
  try {
    const counts = getTapCounts();
    counts[name] = (Number(counts[name]) || 0) + 1;
    localStorage.setItem("fpp_quick_item_counts", JSON.stringify(counts));
  } catch {
    // Ignore storage errors
  }
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || "";
}

interface Props {
  period: string;
  onToast: (ok: boolean, text: string) => void;
}

export function PizzaMobilePanel({ period, onToast }: Props) {
  const [tab, setTab] = useState<PizzaTab>("expenses");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<PizzaMobilePayload | null>(null);

  // Expense form
  const defaultDate = useMemo(() => {
    const today = todayIso();
    return today.startsWith(period) ? today : `${period}-01`;
  }, [period]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [expDate, setExpDate] = useState(defaultDate);
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expMethod, setExpMethod] = useState<CostPaymentMethod>("CASH");
  const [expNote, setExpNote] = useState("");

  // Daily income form
  const [incDate, setIncDate] = useState(defaultDate);
  const [incCash, setIncCash] = useState("");
  const [incScan, setIncScan] = useState("");
  const [incCard, setIncCard] = useState("");
  const [incLineman, setIncLineman] = useState("");
  const [incShopee, setIncShopee] = useState("");
  const [incNote, setIncNote] = useState("");

  // Salaries draft
  const [salDraft, setSalDraft] = useState<Record<string, { amount: string; note: string }>>({});

  useEffect(() => {
    setExpDate(defaultDate);
    setIncDate(defaultDate);
  }, [defaultDate]);

  const fetchMonth = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/acc-mobile-pizza?period=${encodeURIComponent(period)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = (await res.json()) as PizzaMobilePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed loading Pizza accounting.");
      setData(json);
    } catch (err) {
      onToast(false, err instanceof Error ? err.message : "Failed loading Pizza data.");
    } finally {
      setLoading(false);
    }
  }, [period, onToast]);

  useEffect(() => {
    void fetchMonth();
  }, [fetchMonth]);

  // Populate daily income draft when date or data changes
  useEffect(() => {
    if (!data || !incDate.startsWith(period)) return;
    const dayNum = String(Number.parseInt(incDate.slice(8, 10), 10));
    const det = data.dailyBreakdown?.[dayNum];
    if (det) {
      setIncCash(det.cash ? String(det.cash) : "");
      setIncScan(det.scan ? String(det.scan) : "");
      setIncCard(det.card ? String(det.card) : "");
      setIncLineman(det.lineman ? String(det.lineman) : "");
      setIncShopee(det.shopee ? String(det.shopee) : "");
      setIncNote(det.note || "");
    } else {
      const hs = Number(data.dailyHotSpring?.[dayNum]) || 0;
      setIncCash(hs ? String(hs) : "");
      setIncScan("");
      setIncCard("");
      setIncLineman("");
      setIncShopee("");
      setIncNote("");
    }
  }, [data, incDate, period]);

  // Populate salaries draft when data changes
  useEffect(() => {
    if (!data) return;
    const active = data.staff.filter((s) => s.active);
    const next: Record<string, { amount: string; note: string }> = {};
    for (const s of active) {
      const row = data.salaries.find((x) => x.staffId === s.id);
      next[s.id] = {
        amount: row && row.amount ? String(row.amount) : "",
        note: row?.note || "",
      };
    }
    setSalDraft(next);
  }, [data]);

  const sortedQuickItems = useMemo(() => {
    const taps = getTapCounts();
    const counts: Record<string, number> = {};
    for (const c of data?.costs || []) {
      const desc = String(c.description || "").trim().toLowerCase();
      for (const name of PIZZA_QUICK_ITEMS) {
        const key = name.toLowerCase();
        // Isolated counting so "Makro Invoice" does not inflate plain "Makro"
        if (desc === key || (key !== "makro" && desc.startsWith(key + " "))) {
          counts[name] = (counts[name] || 0) + 1;
        }
      }
    }
    return [...PIZZA_QUICK_ITEMS].sort((a, b) => {
      const scoreA = (counts[a] || 0) * 10 + (Number(taps[a]) || 0);
      const scoreB = (counts[b] || 0) * 10 + (Number(taps[b]) || 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return PIZZA_QUICK_ITEMS.indexOf(a) - PIZZA_QUICK_ITEMS.indexOf(b);
    });
  }, [data?.costs]);

  const postAction = useCallback(
    async (payload: Record<string, unknown>, okText: string) => {
      setSaving(true);
      try {
        const token = await getAccessToken();
        const res = await fetch("/api/acc-mobile-pizza", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ period, ...payload }),
        });
        const json = (await res.json()) as PizzaMobilePayload & { error?: string };
        if (!res.ok) throw new Error(json.error || "Save failed.");
        setData(json);
        onToast(true, json.sheetSynced ? `${okText} (Supabase + Sheet)` : okText);
        return true;
      } catch (err) {
        onToast(false, err instanceof Error ? err.message : "Save error.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [period, onToast]
  );

  const resetExpenseForm = () => {
    setEditingId(null);
    setExpDesc("");
    setExpAmount("");
    setExpNote("");
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmount.replace(",", "."));
    if (!expDesc.trim()) {
      onToast(false, "Enter an expense description.");
      return;
    }
    if (!Number.isFinite(amount) || amount === 0) {
      onToast(false, "Enter a valid amount.");
      return;
    }
    const ok = await postAction(
      {
        action: "upsert-cost",
        cost: {
          id: editingId || undefined,
          date: expDate,
          description: expDesc.trim(),
          amount,
          method: expMethod,
          note: expNote.trim(),
        },
      },
      editingId ? "Expense updated." : "Expense saved."
    );
    if (ok) resetExpenseForm();
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await postAction(
      {
        action: "save-daily-income",
        income: {
          date: incDate,
          cash: Number(incCash.replace(",", ".")) || 0,
          scan: Number(incScan.replace(",", ".")) || 0,
          card: Number(incCard.replace(",", ".")) || 0,
          lineman: Number(incLineman.replace(",", ".")) || 0,
          shopee: Number(incShopee.replace(",", ".")) || 0,
          note: incNote.trim(),
        },
      },
      `Daily income ${incDate} saved.`
    );
    if (ok) void fetchMonth();
  };

  const handleSaveSalaries = async () => {
    if (!data) return;
    const active = data.staff.filter((s) => s.active);
    const list = active.map((s) => ({
      staffId: s.id,
      staffName: s.name,
      amount: round2(Number((salDraft[s.id]?.amount || "0").replace(",", ".")) || 0),
      note: (salDraft[s.id]?.note || "").trim(),
    }));
    await postAction({ action: "save-salaries", salaries: list }, "Salaries saved.");
  };

  const totalExpenses = useMemo(
    () => round2((data?.costs || []).reduce((s, c) => s + (Number(c.amount) || 0), 0)),
    [data?.costs]
  );

  const expensesByMethod = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of data?.costs || []) {
      const m = String(c.method || "CASH");
      map[m] = round2((map[m] || 0) + (Number(c.amount) || 0));
    }
    return map;
  }, [data?.costs]);

  const activeStaff = useMemo(() => (data?.staff || []).filter((s) => s.active), [data?.staff]);
  const totalSalariesDraft = useMemo(
    () =>
      round2(
        activeStaff.reduce(
          (sum, s) => sum + (Number((salDraft[s.id]?.amount || "0").replace(",", ".")) || 0),
          0
        )
      ),
    [activeStaff, salDraft]
  );

  const liveShopTotal =
    (Number(incCash.replace(",", ".")) || 0) +
    (Number(incScan.replace(",", ".")) || 0) +
    (Number(incCard.replace(",", ".")) || 0);
  const liveGrandTotal =
    liveShopTotal +
    (Number(incLineman.replace(",", ".")) || 0) +
    (Number(incShopee.replace(",", ".")) || 0);

  if (loading && !data) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-slate-400">
        <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
        <span className="text-xs font-semibold">Loading Pizza {period}...</span>
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-6">
      {/* ========== TAB 1: EXPENSES ========== */}
      {tab === "expenses" && (
        <div className="space-y-3">
          <form
            onSubmit={handleSaveExpense}
            className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                <Receipt className="h-4 w-4 text-amber-400" />
                {editingId ? "Edit Expense" : "New Pizza Expense"}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetExpenseForm}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-300 cursor-pointer"
                >
                  <X className="h-3 w-3" /> Cancel
                </button>
              )}
            </div>

            {/* Quick Items */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Quick Items
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {sortedQuickItems.map((name) => {
                  const selected = expDesc.trim().toLowerCase() === name.toLowerCase();
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        bumpTapCount(name);
                        setExpDesc(name);
                      }}
                      className={`rounded-lg px-2 py-2 text-[11px] font-bold truncate transition cursor-pointer ${
                        selected
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "bg-slate-900 text-slate-200 border border-slate-700 hover:border-amber-400"
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Payment Method
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {ACTIVE_COST_PAYMENT_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setExpMethod(m)}
                    className={`rounded-lg py-2 text-[11px] font-extrabold transition cursor-pointer ${
                      expMethod === m
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-slate-900 text-slate-300 border border-slate-700 hover:border-amber-400"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px]">
                <span className="font-bold text-slate-400">Date</span>
                <input
                  type="date"
                  required
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                />
              </label>
              <label className="space-y-1 text-[11px]">
                <span className="font-bold text-slate-400">Amount (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  inputMode="decimal"
                  placeholder="0.00"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-black text-amber-300"
                />
              </label>
            </div>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Description</span>
              <input
                type="text"
                required
                placeholder="e.g. Makro, Makro Invoice, Zaino, Gas..."
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </label>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Note (optional)</span>
              <input
                type="text"
                placeholder="Optional note"
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
              />
            </label>

            <button
              id="pizza-mob-save-expense-btn"
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{editingId ? "Update Expense" : "Save Expense"}</span>
            </button>
          </form>

          {/* Month Expenses List */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {period} Expenses ({data?.costs.length || 0})
              </h3>
              <span className="text-xs font-black text-amber-300">{fmtBaht(totalExpenses)}</span>
            </div>
            <div className="divide-y divide-slate-800 max-h-[380px] overflow-y-auto">
              {[...(data?.costs || [])].reverse().map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{c.description}</div>
                    <div className="text-[10px] text-slate-400">
                      {c.date} · <span className="font-bold text-emerald-400">{c.method}</span>
                      {c.note ? ` · ${c.note}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-black text-amber-300 tabular-nums">
                      {fmtBaht(c.amount)}
                    </span>
                    <button
                      type="button"
                      aria-label="Edit expense"
                      onClick={() => {
                        setEditingId(c.id);
                        setExpDate(c.date);
                        setExpDesc(c.description);
                        setExpAmount(String(c.amount));
                        setExpMethod(c.method);
                        setExpNote(c.note || "");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete expense"
                      onClick={() => {
                        if (window.confirm(`Delete "${c.description}" (${fmtBaht(c.amount)})?`)) {
                          void postAction({ action: "delete-cost", id: c.id }, "Expense deleted.");
                        }
                      }}
                      className="rounded-lg bg-rose-950/60 p-1.5 text-rose-400 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ========== TAB 2: DAILY INCOME ========== */}
      {tab === "income" && (
        <div className="space-y-3">
          <form
            onSubmit={handleSaveIncome}
            className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3"
          >
            <h2 className="text-sm font-black text-white flex items-center gap-1.5">
              <Coins className="h-4 w-4 text-emerald-400" />
              Daily Income (Register)
            </h2>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Date</span>
              <input
                type="date"
                required
                value={incDate}
                onChange={(e) => setIncDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </label>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Cash (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={incCash}
                  onChange={(e) => setIncCash(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Scan QR (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={incScan}
                  onChange={(e) => setIncScan(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Card (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={incCard}
                  onChange={(e) => setIncCard(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="font-bold text-slate-400">LINE MAN (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={incLineman}
                  onChange={(e) => setIncLineman(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-emerald-300"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">ShopeeFood (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={incShopee}
                  onChange={(e) => setIncShopee(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-orange-300"
                />
              </label>
            </div>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Note (optional)</span>
              <input
                type="text"
                value={incNote}
                onChange={(e) => setIncNote(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
              />
            </label>

            <div className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 flex items-center justify-between text-xs">
              <div>
                <div className="text-[10px] text-slate-400">Shop Total (Cash+QR+Card)</div>
                <div className="font-black text-emerald-400">{fmtBaht(liveShopTotal)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-400">Grand Total</div>
                <div className="font-black text-white">{fmtBaht(liveGrandTotal)}</div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Save Daily Income</span>
            </button>
          </form>
        </div>
      )}

      {/* ========== TAB 3: SALARIES ========== */}
      {tab === "salaries" && (
        <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-white flex items-center gap-1.5">
              <Users className="h-4 w-4 text-sky-400" />
              Active Staff Salaries ({period})
            </h2>
            <span className="text-xs font-black text-sky-300">{fmtBaht(totalSalariesDraft)}</span>
          </div>
          <div className="space-y-2">
            {activeStaff.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{s.name}</div>
                  {s.role && <div className="text-[10px] text-slate-400">{s.role}</div>}
                </div>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0"
                  value={salDraft[s.id]?.amount || ""}
                  onChange={(e) =>
                    setSalDraft((prev) => ({
                      ...prev,
                      [s.id]: { amount: e.target.value, note: prev[s.id]?.note || "" },
                    }))
                  }
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-right text-xs font-black text-sky-300"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveSalaries()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 py-3 text-sm font-black text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>Save Salaries</span>
          </button>
        </section>
      )}

      {/* ========== TAB 4: SUMMARY ========== */}
      {tab === "summary" && data && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3.5">
              <p className="text-[10px] font-bold uppercase text-slate-400">Shop Income</p>
              <p className="mt-1 text-base font-black text-emerald-400">
                {fmtBaht(data.dailySummary.registerTotal)}
              </p>
              <p className="text-[10px] text-slate-400">{data.dailySummary.daysCount} days recorded</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3.5">
              <p className="text-[10px] font-bold uppercase text-slate-400">Total Expenses</p>
              <p className="mt-1 text-base font-black text-rose-400">{fmtBaht(totalExpenses)}</p>
              <p className="text-[10px] text-slate-400">{data.costs.length} entries</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3.5">
              <p className="text-[10px] font-bold uppercase text-slate-400">Agencies Net</p>
              <p className="mt-1 text-base font-black text-amber-300">
                {fmtBaht((data.lineman?.net || 0) + (data.shopee?.net || 0))}
              </p>
              <p className="text-[10px] text-slate-400">LINE MAN + Shopee</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3.5">
              <p className="text-[10px] font-bold uppercase text-slate-400">Salaries</p>
              <p className="mt-1 text-base font-black text-sky-300">
                {fmtBaht(data.salaries.reduce((s, x) => s + (Number(x.amount) || 0), 0))}
              </p>
              <p className="text-[10px] text-slate-400">{activeStaff.length} active staff</p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Expenses by Method
            </h3>
            {Object.entries(expensesByMethod).length === 0 ? (
              <p className="text-xs text-slate-500">No expenses yet for {period}.</p>
            ) : (
              Object.entries(expensesByMethod)
                .sort((a, b) => b[1] - a[1])
                .map(([method, total]) => (
                  <div key={method} className="flex items-center justify-between text-xs py-1">
                    <span className="font-bold text-slate-200">{method}</span>
                    <span className="font-black text-amber-300 tabular-nums">{fmtBaht(total)}</span>
                  </div>
                ))
            )}
          </section>
        </div>
      )}

      {/* Pizza Bottom Navigation */}
      <nav
        aria-label="Pizza accounting navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-[#0f172a]/95 backdrop-blur-md px-2 py-1.5"
      >
        <div className="mx-auto max-w-lg grid grid-cols-4 gap-1">
          {(
            [
              { id: "expenses", label: "Expenses", icon: <Receipt className="h-5 w-5" /> },
              { id: "income", label: "Income", icon: <Coins className="h-5 w-5" /> },
              { id: "salaries", label: "Salaries", icon: <Users className="h-5 w-5" /> },
              { id: "summary", label: "Summary", icon: <BarChart3 className="h-5 w-5" /> },
            ] as Array<{ id: PizzaTab; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              id={`pizza-mob-nav-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition cursor-pointer ${
                tab === item.id ? "text-amber-400 bg-amber-500/10" : "text-slate-400 hover:text-white"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
