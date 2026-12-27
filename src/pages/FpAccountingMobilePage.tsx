import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  Home,
  Loader2,
  LogOut,
  Plus,
  Receipt,
  Save,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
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
  deleteCostRecord,
  fetchCostsByPeriod,
  fetchDailyByPeriod,
  fetchEnergyBySeason,
  fetchSalariesByPeriod,
  fetchSeasonConfig,
  fetchVillageStaff,
  saveSeasonConfig,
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

type TabId = "home" | "daily" | "costs" | "salaries" | "energy" | "summary";

const OPERATIONAL_COST_CODES = VILLAGE_COST_CODES.filter(
  (c) => c.code !== "NOMINEE-FP" && c.code !== "PUBLIC-2"
);

const ENERGY_GROUP_LABELS: Record<string, string> = {
  solar: "☀️ Solar & Inverter",
  public: "🔌 Public Grid",
  gh: "🏠 GuestHouse (Hubitat)",
  jv: "🌴 Jungle Villas & Pool",
  spa: "🧊 SPA, Ice & Shop",
  other: "⚙️ Generator & Extra",
};

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftIsoDay(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map((x) => Number.parseInt(x, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function fmtBaht(n: number): string {
  return `${round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`;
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

function NumberField({ id, label, value, onChange, hint, step = "any" }: NumberFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-semibold text-slate-300 flex items-center justify-between gap-1">
        <span>{label}</span>
        {hint && <span className="text-[10px] font-normal text-emerald-400">{hint}</span>}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        placeholder="0"
        value={numVal(value)}
        onChange={(e) => onChange(numOrUndef(e.target.value))}
        className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm font-semibold text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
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

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Salaries editor state (Salary vs Advance)
  const [payStaffId, setPayStaffId] = useState<string | null>(null);
  const [payType, setPayType] = useState<"salary" | "advance">("advance");
  const [payAmount, setPayAmount] = useState<string>("");
  const [payNote, setPayNote] = useState<string>("");
  const [showAddStaff, setShowAddStaff] = useState<boolean>(false);
  const [newStaffName, setNewStaffName] = useState<string>("");
  const [newStaffDept, setNewStaffDept] = useState<StaffDepartment>("FP");
  const [newStaffRole, setNewStaffRole] = useState<string>("");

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showKbank, setShowKbank] = useState<boolean>(false);

  // Energy editor draft
  const [energyDraft, setEnergyDraft] = useState<EnergyMetersMap>(() => createEmptyEnergyMeters());
  const [energyDate, setEnergyDate] = useState<string>(initialDate);
  const [energyNotes, setEnergyNotes] = useState<string>("");

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  }, []);

  const loadPeriodData = useCallback(async (targetPeriod: string) => {
    setLoading(true);
    try {
      const targetSeason = getSeasonForPeriod(targetPeriod);
      const [cfg, daily, costRows, energyRows, salRows, staffRows] = await Promise.all([
        fetchSeasonConfig(targetSeason),
        fetchDailyByPeriod(targetPeriod),
        fetchCostsByPeriod(targetPeriod),
        fetchEnergyBySeason(targetSeason),
        fetchSalariesByPeriod(targetPeriod),
        fetchVillageStaff(),
      ]);
      setConfig(cfg);
      setDailyList(daily);
      setCosts(costRows);
      setEnergyList(energyRows);
      setSalaries(salRows);
      setStaffList(staffRows);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Failed loading Supabase data.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadPeriodData(period);
  }, [period, loadPeriodData]);

  // Keep dailyDraft synced when selectedDate or dailyList changes
  useEffect(() => {
    const found = dailyList.find((d) => d.entryDate === selectedDate);
    if (found) {
      setDailyDraft({
        ...found,
        restaurant: { ...found.restaurant },
        extra: { ...found.extra },
        activities: { ...found.activities },
        market: { ...found.market },
      });
    } else {
      setDailyDraft(createEmptyDaily(selectedDate));
    }
  }, [selectedDate, dailyList]);

  // Keep costDate inside active period when changing month
  useEffect(() => {
    if (!costDate.startsWith(period)) {
      const t = todayIso();
      setCostDate(t.startsWith(period) ? t : `${period}-01`);
    }
  }, [period, costDate]);

  // Sync energy draft for current period
  const prevEnergyPeriod = useMemo(() => getPreviousPeriod(period), [period]);
  const prevEnergyReading = useMemo(
    () => energyList.find((e) => e.period === prevEnergyPeriod) || null,
    [energyList, prevEnergyPeriod]
  );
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

  const activeStaff = useMemo(() => staffList.filter((s) => s.active), [staffList]);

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
      showToast(false, err instanceof Error ? err.message : "Error saving module.");
    }
  };

  const handleChangeSelectedDate = (nextIso: string) => {
    setSelectedDate(nextIso);
    const nextPeriod = nextIso.slice(0, 7);
    if (nextPeriod !== period) {
      setPeriod(nextPeriod);
    }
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
      showToast(true, `Daily closing ${selectedDate} saved.`);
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
      showToast(false, err instanceof Error ? err.message : "Error saving daily closing.");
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
    setCostDesc(description);
    setCostAmount(defaultAmount && defaultAmount > 0 ? String(defaultAmount) : "");
    setCostQty(code === "DIESEL" ? String(config.dieselTanicheDefault || 6) : "");
  };

  const handleSaveCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(costAmount.replace(",", "."));
    if (!Number.isFinite(amountNum) || amountNum === 0) {
      showToast(false, "Enter a valid amount.");
      return;
    }
    if (!costDate) {
      showToast(false, "Select a date.");
      return;
    }
    setSaving(true);
    try {
      const costPeriod = costDate.slice(0, 7);
      const id =
        editingCostId ||
        `mob-${costDate}-${costCode}-${Date.now().toString(36)}`;
      const rec: VillageCostRecord = {
        id,
        season: getSeasonForDate(costDate),
        period: costPeriod,
        entryDate: costDate,
        code: costCode,
        description: costDesc.trim() || VILLAGE_COST_CODE_MAP[costCode].label,
        amount: round2(amountNum),
        quantity: costQty.trim() !== "" ? Number(costQty.replace(",", ".")) : null,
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
      showToast(true, editingCostId ? "Cost updated." : "Cost saved.");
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
      showToast(false, err instanceof Error ? err.message : "Error saving cost.");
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
      setConfirmDeleteId(null);
      if (editingCostId === id) resetCostForm();
      showToast(true, "Cost deleted.");
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error deleting cost.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSalaryEntry = async (member: VillageStaffMember) => {
    const val = Number(payAmount.replace(",", "."));
    if (!Number.isFinite(val) || val <= 0) {
      showToast(false, "Enter a positive amount.");
      return;
    }
    setSaving(true);
    try {
      const existing = salaries.find((x) => x.staffId === member.id);
      const nextSalary = payType === "salary" ? round2((existing?.amount || 0) + val) : round2(existing?.amount || 0);
      const nextAdvance = payType === "advance" ? round2((existing?.loan || 0) + val) : round2(existing?.loan || 0);
      const entry: VillageSalaryEntry = {
        period,
        season,
        staffId: member.id,
        staffName: member.name,
        department: member.department,
        amount: nextSalary,
        loan: nextAdvance,
        statusNote: payNote.trim() || existing?.statusNote || "",
      };
      const saved = await upsertVillageSalaryEntry(entry);
      setSalaries((prev) => {
        const exists = prev.some((x) => x.staffId === saved.staffId);
        return exists
          ? prev.map((x) => (x.staffId === saved.staffId ? saved : x))
          : [...prev, saved];
      });
      setPayStaffId(null);
      setPayAmount("");
      setPayNote("");
      showToast(true, `${payType === "salary" ? "Salary" : "Advance"} saved for ${member.name}.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving salary.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddVillageStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newStaffName.trim().toUpperCase();
    if (!cleanName) {
      showToast(false, "Enter staff member name.");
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
      setShowAddStaff(false);
      showToast(true, `Staff "${cleanName}" added.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error adding staff.");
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
      showToast(true, `Meter readings ${period} saved.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : "Error saving meter readings.");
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

  const energyGroups = useMemo(() => {
    const groups: Record<string, typeof ENERGY_METERS> = {};
    for (const m of ENERGY_METERS) {
      if (!groups[m.group]) groups[m.group] = [];
      groups[m.group].push(m);
    }
    return groups;
  }, []);

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "home", label: "Home", icon: <Home className="h-5 w-5" /> },
    { id: "daily", label: "Daily", icon: <Calendar className="h-5 w-5" /> },
    { id: "costs", label: "Costs", icon: <Receipt className="h-5 w-5" /> },
    { id: "salaries", label: "Salaries", icon: <Users className="h-5 w-5" /> },
    { id: "energy", label: "Energy", icon: <Zap className="h-5 w-5" /> },
    { id: "summary", label: "Summary", icon: <BarChart3 className="h-5 w-5" /> },
  ];

  const moduleToggles: Array<{ key: keyof VillageEnabledModules; label: string; desc: string }> = [
    { key: "market", label: "Market", desc: "Daily shop section" },
    { key: "ganja", label: "Ganja", desc: "Ganja income & expenses" },
    { key: "tukTuk", label: "Tuk Tuk", desc: "Tuk Tuk transport service" },
    { key: "diesel", label: "Diesel", desc: "Generator jerrycans count" },
    { key: "activitiesExtras", label: "Extra X1–X3", desc: "Custom activity items" },
  ];

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-100 pb-24">
      {/* Fixed Header (identical structure to FP Pizza Accounting) */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0f172a]/95 backdrop-blur-md px-3 py-2.5">
        <div className="mx-auto max-w-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/flower-power-village-logo-512.png"
              alt="Flower Power Village"
              className="h-8 w-8 rounded-full border border-emerald-500/50 object-cover shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm font-black tracking-tight text-white truncate">
                FP Village Accounting
              </h1>
              <p className="text-[10px] font-semibold text-emerald-400">
                Koh Phayam · Season {season}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <a
              id="fp-acc-open-desktop-link"
              href="/admin?dept=accounting&sub=accounting-village"
              className="hidden md:inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900/70 transition"
            >
              Desktop Console
            </a>
            <input
              id="fp-acc-period-picker"
              type="month"
              aria-label="Accounting month"
              value={period}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setPeriod(val);
                  if (!selectedDate.startsWith(val)) {
                    setSelectedDate(`${val}-01`);
                  }
                }
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              id="fp-acc-logout-btn"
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

      {/* Toast Feedback */}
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

      <main className="mx-auto max-w-lg px-3 pt-3 space-y-3">
        {loading ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
            <span className="text-xs font-semibold">Loading {period}...</span>
          </div>
        ) : (
          <>
            {/* ================= TAB: HOME ================= */}
            {tab === "home" && (
              <div className="space-y-3">
                {/* Quick Monthly KPI Card (cloned from Pizza Overview) */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Overview ({period})
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        currEnergyReading
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {currEnergyReading ? "Meters OK" : "Meters Pending"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Restaurant FP</p>
                      <p className="mt-0.5 text-base font-black text-emerald-400 tabular-nums">
                        {fmtBaht(sectionTotals.restaurant.incomeFp)}
                      </p>
                      <p className="text-[10px] text-slate-500">{dailyList.length} days</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Extra + Activities</p>
                      <p className="mt-0.5 text-base font-black text-amber-300 tabular-nums">
                        {fmtBaht(
                          sectionTotals.extra.acGross +
                            sectionTotals.extra.laundry +
                            sectionTotals.extra.motorbike +
                            sectionTotals.extra.tickets +
                            sectionTotals.extra.ganjaGain +
                            sectionTotals.extra.tukTuk +
                            sectionTotals.activities.total
                        )}
                      </p>
                      <p className="text-[10px] text-slate-500">Services &amp; Extras</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Costs</p>
                      <p className="mt-0.5 text-base font-black text-rose-400 tabular-nums">
                        {fmtBaht(totalCostsMonth)}
                      </p>
                      <p className="text-[10px] text-slate-500">{costs.length} entries</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-3 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Saved Days</p>
                      <p className="mt-0.5 text-base font-black text-white tabular-nums">
                        {dailyList.length}
                      </p>
                      <p className="text-[10px] text-slate-500">Season {season}</p>
                    </div>
                  </div>
                </section>

                {/* 2x2 Big Navigation Tiles (cloned from Pizza styling) */}
                <section className="grid grid-cols-2 gap-2.5">
                  <button
                    id="fp-acc-tile-daily"
                    type="button"
                    onClick={() => setTab("daily")}
                    className="rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-left hover:bg-emerald-900/40 active:scale-[0.98] transition cursor-pointer"
                  >
                    <Calendar className="h-5 w-5 text-emerald-400" />
                    <div className="mt-2 text-sm font-black text-white">+ Daily Closing</div>
                    <div className="text-[10px] text-emerald-300/80">Restaurant, Extra &amp; Activities</div>
                  </button>
                  <button
                    id="fp-acc-tile-costs"
                    type="button"
                    onClick={() => setTab("costs")}
                    className="rounded-2xl border border-amber-500/30 bg-amber-950/40 p-4 text-left hover:bg-amber-900/40 active:scale-[0.98] transition cursor-pointer"
                  >
                    <Receipt className="h-5 w-5 text-amber-400" />
                    <div className="mt-2 text-sm font-black text-white">+ New Cost</div>
                    <div className="text-[10px] text-amber-300/80">18 codes, SHORTS &amp; KBank</div>
                  </button>
                  <button
                    id="fp-acc-tile-energy"
                    type="button"
                    onClick={() => setTab("energy")}
                    className="rounded-2xl border border-sky-500/30 bg-sky-950/40 p-4 text-left hover:bg-sky-900/40 active:scale-[0.98] transition cursor-pointer"
                  >
                    <Zap className="h-5 w-5 text-sky-400" />
                    <div className="mt-2 text-sm font-black text-white">Energy Meters</div>
                    <div className="text-[10px] text-sky-300/80">17 meters &amp; delta check</div>
                  </button>
                  <button
                    id="fp-acc-tile-summary"
                    type="button"
                    onClick={() => setTab("summary")}
                    className="rounded-2xl border border-indigo-500/30 bg-indigo-950/40 p-4 text-left hover:bg-indigo-900/40 active:scale-[0.98] transition cursor-pointer"
                  >
                    <BarChart3 className="h-5 w-5 text-indigo-400" />
                    <div className="mt-2 text-sm font-black text-white">Summary</div>
                    <div className="text-[10px] text-indigo-300/80">Live totals by section</div>
                  </button>
                </section>

                {/* Latest 5 Costs (cloned from Pizza Home) */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Latest Costs
                  </h3>
                  {costs.length === 0 ? (
                    <p className="text-xs text-slate-500">No costs recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-800">
                      {costs.slice(0, 5).map((c) => (
                        <div key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{c.description}</div>
                            <div className="text-[10px] text-slate-400">
                              {c.entryDate} · {c.code}
                            </div>
                          </div>
                          <span className="font-black text-amber-300 tabular-nums shrink-0">
                            {fmtBaht(c.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Optional Modules Toggles */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2.5">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Optional Modules ({season})
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Enable or pause secondary sections without losing any data.
                    </p>
                  </div>
                  <div className="divide-y divide-slate-800">
                    {moduleToggles.map((m) => {
                      const active = Boolean(config.enabledModules[m.key]);
                      return (
                        <div key={m.key} className="flex items-center justify-between py-2.5 gap-3">
                          <div>
                            <p className="text-xs font-bold text-white">{m.label}</p>
                            <p className="text-[10px] text-slate-400">{m.desc}</p>
                          </div>
                          <button
                            id={`fp-acc-toggle-${m.key}`}
                            type="button"
                            onClick={() => void handleToggleModule(m.key)}
                            className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                              active
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                : "bg-slate-800 text-slate-400 border border-slate-700"
                            }`}
                          >
                            {active ? "Active" : "Paused"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* ================= TAB: DAILY ================= */}
            {tab === "daily" && (
              <div className="space-y-3">
                {/* Date Picker Bar */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3 flex items-center gap-2">
                  <button
                    id="fp-acc-day-prev"
                    type="button"
                    aria-label="Previous day"
                    onClick={() => handleChangeSelectedDate(shiftIsoDay(selectedDate, -1))}
                    className="h-10 w-10 rounded-xl border border-slate-700 bg-slate-900 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <input
                    id="fp-acc-date-picker"
                    type="date"
                    aria-label="Closing date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) handleChangeSelectedDate(e.target.value);
                    }}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm font-black text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    id="fp-acc-day-next"
                    type="button"
                    aria-label="Next day"
                    onClick={() => handleChangeSelectedDate(shiftIsoDay(selectedDate, 1))}
                    className="h-10 w-10 rounded-xl border border-slate-700 bg-slate-900 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <button
                    id="fp-acc-day-today"
                    type="button"
                    onClick={() => handleChangeSelectedDate(todayIso())}
                    className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2.5 text-[11px] font-extrabold text-emerald-300 cursor-pointer"
                  >
                    Today
                  </button>
                </section>

                {/* Restaurant */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <h2 className="text-xs font-black uppercase tracking-wider text-amber-400">
                    🍽️ Restaurant
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5">
                    <NumberField id="d-rest-income" label="Income FP (฿)" value={dailyDraft.restaurant.incomeFp} onChange={(v) => setRestField("incomeFp", v)} />
                    <NumberField
                      id="d-rest-bnb"
                      label="N° BnB FP"
                      value={dailyDraft.restaurant.nBnbFp}
                      onChange={(v) => setRestField("nBnbFp", v)}
                      hint={dailyDraft.restaurant.nBnbFp ? `= ${fmtBaht((dailyDraft.restaurant.nBnbFp || 0) * config.restaurantBnbRate)}` : undefined}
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
                      hint={dailyDraft.restaurant.nFoodStaff ? `= ${fmtBaht((dailyDraft.restaurant.nFoodStaff || 0) * config.foodStaffRate)}` : undefined}
                      step="1"
                    />
                    <NumberField id="d-rest-cash" label="Cash (฿)" value={dailyDraft.restaurant.cash} onChange={(v) => setRestField("cash", v)} />
                    <NumberField id="d-rest-wholesale" label="Wholesale (฿)" value={dailyDraft.restaurant.wholesale} onChange={(v) => setRestField("wholesale", v)} />
                    <div className="col-span-2">
                      <NumberField id="d-rest-foodshop" label="Food Shop — Valerio (฿)" value={dailyDraft.restaurant.foodShop} onChange={(v) => setRestField("foodShop", v)} />
                    </div>
                  </div>
                </section>

                {/* Extra */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <h2 className="text-xs font-black uppercase tracking-wider text-sky-400">
                    ✨ Extra
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5">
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
                </section>

                {/* Activities */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <h2 className="text-xs font-black uppercase tracking-wider text-purple-400">
                    🧘 Activities
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5">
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
                </section>

                {/* Market (optional module) */}
                {config.enabledModules.market && (
                  <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                    <h2 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                      🛒 Market
                    </h2>
                    <div className="grid grid-cols-2 gap-2.5">
                      <NumberField id="d-mkt-income" label="Income (฿)" value={dailyDraft.market.income} onChange={(v) => setMktField("income", v)} />
                      <NumberField id="d-mkt-home" label="Home (฿)" value={dailyDraft.market.home} onChange={(v) => setMktField("home", v)} />
                      <NumberField id="d-mkt-tickets" label="Tickets (฿)" value={dailyDraft.market.tickets} onChange={(v) => setMktField("tickets", v)} />
                      <NumberField id="d-mkt-rents" label="Rents (฿)" value={dailyDraft.market.rents} onChange={(v) => setMktField("rents", v)} />
                      <NumberField id="d-mkt-xtr" label="XTR 20% (฿)" value={dailyDraft.market.xtr20} onChange={(v) => setMktField("xtr20", v)} />
                      <NumberField id="d-mkt-costs" label="Costs (฿)" value={dailyDraft.market.costs} onChange={(v) => setMktField("costs", v)} />
                      <NumberField id="d-mkt-outcost" label="Out Cost (฿)" value={dailyDraft.market.outCost} onChange={(v) => setMktField("outCost", v)} />
                      <NumberField id="d-mkt-cash" label="Cash (฿)" value={dailyDraft.market.cash} onChange={(v) => setMktField("cash", v)} />
                    </div>
                  </section>
                )}

                {/* Notes */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
                  <label htmlFor="d-notes" className="text-xs font-bold text-slate-300">
                    Note (optional)
                  </label>
                  <textarea
                    id="d-notes"
                    rows={2}
                    placeholder="Optional note"
                    value={dailyDraft.notes || ""}
                    onChange={(e) => setDailyDraft((d) => ({ ...d, notes: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </section>

                {/* Save Daily CTA */}
                <button
                  id="fp-acc-save-daily-btn"
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDaily()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-sm font-black text-white shadow-lg hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  <span>{saving ? "Saving..." : `Save Daily Closing (${selectedDate})`}</span>
                </button>
              </div>
            )}

            {/* ================= TAB: COSTS ================= */}
            {tab === "costs" && (
              <div className="space-y-3">
                {/* Shortcuts (SHORTS) */}
                {config.costShortcuts.length > 0 && (
                  <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-3.5 space-y-2">
                    <h2 className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                      Quick Items (SHORTS)
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      {config.costShortcuts.map((sc, idx) => (
                        <button
                          key={`${sc.code}-${sc.description}-${idx}`}
                          type="button"
                          onClick={() => handleApplyShortcut(sc.code, sc.description, sc.defaultAmount)}
                          className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
                        >
                          <span className="text-emerald-400 font-bold">{sc.code}</span> · {sc.description}
                          {sc.defaultAmount ? ` (${sc.defaultAmount})` : ""}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Collapsible KBANK suppliers */}
                {config.kbankSuppliers.length > 0 && (
                  <section className="rounded-2xl border border-slate-800 bg-[#1e293b] px-3.5 py-2.5">
                    <button
                      id="fp-acc-kbank-toggle"
                      type="button"
                      onClick={() => setShowKbank((s) => !s)}
                      className="w-full flex items-center justify-between text-xs font-bold text-slate-300 cursor-pointer"
                    >
                      <span>🏦 KBank Suppliers ({config.kbankSuppliers.length})</span>
                      {showKbank ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {showKbank && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 pb-1">
                        {config.kbankSuppliers.map((sup, i) => (
                          <button
                            key={`${sup.bankName}-${i}`}
                            type="button"
                            onClick={() => setCostDesc(`${sup.label} (${sup.bankName})`)}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:border-sky-400 cursor-pointer"
                          >
                            {sup.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* Cost Form */}
                <form
                  onSubmit={(e) => void handleSaveCost(e)}
                  className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                      <Receipt className="h-4 w-4 text-amber-400" />
                      {editingCostId ? "Edit Cost" : "New Cost"}
                    </h2>
                    {editingCostId && (
                      <button
                        type="button"
                        onClick={resetCostForm}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-300 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="c-date" className="text-[11px] font-semibold text-slate-300 block mb-1">
                        Date
                      </label>
                      <input
                        id="c-date"
                        type="date"
                        value={costDate}
                        onChange={(e) => setCostDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-bold text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="c-code" className="text-[11px] font-semibold text-slate-300 block mb-1">
                        Code
                      </label>
                      <select
                        id="c-code"
                        value={costCode}
                        onChange={(e) => setCostCode(e.target.value as VillageCostCode)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-bold text-white focus:border-emerald-500 focus:outline-none"
                      >
                        {OPERATIONAL_COST_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="c-desc" className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Description
                    </label>
                    <input
                      id="c-desc"
                      type="text"
                      placeholder="e.g. Parcels, PJ Power, Materials..."
                      value={costDesc}
                      onChange={(e) => setCostDesc(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="c-amount" className="text-[11px] font-semibold text-slate-300 block mb-1">
                        Amount (฿)
                      </label>
                      <input
                        id="c-amount"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        placeholder="0.00"
                        value={costAmount}
                        onChange={(e) => setCostAmount(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-black text-amber-300 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    {(costCode === "DIESEL" || costCode === "WATER") && (
                      <div>
                        <label htmlFor="c-qty" className="text-[11px] font-semibold text-slate-300 block mb-1">
                          {costCode === "DIESEL" ? "Quantity (cans)" : "Water units"}
                        </label>
                        <input
                          id="c-qty"
                          type="number"
                          inputMode="decimal"
                          step="any"
                          placeholder={costCode === "DIESEL" ? String(config.dieselTanicheDefault) : "0"}
                          value={costQty}
                          onChange={(e) => setCostQty(e.target.value)}
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-semibold text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    id="fp-acc-save-cost-btn"
                    type="submit"
                    disabled={saving}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : editingCostId ? (
                      <Save className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    <span>{editingCostId ? "Update Cost" : "Save Cost"}</span>
                  </button>
                </form>

                {/* Filter + Costs List */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Recent Costs ({filteredCosts.length})
                      </h2>
                      <p className="text-xs font-black text-amber-300 tabular-nums">
                        {fmtBaht(filteredCostsTotal)}
                      </p>
                    </div>
                    <select
                      id="fp-acc-cost-filter"
                      aria-label="Filter costs by code"
                      value={costFilter}
                      onChange={(e) => setCostFilter(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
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
                    <p className="py-6 text-center text-xs text-slate-500">
                      No costs yet for {period}.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-800">
                      {filteredCosts.map((c) => (
                        <div key={c.id} className="py-2.5 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="rounded bg-slate-900 border border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                                {c.code}
                              </span>
                              <span className="text-[10px] text-slate-400">{c.entryDate}</span>
                            </div>
                            <p className="mt-0.5 text-xs font-semibold text-white truncate">
                              {c.description}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="text-xs font-black text-amber-300 tabular-nums">
                              {fmtBaht(c.amount)}
                            </span>
                            {confirmDeleteId === c.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCost(c.id)}
                                  className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Edit cost"
                                  onClick={() => handleEditCost(c)}
                                  className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:text-white cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Delete cost"
                                  onClick={() => setConfirmDeleteId(c.id)}
                                  className="rounded-lg bg-rose-950/70 p-1.5 text-rose-400 hover:text-rose-200 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ================= TAB: SALARIES (SALARY + ADVANCE) ================= */}
            {tab === "salaries" && (
              <div className="space-y-3">
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-sky-400" />
                      Active Staff Salaries ({period})
                    </h2>
                    <span className="text-xs font-black text-sky-300 tabular-nums">
                      {fmtBaht(salarySplitTotals.grandTotal)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-slate-900/70 p-2.5 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Salary (Month-end)</p>
                      <p className="text-sm font-black text-emerald-400 tabular-nums">
                        {fmtBaht(salarySplitTotals.salaryTotal)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-2.5 border border-slate-800">
                      <p className="text-[10px] font-semibold text-slate-400">Advance</p>
                      <p className="text-sm font-black text-amber-300 tabular-nums">
                        {fmtBaht(salarySplitTotals.advanceTotal)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeStaff.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">No active staff yet.</p>
                    ) : (
                      activeStaff.map((s) => {
                        const entry = salaries.find((x) => x.staffId === s.id);
                        const salVal = round2(entry?.amount || 0);
                        const advVal = round2(entry?.loan || 0);
                        const isAdding = payStaffId === s.id;
                        return (
                          <div
                            key={s.id}
                            className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-black text-white truncate">{s.name}</span>
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                                    {s.department}
                                  </span>
                                </div>
                                {s.role && <div className="text-[10px] text-slate-400">{s.role}</div>}
                              </div>
                              <span className="text-xs font-black text-sky-300 tabular-nums shrink-0">
                                Total: {fmtBaht(salVal + advVal)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 text-[10px]">
                              <span className="text-emerald-400 font-bold tabular-nums">
                                Salary: {fmtBaht(salVal)}
                              </span>
                              <span className="text-amber-300 font-bold tabular-nums">
                                Advance: {fmtBaht(advVal)}
                              </span>
                            </div>

                            {entry?.statusNote && (
                              <div className="text-[10px] text-slate-400 truncate">
                                Note: {entry.statusNote}
                              </div>
                            )}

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

                            {isAdding && (
                              <div className="space-y-2 border-t border-slate-800 pt-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  New {payType === "salary" ? "Salary (Month-end)" : "Advance"}
                                </div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    inputMode="decimal"
                                    placeholder="Amount (฿)"
                                    value={payAmount}
                                    onChange={(e) => setPayAmount(e.target.value)}
                                    className={`w-32 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-black ${
                                      payType === "salary" ? "text-emerald-300" : "text-amber-300"
                                    }`}
                                  />
                                  <input
                                    type="text"
                                    placeholder={payType === "salary" ? "Note (e.g. Month-end)" : "Note (e.g. Advance)"}
                                    value={payNote}
                                    onChange={(e) => setPayNote(e.target.value)}
                                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleSaveSalaryEntry(s)}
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
                      })
                    )}
                  </div>
                </section>

                {/* Add Staff Member */}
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
                    <form onSubmit={(e) => void handleAddVillageStaff(e)} className="space-y-2.5 text-[11px] pt-1 border-t border-slate-800">
                      <label className="block space-y-1">
                        <span className="font-bold text-slate-400">Name</span>
                        <input
                          type="text"
                          required
                          placeholder="e.g. SOMCHAI"
                          value={newStaffName}
                          onChange={(e) => setNewStaffName(e.target.value)}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="font-bold text-slate-400">Department</span>
                          <select
                            value={newStaffDept}
                            onChange={(e) => setNewStaffDept(e.target.value as StaffDepartment)}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                          >
                            <option value="FP">FP</option>
                            <option value="JV">JV (Wee)</option>
                            <option value="SPA">SPA</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-slate-400">Role (optional)</span>
                          <input
                            type="text"
                            placeholder="e.g. Garden"
                            value={newStaffRole}
                            onChange={(e) => setNewStaffRole(e.target.value)}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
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

            {/* ================= TAB: ENERGY ================= */}
            {tab === "energy" && (
              <div className="space-y-3">
                {/* Energy Reading Meta & Live Summary */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                        <Zap className="h-4 w-4 text-sky-400" />
                        Energy Meters ({period})
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Compared with: <strong>{prevEnergyReading ? prevEnergyReading.period : "none"}</strong> ({config.energyCostPerKwh} ฿/kWh)
                      </p>
                    </div>
                    <input
                      id="fp-acc-energy-date"
                      type="date"
                      aria-label="Meter reading date"
                      value={energyDate}
                      onChange={(e) => setEnergyDate(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-bold text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-slate-900/80 p-2.5 border border-slate-800">
                      <p className="text-[10px] text-slate-400">Real Solar</p>
                      <p className="text-sm font-black text-emerald-400">
                        {energyComputed.realSolarUnits} kWh
                      </p>
                      <p className="text-[10px] text-emerald-300/80">
                        Saved {fmtBaht(energyComputed.solarSavedBaht)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-900/80 p-2.5 border border-slate-800">
                      <p className="text-[10px] text-slate-400">JV + Garden + Pool</p>
                      <p className="text-sm font-black text-sky-400">
                        {energyComputed.jvTotalUnits} kWh
                      </p>
                      <p className="text-[10px] text-sky-300/80">
                        {fmtBaht(energyComputed.jvTotalCost)}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-xl bg-slate-900/80 p-2.5 border border-slate-800 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Total PON Units (Gen + Solar + Pub1 + JV)
                      </span>
                      <span className="text-sm font-black text-amber-300">
                        {energyComputed.totalUnitsForPon} kWh
                      </span>
                    </div>
                  </div>

                  {energyComputed.warnings.length > 0 && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 space-y-1">
                      {energyComputed.warnings.map((w, i) => (
                        <p key={i} className="text-[11px] font-semibold text-rose-200 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          <span>{w}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </section>

                {/* Grouped Meter Inputs */}
                {Object.entries(energyGroups).map(([group, meters]) => (
                  <section key={group} className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2.5">
                    <h3 className="text-xs font-black text-slate-200">
                      {ENERGY_GROUP_LABELS[group] || group}
                    </h3>
                    <div className="space-y-2">
                      {meters.map((m) => {
                        const prevVal = prevEnergyReading ? Number(prevEnergyReading.meters[m.key] || 0) : 0;
                        const currVal = Number(energyDraft[m.key] || 0);
                        const hasDrop = Boolean(prevEnergyReading && currVal > 0 && currVal < prevVal);
                        const delta = prevEnergyReading && currVal >= prevVal ? round2(currVal - prevVal) : 0;
                        return (
                          <div
                            key={m.key}
                            className={`rounded-xl border p-2.5 ${
                              hasDrop
                                ? "border-rose-500/60 bg-rose-950/30"
                                : "border-slate-800 bg-slate-900/60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label htmlFor={`m-${m.key}`} className="text-xs font-bold text-white">
                                <span className="text-emerald-400 mr-1">{m.number}</span>
                                {m.label}
                              </label>
                              <span
                                className={`text-[10px] font-bold ${
                                  hasDrop ? "text-rose-400" : "text-slate-400"
                                }`}
                              >
                                {hasDrop ? "⚠️ < prev." : prevEnergyReading ? `Δ +${delta} kWh` : "—"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="w-24 rounded-lg bg-slate-950 px-2 py-2 text-[11px] text-slate-400 text-right border border-slate-800">
                                {prevEnergyReading ? prevVal : "—"}
                              </div>
                              <input
                                id={`m-${m.key}`}
                                type="number"
                                inputMode="decimal"
                                step="any"
                                placeholder="0"
                                value={currVal === 0 ? "" : String(currVal)}
                                onChange={(e) => {
                                  const v = numOrUndef(e.target.value) ?? 0;
                                  setEnergyDraft((d) => ({ ...d, [m.key]: v }));
                                }}
                                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-black text-white focus:outline-none ${
                                  hasDrop
                                    ? "border-rose-500 bg-rose-950/50"
                                    : "border-slate-700 bg-slate-950 focus:border-emerald-500"
                                }`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}

                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2">
                  <label htmlFor="e-notes" className="text-xs font-bold text-slate-300">
                    Note (optional)
                  </label>
                  <textarea
                    id="e-notes"
                    rows={2}
                    placeholder="Optional note"
                    value={energyNotes}
                    onChange={(e) => setEnergyNotes(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </section>

                <button
                  id="fp-acc-save-energy-btn"
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveEnergy()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3.5 text-sm font-black text-white shadow-lg hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  <span>{saving ? "Saving..." : `Save Meter Readings (${period})`}</span>
                </button>
              </div>
            )}

            {/* ================= TAB: SUMMARY ================= */}
            {tab === "summary" && (
              <div className="space-y-3">
                {/* Restaurant Summary */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2 text-xs">
                  <h2 className="font-black text-white">🍽️ Restaurant ({period})</h2>
                  <div className="space-y-1.5">
                    <div className="flex justify-between"><span className="text-slate-400">Income FP ({sectionTotals.restaurant.workedDays} days)</span><span className="font-bold text-white tabular-nums">{fmtBaht(sectionTotals.restaurant.incomeFp)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">BnB FP ({sectionTotals.restaurant.nBnbFp} × {config.restaurantBnbRate})</span><span className="font-bold text-emerald-300 tabular-nums">{fmtBaht(sectionTotals.restaurant.bnbFpBaht)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Costs + Out Costs + Help</span><span className="font-bold text-rose-300 tabular-nums">-{fmtBaht(sectionTotals.restaurant.costs + sectionTotals.restaurant.outCosts + sectionTotals.restaurant.help)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Food Staff ({sectionTotals.restaurant.nFoodStaff} × {config.foodStaffRate})</span><span className="font-bold text-rose-300 tabular-nums">-{fmtBaht(sectionTotals.restaurant.foodStaffBaht)}</span></div>
                    <div className="flex justify-between border-t border-slate-800 pt-1.5"><span className="font-bold text-slate-200">Net Gain Restaurant</span><span className="font-black text-emerald-400 tabular-nums">{fmtBaht(sectionTotals.restaurant.netGain)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Food Shop (Valerio)</span><span className="font-bold text-sky-300 tabular-nums">{fmtBaht(sectionTotals.restaurant.foodShop)}</span></div>
                  </div>
                </section>

                {/* Extra & Activities Summary */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2 text-xs">
                  <h2 className="font-black text-white">✨ Extra &amp; Activities</h2>
                  <div className="space-y-1.5">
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
                        <div key={String(label)} className="flex justify-between">
                          <span className="text-slate-400">{label}</span>
                          <span className="font-bold text-white tabular-nums">{fmtBaht(Number(val))}</span>
                        </div>
                      ))}
                    <div className="flex justify-between border-t border-slate-800 pt-1.5">
                      <span className="font-bold text-slate-200">Total Activities</span>
                      <span className="font-black text-purple-300 tabular-nums">{fmtBaht(sectionTotals.activities.total)}</span>
                    </div>
                  </div>
                </section>

                {/* Costs Breakdown by Code */}
                <section className="rounded-2xl border border-slate-800 bg-[#1e293b] p-4 space-y-2 text-xs">
                  <h2 className="font-black text-white">🧾 Costs by Code</h2>
                  <div className="space-y-1.5">
                    {VILLAGE_COST_CODES.filter((c) => (sectionTotals.costsByCode[c.code] || 0) !== 0).length === 0 ? (
                      <p className="text-slate-500">No costs yet for {period}.</p>
                    ) : (
                      VILLAGE_COST_CODES.filter((c) => (sectionTotals.costsByCode[c.code] || 0) !== 0).map((c) => (
                        <div key={c.code} className="flex justify-between">
                          <span className="text-slate-400">{c.code}</span>
                          <span className="font-bold text-amber-300 tabular-nums">{fmtBaht(sectionTotals.costsByCode[c.code])}</span>
                        </div>
                      ))
                    )}
                    <div className="flex justify-between border-t border-slate-800 pt-1.5 font-black text-rose-400">
                      <span>Total Costs</span>
                      <span className="tabular-nums">{fmtBaht(totalCostsMonth)}</span>
                    </div>
                  </div>
                </section>

                {/* Salaries & Energy */}
                <section className="rounded-2xl border border-emerald-500/30 bg-[#1e293b] p-4 space-y-2 text-xs">
                  <h2 className="font-black text-white">📊 Salaries &amp; Energy ({period})</h2>
                  <div className="space-y-1.5">
                    <div className="flex justify-between"><span className="text-slate-400">Salary (Month-end)</span><span className="font-bold text-emerald-300 tabular-nums">{fmtBaht(salarySplitTotals.salaryTotal)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Advance</span><span className="font-bold text-amber-300 tabular-nums">{fmtBaht(salarySplitTotals.advanceTotal)}</span></div>
                    <div className="flex justify-between border-t border-slate-800 pt-1.5"><span className="text-slate-400">Salaries FP</span><span className="font-bold text-white tabular-nums">{fmtBaht(sectionTotals.salaryByDept.FP)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Salaries JV (Wee)</span><span className="font-bold text-white tabular-nums">{fmtBaht(sectionTotals.salaryByDept.JV)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Salaries SPA</span><span className="font-bold text-white tabular-nums">{fmtBaht(sectionTotals.salaryByDept.SPA)}</span></div>
                    <div className="flex justify-between border-t border-slate-800 pt-1.5"><span className="font-bold text-slate-200">Total Salaries</span><span className="font-black text-white tabular-nums">{fmtBaht(salarySplitTotals.grandTotal)}</span></div>
                    <div className="flex justify-between pt-2"><span className="text-slate-400">JV Energy (kWh / ฿)</span><span className="font-bold text-sky-300 tabular-nums">{energyComputed.jvTotalUnits} kWh · {fmtBaht(energyComputed.jvTotalCost)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Real Solar (kWh)</span><span className="font-bold text-emerald-300 tabular-nums">{energyComputed.realSolarUnits} kWh</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Total PON Units</span><span className="font-bold text-amber-300 tabular-nums">{energyComputed.totalUnitsForPon} kWh</span></div>
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Navigation (Village only) */}
      <nav
        aria-label="FP Village Accounting navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800 bg-[#0f172a]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto max-w-lg grid grid-cols-6">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                id={`fp-acc-nav-${item.id}`}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-bold transition cursor-pointer ${
                  active ? "text-emerald-400" : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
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
