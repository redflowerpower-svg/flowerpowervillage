import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import "./accountingMobileTheme.css";
import { MathNumberInput, evalMathExpr } from "./MathNumberInput";
import {
  type BaseSalaryMap,
  resolveBaseSalaryForPeriod,
} from "../../lib/baseSalaryHistory";

type PizzaTab = "home" | "income" | "costs" | "salaries" | "summary";
type SummaryMode = "month" | "last12" | "year" | "all" | "custom";

const QUICK_ITEMS = [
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

interface StaffDayOffItem {
  id: string;
  date: string;
  fraction: 0.5 | 1;
}

type ExtendedSalaryEntry = SalaryEntry & {
  payments?: SalaryPaymentItem[];
  daysOff?: StaffDayOffItem[];
};

type ExtendedStaffMember = StaffMember & {
  joinedDate?: string;
  exitedDate?: string;
};

interface HistoricalMeta {
  isSeededHistorical?: boolean;
  historicalWalkingStreetTotal?: number;
  historicalSalaryTotal?: number;
  historicalCostsCash?: number;
  notes?: string;
}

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
  staff: ExtendedStaffMember[];
  baseSalaries?: BaseSalaryMap;
  historical?: HistoricalMeta | null;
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

interface StatsMonthRow {
  period: string;
  hsTotal: number;
  wsTotal: number;
  linemanNet: number;
  shopeeNet: number;
  totalIncomes: number;
  totalCosts: number;
  totalSalary: number;
  gain: number;
  costsByMethod: Record<string, number>;
}

interface StatsResponse {
  ok: boolean;
  mode: string;
  refPeriod: string;
  label: string;
  totals: {
    hsTotal: number;
    wsTotal: number;
    linemanNet: number;
    shopeeNet: number;
    totalIncomes: number;
    totalCosts: number;
    totalSalary: number;
    gain: number;
    marginPct: number;
    costsByMethod: Record<string, number>;
  };
  averages: {
    activeMonths: number;
    incomes: number;
    costs: number;
    salaries: number;
    gain: number;
  };
  bestMonth: StatsMonthRow | null;
  worstMonth: StatsMonthRow | null;
  months: StatsMonthRow[];
  methods: string[];
}

function fmtB(n: number): string {
  return `${round2(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ฿`;
}

function todayIso(): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, "0")}-${String(bkk.getUTCDate()).padStart(2, "0")}`;
}

function lastDayOfPeriod(period: string): string {
  const parts = String(period || "").split("-");
  if (parts.length !== 2) return todayIso();
  const lastDay = new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
  return `${parts[0]}-${parts[1]}-${String(lastDay).padStart(2, "0")}`;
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
  onChangePeriod?: (period: string) => void;
  onToast: (ok: boolean, text: string, sticky?: boolean) => void;
}

export function PizzaMobilePanel({ period, onChangePeriod, onToast }: Props) {
  const [tab, setTab] = useState<PizzaTab>("home");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<PizzaMobilePayload | null>(null);

  // Double-tap arming (zero window.confirm)
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const armTimerRef = useRef<number | null>(null);
  const armKey = useCallback((key: string): boolean => {
    if (armedKey === key) {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
      setArmedKey(null);
      return true;
    }
    if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    setArmedKey(key);
    armTimerRef.current = window.setTimeout(() => {
      setArmedKey((cur) => (cur === key ? null : cur));
      armTimerRef.current = null;
    }, 4000);
    return false;
  }, [armedKey]);

  useEffect(() => {
    return () => {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  const defaultDate = useMemo(() => {
    const today = todayIso();
    return today.startsWith(period) ? today : `${period}-01`;
  }, [period]);

  // Evening Closing (income) state
  const [incDate, setIncDate] = useState(defaultDate);
  const [incRegister, setIncRegister] = useState("");
  const [incCash, setIncCash] = useState("");
  const [incScan, setIncScan] = useState("");
  const [incCard, setIncCard] = useState("");
  const [incLineman, setIncLineman] = useState("");
  const [incShopee, setIncShopee] = useState("");
  const [incNote, setIncNote] = useState("");
  const [noteError, setNoteError] = useState(false);
  const incNoteRef = useRef<HTMLInputElement | null>(null);

  // Costs state
  const [editingCostId, setEditingCostId] = useState<string | null>(null);
  const [costDate, setCostDate] = useState(defaultDate);
  const [costDesc, setCostDesc] = useState("");
  const [costAmount, setCostAmount] = useState("");
  const [costMethod, setCostMethod] = useState<CostPaymentMethod>("CASH");
  const [costNote, setCostNote] = useState("");
  const costDescRef = useRef<HTMLInputElement | null>(null);

  // Staff & Salaries inline state (mirrors MiniApp.html 1:1)
  const [salInputs, setSalInputs] = useState<Record<string, string>>({});
  const [baseSalInputs, setBaseSalInputs] = useState<Record<string, string>>({});
  const [endingStaffId, setEndingStaffId] = useState<string | null>(null);
  const [endingDate, setEndingDate] = useState(todayIso());
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState("");
  const [newStaffStart, setNewStaffStart] = useState(defaultDate);

  // Summary stats state
  const [summaryMode, setSummaryMode] = useState<SummaryMode>("month");
  const [customFrom, setCustomFrom] = useState<string>(() => `${period.slice(0, 4)}-01`);
  const [customTo, setCustomTo] = useState<string>(() => period);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsData, setStatsData] = useState<StatsResponse | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Sync default dates when period changes (preserve costDate when editing)
  useEffect(() => {
    setIncDate((prev) => (prev && prev.startsWith(period) ? prev : defaultDate));
    setCostDate((prev) => (editingCostId ? prev : prev && prev.startsWith(period) ? prev : defaultDate));
    setNewStaffStart((prev) => (prev && prev.startsWith(period) ? prev : defaultDate));
  }, [period, defaultDate, editingCostId]);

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
      onToast(false, err instanceof Error ? err.message : "Failed loading Pizza data.", true);
    } finally {
      setLoading(false);
    }
  }, [period, onToast]);

  useEffect(() => {
    void fetchMonth();
  }, [fetchMonth]);

  // Prefill Evening Closing whenever date or month data changes
  useEffect(() => {
    if (!data || !incDate.startsWith(period)) return;
    const dayNum = String(Number.parseInt(incDate.slice(8, 10), 10));
    const det = data.dailyBreakdown?.[dayNum];
    if (det) {
      const reg = det.registerTotal || data.dailyHotSpring?.[dayNum] || 0;
      setIncRegister(reg ? String(reg) : "");
      setIncCash(det.cash ? String(det.cash) : "");
      setIncScan(det.scan ? String(det.scan) : "");
      setIncCard(det.card ? String(det.card) : "");
      setIncLineman(det.lineman ? String(det.lineman) : "");
      setIncShopee(det.shopee ? String(det.shopee) : "");
      setIncNote(det.note || "");
    } else {
      const hs = Number(data.dailyHotSpring?.[dayNum]) || 0;
      setIncRegister(hs ? String(hs) : "");
      setIncCash("");
      setIncScan("");
      setIncCard("");
      setIncLineman("");
      setIncShopee("");
      setIncNote("");
    }
    setNoteError(false);
  }, [data, incDate, period]);

  const loadStats = useCallback(
    async (mode: SummaryMode) => {
      if (mode === "month") return;
      setStatsLoading(true);
      setStatsError(null);
      try {
        const token = await getAccessToken();
        const extra =
          mode === "custom"
            ? `&from=${encodeURIComponent(customFrom)}&to=${encodeURIComponent(customTo)}`
            : "";
        const res = await fetch(
          `/api/acc-mobile-pizza?action=stats&mode=${encodeURIComponent(mode)}&ref=${encodeURIComponent(period)}${extra}`,
          { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
        );
        const json = (await res.json()) as StatsResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed loading statistics.");
        setStatsData(json);
      } catch (err) {
        setStatsError(err instanceof Error ? err.message : "Failed loading statistics.");
      } finally {
        setStatsLoading(false);
      }
    },
    [period, customFrom, customTo]
  );

  useEffect(() => {
    if (summaryMode !== "month") {
      void loadStats(summaryMode);
    }
  }, [summaryMode, period, customFrom, customTo, loadStats]);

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
        setData((prev) => ({
          ...json,
          baseSalaries: json.baseSalaries ?? prev?.baseSalaries,
        }));
        onToast(true, json.sheetSynced ? `${okText} (Supabase + Sheet)` : okText);
        return true;
      } catch (err) {
        onToast(false, err instanceof Error ? err.message : "Save error.", true);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [period, onToast]
  );

  // Live Cash Check (exact MiniApp.html formula)
  const cashCheck = useMemo(() => {
    const reg = round2(evalMathExpr(incRegister) ?? 0);
    const cash = round2(evalMathExpr(incCash) ?? 0);
    const scan = round2(evalMathExpr(incScan) ?? 0);
    const card = round2(evalMathExpr(incCard) ?? 0);
    const counted = round2(cash + scan + card);
    const target = reg > 0 ? reg : counted;
    const diff = round2(counted - target);
    const isEmpty = reg === 0 && counted === 0;
    const isBalanced = !isEmpty && Math.abs(diff) < 0.01;
    const hasHardMismatch = reg > 0 && counted > 0 && Math.abs(diff) >= 0.01;
    return { reg, cash, scan, card, counted, target, diff, isEmpty, isBalanced, hasHardMismatch };
  }, [incRegister, incCash, incScan, incCard]);

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const noteVal = incNote.trim();
    if (cashCheck.hasHardMismatch) {
      const sign = cashCheck.diff > 0 ? "+" : "";
      if (!noteVal) {
        setNoteError(true);
        incNoteRef.current?.focus();
        onToast(
          false,
          `⚠️ Difference ${sign}${fmtB(cashCheck.diff)} (Counted ${fmtB(cashCheck.counted)} vs Register ${fmtB(cashCheck.reg)}). Fix the numbers or explain why in Note.`,
          true
        );
        return;
      }
      if (!armKey("save-income-diff")) return;
    }

    await postAction(
      {
        action: "save-daily-income",
        income: {
          date: incDate,
          registerTotal: cashCheck.reg > 0 ? cashCheck.reg : cashCheck.counted,
          cash: cashCheck.cash,
          scan: cashCheck.scan,
          card: cashCheck.card,
          lineman: evalMathExpr(incLineman) ?? 0,
          shopee: evalMathExpr(incShopee) ?? 0,
          note: noteVal,
        },
      },
      "Evening closing saved!"
    );
    setNoteError(false);
  };

  // Costs helpers
  const sortedQuickItems = useMemo(() => {
    const taps = getTapCounts();
    const counts: Record<string, number> = {};
    for (const c of data?.costs || []) {
      const desc = String(c.description || "").trim().toLowerCase();
      for (const name of QUICK_ITEMS) {
        const key = name.toLowerCase();
        if (desc === key || (key !== "makro" && desc.startsWith(key + " "))) {
          counts[name] = (counts[name] || 0) + 1;
        }
      }
    }
    return [...QUICK_ITEMS].sort((a, b) => {
      const scoreA = (counts[a] || 0) * 10 + (Number(taps[a]) || 0);
      const scoreB = (counts[b] || 0) * 10 + (Number(taps[b]) || 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return QUICK_ITEMS.indexOf(a) - QUICK_ITEMS.indexOf(b);
    });
  }, [data?.costs]);

  const recentCosts = useMemo(() => {
    return [...(data?.costs || [])]
      .sort((a, b) => {
        const byDate = String(b.date || "").localeCompare(String(a.date || ""));
        if (byDate !== 0) return byDate;
        return String(b.id || "").localeCompare(String(a.id || ""));
      })
      .slice(0, 60);
  }, [data?.costs]);

  const handleQuickItem = (name: string) => {
    bumpTapCount(name);
    const val = `${name} `;
    setCostDesc(val);
    window.setTimeout(() => {
      const el = costDescRef.current;
      if (!el) return;
      el.focus();
      try {
        el.setSelectionRange(val.length, val.length);
      } catch {
        // Ignore selection errors
      }
    }, 0);
  };

  const cancelEditCost = () => {
    setEditingCostId(null);
    setCostDesc("");
    setCostAmount("");
    setCostNote("");
  };

  const startEditCost = (c: CostEntry) => {
    setEditingCostId(c.id);
    setCostDate(c.date || defaultDate);
    setCostDesc(c.description || "");
    setCostAmount(String(c.amount || ""));
    setCostNote(c.note || "");
    setCostMethod(c.method || "CASH");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = evalMathExpr(costAmount);
    if (!costDesc.trim()) {
      onToast(false, "Please enter a cost description.");
      return;
    }
    if (amt === null || !Number.isFinite(amt) || amt === 0) {
      onToast(false, "Please enter a valid amount.");
      return;
    }
    const isEdit = Boolean(editingCostId);
    const ok = await postAction(
      {
        action: "upsert-cost",
        cost: {
          id: editingCostId || undefined,
          date: costDate,
          description: costDesc.trim(),
          amount: amt,
          method: costMethod,
          note: costNote.trim(),
        },
      },
      isEdit ? "Cost updated!" : "Cost saved!"
    );
    if (ok) cancelEditCost();
  };

  // Salaries & Staff helpers
  const handleSaveSalary = async (member: ExtendedStaffMember, payType: "advance" | "salary") => {
    const raw = salInputs[member.id] || "";
    const amt = evalMathExpr(raw);
    if (!raw.trim() || amt === null || !Number.isFinite(amt) || amt <= 0) {
      onToast(false, "Please enter an amount greater than 0.");
      return;
    }
    const ok = await postAction(
      {
        action: "add-salary-payment",
        payment: {
          staffId: member.id,
          staffName: member.name,
          date: lastDayOfPeriod(period),
          type: payType,
          amount: amt,
          note: "",
        },
      },
      `${payType === "advance" ? "Advance" : "Salary"} saved for ${member.name} (${period})!`
    );
    if (ok) {
      setSalInputs((prev) => ({ ...prev, [member.id]: "" }));
    }
  };

  const handleAddDayOff = async (member: ExtendedStaffMember, fraction: 0.5 | 1) => {
    const today = todayIso();
    const date = today.startsWith(period) ? today : `${period}-01`;
    await postAction(
      {
        action: "add-day-off",
        staffId: member.id,
        staffName: member.name,
        date,
        fraction,
      },
      `${fraction === 0.5 ? "½" : "1"} day off added for ${member.name}!`
    );
  };

  useEffect(() => {
    const map = data?.baseSalaries;
    if (!map) return;
    setBaseSalInputs(
      Object.fromEntries(
        Object.entries(map)
          .map(([k, v]) => [k, resolveBaseSalaryForPeriod(v, period)] as const)
          .filter(([, amt]) => amt > 0)
          .map(([k, amt]) => [k, String(amt)])
      )
    );
  }, [data?.baseSalaries, period]);

  const handleSaveBaseSalary = async (member: ExtendedStaffMember, rawVal: string) => {
    const parsed = evalMathExpr(rawVal);
    const amount = parsed !== null && parsed > 0 ? round2(parsed) : 0;
    const prev = resolveBaseSalaryForPeriod(data?.baseSalaries?.[member.id], period);
    if (amount === prev) return;
    await postAction(
      {
        action: "set-staff-base-salary",
        staffId: member.id,
        amount,
      },
      `Base salary updated for ${member.name} (from ${period})!`
    );
  };

  const handleDeleteDayOff = async (staffId: string, dayOffId: string) => {
    await postAction(
      {
        action: "delete-day-off",
        staffId,
        dayOffId,
      },
      "Day off removed."
    );
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newStaffName.trim();
    if (!name) {
      onToast(false, "Please enter staff name.");
      return;
    }
    const ok = await postAction(
      {
        action: "add-staff",
        staffMember: {
          name,
          role: newStaffRole.trim(),
          joinedDate: newStaffStart || defaultDate,
        },
      },
      "Staff member added!"
    );
    if (ok) {
      setNewStaffName("");
      setNewStaffRole("");
    }
  };

  const handleEndStaffConfirm = async (member: ExtendedStaffMember) => {
    const exitDate = endingDate || todayIso();
    const ok = await postAction(
      {
        action: "update-staff-status",
        staffId: member.id,
        subAction: "end",
        exitedDate: exitDate,
      },
      `${member.name} marked as ended on ${exitDate}.`
    );
    if (ok) setEndingStaffId(null);
  };

  // Monthly Summary calculations (exact 1:1 with MiniApp.html + Code.gs)
  const monthlyStats = useMemo(() => {
    const costs = data?.costs || [];
    const costsByMethod: Record<string, number> = {};
    let totalCosts = 0;
    if (costs.length > 0) {
      for (const c of costs) {
        const m = String(c.method || "CASH");
        const a = Number(c.amount) || 0;
        costsByMethod[m] = round2((costsByMethod[m] || 0) + a);
        totalCosts = round2(totalCosts + a);
      }
    } else if (data?.historical?.historicalCostsCash && data.historical.historicalCostsCash > 0) {
      costsByMethod.CASH = round2(data.historical.historicalCostsCash);
      totalCosts = round2(data.historical.historicalCostsCash);
    }

    const bd = data?.dailyBreakdown || {};
    const hsMap = data?.dailyHotSpring || {};
    let sumCash = 0;
    let sumScan = 0;
    let sumCard = 0;
    let regTotal = 0;
    let daysCount = 0;
    for (let d = 1; d <= 31; d++) {
      const k = String(d);
      const dayHs = Number(hsMap[k] || 0);
      const b = bd[k];
      if (dayHs > 0 || (b && (b.registerTotal > 0 || b.cash > 0 || b.scan > 0 || b.card > 0))) {
        daysCount++;
      }
      if (b) {
        sumCash += Number(b.cash || 0);
        sumScan += Number(b.scan || 0);
        sumCard += Number(b.card || 0);
        regTotal += Number(b.registerTotal || dayHs || 0);
      } else {
        regTotal += dayHs;
      }
    }
    sumCash = round2(sumCash);
    sumScan = round2(sumScan);
    sumCard = round2(sumCard);
    regTotal = round2(regTotal);
    const countedTotal = round2(sumCash + sumScan + sumCard);
    const variance = round2(countedTotal - regTotal);
    const cashExpenses = Number(costsByMethod.CASH || 0);
    const netCashDrawer = round2(sumCash - cashExpenses);

    const wsTotal = round2(Number(data?.historical?.historicalWalkingStreetTotal) || 0);
    const lm = data?.lineman || { gross: 0, commission: 0, net: 0 };
    const sp = data?.shopee || { gross: 0, commission: 0, net: 0 };
    const lmPct = lm.gross > 0 ? ((lm.commission / lm.gross) * 100).toFixed(1) : "0.0";
    const spPct = sp.gross > 0 ? ((sp.commission / sp.gross) * 100).toFixed(1) : "0.0";
    const deliveryNet = round2(Number(lm.net || 0) + Number(sp.net || 0));

    const salList = data?.salaries || [];
    const detailedSalaryTotal = round2(
      salList.reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
    );
    const histSalaryTotal = round2(Number(data?.historical?.historicalSalaryTotal) || 0);
    const totalSalary = detailedSalaryTotal > 0 ? detailedSalaryTotal : histSalaryTotal;

    const totalIncomes = round2(regTotal + wsTotal + deliveryNet);
    const gain = round2(totalIncomes - totalCosts - totalSalary);

    return {
      costsByMethod,
      totalCosts,
      sumCash,
      sumScan,
      sumCard,
      regTotal,
      countedTotal,
      variance,
      netCashDrawer,
      daysCount,
      wsTotal,
      lm,
      sp,
      lmPct,
      spPct,
      deliveryNet,
      detailedSalaryTotal,
      histSalaryTotal,
      totalSalary,
      totalIncomes,
      gain,
    };
  }, [data]);

  // Staff lists (active + former with salaries + orphan salaries)
  const staffGroups = useMemo(() => {
    const allStaff = data?.staff || [];
    const salMap = new Map<string, ExtendedSalaryEntry>();
    for (const s of data?.salaries || []) salMap.set(s.staffId, s);
    const activeStaff = allStaff.filter((s) => s.active);
    const inactiveStaff = allStaff.filter((s) => !s.active);
    const seen = new Set(activeStaff.map((s) => s.id));
    const formerWithSalary = inactiveStaff.filter((s) => {
      const entry = salMap.get(s.id);
      return (entry?.amount || 0) > 0 || (entry?.payments || []).length > 0;
    });
    for (const s of formerWithSalary) seen.add(s.id);
    const orphanSalaries = (data?.salaries || []).filter(
      (s) => !seen.has(s.staffId) && Number(s.amount || 0) > 0
    );
    return {
      salMap,
      activeStaff,
      inactiveStaff,
      staffToRender: [...activeStaff, ...formerWithSalary],
      orphanSalaries,
    };
  }, [data?.staff, data?.salaries]);

  // Expected total end-of-month salaries (base Monthly - days off - mid-month pro-rata, NOT isolated advances)
  const homeSalariesTotal = useMemo(() => {
    const baseMap = data?.baseSalaries || {};
    let totalExpected = 0;
    let hasAnyBase = false;
    for (const member of staffGroups.activeStaff) {
      const baseSal = round2(resolveBaseSalaryForPeriod(baseMap[member.id], period));
      if (baseSal <= 0) continue;
      hasAnyBase = true;
      const salEntry = staffGroups.salMap.get(member.id);
      const offItems = Array.isArray(salEntry?.daysOff) ? salEntry.daysOff : [];
      const offTotal = round2(offItems.reduce((acc, x) => acc + (Number(x.fraction) || 0), 0));
      const offDeduction = round2((baseSal / 30) * offTotal);
      const joinDay =
        member.joinedDate && member.joinedDate.startsWith(`${period}-`)
          ? Number.parseInt(member.joinedDate.slice(8, 10), 10)
          : 0;
      const preJoinDays = joinDay > 1 ? Math.min(30, joinDay - 1) : 0;
      const effectiveBase =
        preJoinDays > 0 ? round2(Math.max(0, baseSal - (baseSal / 30) * preJoinDays)) : baseSal;
      totalExpected = round2(totalExpected + Math.max(0, effectiveBase - offDeduction));
    }
    return hasAnyBase ? totalExpected : monthlyStats.totalSalary;
  }, [data?.baseSalaries, staffGroups.activeStaff, staffGroups.salMap, period, monthlyStats.totalSalary]);

  const homeNetProfit = useMemo(
    () => round2(monthlyStats.totalIncomes - monthlyStats.totalCosts - homeSalariesTotal),
    [monthlyStats.totalIncomes, monthlyStats.totalCosts, homeSalariesTotal]
  );

  if (loading && !data) {
    return (
      <div className="fp-card" style={{ textAlign: "center", padding: 24 }}>
        <div className="fp-sub">Loading {period}...</div>
      </div>
    );
  }

  return (
    <div>
      {/* ========== TAB 0: HOME (1:1 MiniApp.html) ========== */}
      {tab === "home" && data && (
        <div>
          <div className="fp-home-grid">
            <button type="button" className="fp-home-tile" onClick={() => setTab("income")}>
              <div className="ico">🌙</div>
              <div className="ttl">Evening Closing</div>
              <div className="dsc">Register, Cash, Scan, Apps</div>
            </button>
            <button type="button" className="fp-home-tile" onClick={() => setTab("costs")}>
              <div className="ico">🧾</div>
              <div className="ttl">Add Cost</div>
              <div className="dsc">Daily costs &amp; methods</div>
            </button>
            <button type="button" className="fp-home-tile" onClick={() => setTab("salaries")}>
              <div className="ico">👷</div>
              <div className="ttl">Salaries &amp; Staff</div>
              <div className="dsc">Pay, add or end staff</div>
            </button>
            <button type="button" className="fp-home-tile" onClick={() => setTab("summary")}>
              <div className="ico">📊</div>
              <div className="ttl">Summary</div>
              <div className="dsc">Monthly profit &amp; totals</div>
            </button>
          </div>

          <div className="fp-card">
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Month Snapshot</div>
            <div className="fp-kpi-grid" style={{ marginBottom: 0 }}>
              <div className="fp-kpi">
                <div className="fp-sub">Total Incomes</div>
                <div className="val">{fmtB(monthlyStats.totalIncomes)}</div>
              </div>
              <div className="fp-kpi">
                <div className="fp-sub">Net Profit</div>
                <div
                  className="val"
                  style={{ color: homeNetProfit >= 0 ? "#4ade80" : "#f87171" }}
                >
                  {fmtB(homeNetProfit)}
                </div>
              </div>
              <div className="fp-kpi">
                <div className="fp-sub">Total Costs</div>
                <div className="val">{fmtB(monthlyStats.totalCosts)}</div>
              </div>
              <div className="fp-kpi">
                <div className="fp-sub">Total Salaries</div>
                <div className="val">{fmtB(homeSalariesTotal)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== TAB 1: EVENING CLOSING (1:1 MiniApp.html) ========== */}
      {tab === "income" && (
        <form className="fp-card" onSubmit={(e) => void handleSaveIncome(e)}>
          <label className="fp-label" htmlFor="incDate">Closing Date</label>
          <input
            id="incDate"
            type="date"
            className="fp-input"
            value={incDate}
            onClick={(e) => openPicker(e.currentTarget)}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) return;
              setIncDate(val);
              const targetP = val.slice(0, 7);
              if (targetP !== period && onChangePeriod) onChangePeriod(targetP);
            }}
          />

          <label className="fp-label" htmlFor="incRegister">
            Register Total (POS / HotSpring) (฿)
          </label>
          <MathNumberInput
            id="incRegister"
            className="fp-input"
            placeholder="e.g. 5400"
            value={incRegister}
            onChangeText={setIncRegister}
          />

          <div className="fp-grid2">
            <div>
              <label className="fp-label" htmlFor="incCash">Cash (Manual Count) (฿)</label>
              <MathNumberInput
                id="incCash"
                className="fp-input"
                placeholder="0"
                value={incCash}
                onChangeText={setIncCash}
              />
            </div>
            <div>
              <label className="fp-label" htmlFor="incScan">Scan (QR Payments) (฿)</label>
              <MathNumberInput
                id="incScan"
                className="fp-input"
                placeholder="0"
                value={incScan}
                onChangeText={setIncScan}
              />
            </div>
          </div>

          <label className="fp-label" htmlFor="incCard">Card (if any) (฿)</label>
          <MathNumberInput
            id="incCard"
            className="fp-input"
            placeholder="0"
            value={incCard}
            onChangeText={setIncCard}
          />

          <div
            id="cashCheckBox"
            className={`fp-check-box ${cashCheck.isEmpty || cashCheck.isBalanced ? "fp-check-ok" : "fp-check-warn"}`}
          >
            {cashCheck.isEmpty
              ? "Cash Check: Enter amounts to verify"
              : cashCheck.isBalanced
              ? `✅ Balanced: Counted ${fmtB(cashCheck.counted)} matches Register`
              : `⚠️ Difference: ${cashCheck.diff > 0 ? "+" : ""}${fmtB(cashCheck.diff)} (Counted ${fmtB(cashCheck.counted)} vs Register ${fmtB(cashCheck.target)})`}
          </div>

          <div className="fp-grid2">
            <div>
              <label className="fp-label" htmlFor="incLineman">Lineman (Today) (฿)</label>
              <MathNumberInput
                id="incLineman"
                className="fp-input"
                placeholder="0"
                value={incLineman}
                onChangeText={setIncLineman}
              />
            </div>
            <div>
              <label className="fp-label" htmlFor="incShopee">Shopee (Today) (฿)</label>
              <MathNumberInput
                id="incShopee"
                className="fp-input"
                placeholder="0"
                value={incShopee}
                onChangeText={setIncShopee}
              />
            </div>
          </div>

          <label className="fp-label" htmlFor="incNote">Note (optional)</label>
          <input
            ref={incNoteRef}
            id="incNote"
            type="text"
            className={`fp-input ${noteError ? "fp-input-err" : ""}`}
            placeholder="e.g. Rainy evening / cash difference reason"
            value={incNote}
            onChange={(e) => {
              setIncNote(e.target.value);
              if (noteError) setNoteError(false);
            }}
          />

          <button
            type="submit"
            id="btnSaveIncome"
            disabled={saving}
            className={`fp-btn ${armedKey === "save-income-diff" ? "fp-btn-armed" : ""}`}
          >
            {saving
              ? "Saving..."
              : armedKey === "save-income-diff"
              ? `Save with ${cashCheck.diff > 0 ? "+" : ""}${fmtB(cashCheck.diff)}?`
              : "Save Evening Closing"}
          </button>
        </form>
      )}

      {/* ========== TAB 2: COSTS (1:1 MiniApp.html) ========== */}
      {tab === "costs" && (
        <div>
          <form className="fp-card" onSubmit={(e) => void handleSaveCost(e)}>
            <label className="fp-label" htmlFor="costDate">Cost Date</label>
            <input
              id="costDate"
              type="date"
              className="fp-input"
              value={costDate}
              onClick={(e) => openPicker(e.currentTarget)}
              onChange={(e) => setCostDate(e.target.value)}
            />

            <label className="fp-label" htmlFor="quickItemsSelect">Quick Items</label>
            <select
              id="quickItemsSelect"
              className="fp-select"
              value=""
              onChange={(e) => {
                const name = e.target.value;
                if (name) handleQuickItem(name);
              }}
            >
              <option value="">— Select quick item —</option>
              {sortedQuickItems.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <label className="fp-label" htmlFor="costDesc">Description</label>
            <input
              ref={costDescRef}
              id="costDesc"
              type="text"
              className="fp-input"
              placeholder="e.g. Makro, Makro Invoice, Zaino, Gas..."
              value={costDesc}
              onChange={(e) => setCostDesc(e.target.value)}
            />

            <label className="fp-label" htmlFor="costAmount">Amount (฿)</label>
            <MathNumberInput
              id="costAmount"
              className="fp-input"
              placeholder="e.g. 1470 or 1000+470"
              value={costAmount}
              onChangeText={setCostAmount}
            />

            <label className="fp-label">Payment Method</label>
            <div className="fp-methods" id="methodsGrid">
              {ACTIVE_COST_PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`fp-method-btn ${costMethod === m ? "active" : ""}`}
                  onClick={() => setCostMethod(m)}
                >
                  {m}
                </button>
              ))}
            </div>

            <label className="fp-label" htmlFor="costNote">Note (optional)</label>
            <input
              id="costNote"
              type="text"
              className="fp-input"
              placeholder="Optional detail"
              value={costNote}
              onChange={(e) => setCostNote(e.target.value)}
            />

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="submit"
                id="btnAddCost"
                disabled={saving}
                className="fp-btn"
                style={{ flex: 1 }}
              >
                {saving ? "Saving..." : editingCostId ? "Update Cost" : "Save Cost"}
              </button>
              {editingCostId && (
                <button
                  type="button"
                  id="btnCancelEditCost"
                  className="fp-btn fp-btn-sec"
                  style={{ width: "auto", padding: "12px 14px" }}
                  onClick={cancelEditCost}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="fp-card">
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Recent Costs This Month</div>
            {recentCosts.length === 0 ? (
              <div className="fp-sub">No costs this month.</div>
            ) : (
              <div>
                {recentCosts.map((c) => {
                  const delKey = `del-cost-${c.id}`;
                  return (
                    <div key={c.id} className="fp-row">
                      <div style={{ minWidth: 0 }}>
                        <strong>{c.description}</strong>
                        <div className="fp-sub">
                          {c.date} · {c.method}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <strong className="fp-num">{fmtB(c.amount)}</strong>
                        <button
                          type="button"
                          className="fp-btn-sm fp-btn-sec"
                          aria-label="Edit cost"
                          onClick={() => startEditCost(c)}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className={`fp-btn-sm fp-btn-del ${armedKey === delKey ? "fp-btn-armed" : ""}`}
                          aria-label="Delete cost"
                          onClick={() => {
                            if (!armKey(delKey)) return;
                            void postAction({ action: "delete-cost", id: c.id }, "Cost deleted.");
                          }}
                        >
                          {armedKey === delKey ? "Sure?" : "✕"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== TAB 3: SALARIES & STAFF (1:1 MiniApp.html) ========== */}
      {tab === "salaries" && (
        <div>
          <div className="fp-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontWeight: 800 }}>
                Active Staff Salaries ({period})
              </div>
              <div className="fp-num" style={{ fontSize: 13, fontWeight: 800, color: "var(--fp-accent)" }}>
                {fmtB(monthlyStats.totalSalary)}
              </div>
            </div>

            {monthlyStats.detailedSalaryTotal === 0 && monthlyStats.histSalaryTotal > 0 && (
              <div className="fp-row">
                <div>
                  <strong>Historical Salaries Total</strong>
                  <div className="fp-sub">Aggregate record for {period}</div>
                </div>
                <strong className="fp-num">{fmtB(monthlyStats.histSalaryTotal)}</strong>
              </div>
            )}

            {staffGroups.staffToRender.length === 0 &&
            staffGroups.orphanSalaries.length === 0 &&
            monthlyStats.histSalaryTotal === 0 ? (
              <div className="fp-sub">No active staff found.</div>
            ) : (
              <div>
                {staffGroups.staffToRender.map((member) => {
                  const salEntry = staffGroups.salMap.get(member.id);
                  const cur = Number(salEntry?.amount || 0);
                  const entries = salEntry?.payments || [];
                  let salVal = 0;
                  let advVal = 0;
                  if (entries.length > 0) {
                    for (const p of entries) {
                      const a = Number(p.amount) || 0;
                      if (String(p.type || "").toLowerCase() === "advance") advVal += a;
                      else salVal += a;
                    }
                  } else {
                    salVal = cur;
                  }
                  salVal = round2(salVal);
                  advVal = round2(advVal);
                  const offItems = Array.isArray(salEntry?.daysOff) ? salEntry.daysOff : [];
                  const offTotal = round2(offItems.reduce((acc, x) => acc + (Number(x.fraction) || 0), 0));
                  const baseSal = round2(resolveBaseSalaryForPeriod(data?.baseSalaries?.[member.id], period));
                  const offDeduction = baseSal > 0 ? round2((baseSal / 30) * offTotal) : 0;
                  const joinDay =
                    member.joinedDate && member.joinedDate.startsWith(`${period}-`)
                      ? Number.parseInt(member.joinedDate.slice(8, 10), 10)
                      : 0;
                  const preJoinDays = joinDay > 1 ? Math.min(30, joinDay - 1) : 0;
                  const proratedDays = preJoinDays > 0 ? 30 - preJoinDays : 30;
                  const effectiveBase =
                    baseSal > 0 && preJoinDays > 0
                      ? round2(Math.max(0, baseSal - (baseSal / 30) * preJoinDays))
                      : baseSal;
                  const netProposed =
                    baseSal > 0 ? round2(Math.max(0, effectiveBase - offDeduction - advVal - salVal)) : 0;
                  const startInfo = member.joinedDate || member.joinedPeriod || "";
                  const endInfo = member.exitedDate || member.exitedPeriod || "";
                  const isFormer = !member.active;
                  const metaText =
                    (member.role || "") +
                    (startInfo ? `${member.role ? " · " : ""}Start: ${startInfo}` : "") +
                    (isFormer && endInfo ? ` · End: ${endInfo}` : "");

                  return (
                    <div key={member.id} className="fp-row fp-row-col">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <strong>{member.name}</strong>{" "}
                          {isFormer && <span className="fp-badge-former">Former</span>}{" "}
                          <span className="fp-sub">{metaText}</span>
                        </div>
                        <strong className="fp-num" style={{ flexShrink: 0 }}>
                          Total: {fmtB(cur)}
                        </strong>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          marginTop: 3,
                        }}
                      >
                        <div className="fp-sub fp-num" style={{ fontSize: 11, minWidth: 0 }}>
                          Sal: <b style={{ color: "#4ade80" }}>{fmtB(salVal)}</b> · Adv:{" "}
                          <b style={{ color: "#fbbf24" }}>{fmtB(advVal)}</b>
                          {offTotal > 0 && (
                            <>
                              {" "}· Off: <b style={{ color: "#38bdf8" }}>{offTotal}d</b>
                            </>
                          )}
                        </div>
                        {!isFormer && (
                          <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                            <span className="fp-sub" style={{ fontSize: 10, fontWeight: 700 }}>
                              Mo:
                            </span>
                            <MathNumberInput
                              id={`p-base-${member.id}`}
                              className="fp-input"
                              placeholder="Base"
                              value={baseSalInputs[member.id] ?? ""}
                              onChangeText={(txt) =>
                                setBaseSalInputs((prev) => ({ ...prev, [member.id]: txt }))
                              }
                              onCommitNumber={(n) => void handleSaveBaseSalary(member, n === null ? "" : String(n))}
                              style={{
                                width: 78,
                                marginBottom: 0,
                                padding: "3px 6px",
                                fontSize: 11,
                                textAlign: "right",
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {!isFormer && baseSal > 0 && (
                        <div
                          className="fp-sub fp-num"
                          style={{
                            marginTop: 4,
                            padding: "3px 8px",
                            borderRadius: 7,
                            background: "rgba(74, 222, 128, 0.08)",
                            border: "1px solid rgba(74, 222, 128, 0.25)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <span style={{ fontSize: 11 }}>
                            Final:{" "}
                            <b style={{ color: "#4ade80" }}>
                              {fmtB(netProposed)}
                              {netProposed === 0 ? " (Paid ✓)" : ""}
                            </b>
                            {preJoinDays > 0 ? ` (${proratedDays}/30d)` : ""}
                            {offTotal > 0 ? ` (−${fmtB(offDeduction)} off)` : ""}
                            {advVal > 0 ? ` (−${fmtB(advVal)} adv)` : ""}
                            {salVal > 0 ? ` (−${fmtB(salVal)} sal)` : ""}
                          </span>
                          <button
                            type="button"
                            className="fp-btn-sm fp-btn-sec"
                            style={{ fontSize: 10, padding: "2px 7px" }}
                            onClick={() =>
                              setSalInputs((prev) => ({ ...prev, [member.id]: String(netProposed) }))
                            }
                          >
                            Use
                          </button>
                        </div>
                      )}

                      {!isFormer && (
                        <>
                          <div style={{ display: "flex", gap: 6, marginTop: 5 }}>
                            <MathNumberInput
                              id={`sal-${member.id}`}
                              className="fp-input"
                              placeholder={`Amount (${period})`}
                              value={salInputs[member.id] || ""}
                              onChangeText={(txt) =>
                                setSalInputs((prev) => ({ ...prev, [member.id]: txt }))
                              }
                              style={{ flex: 1, marginBottom: 0, padding: "6px 8px", fontSize: 13 }}
                            />
                          </div>
                          <div style={{ display: "flex", gap: 4, marginTop: 5 }}>
                            <button
                              type="button"
                              disabled={saving}
                              className="fp-btn-sm"
                              style={{ flex: 1, padding: "6px 4px", fontSize: 11, whiteSpace: "nowrap" }}
                              onClick={() => void handleSaveSalary(member, "advance")}
                            >
                              + Adv
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              className="fp-btn-sm fp-btn-sec"
                              style={{ flex: 1, padding: "6px 4px", fontSize: 11, whiteSpace: "nowrap" }}
                              onClick={() => void handleSaveSalary(member, "salary")}
                            >
                              + Sal
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              className="fp-btn-sm fp-btn-sec"
                              style={{ flex: 1, padding: "6px 4px", fontSize: 11, color: "#38bdf8", whiteSpace: "nowrap" }}
                              onClick={() => void handleAddDayOff(member, 0.5)}
                            >
                              +½ Off
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              className="fp-btn-sm fp-btn-sec"
                              style={{ flex: 1, padding: "6px 4px", fontSize: 11, color: "#38bdf8", whiteSpace: "nowrap" }}
                              onClick={() => void handleAddDayOff(member, 1)}
                            >
                              +1 Off
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              className="fp-btn-sm fp-btn-del"
                              style={{ padding: "6px 7px", fontSize: 11, whiteSpace: "nowrap" }}
                              onClick={() => {
                                setEndingStaffId(endingStaffId === member.id ? null : member.id);
                                setEndingDate(todayIso());
                              }}
                            >
                              End
                            </button>
                          </div>
                          {offItems.length > 0 && (
                            <div className="fp-chips" style={{ marginTop: 6, marginBottom: 0 }}>
                              {offItems.map((it) => {
                                const delOffKey = `p-del-off-${it.id}`;
                                return (
                                  <button
                                    key={it.id}
                                    type="button"
                                    disabled={saving}
                                    className={`fp-chip ${armedKey === delOffKey ? "active" : ""}`}
                                    style={{ margin: 0, fontSize: 11, padding: "2px 8px" }}
                                    onClick={() => {
                                      if (!armKey(delOffKey)) return;
                                      void handleDeleteDayOff(member.id, it.id);
                                    }}
                                  >
                                    {armedKey === delOffKey
                                      ? "Delete?"
                                      : `${it.date.slice(5)} (${it.fraction === 0.5 ? "½d" : "1d"}) ✕`}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {endingStaffId === member.id && (
                            <div className="fp-history-box" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input
                                type="date"
                                className="fp-input"
                                value={endingDate}
                                onClick={(e) => openPicker(e.currentTarget)}
                                onChange={(e) => setEndingDate(e.target.value)}
                                style={{ flex: 1, marginBottom: 0, padding: "6px 32px 6px 8px", fontSize: 13 }}
                              />
                              <button
                                type="button"
                                disabled={saving}
                                className="fp-btn-sm fp-btn-armed"
                                onClick={() => void handleEndStaffConfirm(member)}
                              >
                                Confirm End
                              </button>
                              <button
                                type="button"
                                className="fp-btn-sm fp-btn-sec"
                                onClick={() => setEndingStaffId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      {entries.length > 0 && (
                        <div className="fp-history-box">
                          {entries.map((entry) => {
                            const payKey = `del-pay-${entry.id}`;
                            const badge = entry.type === "salary" ? "Salary" : "Advance";
                            return (
                              <div
                                key={entry.id}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  fontSize: 12,
                                  padding: "2px 0",
                                }}
                              >
                                <span>
                                  {entry.date} · <b>{badge}</b>
                                </span>
                                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <b className="fp-num">{fmtB(entry.amount)}</b>
                                  <button
                                    type="button"
                                    className={`fp-btn-sm fp-btn-del ${armedKey === payKey ? "fp-btn-armed" : ""}`}
                                    style={{ padding: "2px 6px", fontSize: 10 }}
                                    onClick={() => {
                                      if (!armKey(payKey)) return;
                                      void postAction(
                                        {
                                          action: "delete-salary-payment",
                                          staffId: member.id,
                                          paymentId: entry.id,
                                        },
                                        "Entry removed and total updated."
                                      );
                                    }}
                                  >
                                    {armedKey === payKey ? "Sure?" : "✕"}
                                  </button>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {staffGroups.orphanSalaries.map((s) => (
                  <div key={s.staffId} className="fp-row">
                    <div>
                      <strong>{s.staffName}</strong>{" "}
                      <span className="fp-badge-former">Former</span>
                    </div>
                    <strong className="fp-num">Total: {fmtB(s.amount)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="fp-card">
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 800 }}>
                ➕ Add New Staff Member
              </summary>
              <form onSubmit={(e) => void handleAddStaff(e)} style={{ marginTop: 10 }}>
                <label className="fp-label" htmlFor="newStaffName">Name</label>
                <input
                  id="newStaffName"
                  type="text"
                  className="fp-input"
                  placeholder="e.g. SOMCHAI"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                />
                <div className="fp-grid2">
                  <div>
                    <label className="fp-label" htmlFor="newStaffRole">Role (optional)</label>
                    <input
                      id="newStaffRole"
                      type="text"
                      className="fp-input"
                      placeholder="e.g. Kitchen"
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="fp-label" htmlFor="newStaffStart">Start Date</label>
                    <input
                      id="newStaffStart"
                      type="date"
                      className="fp-input"
                      value={newStaffStart}
                      onClick={(e) => openPicker(e.currentTarget)}
                      onChange={(e) => setNewStaffStart(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" disabled={saving} className="fp-btn">
                  Add Staff Member
                </button>
              </form>
            </details>
          </div>

          <div className="fp-card">
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 800 }}>
                📋 Former / Ended Staff
              </summary>
              <div style={{ marginTop: 8 }}>
                {staffGroups.inactiveStaff.length === 0 ? (
                  <div className="fp-sub">No former staff.</div>
                ) : (
                  staffGroups.inactiveStaff.map((member) => {
                    const delKey = `del-staff-${member.id}`;
                    const startInfo = member.joinedDate || member.joinedPeriod || "—";
                    const endInfo = member.exitedDate || member.exitedPeriod || "—";
                    return (
                      <div key={member.id} className="fp-row">
                        <div>
                          <strong>{member.name}</strong>
                          <div className="fp-sub">
                            Start: {startInfo} · End: {endInfo}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            disabled={saving}
                            className="fp-btn-sm fp-btn-sec"
                            onClick={() =>
                              void postAction(
                                {
                                  action: "update-staff-status",
                                  staffId: member.id,
                                  subAction: "reactivate",
                                },
                                "Staff member restored to active."
                              )
                            }
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            className={`fp-btn-sm fp-btn-del ${armedKey === delKey ? "fp-btn-armed" : ""}`}
                            onClick={() => {
                              if (!armKey(delKey)) return;
                              void postAction(
                                {
                                  action: "update-staff-status",
                                  staffId: member.id,
                                  subAction: "delete",
                                },
                                `${member.name} removed.`
                              );
                            }}
                          >
                            {armedKey === delKey ? "Sure?" : "Delete"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </details>
          </div>
        </div>
      )}

      {/* ========== TAB 4: SUMMARY (1:1 MiniApp.html) ========== */}
      {tab === "summary" && data && (
        <div>
          <div className="fp-card" style={{ padding: 10, marginBottom: 10 }}>
            <div className="fp-chips" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`fp-chip ${summaryMode === "month" ? "active" : ""}`}
                onClick={() => setSummaryMode("month")}
              >
                Month
              </button>
              <button
                type="button"
                className={`fp-chip ${summaryMode === "last12" ? "active" : ""}`}
                onClick={() => setSummaryMode("last12")}
              >
                Last 12M
              </button>
              <button
                type="button"
                className={`fp-chip ${summaryMode === "year" ? "active" : ""}`}
                onClick={() => setSummaryMode("year")}
              >
                Year {period.slice(0, 4)}
              </button>
              <button
                type="button"
                className={`fp-chip ${summaryMode === "all" ? "active" : ""}`}
                onClick={() => setSummaryMode("all")}
              >
                All Time
              </button>
              <button
                type="button"
                className={`fp-chip ${summaryMode === "custom" ? "active" : ""}`}
                onClick={() => setSummaryMode("custom")}
              >
                📅 From–To
              </button>
            </div>
            {summaryMode === "custom" && (
              <div className="fp-grid2" style={{ marginTop: 8, gap: 6 }}>
                <div>
                  <label className="fp-label" htmlFor="p-stats-from" style={{ fontSize: 10 }}>
                    From
                  </label>
                  <input
                    id="p-stats-from"
                    type="month"
                    className="fp-input"
                    value={customFrom}
                    onClick={(e) => openPicker(e.currentTarget)}
                    onChange={(e) => {
                      if (e.target.value) setCustomFrom(e.target.value);
                    }}
                    style={{ marginBottom: 0, padding: "6px 8px", fontSize: 12 }}
                  />
                </div>
                <div>
                  <label className="fp-label" htmlFor="p-stats-to" style={{ fontSize: 10 }}>
                    To
                  </label>
                  <input
                    id="p-stats-to"
                    type="month"
                    className="fp-input"
                    value={customTo}
                    onClick={(e) => openPicker(e.currentTarget)}
                    onChange={(e) => {
                      if (e.target.value) setCustomTo(e.target.value);
                    }}
                    style={{ marginBottom: 0, padding: "6px 8px", fontSize: 12 }}
                  />
                </div>
              </div>
            )}
          </div>

          {summaryMode === "month" ? (
            <div>
              <div className="fp-kpi-grid">
                <div className="fp-kpi">
                  <div className="fp-sub">Total Incomes</div>
                  <div className="val">{fmtB(monthlyStats.totalIncomes)}</div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Net Profit</div>
                  <div
                    className="val"
                    style={{ color: monthlyStats.gain >= 0 ? "#4ade80" : "#f87171" }}
                  >
                    {fmtB(monthlyStats.gain)}
                  </div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Total Costs</div>
                  <div className="val">{fmtB(monthlyStats.totalCosts)}</div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Total Salaries</div>
                  <div className="val">{fmtB(monthlyStats.totalSalary)}</div>
                </div>
              </div>

              <div className="fp-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <div style={{ fontWeight: 800 }}>🏪 Shop Income (Cassa)</div>
                  <div className="fp-sub">{monthlyStats.daysCount} days recorded</div>
                </div>
                <div className="fp-row">
                  <span>Register Total (Cassa)</span>
                  <strong className="fp-num">{fmtB(monthlyStats.regTotal)}</strong>
                </div>
                <div className="fp-row">
                  <span>💵 Cash</span>
                  <strong className="fp-num">{fmtB(monthlyStats.sumCash)}</strong>
                </div>
                <div className="fp-row">
                  <span>📱 Scan / QR</span>
                  <strong className="fp-num">{fmtB(monthlyStats.sumScan)}</strong>
                </div>
                <div className="fp-row">
                  <span>💳 Card</span>
                  <strong className="fp-num">{fmtB(monthlyStats.sumCard)}</strong>
                </div>
                <div className="fp-row">
                  <span>⚖️ Cash+Scan+Card vs Register</span>
                  <strong
                    className="fp-num"
                    style={{
                      color:
                        Math.abs(monthlyStats.variance) < 0.01 || monthlyStats.variance > 0
                          ? "#4ade80"
                          : "#f87171",
                    }}
                  >
                    {monthlyStats.variance > 0 ? "+" : ""}
                    {fmtB(monthlyStats.variance)}
                  </strong>
                </div>
                <div className="fp-row">
                  <span>🏦 Cash Left After CASH Costs</span>
                  <strong className="fp-num">{fmtB(monthlyStats.netCashDrawer)}</strong>
                </div>
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                  🛵 Delivery Agencies (LineMan &amp; Shopee)
                </div>
                <div className="fp-row">
                  <div>
                    <strong>LineMan</strong>
                    <div className="fp-sub">
                      Gross: {fmtB(monthlyStats.lm.gross)} · Fee ({monthlyStats.lmPct}%): -
                      {fmtB(monthlyStats.lm.commission)}
                    </div>
                  </div>
                  <strong className="fp-num" style={{ color: "#4ade80" }}>
                    {fmtB(monthlyStats.lm.net)}
                  </strong>
                </div>
                <div className="fp-row">
                  <div>
                    <strong>ShopeeFood</strong>
                    <div className="fp-sub">
                      Gross: {fmtB(monthlyStats.sp.gross)} · Fee ({monthlyStats.spPct}%): -
                      {fmtB(monthlyStats.sp.commission)}
                    </div>
                  </div>
                  <strong className="fp-num" style={{ color: "#4ade80" }}>
                    {fmtB(monthlyStats.sp.net)}
                  </strong>
                </div>
                <div className="fp-row">
                  <span>Total Delivery Net</span>
                  <strong className="fp-num">{fmtB(monthlyStats.deliveryNet)}</strong>
                </div>
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                  🧾 Costs by Payment Method
                </div>
                {ACTIVE_COST_PAYMENT_METHODS.map((m) => (
                  <div key={m} className="fp-row">
                    <span>{m}</span>
                    <strong className="fp-num">{fmtB(monthlyStats.costsByMethod[m] || 0)}</strong>
                  </div>
                ))}
                {Object.keys(monthlyStats.costsByMethod)
                  .filter(
                    (m) =>
                      !(ACTIVE_COST_PAYMENT_METHODS as readonly string[]).includes(m) &&
                      (monthlyStats.costsByMethod[m] || 0) > 0
                  )
                  .map((m) => (
                    <div key={m} className="fp-row">
                      <span>{m}</span>
                      <strong className="fp-num">{fmtB(monthlyStats.costsByMethod[m])}</strong>
                    </div>
                  ))}
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>👷 Salaries Breakdown</div>
                {(data.salaries || []).filter((s) => Number(s.amount || 0) > 0).length > 0 ? (
                  (data.salaries || [])
                    .filter((s) => Number(s.amount || 0) > 0)
                    .map((s) => (
                      <div key={s.staffId} className="fp-row">
                        <span>{s.staffName}</span>
                        <strong className="fp-num">{fmtB(s.amount)}</strong>
                      </div>
                    ))
                ) : monthlyStats.histSalaryTotal > 0 ? (
                  <div className="fp-row">
                    <span>Historical Salaries Total ({period})</span>
                    <strong className="fp-num">{fmtB(monthlyStats.histSalaryTotal)}</strong>
                  </div>
                ) : (
                  <div className="fp-sub">No salaries recorded for this month yet.</div>
                )}
              </div>
            </div>
          ) : statsLoading ? (
            <div className="fp-card" style={{ textAlign: "center", padding: 18 }}>
              <div className="fp-sub">Loading statistics...</div>
            </div>
          ) : statsError ? (
            <div className="fp-card" style={{ color: "#f87171" }}>
              Error: {statsError}
            </div>
          ) : statsData ? (
            <div>
              <div
                className="fp-card"
                style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <div>
                  <strong>{statsData.label}</strong>
                  <div className="fp-sub">{statsData.averages.activeMonths} active months</div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: "3px 9px",
                    borderRadius: 999,
                    background: "#0f172a",
                    color: statsData.totals.gain >= 0 ? "#4ade80" : "#f87171",
                  }}
                >
                  Margin {statsData.totals.marginPct >= 0 ? "+" : ""}
                  {statsData.totals.marginPct.toFixed(1)}%
                </span>
              </div>

              <div className="fp-kpi-grid">
                <div className="fp-kpi">
                  <div className="fp-sub">Total Incomes</div>
                  <div className="val">{fmtB(statsData.totals.totalIncomes)}</div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Net Profit</div>
                  <div
                    className="val"
                    style={{ color: statsData.totals.gain >= 0 ? "#4ade80" : "#f87171" }}
                  >
                    {fmtB(statsData.totals.gain)}
                  </div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Total Costs</div>
                  <div className="val">{fmtB(statsData.totals.totalCosts)}</div>
                </div>
                <div className="fp-kpi">
                  <div className="fp-sub">Total Salaries</div>
                  <div className="val">{fmtB(statsData.totals.totalSalary)}</div>
                </div>
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                  📈 Key Statistics (Monthly Avg)
                </div>
                <div className="fp-row">
                  <span>Avg Income / month</span>
                  <strong className="fp-num">{fmtB(statsData.averages.incomes)}</strong>
                </div>
                <div className="fp-row">
                  <span>Avg Costs / month</span>
                  <strong className="fp-num">{fmtB(statsData.averages.costs)}</strong>
                </div>
                <div className="fp-row">
                  <span>Avg Salaries / month</span>
                  <strong className="fp-num">{fmtB(statsData.averages.salaries)}</strong>
                </div>
                <div className="fp-row">
                  <span>Avg Net Profit / month</span>
                  <strong
                    className="fp-num"
                    style={{ color: statsData.averages.gain >= 0 ? "#4ade80" : "#f87171" }}
                  >
                    {fmtB(statsData.averages.gain)}
                  </strong>
                </div>
                {statsData.bestMonth && (
                  <div className="fp-row">
                    <span>🏆 Best Month</span>
                    <strong className="fp-num" style={{ color: "#4ade80" }}>
                      {statsData.bestMonth.period} ({fmtB(statsData.bestMonth.gain)})
                    </strong>
                  </div>
                )}
                {statsData.worstMonth && (
                  <div className="fp-row">
                    <span>📉 Worst Month</span>
                    <strong className="fp-num" style={{ color: "#f87171" }}>
                      {statsData.worstMonth.period} ({fmtB(statsData.worstMonth.gain)})
                    </strong>
                  </div>
                )}
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>💰 Revenue Mix</div>
                <div className="fp-row">
                  <span>HotSpring Shop</span>
                  <strong className="fp-num">{fmtB(statsData.totals.hsTotal)}</strong>
                </div>
                {statsData.totals.wsTotal > 0 && (
                  <div className="fp-row">
                    <span>Walking Street (Hist.)</span>
                    <strong className="fp-num">{fmtB(statsData.totals.wsTotal)}</strong>
                  </div>
                )}
                <div className="fp-row">
                  <span>LineMan Net</span>
                  <strong className="fp-num">{fmtB(statsData.totals.linemanNet)}</strong>
                </div>
                <div className="fp-row">
                  <span>ShopeeFood Net</span>
                  <strong className="fp-num">{fmtB(statsData.totals.shopeeNet)}</strong>
                </div>
                <div className="fp-row">
                  <span>Delivery Share</span>
                  <strong className="fp-num">
                    {statsData.totals.totalIncomes > 0
                      ? `${(((statsData.totals.linemanNet + statsData.totals.shopeeNet) / statsData.totals.totalIncomes) * 100).toFixed(1)}%`
                      : "0.0%"}
                  </strong>
                </div>
              </div>

              <div className="fp-card">
                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                  🧾 Costs by Payment Method
                </div>
                {Object.keys(statsData.totals.costsByMethod || {})
                  .filter(
                    (m) =>
                      statsData.methods.includes(m) ||
                      Number(statsData.totals.costsByMethod[m] || 0) > 0
                  )
                  .map((m) => (
                    <div key={m} className="fp-row">
                      <span>{m}</span>
                      <strong className="fp-num">
                        {fmtB(statsData.totals.costsByMethod[m] || 0)}
                      </strong>
                    </div>
                  ))}
              </div>

              <div className="fp-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <div style={{ fontWeight: 800 }}>🗓️ Month-by-Month Trend</div>
                  <div className="fp-sub">Tap to open</div>
                </div>
                {statsData.months.length === 0 ? (
                  <div className="fp-sub">No data found for this period.</div>
                ) : (
                  statsData.months.map((m) => {
                    const out = round2(m.totalCosts + m.totalSalary);
                    return (
                      <div
                        key={m.period}
                        className="fp-row"
                        style={{ cursor: "pointer" }}
                        onClick={() => {
                          setSummaryMode("month");
                          onChangePeriod?.(m.period);
                        }}
                      >
                        <div>
                          <strong>{m.period}</strong>
                          <div className="fp-sub">
                            In: {fmtB(m.totalIncomes)} · Out: {fmtB(out)}
                          </div>
                        </div>
                        <strong
                          className="fp-num"
                          style={{ color: m.gain >= 0 ? "#4ade80" : "#f87171" }}
                        >
                          {m.gain > 0 ? "+" : ""}
                          {fmtB(m.gain)}
                        </strong>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* ========== 5-TAB BOTTOM NAV (1:1 MiniApp.html) ========== */}
      <nav className="fp-tabs" aria-label="FP Pizza Accounting navigation">
        <div className="fp-tabs-inner">
          {(
            [
              { id: "home", label: "🏠 Home" },
              { id: "income", label: "🌙 Closing" },
              { id: "costs", label: "🧾 Costs" },
              { id: "salaries", label: "👷 Staff" },
              { id: "summary", label: "📊 Summary" },
            ] as Array<{ id: PizzaTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              id={`pizza-mob-nav-${item.id}`}
              className={`fp-tab-btn ${tab === item.id ? "active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
