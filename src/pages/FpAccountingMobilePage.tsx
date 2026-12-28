import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LogOut } from "lucide-react";
import { AdminAuth } from "../admin/common/AdminAuth";
import { supabase } from "../lib/supabase";
import {
  ENERGY_METERS,
  VILLAGE_COST_CODES,
  VILLAGE_COST_CODE_MAP,
  createDefaultSeasonConfig,
  createEmptyEnergyMeters,
  getPreviousPeriod,
  getSeasonForDate,
  getSeasonForPeriod,
} from "../admin/accounting/lib/accounting-village/constants";
import {
  computeEnergyMonth,
  computeMonthlySectionTotals,
  round2,
} from "../admin/accounting/lib/accounting-village/engine";
import {
  StaffDayOffItem,
  VillagePeriodSummaryStats,
  deleteCostRecord,
  deleteVillageStaffMember,
  fetchCostsByPeriod,
  fetchDailyByPeriod,
  fetchEnergyBySeason,
  fetchSalariesByPeriod,
  fetchSeasonConfig,
  fetchVillageBaseSalaries,
  fetchVillageDaysOff,
  fetchVillageStaff,
  fetchVillageStatsData,
  saveSeasonConfig,
  saveVillageBaseSalaries,
  saveVillageDaysOffMap,
  upsertCostRecord,
  upsertDailyRecord,
  upsertEnergyReading,
  upsertVillageSalaryEntry,
  upsertVillageStaffMember,
} from "../admin/accounting/lib/accounting-village/clientStore";
import type {
  ActivitiesDaily,
  EnergyMetersMap,
  EnergyMetersReading,
  ExtraDaily,
  MarketDaily,
  RestaurantDaily,
  StaffDepartment,
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
  VillageEnabledModules,
  VillageSalaryEntry,
  VillageSeasonConfig,
  VillageStaffMember,
} from "../admin/accounting/lib/accounting-village/types";
import "../admin/accounting/components/mobile/accountingMobileTheme.css";
import { MathNumberInput, evalMathExpr } from "../admin/accounting/components/mobile/MathNumberInput";
import {
  type BaseSalaryMap,
  resolveBaseSalaryForPeriod,
  setBaseSalaryFromPeriod,
} from "../admin/accounting/lib/baseSalaryHistory";

type TabId = "home" | "daily" | "costs" | "salaries" | "energy" | "summary";
type SummaryMode = "month" | "season" | "all" | "custom";

const OPERATIONAL_COST_CODES = VILLAGE_COST_CODES.filter(
  (c) => c.code !== "NOMINEE-FP" && c.code !== "PUBLIC-2"
);

