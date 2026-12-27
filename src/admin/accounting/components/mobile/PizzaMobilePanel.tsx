import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Coins,
  Edit3,
  Home,
  Loader2,
  Plus,
  Receipt,
  Save,
  Trash2,
  UserPlus,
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

type PizzaTab = "home" | "income" | "expenses" | "salaries" | "summary";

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

interface SalaryPaymentItem {
  id: string;
  date: string;
  type?: "salary" | "advance";
  amount: number;
  note?: string;
}

type ExtendedSalaryEntry = SalaryEntry & {
  payments?: SalaryPaymentItem[];
};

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
  salaries: ExtendedSalaryEntry[];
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
  const [tab, setTab] = useState<PizzaTab>("home");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<PizzaMobilePayload | null>(null);

  const defaultDate = useMemo(() => {
    const today = todayIso();
    return today.startsWith(period) ? today : `${period}-01`;
  }, [period]);

  // Expense form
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

  // Salaries & Add Staff state
  const [payStaffId, setPayStaffId] = useState<string | null>(null);
  const [payType, setPayType] = useState<"salary" | "advance">("advance");
  const [payDate, setPayDate] = useState(defaultDate);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState("");
  const [newStaffStart, setNewStaffStart] = useState(defaultDate);

  useEffect(() => {
    setExpDate(defaultDate);
    setIncDate(defaultDate);
    setPayDate(defaultDate);
    setNewStaffStart(defaultDate);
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

  const sortedQuickItems = useMemo(() => {
    const taps = getTapCounts();
    const counts: Record<string, number> = {};
    for (const c of data?.costs || []) {
      const desc = String(c.description || "").trim().toLowerCase();
      for (const name of PIZZA_QUICK_ITEMS) {
        const key = name.toLowerCase();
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
      editingId ? "Cost updated." : "Cost saved."
    );
    if (ok) resetExpenseForm();
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    await postAction(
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
  };

  const handleAddSalaryPayment = async (staff: StaffMember) => {
    const amount = Number(payAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      onToast(false, "Enter a positive payment amount.");
      return;
    }
    const label = payType === "salary" ? "Salary" : "Advance";
    const ok = await postAction(
      {
        action: "add-salary-payment",
        payment: {
          staffId: staff.id,
          staffName: staff.name,
          date: payDate,
          type: payType,
          amount,
          note: payNote.trim(),
        },
      },
      `${label} saved for ${staff.name}.`
    );
    if (ok) {
      setPayStaffId(null);
      setPayAmount("");
      setPayNote("");
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim()) {
      onToast(false, "Enter staff member name.");
      return;
    }
    const ok = await postAction(
      {
        action: "add-staff",
        staffMember: {
          name: newStaffName.trim(),
          role: newStaffRole.trim(),
          joinedDate: newStaffStart,
        },
      },
      `Staff "${newStaffName.trim().toUpperCase()}" added.`
    );
    if (ok) {
      setNewStaffName("");
      setNewStaffRole("");
      setShowAddStaff(false);
    }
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
  const totalSalaries = useMemo(
    () => round2((data?.salaries || []).reduce((s, x) => s + (Number(x.amount) || 0), 0)),
    [data?.salaries]
  );

  const salarySplitTotals = useMemo(() => {
    let salaryTotal = 0;
    let advanceTotal = 0;
    for (const x of data?.salaries || []) {
      const payments = Array.isArray(x.payments) ? x.payments : [];
      if (payments.length > 0) {
        for (const p of payments) {
          if (p.type === "salary") salaryTotal += Number(p.amount) || 0;
          else advanceTotal += Number(p.amount) || 0;
        }
      } else {
        salaryTotal += Number(x.amount) || 0;
      }
    }
    return { salaryTotal: round2(salaryTotal), advanceTotal: round2(advanceTotal) };
  }, [data?.salaries]);

  const agenciesNet = round2((data?.lineman?.net || 0) + (data?.shopee?.net || 0));
  const totalIncome = round2((data?.dailySummary?.registerTotal || 0) + agenciesNet);
  const netProfit = round2(totalIncome - totalExpenses - totalSalaries);

  const liveShopTotal =
    (Number(incCash.replace(",", ".")) || 0) +
    (Number(incScan.replace(",", ".")) || 0) +
    (Number(incCard.replace(",", ".")) || 0);
  const liveGrandTotal =
    liveShopTotal +
    (Number(incLineman.replace(",", ".")) || 0) +
    (Number(incShopee.replace(",", ".")) || 0);

  const recordedIncomeDays = useMemo(() => {
    if (!data) return [];
    const out: Array<{ day: number; date: string; det: DailyIncomeDetail }> = [];
    for (let d = 31; d >= 1; d--) {
      const det = data.dailyBreakdown?.[String(d)];
      if (det && ((det.registerTotal || 0) > 0 || (det.lineman || 0) > 0 || (det.shopee || 0) > 0)) {
        out.push({ day: d, date: `${period}-${String(d).padStart(2, "0")}`, det });
      }
    }
    return out;
  }, [data, period]);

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
      {/* ========== TAB 1: HOME ========== */}
      {tab === "home" && data && (
        <div className="space-y-3">
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Overview ({period})
              </h2>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${data.sheetSynced ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>
                {data.sheetSynced ? "Sheet Synced" : "Supabase Live"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Shop Income</p>
                <p className="mt-0.5 text-base font-black text-emerald-400">{fmtBaht(data.dailySummary.registerTotal)}</p>
                <p className="text-[10px] text-slate-500">{data.dailySummary.daysCount} days</p>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Agencies Net</p>
                <p className="mt-0.5 text-base font-black text-amber-300">{fmtBaht(agenciesNet)}</p>
                <p className="text-[10px] text-slate-500">LineMan + Shopee</p>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Costs</p>
                <p className="mt-0.5 text-base font-black text-rose-400">{fmtBaht(totalExpenses)}</p>
                <p className="text-[10px] text-slate-500">{data.costs.length} entries</p>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Estimated Net</p>
                <p className={`mt-0.5 text-base font-black ${netProfit >= 0 ? "text-emerald-300" : "text-rose-400"}`}>
                  {fmtBaht(netProfit)}
                </p>
                <p className="text-[10px] text-slate-500">Sal: {fmtBaht(totalSalaries)}</p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setTab("income")}
              className="rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-left hover:bg-emerald-900/40 transition cursor-pointer"
            >
              <Coins className="h-5 w-5 text-emerald-400" />
              <div className="mt-2 text-sm font-black text-white">+ Daily Income</div>
              <div className="text-[10px] text-emerald-300/80">Cash, QR, Card, Apps</div>
            </button>
            <button
              type="button"
              onClick={() => setTab("expenses")}
              className="rounded-2xl border border-amber-500/30 bg-amber-950/40 p-4 text-left hover:bg-amber-900/40 transition cursor-pointer"
            >
              <Receipt className="h-5 w-5 text-amber-400" />
              <div className="mt-2 text-sm font-black text-white">+ New Cost</div>
              <div className="text-[10px] text-amber-300/80">15 Quick Items</div>
            </button>
            <button
              type="button"
              onClick={() => setTab("salaries")}
              className="rounded-2xl border border-sky-500/30 bg-sky-950/40 p-4 text-left hover:bg-sky-900/40 transition cursor-pointer"
            >
              <Users className="h-5 w-5 text-sky-400" />
              <div className="mt-2 text-sm font-black text-white">Salaries</div>
              <div className="text-[10px] text-sky-300/80">Payments &amp; Staff</div>
            </button>
            <button
              type="button"
              onClick={() => setTab("summary")}
              className="rounded-2xl border border-indigo-500/30 bg-indigo-950/40 p-4 text-left hover:bg-indigo-900/40 transition cursor-pointer"
            >
              <BarChart3 className="h-5 w-5 text-indigo-400" />
              <div className="mt-2 text-sm font-black text-white">Summary</div>
              <div className="text-[10px] text-indigo-300/80">Shop &amp; Agencies</div>
            </button>
          </div>

          {/* Latest 5 expenses */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Latest Costs
            </h3>
            {data.costs.length === 0 ? (
              <p className="text-xs text-slate-500">No costs recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {[...data.costs]
                  .reverse()
                  .slice(0, 5)
                  .map((c) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{c.description}</div>
                        <div className="text-[10px] text-slate-400">{c.date} · {c.method}</div>
                      </div>
                      <span className="font-black text-amber-300 tabular-nums shrink-0">{fmtBaht(c.amount)}</span>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========== TAB 2: INCOME ========== */}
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
                <input type="number" step="0.01" inputMode="decimal" value={incCash} onChange={(e) => setIncCash(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Scan QR (฿)</span>
                <input type="number" step="0.01" inputMode="decimal" value={incScan} onChange={(e) => setIncScan(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Card (฿)</span>
                <input type="number" step="0.01" inputMode="decimal" value={incCard} onChange={(e) => setIncCard(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white" />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="font-bold text-slate-400">LineMan (Today) (฿)</span>
                <input type="number" step="0.01" inputMode="decimal" value={incLineman} onChange={(e) => setIncLineman(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-emerald-300" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-400">Shopee (Today) (฿)</span>
                <input type="number" step="0.01" inputMode="decimal" value={incShopee} onChange={(e) => setIncShopee(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-orange-300" />
              </label>
            </div>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Note (optional)</span>
              <input type="text" value={incNote} onChange={(e) => setIncNote(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200" />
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

          {recordedIncomeDays.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Recorded Days ({recordedIncomeDays.length})
              </h3>
              <div className="divide-y divide-slate-800 max-h-[260px] overflow-y-auto">
                {recordedIncomeDays.map(({ date, det }) => (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setIncDate(date)}
                    className="w-full py-2 flex items-center justify-between text-left hover:bg-slate-800/40 px-1 rounded cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{date}</div>
                      <div className="text-[10px] text-slate-400">
                        C:{det.cash || 0} · QR:{det.scan || 0} · Card:{det.card || 0}
                      </div>
                    </div>
                    <span className="text-xs font-black text-emerald-400 tabular-nums">
                      {fmtBaht(det.registerTotal || 0)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ========== TAB 3: EXPENSES ========== */}
      {tab === "expenses" && (
        <div className="space-y-3">
          <form
            onSubmit={handleSaveExpense}
            className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                <Receipt className="h-4 w-4 text-amber-400" />
                {editingId ? "Edit Cost" : "New Cost"}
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

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick Items</p>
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

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Payment Method</p>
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
                <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white" />
              </label>
              <label className="space-y-1 text-[11px]">
                <span className="font-bold text-slate-400">Amount (฿)</span>
                <input type="number" step="0.01" required inputMode="decimal" placeholder="0.00" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-black text-amber-300" />
              </label>
            </div>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Description</span>
              <input type="text" required placeholder="e.g. Makro, Makro Invoice, Zaino, Gas..." value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white" />
            </label>

            <label className="block space-y-1 text-[11px]">
              <span className="font-bold text-slate-400">Note (optional)</span>
              <input type="text" placeholder="Optional note" value={expNote} onChange={(e) => setExpNote(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200" />
            </label>

            <button
              id="pizza-mob-save-expense-btn"
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{editingId ? "Update Cost" : "Save Cost"}</span>
            </button>
          </form>

          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Recent Costs ({data?.costs.length || 0})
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
                    <span className="text-xs font-black text-amber-300 tabular-nums">{fmtBaht(c.amount)}</span>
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
                          void postAction({ action: "delete-cost", id: c.id }, "Cost deleted.");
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

      {/* ========== TAB 4: SALARIES (PAYMENTS + ADD STAFF) ========== */}
      {tab === "salaries" && (
        <div className="space-y-3">
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                <Users className="h-4 w-4 text-sky-400" />
                Active Staff Salaries ({period})
              </h2>
              <span className="text-xs font-black text-sky-300">{fmtBaht(totalSalaries)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-900/70 p-2.5 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Salary (Month-end)</p>
                <p className="text-sm font-black text-emerald-400 tabular-nums">{fmtBaht(salarySplitTotals.salaryTotal)}</p>
              </div>
              <div className="rounded-xl bg-slate-900/70 p-2.5 border border-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">Advance</p>
                <p className="text-sm font-black text-amber-300 tabular-nums">{fmtBaht(salarySplitTotals.advanceTotal)}</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeStaff.map((s) => {
                const entry = data?.salaries.find((x) => x.staffId === s.id);
                const payments = entry?.payments || [];
                const staffSalarySum =
                  payments.length > 0
                    ? round2(payments.filter((p) => p.type === "salary").reduce((a, p) => a + (Number(p.amount) || 0), 0))
                    : round2(Number(entry?.amount) || 0);
                const staffAdvanceSum =
                  payments.length > 0
                    ? round2(payments.filter((p) => p.type !== "salary").reduce((a, p) => a + (Number(p.amount) || 0), 0))
                    : 0;
                const isAdding = payStaffId === s.id;
                return (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white truncate">{s.name}</div>
                        {s.role && <div className="text-[10px] text-slate-400">{s.role}</div>}
                      </div>
                      <span className="text-xs font-black text-sky-300 tabular-nums shrink-0">
                        Total: {fmtBaht(entry?.amount || 0)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="text-emerald-400 font-bold tabular-nums">
                        Salary: {fmtBaht(staffSalarySum)}
                      </span>
                      <span className="text-amber-300 font-bold tabular-nums">
                        Advance: {fmtBaht(staffAdvanceSum)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isAdding && payType === "advance") {
                            setPayStaffId(null);
                          } else {
                            setPayStaffId(s.id);
                            setPayType("advance");
                            setPayAmount("");
                            setPayNote("");
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          isAdding && payType === "advance"
                            ? "bg-amber-500 text-slate-950 border-amber-400"
                            : "bg-amber-950/40 text-amber-300 border-amber-500/40 hover:bg-amber-900/40"
                        }`}
                      >
                        <Plus className="h-3 w-3" /> Advance
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isAdding && payType === "salary") {
                            setPayStaffId(null);
                          } else {
                            setPayStaffId(s.id);
                            setPayType("salary");
                            setPayAmount("");
                            setPayNote("");
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          isAdding && payType === "salary"
                            ? "bg-emerald-500 text-slate-950 border-emerald-400"
                            : "bg-emerald-950/40 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/40"
                        }`}
                      >
                        <Plus className="h-3 w-3" /> Salary
                      </button>
                    </div>

                    {payments.length > 0 && (
                      <div className="space-y-1 border-t border-slate-800 pt-1.5">
                        {payments.map((p) => {
                          const isSal = p.type === "salary";
                          return (
                            <div key={p.id} className="flex items-center justify-between text-[10px] text-slate-300 gap-2">
                              <span className="truncate">
                                {p.date} ·{" "}
                                <span
                                  className={`rounded px-1 py-0.5 font-bold ${
                                    isSal
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {isSal ? "Salary" : "Advance"}
                                </span>{" "}
                                · <strong className="text-white tabular-nums">{fmtBaht(p.amount)}</strong>
                                {p.note ? ` · ${p.note}` : ""}
                              </span>
                              <button
                                type="button"
                                aria-label="Delete salary payment"
                                onClick={() => {
                                  if (window.confirm(`Delete payment of ${fmtBaht(p.amount)} for ${s.name}?`)) {
                                    void postAction(
                                      { action: "delete-salary-payment", staffId: s.id, paymentId: p.id },
                                      "Payment deleted."
                                    );
                                  }
                                }}
                                className="text-rose-400 hover:text-rose-200 px-1 cursor-pointer shrink-0"
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {isAdding && (
                      <div className="space-y-2 border-t border-slate-800 pt-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          New {payType === "salary" ? "Salary (Month-end)" : "Advance"}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white" />
                          <input type="number" step="0.01" inputMode="decimal" placeholder="Amount (฿)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-black ${payType === "salary" ? "text-emerald-300" : "text-amber-300"}`} />
                        </div>
                        <div className="flex gap-1.5">
                          <input type="text" placeholder={payType === "salary" ? "Note (e.g. Month-end)" : "Note (e.g. Advance)"} value={payNote} onChange={(e) => setPayNote(e.target.value)} className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white" />
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleAddSalaryPayment(s)}
                            className={`rounded-lg px-3 py-1.5 text-[11px] font-bold text-slate-950 cursor-pointer ${
                              payType === "salary"
                                ? "bg-emerald-500 hover:bg-emerald-400"
                                : "bg-amber-500 hover:bg-amber-400"
                            }`}
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Add New Staff Member */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowAddStaff((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-black text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <UserPlus className="h-4 w-4 text-emerald-400" />
                Add Staff Member
              </span>
              <span className="text-slate-400">{showAddStaff ? "−" : "+"}</span>
            </button>

            {showAddStaff && (
              <form onSubmit={handleAddStaff} className="space-y-2.5 text-[11px] pt-1 border-t border-slate-800">
                <label className="block space-y-1">
                  <span className="font-bold text-slate-400">Name</span>
                  <input type="text" required placeholder="e.g. SOMCHAI" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-bold text-slate-400">Role (optional)</span>
                    <input type="text" placeholder="e.g. Kitchen" value={newStaffRole} onChange={(e) => setNewStaffRole(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-slate-400">Start Date</span>
                    <input type="date" value={newStaffStart} onChange={(e) => setNewStaffStart(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  Add Staff Member
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {/* ========== TAB 5: SUMMARY ========== */}
      {tab === "summary" && data && (
        <div className="space-y-3">
          {/* Shop Income */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-white">🏪 Shop Income (Register)</h3>
              <span className="text-[10px] text-slate-400">{data.dailySummary.daysCount} days</span>
            </div>
            <div className="flex justify-between"><span className="text-slate-400">Cash</span><span className="font-bold text-white tabular-nums">{fmtBaht(data.dailySummary.cash)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Scan QR</span><span className="font-bold text-white tabular-nums">{fmtBaht(data.dailySummary.scan)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Card</span><span className="font-bold text-white tabular-nums">{fmtBaht(data.dailySummary.card)}</span></div>
            <div className="flex justify-between border-t border-slate-800 pt-2 font-black text-emerald-400">
              <span>Shop Total</span><span className="tabular-nums">{fmtBaht(data.dailySummary.registerTotal)}</span>
            </div>
          </section>

          {/* Delivery Agencies */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2.5 text-xs">
            <h3 className="font-black text-white">🛵 Delivery Agencies (LineMan &amp; Shopee)</h3>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-white">LineMan</div>
                <div className="text-[10px] text-slate-400">
                  Gross: {fmtBaht(data.lineman?.gross || 0)} · Comm: {fmtBaht(data.lineman?.commission || 0)}
                </div>
              </div>
              <span className="font-black text-emerald-400 tabular-nums">{fmtBaht(data.lineman?.net || 0)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 pt-2">
              <div>
                <div className="font-bold text-white">ShopeeFood</div>
                <div className="text-[10px] text-slate-400">
                  Gross: {fmtBaht(data.shopee?.gross || 0)} · Comm: {fmtBaht(data.shopee?.commission || 0)}
                </div>
              </div>
              <span className="font-black text-orange-300 tabular-nums">{fmtBaht(data.shopee?.net || 0)}</span>
            </div>
          </section>

          {/* Costs by Method */}
          <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2 text-xs">
            <h3 className="font-black text-white">🧾 Costs by Method</h3>
            {Object.entries(expensesByMethod).length === 0 ? (
              <p className="text-slate-500">No costs yet for {period}.</p>
            ) : (
              Object.entries(expensesByMethod)
                .sort((a, b) => b[1] - a[1])
                .map(([method, total]) => (
                  <div key={method} className="flex items-center justify-between py-0.5">
                    <span className="font-bold text-slate-300">{method}</span>
                    <span className="font-black text-amber-300 tabular-nums">{fmtBaht(total)}</span>
                  </div>
                ))
            )}
            <div className="flex justify-between border-t border-slate-800 pt-2 font-black text-rose-400">
              <span>Total Costs</span><span className="tabular-nums">{fmtBaht(totalExpenses)}</span>
            </div>
          </section>

          {/* Monthly Balance */}
          <section className="rounded-2xl border border-amber-500/30 bg-[#1e293b] p-4 space-y-2 text-xs">
            <h3 className="font-black text-white">📊 Monthly Balance ({period})</h3>
            <div className="flex justify-between"><span className="text-slate-400">Total Income (Shop + Agencies)</span><span className="font-bold text-emerald-400 tabular-nums">{fmtBaht(totalIncome)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Total Costs</span><span className="font-bold text-rose-400 tabular-nums">- {fmtBaht(totalExpenses)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Salary (Month-end)</span><span className="font-bold text-emerald-300 tabular-nums">- {fmtBaht(salarySplitTotals.salaryTotal)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Advance</span><span className="font-bold text-amber-300 tabular-nums">- {fmtBaht(salarySplitTotals.advanceTotal)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400 font-bold">Total Salaries</span><span className="font-bold text-sky-300 tabular-nums">- {fmtBaht(totalSalaries)}</span></div>
            <div className="flex justify-between border-t border-slate-700 pt-2 text-sm font-black">
              <span className="text-white">Net Profit</span>
              <span className={netProfit >= 0 ? "text-emerald-400 tabular-nums" : "text-rose-400 tabular-nums"}>
                {fmtBaht(netProfit)}
              </span>
            </div>
          </section>
        </div>
      )}

      {/* 5-Tab Bottom Navigation (1:1 parity with original MiniApp.html) */}
      <nav
        aria-label="FP Pizza Accounting navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-[#0f172a]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto max-w-lg grid grid-cols-5">
          {(
            [
              { id: "home", label: "Home", icon: <Home className="h-5 w-5" /> },
              { id: "income", label: "Income", icon: <Coins className="h-5 w-5" /> },
              { id: "expenses", label: "Costs", icon: <Receipt className="h-5 w-5" /> },
              { id: "salaries", label: "Salaries", icon: <Users className="h-5 w-5" /> },
              { id: "summary", label: "Summary", icon: <BarChart3 className="h-5 w-5" /> },
            ] as Array<{ id: PizzaTab; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              id={`pizza-mob-nav-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-bold transition cursor-pointer ${
                tab === item.id ? "text-amber-400" : "text-slate-500 hover:text-slate-300"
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