function todayIso(): string {
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, "0")}-${String(bkk.getUTCDate()).padStart(2, "0")}`;
}

function shiftIsoDay(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map((x) => Number.parseInt(x, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function fmtB(n: number): string {
  return `${round2(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ฿`;
}

function numOrUndef(raw: string): number | undefined {
  const trimmed = raw.trim().replace(",", ".");
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

function numVal(v: number | undefined): string {
  if (v === undefined || v === null || v === 0) return "";
  return String(v);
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

function createEmptyDaily(date: string): VillageDailyRecord {
  return {
    entryDate: date,
    season: getSeasonForDate(date),
    period: date.slice(0, 7),
    restaurant: {},
    extra: {},
    activities: {},
    market: {},
    notes: "",
    source: "mobile_pwa",
  };
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  hint?: string;
  step?: string;
}

function NumberField({ id, label, value, onChange, hint }: NumberFieldProps) {
  const [draft, setDraft] = useState<string>(numVal(value));

  useEffect(() => {
    const ext = numVal(value);
    const currEval = evalMathExpr(draft);
    if (ext === "" && (currEval === null || currEval === 0)) return;
    if (currEval !== null && Math.abs(currEval - (value ?? 0)) < 0.001) return;
    setDraft(ext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div>
      <label htmlFor={id} className="fp-label" style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
        <span>{label}</span>
        {hint && <span style={{ color: "#34d399", fontSize: 10 }}>{hint}</span>}
      </label>
      <MathNumberInput
        id={id}
        placeholder="0"
        value={draft}
        onChangeText={(txt) => {
          setDraft(txt);
          const evaluated = evalMathExpr(txt);
          onChange(txt.trim() === "" ? undefined : evaluated ?? undefined);
        }}
        onCommitNumber={(n) => {
          onChange(n === null ? undefined : n);
        }}
        className="fp-input"
      />
    </div>
  );
}

function FpAccountingInner({ onLogout }: { onLogout: () => Promise<void> }) {
  const initialDate = todayIso();
  const [tab, setTab] = useState<TabId>("home");
  const [period, setPeriod] = useState<string>(initialDate.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);

  const season = useMemo(() => getSeasonForPeriod(period), [period]);

  const [config, setConfig] = useState<VillageSeasonConfig>(() => createDefaultSeasonConfig(season));
  const [dailyList, setDailyList] = useState<VillageDailyRecord[]>([]);
  const [costs, setCosts] = useState<VillageCostRecord[]>([]);
  const [energyList, setEnergyList] = useState<EnergyMetersReading[]>([]);
  const [salaries, setSalaries] = useState<VillageSalaryEntry[]>([]);
  const [staffList, setStaffList] = useState<VillageStaffMember[]>([]);
  const [daysOffMap, setDaysOffMap] = useState<Record<string, StaffDayOffItem[]>>({});
  const [baseSalaries, setBaseSalaries] = useState<BaseSalaryMap>({});
  const [baseSalInputs, setBaseSalInputs] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string; sticky?: boolean } | null>(null);

  // Double-tap arming (zero window.confirm)
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const armTimerRef = useRef<number | null>(null);
  const armKey = useCallback(
    (key: string): boolean => {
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
    },
    [armedKey]
  );

  useEffect(() => {
    return () => {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  // Daily editor draft
  const [dailyDraft, setDailyDraft] = useState<VillageDailyRecord>(() => createEmptyDaily(initialDate));

  // Cost form state
  const [editingCostId, setEditingCostId] = useState<string | null>(null);
  const [costDate, setCostDate] = useState<string>(initialDate);
  const [costCode, setCostCode] = useState<VillageCostCode>("ORDINARY");
  const [costDesc, setCostDesc] = useState<string>("");
  const [costAmount, setCostAmount] = useState<string>("");
  const [costQty, setCostQty] = useState<string>("");
  const [costFilter, setCostFilter] = useState<string>("ALL");
  const [showKbank, setShowKbank] = useState<boolean>(false);
  const costDescRef = useRef<HTMLInputElement | null>(null);

  // Salaries & Staff inline state (cloned 1:1 from Pizza / MiniApp.html)
  const [salInputs, setSalInputs] = useState<Record<string, string>>({});
  const [newStaffName, setNewStaffName] = useState<string>("");
  const [newStaffDept, setNewStaffDept] = useState<StaffDepartment>("FP");
  const [newStaffRole, setNewStaffRole] = useState<string>("");

  // Energy editor draft
  const [energyDraft, setEnergyDraft] = useState<EnergyMetersMap>(() => createEmptyEnergyMeters());
  const [energyDate, setEnergyDate] = useState<string>(initialDate);
  const [energyNotes, setEnergyNotes] = useState<string>("");

  // Summary multi-month stats
  const [summaryMode, setSummaryMode] = useState<SummaryMode>("month");
  const [customFrom, setCustomFrom] = useState<string>(() => `${period.slice(0, 4)}-01`);
  const [customTo, setCustomTo] = useState<string>(() => period);
  const [statsLoading, setStatsLoading] = useState<boolean>(false);
  const [statsRows, setStatsRows] = useState<VillagePeriodSummaryStats[]>([]);
  const [statsError, setStatsError] = useState<string | null>(null);

  const showToast = useCallback((ok: boolean, text: string, sticky = false) => {
    setToast({ ok, text, sticky });
    if (!sticky) {
      window.setTimeout(() => {
        setToast((cur) => (cur?.text === text ? null : cur));
      }, 4500);
    }
  }, []);

  const loadPeriodData = useCallback(
    async (targetPeriod: string) => {
      setLoading(true);
      try {
        const targetSeason = getSeasonForPeriod(targetPeriod);
        const [cfg, daily, costRows, energyRows, salRows, staffRows, offRows, baseRows] = await Promise.all([
          fetchSeasonConfig(targetSeason),
          fetchDailyByPeriod(targetPeriod),
          fetchCostsByPeriod(targetPeriod),
          fetchEnergyBySeason(targetSeason),
          fetchSalariesByPeriod(targetPeriod),
          fetchVillageStaff(),
          fetchVillageDaysOff(targetPeriod),
          fetchVillageBaseSalaries(),
        ]);
        setConfig(cfg);
        setDailyList(daily);
        setCosts(costRows);
        setEnergyList(energyRows);
        setSalaries(salRows);
        setStaffList(staffRows);
        setDaysOffMap(offRows);
        setBaseSalaries(baseRows);
        setBaseSalInputs(
          Object.fromEntries(
            Object.entries(baseRows)
              .map(([k, v]) => [k, resolveBaseSalaryForPeriod(v, targetPeriod)] as const)
              .filter(([, amt]) => amt > 0)
              .map(([k, amt]) => [k, String(amt)])
          )
        );
      } catch (err) {
        showToast(false, err instanceof Error ? err.message : "Failed loading Supabase data.", true);
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadPeriodData(period);
  }, [period, loadPeriodData]);

  // Multi-month stats loader for Summary -> Season / All Time
  useEffect(() => {
    if (summaryMode === "month") return;
    let active = true;
    setStatsLoading(true);
    setStatsError(null);
    void fetchVillageStatsData(summaryMode === "season" ? season : undefined)
      .then((rows) => {
        if (active) setStatsRows(rows);
      })
      .catch((err) => {
        if (active) setStatsError(err instanceof Error ? err.message : "Failed loading statistics.");
      })
      .finally(() => {
        if (active) setStatsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [summaryMode, season]);

  // Sync dailyDraft with selectedDate (default N° Food Staff = active staff + 2 for new/unset days)
  useEffect(() => {
    const activeCount = staffList.filter((s) => s.active).length;
    const defaultFoodStaff = activeCount > 0 ? activeCount + 2 : undefined;
    const found = dailyList.find((d) => d.entryDate === selectedDate);
    if (found) {
      setDailyDraft({
        ...found,
        restaurant: {
          ...found.restaurant,
          nFoodStaff:
            found.restaurant?.nFoodStaff !== undefined && found.restaurant?.nFoodStaff !== null
              ? found.restaurant.nFoodStaff
              : defaultFoodStaff,
        },
        extra: { ...found.extra },
        activities: { ...found.activities },
        market: { ...found.market },
      });
    } else {
      const empty = createEmptyDaily(selectedDate);
      if (defaultFoodStaff !== undefined) {
        empty.restaurant.nFoodStaff = defaultFoodStaff;
      }
      setDailyDraft(empty);
    }
  }, [selectedDate, dailyList, staffList]);

  useEffect(() => {
    if (!editingCostId && !costDate.startsWith(period)) {
      const t = todayIso();
      setCostDate(t.startsWith(period) ? t : `${period}-01`);
    }
  }, [period, costDate, editingCostId]);

  const prevEnergyPeriod = useMemo(() => getPreviousPeriod(period), [period]);
  const prevEnergyReading = useMemo(() => {
    const exact = energyList.find((e) => e.period === prevEnergyPeriod);
    if (exact) return exact;
    const earlier = energyList.filter((e) => e.period < period);
    return earlier.length > 0 ? earlier[earlier.length - 1] : null;
  }, [energyList, prevEnergyPeriod, period]);
  const currEnergyReading = useMemo(
    () => energyList.find((e) => e.period === period) || null,
    [energyList, period]
  );

  useEffect(() => {
    if (currEnergyReading) {
      setEnergyDraft({ ...createEmptyEnergyMeters(), ...currEnergyReading.meters });
      setEnergyDate(currEnergyReading.readingDate || `${period}-28`);
      setEnergyNotes(currEnergyReading.notes || "");
    } else {
      setEnergyDraft(createEmptyEnergyMeters());
      const t = todayIso();
      setEnergyDate(t.startsWith(period) ? t : `${period}-28`);
      setEnergyNotes("");
    }
  }, [currEnergyReading, period]);

  const energyComputed = useMemo(() => {
    const tempReading: EnergyMetersReading = {
      period,
      season,
      readingDate: energyDate,
      meters: energyDraft,
      isBaseline: false,
    };
    return computeEnergyMonth(tempReading, prevEnergyReading, config);
  }, [period, season, energyDate, energyDraft, prevEnergyReading, config]);

  const sectionTotals = useMemo(
    () => computeMonthlySectionTotals(period, dailyList, costs, salaries, config),
    [period, dailyList, costs, salaries, config]
  );

  const totalCostsMonth = useMemo(
    () => round2(costs.reduce((s, c) => s + (Number(c.amount) || 0), 0)),
    [costs]
  );

  const totalIncomesMonth = useMemo(
    () =>
      round2(
        sectionTotals.restaurant.incomeFp +
          sectionTotals.extra.acGross +
          sectionTotals.extra.laundry +
          sectionTotals.extra.motorbike +
          sectionTotals.extra.tickets +
          sectionTotals.extra.ganjaGain +
          sectionTotals.extra.tukTuk +
          sectionTotals.activities.total
      ),
    [sectionTotals]
  );

  const salarySplitTotals = useMemo(() => {
    let salaryTotal = 0;
    let advanceTotal = 0;
    for (const s of salaries) {
      salaryTotal += Number(s.amount) || 0;
      advanceTotal += Number(s.loan) || 0;
    }
    return {
      salaryTotal: round2(salaryTotal),
      advanceTotal: round2(advanceTotal),
      grandTotal: round2(salaryTotal + advanceTotal),
    };
  }, [salaries]);

  const filteredCosts = useMemo(
    () => (costFilter === "ALL" ? costs : costs.filter((c) => c.code === costFilter)),
    [costs, costFilter]
  );

  const filteredCostsTotal = useMemo(
    () => round2(filteredCosts.reduce((s, c) => s + (Number(c.amount) || 0), 0)),
    [filteredCosts]
  );

  const statsAggregate = useMemo(() => {
    let totalIncomes = 0;
    let totalCosts = 0;
    let totalSalary = 0;
    let net = 0;
    let restInc = 0;
    let extInc = 0;
    let actInc = 0;
    const costsByCode: Record<string, number> = {};
    let bestMonth: VillagePeriodSummaryStats | null = null;
    let worstMonth: VillagePeriodSummaryStats | null = null;

    const startP = customFrom <= customTo ? customFrom : customTo;
    const endP = customFrom <= customTo ? customTo : customFrom;
    const rowsToAggregate =
      summaryMode === "custom"
        ? statsRows.filter((m) => m.period >= startP && m.period <= endP)
        : statsRows;

    for (const m of rowsToAggregate) {
      totalIncomes = round2(totalIncomes + m.totalIncomes);
      totalCosts = round2(totalCosts + m.totalCosts);
      totalSalary = round2(totalSalary + m.totalSalary);
      net = round2(net + m.net);
      restInc = round2(restInc + m.restaurantIncome);
      extInc = round2(extInc + m.extraIncome);
      actInc = round2(actInc + m.activitiesIncome);
      for (const [k, v] of Object.entries(m.costsByCode)) {
        costsByCode[k] = round2((costsByCode[k] || 0) + v);
      }
      if (!bestMonth || m.net > bestMonth.net) bestMonth = m;
      if (!worstMonth || m.net < worstMonth.net) worstMonth = m;
    }
    const cnt = rowsToAggregate.length || 1;
    const marginPct = totalIncomes > 0 ? round2((net / totalIncomes) * 100) : 0;
    return {
      activeMonths: rowsToAggregate.length,
      totalIncomes,
      totalCosts,
      totalSalary,
      net,
      restInc,
      extInc,
      actInc,
      marginPct,
      costsByCode,
      bestMonth,
      worstMonth,
      avgIncomes: rowsToAggregate.length ? round2(totalIncomes / cnt) : 0,
      avgCosts: rowsToAggregate.length ? round2(totalCosts / cnt) : 0,
      avgSalaries: rowsToAggregate.length ? round2(totalSalary / cnt) : 0,
      avgNet: rowsToAggregate.length ? round2(net / cnt) : 0,
    };
  }, [statsRows, summaryMode, customFrom, customTo]);

  const activeStaff = useMemo(() => staffList.filter((s) => s.active), [staffList]);
  const inactiveStaff = useMemo(() => staffList.filter((s) => !s.active), [staffList]);

  // Expected total end-of-month salaries (base Monthly - days off, NOT isolated advances)
  const homeSalariesTotal = useMemo(() => {
    let totalExpected = 0;
    let hasAnyBase = false;
    for (const member of activeStaff) {
      const baseSal = round2(resolveBaseSalaryForPeriod(baseSalaries[member.id], period));
      if (baseSal <= 0) continue;
      hasAnyBase = true;
      const offItems = Array.isArray(daysOffMap[member.id]) ? daysOffMap[member.id] : [];
      const offTotal = round2(offItems.reduce((acc, x) => acc + (Number(x.fraction) || 0), 0));
      const offDeduction = round2((baseSal / 30) * offTotal);
      totalExpected = round2(totalExpected + Math.max(0, baseSal - offDeduction));
    }
    return hasAnyBase ? totalExpected : salarySplitTotals.grandTotal;
  }, [activeStaff, baseSalaries, daysOffMap, period, salarySplitTotals.grandTotal]);

  const homeNetProfit = useMemo(
    () => round2(totalIncomesMonth - totalCostsMonth - homeSalariesTotal),
    [totalIncomesMonth, totalCostsMonth, homeSalariesTotal]
  );

  const handleToggleModule = async (key: keyof VillageEnabledModules) => {
    const nextConfig: VillageSeasonConfig = {
      ...config,
      enabledModules: {
        ...config.enabledModules,
        [key]: !config.enabledModules[key],
      },
    };
    setConfig(nextConfig);
    try {
      await saveSeasonConfig(nextConfig);
      showToast(true, `Module updated for season ${season}.`);
    } catch (err) {
      setConfig(config);
      showToast(false, err instanceof Error ? err.message : "Error saving module.", true);
    }
  };

  const handleChangeSelectedDate = (nextIso: string) => {
    setSelectedDate(nextIso);
    const nextPeriod = nextIso.slice(0, 7);
    if (nextPeriod !== period) setPeriod(nextPeriod);
  };

  const handleSaveDaily = async () => {
    setSaving(true);
    try {
      const payload: VillageDailyRecord = {
        ...dailyDraft,
        entryDate: selectedDate,
        period: selectedDate.slice(0, 7),
        season: getSeasonForDate(selectedDate),
        source: "mobile_pwa",
      };
      const saved = await upsertDailyRecord(payload);
      setDailyList((prev) => {
        const exists = prev.some((d) => d.entryDate === saved.entryDate);
        const next = exists
          ? prev.map((d) => (d.entryDate === saved.entryDate ? saved : d))
          : [...prev, saved];
        return next.sort((a, b) => a.entryDate.localeCompare(b.entryDate));
      });
      showToast(true, `Daily closing ${selectedDate} saved!`);
      void supabase.auth.getSession().then(({ data: s }) => {
        const tok = s.session?.access_token;
        if (!tok) return;
        void fetch("/api/acc-mobile-pizza", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
          body: JSON.stringify({
            action: "notify-village",
            kind: "daily",
            date: selectedDate,
            restaurantIncome: Number(payload.restaurant?.incomeFp || 0),
          }),
        }).catch(() => {});
      });
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving daily closing.", true);
    } finally {
      setSaving(false);
    }
  };

  const resetCostForm = () => {
    setEditingCostId(null);
    setCostDesc("");
    setCostAmount("");
    setCostQty("");
  };

  const handleApplyShortcut = (code: VillageCostCode, description: string, defaultAmount?: number) => {
    setEditingCostId(null);
    setCostCode(code);
    const val = `${description} `;
    setCostDesc(val);
    setCostAmount(defaultAmount && defaultAmount > 0 ? String(defaultAmount) : "");
    setCostQty(code === "DIESEL" ? String(config.dieselTanicheDefault || 6) : "");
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

  const handleSaveCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = evalMathExpr(costAmount);
    if (amountNum === null || !Number.isFinite(amountNum) || amountNum === 0) {
      showToast(false, "Please enter a valid amount.");
      return;
    }
    if (!costDate) {
      showToast(false, "Please select a date.");
      return;
    }
    const qtyNum = costQty.trim() !== "" ? evalMathExpr(costQty) : null;
    setSaving(true);
    try {
      const costPeriod = costDate.slice(0, 7);
      const id = editingCostId || `mob-${costDate}-${costCode}-${Date.now().toString(36)}`;
      const rec: VillageCostRecord = {
        id,
        season: getSeasonForDate(costDate),
        period: costPeriod,
        entryDate: costDate,
        code: costCode,
        description: costDesc.trim() || VILLAGE_COST_CODE_MAP[costCode].label,
        amount: round2(amountNum),
        quantity: qtyNum,
        partnerTag: VILLAGE_COST_CODE_MAP[costCode].partnerTag,
        source: "mobile_pwa",
      };
      const saved = await upsertCostRecord(rec);
      if (costPeriod === period) {
        setCosts((prev) => {
          const exists = prev.some((c) => c.id === saved.id);
          const next = exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev];
          return next.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
        });
      }
      resetCostForm();
      showToast(true, editingCostId ? "Cost updated!" : "Cost saved!");
      if (!editingCostId) {
        void supabase.auth.getSession().then(({ data: s }) => {
          const tok = s.session?.access_token;
          if (!tok) return;
          void fetch("/api/acc-mobile-pizza", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
            body: JSON.stringify({
              action: "notify-village",
              kind: "expense",
              date: saved.entryDate,
              code: saved.code,
              description: saved.description,
              amount: saved.amount,
            }),
          }).catch(() => {});
        });
      }
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving cost.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleEditCost = (c: VillageCostRecord) => {
    setEditingCostId(c.id);
    setCostDate(c.entryDate);
    setCostCode(c.code);
    setCostDesc(c.description);
    setCostAmount(String(c.amount));
    setCostQty(c.quantity !== null && c.quantity !== undefined ? String(c.quantity) : "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteCost = async (id: string) => {
    setSaving(true);
    try {
      await deleteCostRecord(id);
      setCosts((prev) => prev.filter((c) => c.id !== id));
      if (editingCostId === id) resetCostForm();
      showToast(true, "Cost deleted.");
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error deleting cost.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSalary = async (member: VillageStaffMember, payType: "advance" | "salary") => {
    const raw = salInputs[member.id] || "";
    const val = evalMathExpr(raw);
    if (!raw.trim() || val === null || !Number.isFinite(val) || val <= 0) {
      showToast(false, "Please enter an amount greater than 0.");
      return;
    }
    setSaving(true);
    try {
      const existing = salaries.find((x) => x.staffId === member.id);
      const nextSalary =
        payType === "salary" ? round2((existing?.amount || 0) + val) : round2(existing?.amount || 0);
      const nextAdvance =
        payType === "advance" ? round2((existing?.loan || 0) + val) : round2(existing?.loan || 0);
      const saved = await upsertVillageSalaryEntry({
        period,
        season,
        staffId: member.id,
        staffName: member.name,
        department: member.department,
        amount: nextSalary,
        loan: nextAdvance,
        statusNote: existing?.statusNote || "",
      });
      setSalaries((prev) => {
        const exists = prev.some((x) => x.staffId === saved.staffId);
        return exists ? prev.map((x) => (x.staffId === saved.staffId ? saved : x)) : [...prev, saved];
      });
      setSalInputs((prev) => ({ ...prev, [member.id]: "" }));
      showToast(true, `${payType === "advance" ? "Advance" : "Salary"} saved for ${member.name} (${period})!`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving salary.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddVillageStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newStaffName.trim().toUpperCase();
    if (!cleanName) {
      showToast(false, "Please enter staff name.");
      return;
    }
    setSaving(true);
    try {
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const member: VillageStaffMember = {
        id: `vstf-${slug || "member"}-${Date.now().toString(36)}`,
        name: cleanName,
        department: newStaffDept,
        role: newStaffRole.trim(),
        active: true,
        sortOrder: staffList.length,
      };
      const saved = await upsertVillageStaffMember(member);
      setStaffList((prev) => [...prev, saved]);
      setNewStaffName("");
      setNewStaffRole("");
      showToast(true, "Staff member added!");
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error adding staff.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStaffActive = async (member: VillageStaffMember, active: boolean) => {
    setSaving(true);
    try {
      const saved = await upsertVillageStaffMember({ ...member, active });
      setStaffList((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
      showToast(true, active ? "Staff member restored to active." : `${member.name} marked as ended.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error updating staff.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaff = async (member: VillageStaffMember) => {
    setSaving(true);
    try {
      await deleteVillageStaffMember(member.id);
      setStaffList((prev) => prev.filter((s) => s.id !== member.id));
      showToast(true, `${member.name} removed.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error deleting staff.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddDayOff = async (member: VillageStaffMember, fraction: 0.5 | 1) => {
    setSaving(true);
    try {
      const today = todayIso();
      const date = today.startsWith(period) ? today : `${period}-01`;
      const item: StaffDayOffItem = {
        id: `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        date,
        fraction,
      };
      const curList = Array.isArray(daysOffMap[member.id]) ? daysOffMap[member.id] : [];
      const nextMap = { ...daysOffMap, [member.id]: [...curList, item] };
      await saveVillageDaysOffMap(period, season, nextMap);
      setDaysOffMap(nextMap);
      showToast(true, `${fraction === 0.5 ? "½" : "1"} day off added for ${member.name}!`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving day off.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBaseSalary = async (member: VillageStaffMember, rawVal: string) => {
    const parsed = evalMathExpr(rawVal);
    const amount = parsed !== null && parsed > 0 ? round2(parsed) : 0;
    if (amount === resolveBaseSalaryForPeriod(baseSalaries[member.id], period)) return;
    try {
      const nextHistory = setBaseSalaryFromPeriod(baseSalaries[member.id], period, amount);
      const nextMap: BaseSalaryMap = { ...baseSalaries, [member.id]: nextHistory };
      await saveVillageBaseSalaries(nextMap);
      setBaseSalaries(nextMap);
      setBaseSalInputs((prev) => ({ ...prev, [member.id]: amount > 0 ? String(amount) : "" }));
      showToast(true, `Base salary updated for ${member.name} (from ${period})!`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving base salary.", true);
    }
  };

  const handleDeleteDayOff = async (staffId: string, itemId: string) => {
    setSaving(true);
    try {
      const curList = Array.isArray(daysOffMap[staffId]) ? daysOffMap[staffId] : [];
      const nextMap = { ...daysOffMap, [staffId]: curList.filter((x) => x.id !== itemId) };
      await saveVillageDaysOffMap(period, season, nextMap);
      setDaysOffMap(nextMap);
      showToast(true, "Day off removed.");
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error removing day off.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEnergy = async () => {
    setSaving(true);
    try {
      const reading: EnergyMetersReading = {
        period,
        season,
        readingDate: energyDate || null,
        meters: energyDraft,
        isBaseline: false,
        notes: energyNotes,
        source: "mobile_pwa",
      };
      const saved = await upsertEnergyReading(reading);
      setEnergyList((prev) => {
        const exists = prev.some((e) => e.period === saved.period);
        const next = exists ? prev.map((e) => (e.period === saved.period ? saved : e)) : [...prev, saved];
        return next.sort((a, b) => a.period.localeCompare(b.period));
      });
      showToast(true, `Meter readings ${period} saved!`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving meter readings.", true);
    } finally {
      setSaving(false);
    }
  };

  const setRestField = <K extends keyof RestaurantDaily>(key: K, val: number | undefined) => {
    setDailyDraft((d) => ({ ...d, restaurant: { ...d.restaurant, [key]: val } }));
  };
  const setExtraField = <K extends keyof ExtraDaily>(key: K, val: number | undefined) => {
    setDailyDraft((d) => ({ ...d, extra: { ...d.extra, [key]: val } }));
  };
  const setActField = <K extends keyof ActivitiesDaily>(key: K, val: number | undefined) => {
    setDailyDraft((d) => ({ ...d, activities: { ...d.activities, [key]: val } }));
  };
  const setMktField = <K extends keyof MarketDaily>(key: K, val: number | undefined) => {
    setDailyDraft((d) => ({ ...d, market: { ...d.market, [key]: val } }));
  };

  const moduleToggles: Array<{ key: keyof VillageEnabledModules; label: string; desc: string }> = [
    { key: "market", label: "Market", desc: "Daily shop section" },
    { key: "ganja", label: "Ganja", desc: "Ganja income & costs" },
    { key: "tukTuk", label: "Tuk Tuk", desc: "Tuk Tuk transport service" },
    { key: "diesel", label: "Diesel", desc: "Generator jerrycans count" },
    { key: "activitiesExtras", label: "Extra X1–X3", desc: "Custom activity items" },
  ];

  return (
    <div className="fp-acc-app fp-acc-village">
      <header className="fp-acc-header">
        <div className="fp-acc-header-inner">
          <div className="fp-acc-brand">
            <img
              src="/flower-power-village-logo-512.png"
              alt="Flower Power Village"
              className="fp-acc-logo"
            />
            <div style={{ minWidth: 0 }}>
              <h1 className="fp-acc-title">FP Village Accounting</h1>
              <div className="fp-acc-header-sub">Koh Phayam · Season {season}</div>
            </div>
          </div>

          <div className="fp-acc-header-actions">
            <a
              id="fp-acc-open-desktop-link"
              href="/admin?dept=accounting&sub=accounting-village"
              className="fp-acc-desktop-link"
            >
              Desktop
            </a>
            <input
              id="fp-acc-period-picker"
              type="month"
              aria-label="Accounting month"
              value={period}
              onClick={(e) => openPicker(e.currentTarget)}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setPeriod(val);
                  if (!selectedDate.startsWith(val)) setSelectedDate(`${val}-01`);
                }
              }}
              className="fp-acc-month-input"
            />
            <button
              id="fp-acc-logout-btn"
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

        {loading ? (
          <div className="fp-card" style={{ textAlign: "center", padding: 24 }}>
            <div className="fp-sub">Loading {period}...</div>
          </div>
        ) : (
          <>
            {/* ========== TAB 0: HOME (Cloned 1:1 from MiniApp.html) ========== */}
            {tab === "home" && (
              <div>
                <div className="fp-home-grid">
                  <button
                    id="fp-acc-tile-daily"
                    type="button"
                    className="fp-home-tile"
                    onClick={() => setTab("daily")}
                  >
                    <div className="ico">🌙</div>
                    <div className="ttl">Daily Closing</div>
                    <div className="dsc">Restaurant, Extra &amp; Activities</div>
                  </button>
                  <button
                    id="fp-acc-tile-costs"
                    type="button"
                    className="fp-home-tile"
                    onClick={() => setTab("costs")}
                  >
                    <div className="ico">🧾</div>
                    <div className="ttl">Add Cost</div>
                    <div className="dsc">18 codes, SHORTS &amp; KBank</div>
                  </button>
                  <button
                    id="fp-acc-tile-salaries"
                    type="button"
                    className="fp-home-tile"
                    onClick={() => setTab("salaries")}
                  >
                    <div className="ico">👷</div>
                    <div className="ttl">Salaries &amp; Staff</div>
                    <div className="dsc">Pay, add or end staff</div>
                  </button>
                  <button
                    id="fp-acc-tile-summary"
                    type="button"
                    className="fp-home-tile"
                    onClick={() => setTab("summary")}
                  >
                    <div className="ico">📊</div>
                    <div className="ttl">Summary</div>
                    <div className="dsc">Monthly totals &amp; stats</div>
                  </button>
                </div>

                <div className="fp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <div style={{ fontWeight: 800 }}>Month Snapshot</div>
                    <button
                      type="button"
                      onClick={() => setTab("energy")}
                      className={`fp-chip ${currEnergyReading ? "active" : ""}`}
                      style={{ margin: 0, padding: "3px 8px", fontSize: 11 }}
                    >
                      {currEnergyReading ? "⚡ Meters OK" : "⚡ Meters Pending"}
                    </button>
                  </div>
                  <div className="fp-kpi-grid" style={{ marginBottom: 0 }}>
                    <div className="fp-kpi">
                      <div className="fp-sub">Total Incomes</div>
                      <div className="val">{fmtB(totalIncomesMonth)}</div>
                    </div>
                    <div className="fp-kpi">
                      <div className="fp-sub">Net Profit</div>
                      <div
                        className="val"
                        style={{
                          color: homeNetProfit >= 0 ? "#4ade80" : "#f87171",
                        }}
                      >
                        {fmtB(homeNetProfit)}
                      </div>
                    </div>
                    <div className="fp-kpi">
                      <div className="fp-sub">Total Costs</div>
                      <div className="val">{fmtB(totalCostsMonth)}</div>
                    </div>
                    <div className="fp-kpi">
                      <div className="fp-sub">Total Salaries</div>
                      <div className="val">{fmtB(homeSalariesTotal)}</div>
                    </div>
                  </div>
                </div>

                <div className="fp-card">
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 800 }}>
                      ⚙️ Optional Modules ({season})
                    </summary>
                    <div style={{ marginTop: 8 }}>
                      {moduleToggles.map((m) => {
                        const active = Boolean(config.enabledModules[m.key]);
                        return (
                          <div key={m.key} className="fp-row">
                            <div>
                              <strong>{m.label}</strong>
                              <div className="fp-sub">{m.desc}</div>
                            </div>
                            <button
                              id={`fp-acc-toggle-${m.key}`}
                              type="button"
                              onClick={() => void handleToggleModule(m.key)}
                              className={`fp-btn-sm ${active ? "" : "fp-btn-sec"}`}
                            >
                              {active ? "Active" : "Paused"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                </div>
              </div>
            )}

            {/* ========== TAB 1: DAILY CLOSING ========== */}
            {tab === "daily" && (
              <div>
                <div className="fp-card" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    id="fp-acc-day-prev"
                    type="button"
                    aria-label="Previous day"
                    onClick={() => handleChangeSelectedDate(shiftIsoDay(selectedDate, -1))}
                    className="fp-acc-icon-btn"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    id="fp-acc-date-picker"
                    type="date"
                    aria-label="Closing date"
                    value={selectedDate}
                    onClick={(e) => openPicker(e.currentTarget)}
                    onChange={(e) => {
                      if (e.target.value) handleChangeSelectedDate(e.target.value);
                    }}
                    className="fp-input"
                    style={{ flex: 1, marginBottom: 0, textAlign: "center", fontWeight: 800 }}
                  />
                  <button
                    id="fp-acc-day-next"
                    type="button"
                    aria-label="Next day"
                    onClick={() => handleChangeSelectedDate(shiftIsoDay(selectedDate, 1))}
                    className="fp-acc-icon-btn"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    id="fp-acc-day-today"
                    type="button"
                    onClick={() => handleChangeSelectedDate(todayIso())}
                    className="fp-btn-sm"
                  >
                    Today
                  </button>
                </div>

                <div className="fp-card">
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>🍽️ Restaurant</div>
                  <div className="fp-grid2">
                    <NumberField id="d-rest-income" label="Income FP (฿)" value={dailyDraft.restaurant.incomeFp} onChange={(v) => setRestField("incomeFp", v)} />
                    <NumberField
                      id="d-rest-bnb"
                      label="N° BnB FP"
                      value={dailyDraft.restaurant.nBnbFp}
                      onChange={(v) => setRestField("nBnbFp", v)}
                      hint={dailyDraft.restaurant.nBnbFp ? `= ${fmtB((dailyDraft.restaurant.nBnbFp || 0) * config.restaurantBnbRate)}` : undefined}
                      step="1"
                    />
                    <NumberField id="d-rest-costs" label="Costs (฿)" value={dailyDraft.restaurant.costs} onChange={(v) => setRestField("costs", v)} />
                    <NumberField id="d-rest-outcosts" label="Out Costs (฿)" value={dailyDraft.restaurant.outCosts} onChange={(v) => setRestField("outCosts", v)} />
                    <NumberField id="d-rest-help" label="Help (฿)" value={dailyDraft.restaurant.help} onChange={(v) => setRestField("help", v)} />
                    <NumberField
                      id="d-rest-staff"
                      label="N° Food Staff"
                      value={dailyDraft.restaurant.nFoodStaff}
                      onChange={(v) => setRestField("nFoodStaff", v)}
                      hint={
                        activeStaff.length > 0
                          ? `def ${activeStaff.length}+2${dailyDraft.restaurant.nFoodStaff ? ` · ${fmtB((dailyDraft.restaurant.nFoodStaff || 0) * config.foodStaffRate)}` : ""}`
                          : dailyDraft.restaurant.nFoodStaff
                          ? `= ${fmtB((dailyDraft.restaurant.nFoodStaff || 0) * config.foodStaffRate)}`
                          : undefined
                      }
                      step="1"
                    />
                    <NumberField id="d-rest-cash" label="Cash (฿)" value={dailyDraft.restaurant.cash} onChange={(v) => setRestField("cash", v)} />
                    <NumberField id="d-rest-wholesale" label="Wholesale (฿)" value={dailyDraft.restaurant.wholesale} onChange={(v) => setRestField("wholesale", v)} />
                  </div>
                  <NumberField id="d-rest-foodshop" label="Food Shop — SPA (฿)" value={dailyDraft.restaurant.foodShop} onChange={(v) => setRestField("foodShop", v)} />
                </div>

                <div className="fp-card">
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>✨ Extra</div>
                  <div className="fp-grid2">
                    <NumberField id="d-ext-ac" label="A/C (฿)" value={dailyDraft.extra.ac} onChange={(v) => setExtraField("ac", v)} />
                    <NumberField id="d-ext-laundry" label="Laundry (฿)" value={dailyDraft.extra.laundry} onChange={(v) => setExtraField("laundry", v)} />
                    <NumberField id="d-ext-moto" label="Motorbike (฿)" value={dailyDraft.extra.motorbike} onChange={(v) => setExtraField("motorbike", v)} />
                    <NumberField id="d-ext-tickets" label="Tickets (฿)" value={dailyDraft.extra.tickets} onChange={(v) => setExtraField("tickets", v)} />
                    {config.enabledModules.ganja && (
                      <>
                        <NumberField id="d-ext-ganja-in" label="Ganja In (฿)" value={dailyDraft.extra.ganjaIn} onChange={(v) => setExtraField("ganjaIn", v)} />
                        <NumberField id="d-ext-ganja-out" label="Ganja Out (฿)" value={dailyDraft.extra.ganjaOut} onChange={(v) => setExtraField("ganjaOut", v)} />
                      </>
                    )}
                    {config.enabledModules.tukTuk && (
                      <NumberField id="d-ext-tuktuk" label="Tuk Tuk (฿)" value={dailyDraft.extra.tukTuk} onChange={(v) => setExtraField("tukTuk", v)} />
                    )}
                  </div>
                </div>

                <div className="fp-card">
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>🧘 Activities</div>
                  <div className="fp-grid2">
                    <NumberField id="d-act-massage" label="Massage (฿)" value={dailyDraft.activities.massage} onChange={(v) => setActField("massage", v)} />
                    <NumberField id="d-act-sauna" label="Sauna (฿)" value={dailyDraft.activities.sauna} onChange={(v) => setActField("sauna", v)} />
                    <NumberField id="d-act-ice" label="Ice Bath (฿)" value={dailyDraft.activities.iceBath} onChange={(v) => setActField("iceBath", v)} />
                    <NumberField id="d-act-gym" label="Gym (฿)" value={dailyDraft.activities.gym} onChange={(v) => setActField("gym", v)} />
                    <NumberField id="d-act-yoga" label="Yoga (฿)" value={dailyDraft.activities.yoga} onChange={(v) => setActField("yoga", v)} />
                    <NumberField id="d-act-pilates" label="Pilates (฿)" value={dailyDraft.activities.pilates} onChange={(v) => setActField("pilates", v)} />
                    <NumberField id="d-act-qigong" label="Qi Gong (฿)" value={dailyDraft.activities.qiGong} onChange={(v) => setActField("qiGong", v)} />
                    {config.enabledModules.activitiesExtras && (
                      <>
                        <NumberField id="d-act-x1" label="X1 (฿)" value={dailyDraft.activities.x1} onChange={(v) => setActField("x1", v)} />
                        <NumberField id="d-act-x2" label="X2 (฿)" value={dailyDraft.activities.x2} onChange={(v) => setActField("x2", v)} />
                        <NumberField id="d-act-x3" label="X3 (฿)" value={dailyDraft.activities.x3} onChange={(v) => setActField("x3", v)} />
                      </>
                    )}
                  </div>
                </div>

                {config.enabledModules.market && (
                  <div className="fp-card">
                    <div style={{ fontWeight: 800, marginBottom: 8 }}>🛒 Market</div>
                    <div className="fp-grid2">
                      <NumberField id="d-mkt-income" label="Income (฿)" value={dailyDraft.market.income} onChange={(v) => setMktField("income", v)} />
                      <NumberField id="d-mkt-home" label="Home (฿)" value={dailyDraft.market.home} onChange={(v) => setMktField("home", v)} />
                      <NumberField id="d-mkt-tickets" label="Tickets (฿)" value={dailyDraft.market.tickets} onChange={(v) => setMktField("tickets", v)} />
                      <NumberField id="d-mkt-rents" label="Rents (฿)" value={dailyDraft.market.rents} onChange={(v) => setMktField("rents", v)} />
                      <NumberField id="d-mkt-xtr" label="XTR 20% (฿)" value={dailyDraft.market.xtr20} onChange={(v) => setMktField("xtr20", v)} />
                      <NumberField id="d-mkt-costs" label="Costs (฿)" value={dailyDraft.market.costs} onChange={(v) => setMktField("costs", v)} />
                      <NumberField id="d-mkt-outcost" label="Out Cost (฿)" value={dailyDraft.market.outCost} onChange={(v) => setMktField("outCost", v)} />
                      <NumberField id="d-mkt-cash" label="Cash (฿)" value={dailyDraft.market.cash} onChange={(v) => setMktField("cash", v)} />
                    </div>
                  </div>
                )}

                <div className="fp-card">
                  <label htmlFor="d-notes" className="fp-label">Note (optional)</label>
                  <input
                    id="d-notes"
                    type="text"
                    placeholder="Optional note"
                    value={dailyDraft.notes || ""}
                    onChange={(e) => setDailyDraft((d) => ({ ...d, notes: e.target.value }))}
                    className="fp-input"
                  />
                  <button
                    id="fp-acc-save-daily-btn"
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveDaily()}
                    className="fp-btn"
                  >
                    {saving ? "Saving..." : `Save Daily Closing (${selectedDate})`}
                  </button>
                </div>
              </div>
            )}

            {/* ========== TAB 2: COSTS (Cloned 1:1 from MiniApp.html) ========== */}
            {tab === "costs" && (
              <div>
                <form className="fp-card" onSubmit={(e) => void handleSaveCost(e)}>
                  <label className="fp-label" htmlFor="c-date">Cost Date</label>
                  <input
                    id="c-date"
                    type="date"
                    value={costDate}
                    onClick={(e) => openPicker(e.currentTarget)}
                    onChange={(e) => setCostDate(e.target.value)}
                    className="fp-input"
                  />

                  {config.costShortcuts.length > 0 && (
                    <>
                      <label className="fp-label" htmlFor="fp-acc-quick-items-select">Quick Items (SHORTS)</label>
                      <select
                        id="fp-acc-quick-items-select"
                        className="fp-select"
                        value=""
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          const sc = Number.isInteger(idx) ? config.costShortcuts[idx] : undefined;
                          if (sc) handleApplyShortcut(sc.code, sc.description, sc.defaultAmount);
                        }}
                      >
                        <option value="">— Select quick item —</option>
                        {config.costShortcuts.map((sc, idx) => (
                          <option key={`${sc.code}-${sc.description}-${idx}`} value={String(idx)}>
                            {sc.description}
                            {sc.defaultAmount ? ` (${sc.defaultAmount})` : ""}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {config.kbankSuppliers.length > 0 && (
                    <div style={{ marginBottom: 10 }}>
                      <button
                        id="fp-acc-kbank-toggle"
                        type="button"
                        onClick={() => setShowKbank((s) => !s)}
                        className="fp-btn-sm fp-btn-sec"
                        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                      >
                        <span>🏦 KBank Suppliers ({config.kbankSuppliers.length})</span>
                        {showKbank ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                      {showKbank && (
                        <div className="fp-chips" style={{ marginTop: 8, marginBottom: 0 }}>
                          {config.kbankSuppliers.map((sup, i) => (
                            <button
                              key={`${sup.bankName}-${i}`}
                              type="button"
                              className="fp-chip"
                              onClick={() => setCostDesc(`${sup.label} (${sup.bankName})`)}
                            >
                              {sup.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <label className="fp-label" htmlFor="c-desc">Description</label>
                  <input
                    ref={costDescRef}
                    id="c-desc"
                    type="text"
                    placeholder="e.g. Parcels, PJ Power, Materials..."
                    value={costDesc}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCostDesc(val);
                      if (!editingCostId) {
                        const up = val.toUpperCase();
                        if (/PUBLIC\s*WATER|\bWATER\b|ประปา/.test(up)) setCostCode("WATER");
                        else if (/\b(ACCOUNTING|ACCOUNTANT|TAX|VAT|SSO|SOCIAL\s*SECURITY|DBD)\b/.test(up)) setCostCode("ACCOUNT");
                        else if (/\bDIESEL\b|ดีเซล/.test(up)) setCostCode("DIESEL");
                        else if (/ENERGY\s*(JUNGLE|JV)|ELECTRICITY\s*(JUNGLE|JV)/.test(up)) setCostCode("ENERGY-JV");
                        else if (/P\.?\s*J\.?\s*POWER|ENERGY\s+(FLOWER|SAUNA|GUEST\s*HOUSE|LODGES)|\bELECTRICITY\b/.test(up)) setCostCode("ENERGY-FP");
                      }
                    }}
                    className="fp-input"
                  />

                  <div className={costCode === "DIESEL" || costCode === "WATER" ? "fp-grid2" : ""}>
                    <div>
                      <label className="fp-label" htmlFor="c-amount">Amount (฿)</label>
                      <MathNumberInput
                        id="c-amount"
                        placeholder="0.00 (or 500+300)"
                        value={costAmount}
                        onChangeText={setCostAmount}
                        className="fp-input"
                      />
                    </div>
                    {(costCode === "DIESEL" || costCode === "WATER") && (
                      <div>
                        <label className="fp-label" htmlFor="c-qty">
                          {costCode === "DIESEL" ? "Quantity (cans)" : "Water units"}
                        </label>
                        <MathNumberInput
                          id="c-qty"
                          placeholder={costCode === "DIESEL" ? String(config.dieselTanicheDefault) : "0"}
                          value={costQty}
                          onChangeText={setCostQty}
                          className="fp-input"
                        />
                      </div>
                    )}
                  </div>

                  <label className="fp-label" htmlFor="c-code">Code</label>
                  <select
                    id="c-code"
                    value={costCode}
                    onChange={(e) => setCostCode(e.target.value as VillageCostCode)}
                    className="fp-select"
                  >
                    {OPERATIONAL_COST_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      id="fp-acc-save-cost-btn"
                      type="submit"
                      disabled={saving}
                      className="fp-btn"
                      style={{ flex: 1 }}
                    >
                      {saving ? "Saving..." : editingCostId ? "Update Cost" : "Save Cost"}
                    </button>
                    {editingCostId && (
                      <button
                        type="button"
                        onClick={resetCostForm}
                        className="fp-btn fp-btn-sec"
                        style={{ width: "auto", padding: "12px 14px" }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                <div className="fp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <div>
                      <div style={{ fontWeight: 800 }}>
                        Recent Costs This Month ({filteredCosts.length})
                      </div>
                      <div className="fp-sub fp-num">{fmtB(filteredCostsTotal)}</div>
                    </div>
                    <select
                      id="fp-acc-cost-filter"
                      aria-label="Filter costs by code"
                      value={costFilter}
                      onChange={(e) => setCostFilter(e.target.value)}
                      className="fp-select"
                      style={{ width: "auto", marginBottom: 0, padding: "6px 8px", fontSize: 12 }}
                    >
                      <option value="ALL">All Codes</option>
                      {VILLAGE_COST_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredCosts.length === 0 ? (
                    <div className="fp-sub">No costs this month.</div>
                  ) : (
                    filteredCosts.map((c) => {
                      const delKey = `v-del-cost-${c.id}`;
                      return (
                        <div key={c.id} className="fp-row">
                          <div style={{ minWidth: 0 }}>
                            <strong>{c.description}</strong>
                            <div className="fp-sub">
                              {c.entryDate} · {c.code}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                            <strong className="fp-num">{fmtB(c.amount)}</strong>
                            <button
                              type="button"
                              aria-label="Edit cost"
                              onClick={() => handleEditCost(c)}
                              className="fp-btn-sm fp-btn-sec"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              aria-label="Delete cost"
                              onClick={() => {
                                if (!armKey(delKey)) return;
                                void handleDeleteCost(c.id);
                              }}
                              className={`fp-btn-sm fp-btn-del ${armedKey === delKey ? "fp-btn-armed" : ""}`}
                            >
                              {armedKey === delKey ? "Sure?" : "✕"}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ========== TAB 3: SALARIES & STAFF (Cloned 1:1 from MiniApp.html) ========== */}
            {tab === "salaries" && (
              <div>
                <div className="fp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <div style={{ fontWeight: 800 }}>Active Staff Salaries ({period})</div>
                    <div className="fp-num" style={{ fontSize: 13, fontWeight: 800, color: "var(--fp-accent)" }}>
                      {fmtB(salarySplitTotals.grandTotal)}
                    </div>
                  </div>

                  {activeStaff.length === 0 ? (
                    <div className="fp-sub">No active staff found.</div>
                  ) : (
                    activeStaff.map((member) => {
                      const entry = salaries.find((x) => x.staffId === member.id);
                      const salVal = round2(entry?.amount || 0);
                      const advVal = round2(entry?.loan || 0);
                      const offItems = Array.isArray(daysOffMap[member.id]) ? daysOffMap[member.id] : [];
                      const offTotal = round2(offItems.reduce((acc, x) => acc + (Number(x.fraction) || 0), 0));
                      const baseSal = round2(resolveBaseSalaryForPeriod(baseSalaries[member.id], period));
                      const offDeduction = baseSal > 0 ? round2((baseSal / 30) * offTotal) : 0;
                      const netProposed =
                        baseSal > 0 ? round2(Math.max(0, baseSal - offDeduction - advVal - salVal)) : 0;
                      const endKey = `v-end-staff-${member.id}`;
                      return (
                        <div key={member.id} className="fp-row fp-row-col">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <strong>{member.name}</strong>{" "}
                              <span className="fp-badge-dept">{member.department}</span>{" "}
                              {member.role && <span className="fp-sub">{member.role}</span>}
                            </div>
                            <strong className="fp-num" style={{ flexShrink: 0 }}>
                              Total: {fmtB(salVal + advVal)}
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
                            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                              <span className="fp-sub" style={{ fontSize: 10, fontWeight: 700 }}>
                                Mo:
                              </span>
                              <MathNumberInput
                                id={`v-base-${member.id}`}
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
                          </div>

                          {baseSal > 0 && (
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

                          <div style={{ display: "flex", gap: 6, marginTop: 5 }}>
                            <MathNumberInput
                              id={`v-sal-${member.id}`}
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
                              className={`fp-btn-sm fp-btn-del ${armedKey === endKey ? "fp-btn-armed" : ""}`}
                              style={{ padding: "6px 7px", fontSize: 11, whiteSpace: "nowrap" }}
                              onClick={() => {
                                if (!armKey(endKey)) return;
                                void handleToggleStaffActive(member, false);
                              }}
                            >
                              {armedKey === endKey ? "Sure?" : "End"}
                            </button>
                          </div>
                          {offItems.length > 0 && (
                            <div className="fp-chips" style={{ marginTop: 6, marginBottom: 0 }}>
                              {offItems.map((it) => {
                                const delOffKey = `v-del-off-${it.id}`;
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
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="fp-card">
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 800 }}>
                      ➕ Add New Staff Member
                    </summary>
                    <form onSubmit={(e) => void handleAddVillageStaff(e)} style={{ marginTop: 10 }}>
                      <label className="fp-label" htmlFor="v-new-staff-name">Name</label>
                      <input
                        id="v-new-staff-name"
                        type="text"
                        placeholder="e.g. SOMCHAI"
                        value={newStaffName}
                        onChange={(e) => setNewStaffName(e.target.value)}
                        className="fp-input"
                      />
                      <div className="fp-grid2">
                        <div>
                          <label className="fp-label" htmlFor="v-new-staff-dept">Department</label>
                          <select
                            id="v-new-staff-dept"
                            value={newStaffDept}
                            onChange={(e) => setNewStaffDept(e.target.value as StaffDepartment)}
                            className="fp-select"
                          >
                            <option value="FP">FP</option>
                            <option value="JV">JV (Wee)</option>
                            <option value="SPA">SPA</option>
                          </select>
                        </div>
                        <div>
                          <label className="fp-label" htmlFor="v-new-staff-role">Role (optional)</label>
                          <input
                            id="v-new-staff-role"
                            type="text"
                            placeholder="e.g. Garden"
                            value={newStaffRole}
                            onChange={(e) => setNewStaffRole(e.target.value)}
                            className="fp-input"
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
                      {inactiveStaff.length === 0 ? (
                        <div className="fp-sub">No former staff.</div>
                      ) : (
                        inactiveStaff.map((member) => {
                          const delKey = `v-del-staff-${member.id}`;
                          return (
                            <div key={member.id} className="fp-row">
                              <div>
                                <strong>{member.name}</strong>{" "}
                                <span className="fp-badge-dept">{member.department}</span>
                                <div className="fp-sub">{member.role || "Former"}</div>
                              </div>
                              <div style={{ display: "flex", gap: 6 }}>
                                <button
                                  type="button"
                                  disabled={saving}
                                  className="fp-btn-sm fp-btn-sec"
                                  onClick={() => void handleToggleStaffActive(member, true)}
                                >
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  className={`fp-btn-sm fp-btn-del ${armedKey === delKey ? "fp-btn-armed" : ""}`}
                                  onClick={() => {
                                    if (!armKey(delKey)) return;
                                    void handleDeleteStaff(member);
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

            {/* ========== TAB 4: ENERGY METERS ========== */}
            {tab === "energy" && (
              <div>
                <div className="fp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800 }}>⚡ Energy Meters ({period})</div>
                      <div className="fp-sub">
                        Compared with: <b>{prevEnergyReading ? prevEnergyReading.period : "none"}</b> ({config.energyCostPerKwh} ฿/kWh)
                      </div>
                    </div>
                    <input
                      id="fp-acc-energy-date"
                      type="date"
                      aria-label="Meter reading date"
                      value={energyDate}
                      onClick={(e) => openPicker(e.currentTarget)}
                      onChange={(e) => setEnergyDate(e.target.value)}
                      className="fp-input"
                      style={{ width: "auto", marginBottom: 0, padding: "6px 30px 6px 8px", fontSize: 12 }}
                    />
                  </div>

                  <div className="fp-kpi-grid" style={{ marginBottom: 6 }}>
                    <div className="fp-kpi">
                      <div className="fp-sub">Real Solar</div>
                      <div className="val" style={{ color: "#4ade80" }}>{energyComputed.realSolarUnits} kWh</div>
                      <div className="fp-sub">Saved {fmtB(energyComputed.solarSavedBaht)}</div>
                    </div>
                    <div className="fp-kpi">
                      <div className="fp-sub">JV + Garden + Pool</div>
                      <div className="val" style={{ color: "#38bdf8" }}>{energyComputed.jvTotalUnits} kWh</div>
                      <div className="fp-sub">{fmtB(energyComputed.jvTotalCost)}</div>
                    </div>
                  </div>
                  <div className="fp-row">
                    <span className="fp-sub">Total PON Units (Gen + Solar + Pub1 + JV)</span>
                    <strong className="fp-num" style={{ color: "var(--fp-accent)" }}>
                      {energyComputed.totalUnitsForPon} kWh
                    </strong>
                  </div>

                  {energyComputed.warnings.length > 0 && (
                    <div className="fp-check-box fp-check-warn" style={{ marginTop: 8, marginBottom: 0 }}>
                      {energyComputed.warnings.map((w, i) => (
                        <div key={i}>⚠️ {w}</div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="fp-card">
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>
                    ⚡ All Meters (1 → 17)
                  </div>
                  {ENERGY_METERS.map((m) => {
                    const prevVal = prevEnergyReading ? Number(prevEnergyReading.meters[m.key] || 0) : 0;
                    const currVal = Number(energyDraft[m.key] || 0);
                    const hasDrop = Boolean(prevEnergyReading && currVal > 0 && currVal < prevVal);
                    const delta = prevEnergyReading && currVal >= prevVal ? round2(currVal - prevVal) : 0;
                    return (
                      <div key={m.key} className="fp-row fp-row-col">
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <label htmlFor={`m-${m.key}`} className="fp-label" style={{ marginBottom: 0 }}>
                            <b style={{ color: "#34d399", marginRight: 6 }}>{m.number}</b>
                            {m.label}
                          </label>
                          <span style={{ fontSize: 11, fontWeight: 700, color: hasDrop ? "#f87171" : "var(--fp-muted)" }}>
                            {hasDrop ? "⚠️ < prev." : prevEnergyReading ? `Δ +${delta} kWh` : "—"}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                          <div style={{ width: 108, flexShrink: 0 }}>
                            <div
                              className="fp-sub"
                              style={{ fontSize: 10, fontWeight: 700, marginBottom: 3, whiteSpace: "nowrap" }}
                            >
                              {prevEnergyReading ? `Prev (${prevEnergyReading.period})` : "Prev reading"}
                            </div>
                            <div
                              className="fp-num"
                              style={{
                                textAlign: "right",
                                padding: "9px 10px",
                                borderRadius: 8,
                                background: "var(--fp-bg)",
                                border: "1px solid var(--fp-border)",
                                fontWeight: 700,
                                fontSize: 14,
                                color: prevEnergyReading ? "var(--fp-text)" : "var(--fp-muted)",
                              }}
                            >
                              {prevEnergyReading ? prevVal : "—"}
                            </div>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              className="fp-sub"
                              style={{ fontSize: 10, fontWeight: 700, marginBottom: 3, whiteSpace: "nowrap" }}
                            >
                              New ({period})
                            </div>
                            <MathNumberInput
                              id={`m-${m.key}`}
                              placeholder="0"
                              value={currVal === 0 ? "" : String(currVal)}
                              onChangeText={(txt) => {
                                const v = evalMathExpr(txt) ?? 0;
                                setEnergyDraft((d) => ({ ...d, [m.key]: v }));
                              }}
                              onCommitNumber={(n) => {
                                setEnergyDraft((d) => ({ ...d, [m.key]: n ?? 0 }));
                              }}
                              className={`fp-input ${hasDrop ? "fp-input-err" : ""}`}
                              style={{ marginBottom: 0, fontWeight: 800 }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="fp-card">
                  <label htmlFor="e-notes" className="fp-label">Note (optional)</label>
                  <input
                    id="e-notes"
                    type="text"
                    placeholder="Optional note"
                    value={energyNotes}
                    onChange={(e) => setEnergyNotes(e.target.value)}
                    className="fp-input"
                  />
                  <button
                    id="fp-acc-save-energy-btn"
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveEnergy()}
                    className="fp-btn"
                  >
                    {saving ? "Saving..." : `Save Meter Readings (${period})`}
                  </button>
                </div>
              </div>
            )}

            {/* ========== TAB 5: SUMMARY (Cloned 1:1 from MiniApp.html) ========== */}
            {tab === "summary" && (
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
                      className={`fp-chip ${summaryMode === "season" ? "active" : ""}`}
                      onClick={() => setSummaryMode("season")}
                    >
                      Season {season}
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
                        <label className="fp-label" htmlFor="v-stats-from" style={{ fontSize: 10 }}>
                          From
                        </label>
                        <input
                          id="v-stats-from"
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
                        <label className="fp-label" htmlFor="v-stats-to" style={{ fontSize: 10 }}>
                          To
                        </label>
                        <input
                          id="v-stats-to"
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
                        <div className="val">{fmtB(totalIncomesMonth)}</div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Net Gain Rest.</div>
                        <div
                          className="val"
                          style={{ color: sectionTotals.restaurant.netGain >= 0 ? "#4ade80" : "#f87171" }}
                        >
                          {fmtB(sectionTotals.restaurant.netGain)}
                        </div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Total Costs</div>
                        <div className="val">{fmtB(totalCostsMonth)}</div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Total Salaries</div>
                        <div className="val">{fmtB(salarySplitTotals.grandTotal)}</div>
                      </div>
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>🍽️ Restaurant ({period})</div>
                      <div className="fp-row">
                        <span>Income FP ({sectionTotals.restaurant.workedDays} days)</span>
                        <strong className="fp-num">{fmtB(sectionTotals.restaurant.incomeFp)}</strong>
                      </div>
                      <div className="fp-row">
                        <span>BnB FP ({sectionTotals.restaurant.nBnbFp} × {config.restaurantBnbRate})</span>
                        <strong className="fp-num">{fmtB(sectionTotals.restaurant.bnbFpBaht)}</strong>
                      </div>
                      <div className="fp-row">
                        <span>Costs + Out Costs + Help</span>
                        <strong className="fp-num">
                          -{fmtB(sectionTotals.restaurant.costs + sectionTotals.restaurant.outCosts + sectionTotals.restaurant.help)}
                        </strong>
                      </div>
                      <div className="fp-row">
                        <span>Food Staff ({sectionTotals.restaurant.nFoodStaff} × {config.foodStaffRate})</span>
                        <strong className="fp-num">-{fmtB(sectionTotals.restaurant.foodStaffBaht)}</strong>
                      </div>
                      <div className="fp-row">
                        <strong>Net Gain Restaurant</strong>
                        <strong className="fp-num" style={{ color: "#4ade80" }}>
                          {fmtB(sectionTotals.restaurant.netGain)}
                        </strong>
                      </div>
                      <div className="fp-row">
                        <span>Food Shop (SPA)</span>
                        <strong className="fp-num">{fmtB(sectionTotals.restaurant.foodShop)}</strong>
                      </div>
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>✨ Extra &amp; Activities</div>
                      {[
                        ["A/C (gross)", sectionTotals.extra.acGross],
                        ["A/C (estimated net)", sectionTotals.extra.acNetGain],
                        ["Laundry", sectionTotals.extra.laundry],
                        ["Motorbike", sectionTotals.extra.motorbike],
                        ["Tickets", sectionTotals.extra.tickets],
                        ["Ganja (net)", sectionTotals.extra.ganjaGain],
                        ["Tuk Tuk", sectionTotals.extra.tukTuk],
                        ["Massage", sectionTotals.activities.massage],
                        ["Sauna", sectionTotals.activities.sauna],
                        ["Ice Bath", sectionTotals.activities.iceBath],
                        ["Gym", sectionTotals.activities.gym],
                        ["Yoga", sectionTotals.activities.yoga],
                        ["Pilates", sectionTotals.activities.pilates],
                        ["Qi Gong", sectionTotals.activities.qiGong],
                        ["X1 / X2 / X3", sectionTotals.activities.x1 + sectionTotals.activities.x2 + sectionTotals.activities.x3],
                      ]
                        .filter(([, val]) => Number(val) !== 0)
                        .map(([label, val]) => (
                          <div key={String(label)} className="fp-row">
                            <span>{label}</span>
                            <strong className="fp-num">{fmtB(Number(val))}</strong>
                          </div>
                        ))}
                      <div className="fp-row">
                        <strong>Total Activities</strong>
                        <strong className="fp-num">{fmtB(sectionTotals.activities.total)}</strong>
                      </div>
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>🧾 Costs by Code</div>
                      {VILLAGE_COST_CODES.filter((c) => (sectionTotals.costsByCode[c.code] || 0) !== 0).length === 0 ? (
                        <div className="fp-sub">No costs yet for {period}.</div>
                      ) : (
                        VILLAGE_COST_CODES.filter((c) => (sectionTotals.costsByCode[c.code] || 0) !== 0).map((c) => (
                          <div key={c.code} className="fp-row">
                            <span>{c.code}</span>
                            <strong className="fp-num">{fmtB(sectionTotals.costsByCode[c.code])}</strong>
                          </div>
                        ))
                      )}
                      <div className="fp-row">
                        <strong>Total Costs</strong>
                        <strong className="fp-num">{fmtB(totalCostsMonth)}</strong>
                      </div>
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>👷 Salaries Breakdown</div>
                      <div className="fp-row">
                        <span>Salary (Month-end)</span>
                        <strong className="fp-num" style={{ color: "#4ade80" }}>{fmtB(salarySplitTotals.salaryTotal)}</strong>
                      </div>
                      <div className="fp-row">
                        <span>Advance</span>
                        <strong className="fp-num" style={{ color: "#fbbf24" }}>{fmtB(salarySplitTotals.advanceTotal)}</strong>
                      </div>
                      {salaries
                        .filter((s) => (Number(s.amount) || 0) + (Number(s.loan) || 0) > 0)
                        .map((s) => (
                          <div key={s.staffId} className="fp-row">
                            <span>
                              {s.staffName} <span className="fp-badge-dept">{s.department}</span>
                            </span>
                            <strong className="fp-num">{fmtB((Number(s.amount) || 0) + (Number(s.loan) || 0))}</strong>
                          </div>
                        ))}
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>⚡ Energy ({period})</div>
                      <div className="fp-row">
                        <span>JV Energy (kWh / ฿)</span>
                        <strong className="fp-num">{energyComputed.jvTotalUnits} kWh · {fmtB(energyComputed.jvTotalCost)}</strong>
                      </div>
                      <div className="fp-row">
                        <span>Real Solar (kWh)</span>
                        <strong className="fp-num">{energyComputed.realSolarUnits} kWh</strong>
                      </div>
                      <div className="fp-row">
                        <span>Total PON Units</span>
                        <strong className="fp-num">{energyComputed.totalUnitsForPon} kWh</strong>
                      </div>
                    </div>
                  </div>
                ) : statsLoading ? (
                  <div className="fp-card" style={{ textAlign: "center", padding: 18 }}>
                    <div className="fp-sub">Loading statistics...</div>
                  </div>
                ) : statsError ? (
                  <div className="fp-card" style={{ color: "#f87171" }}>Error: {statsError}</div>
                ) : (
                  <div>
                    <div className="fp-card" style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <strong>{summaryMode === "season" ? `Season ${season}` : "All Recorded Months"}</strong>
                        <div className="fp-sub">{statsAggregate.activeMonths} active months</div>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          padding: "3px 9px",
                          borderRadius: 999,
                          background: "#0f172a",
                          color: statsAggregate.net >= 0 ? "#4ade80" : "#f87171",
                        }}
                      >
                        Margin {statsAggregate.marginPct >= 0 ? "+" : ""}
                        {statsAggregate.marginPct.toFixed(1)}%
                      </span>
                    </div>

                    <div className="fp-kpi-grid">
                      <div className="fp-kpi">
                        <div className="fp-sub">Total Incomes</div>
                        <div className="val">{fmtB(statsAggregate.totalIncomes)}</div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Net (Daily − Costs − Sal)</div>
                        <div className="val" style={{ color: statsAggregate.net >= 0 ? "#4ade80" : "#f87171" }}>
                          {fmtB(statsAggregate.net)}
                        </div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Total Costs</div>
                        <div className="val">{fmtB(statsAggregate.totalCosts)}</div>
                      </div>
                      <div className="fp-kpi">
                        <div className="fp-sub">Total Salaries</div>
                        <div className="val">{fmtB(statsAggregate.totalSalary)}</div>
                      </div>
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>📈 Key Statistics (Monthly Avg)</div>
                      <div className="fp-row"><span>Avg Income / month</span><strong className="fp-num">{fmtB(statsAggregate.avgIncomes)}</strong></div>
                      <div className="fp-row"><span>Avg Costs / month</span><strong className="fp-num">{fmtB(statsAggregate.avgCosts)}</strong></div>
                      <div className="fp-row"><span>Avg Salaries / month</span><strong className="fp-num">{fmtB(statsAggregate.avgSalaries)}</strong></div>
                      <div className="fp-row">
                        <span>Avg Net / month</span>
                        <strong className="fp-num" style={{ color: statsAggregate.avgNet >= 0 ? "#4ade80" : "#f87171" }}>
                          {fmtB(statsAggregate.avgNet)}
                        </strong>
                      </div>
                      {statsAggregate.bestMonth && (
                        <div className="fp-row">
                          <span>🏆 Best Month</span>
                          <strong className="fp-num" style={{ color: "#4ade80" }}>
                            {statsAggregate.bestMonth.period} ({fmtB(statsAggregate.bestMonth.net)})
                          </strong>
                        </div>
                      )}
                      {statsAggregate.worstMonth && (
                        <div className="fp-row">
                          <span>📉 Worst Month</span>
                          <strong className="fp-num" style={{ color: "#f87171" }}>
                            {statsAggregate.worstMonth.period} ({fmtB(statsAggregate.worstMonth.net)})
                          </strong>
                        </div>
                      )}
                    </div>

                    <div className="fp-card">
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>🧾 Costs by Code</div>
                      {Object.entries(statsAggregate.costsByCode)
                        .sort((a, b) => b[1] - a[1])
                        .map(([code, val]) => (
                          <div key={code} className="fp-row">
                            <span>{code}</span>
                            <strong className="fp-num">{fmtB(val)}</strong>
                          </div>
                        ))}
                    </div>

                    <div className="fp-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <div style={{ fontWeight: 800 }}>🗓️ Month-by-Month Trend</div>
                        <div className="fp-sub">Tap to open</div>
                      </div>
                      {(() => {
                        const startP = customFrom <= customTo ? customFrom : customTo;
                        const endP = customFrom <= customTo ? customTo : customFrom;
                        const trendRows =
                          summaryMode === "custom"
                            ? statsRows.filter((m) => m.period >= startP && m.period <= endP)
                            : statsRows;
                        return trendRows.length === 0 ? (
                          <div className="fp-sub">No data found for this period.</div>
                        ) : (
                          trendRows.map((m) => (
                            <div
                              key={m.period}
                              className="fp-row"
                              style={{ cursor: "pointer" }}
                              onClick={() => {
                                setSummaryMode("month");
                                setPeriod(m.period);
                                if (!selectedDate.startsWith(m.period)) setSelectedDate(`${m.period}-01`);
                              }}
                            >
                              <div>
                                <strong>{m.period}</strong>
                                <div className="fp-sub">
                                  In: {fmtB(m.totalIncomes)} · Out: {fmtB(m.totalCosts + m.totalSalary)}
                                </div>
                              </div>
                              <strong className="fp-num" style={{ color: m.net >= 0 ? "#4ade80" : "#f87171" }}>
                                {m.net > 0 ? "+" : ""}
                                {fmtB(m.net)}
                              </strong>
                            </div>
                          ))
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* ========== 6-TAB BOTTOM NAV (Energy right before Summary) ========== */}
      <nav className="fp-tabs fp-tabs-6" aria-label="FP Village Accounting navigation">
        <div className="fp-tabs-inner">
          {(
            [
              { id: "home", label: "🏠 Home" },
              { id: "daily", label: "🌙 Closing" },
              { id: "costs", label: "🧾 Costs" },
              { id: "salaries", label: "👷 Staff" },
              { id: "energy", label: "⚡ Energy" },
              { id: "summary", label: "📊 Summary" },
            ] as Array<{ id: TabId; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              id={`fp-acc-nav-${item.id}`}
              type="button"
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

export default function FpAccountingMobilePage() {
  return (
    <AdminAuth>
      {(_session, handleLogout) => <FpAccountingInner onLogout={handleLogout} />}
    </AdminAuth>
  );
}
