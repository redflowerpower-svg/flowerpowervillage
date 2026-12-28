import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Receipt,
  RefreshCw,
  Settings,
  Smartphone,
  Users,
  Zap,
} from "lucide-react";
import type { AccountingSubView } from "../AccountingDashboard";
import type { PartnerCode } from "../lib/accounting-village/types";
import { VillageBalanceTab } from "../components/village/VillageBalanceTab";
import { VillageBookingsTab } from "../components/village/VillageBookingsTab";
import { VillageDailyCostsTab } from "../components/village/VillageDailyCostsTab";
import { VillageEnergyTab } from "../components/village/VillageEnergyTab";
import { VillageStaffTab } from "../components/village/VillageStaffTab";
import { VillagePartnersTab } from "../components/village/VillagePartnersTab";
import { VillageSettingsTab } from "../components/village/VillageSettingsTab";
import type { VillageAccountingPayload } from "../components/village/types";
import { MONTHS_IT_FULL, fmtEur, fmtThb } from "../components/village/types";

type TabId =
  | "balance"
  | "bookings"
  | "daily-costs"
  | "energy"
  | "staff"
  | "partners"
  | "settings";

export function AccountingVillageView({
  onNavigate,
}: {
  onNavigate: (sub: AccountingSubView) => void;
}) {
  const [season, setSeason] = useState<string>("2025-26");
  const [period, setPeriod] = useState<string>("");
  const [weeMode, setWeeMode] = useState<"checkin_month" | "prorata">("checkin_month");
  const [activeTab, setActiveTab] = useState<TabId>("balance");

  const [data, setData] = useState<VillageAccountingPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(
    async (targetSeason: string, targetPeriod?: string, targetWeeMode?: "checkin_month" | "prorata") => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ season: targetSeason });
        if (targetPeriod) params.set("period", targetPeriod);
        if (targetWeeMode) params.set("weeMode", targetWeeMode);
        const res = await fetch(`/api/acc/village-accounting?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as VillageAccountingPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || "Errore caricamento Accounting Village.");
        setData(json);
        setSeason(json.season);
        setPeriod(json.period);
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore caricamento dati Village.",
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadData(season, period || undefined, weeMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAction = useCallback(
    async (body: Record<string, unknown>, okMessage: string) => {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/acc/village-accounting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            season,
            period,
            weeMode,
            ...body,
          }),
        });
        const json = (await res.json()) as VillageAccountingPayload & { error?: string; ok?: boolean };
        if (!res.ok) throw new Error(json.error || "Operazione non riuscita.");
        if (json.seasonBalance) {
          setData(json);
        }
        if (json.syncSummary) {
          const s = json.syncSummary;
          setBanner({
            type: "ok",
            text: `${okMessage} (${s.syncedCount} sincronizzate, ${s.skippedManual} manuali protette, ${s.skippedMirrors} mirror esclusi.)`,
          });
        } else {
          setBanner({ type: "ok", text: okMessage });
        }
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore operazione.",
        });
      } finally {
        setBusy(false);
      }
    },
    [season, period, weeMode]
  );

  const handleUploadBookings = useCallback(
    async (file: File) => {
      setBusy(true);
      setBanner(null);
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("season", season);
        fd.append("period", period);
        const res = await fetch("/api/acc/village-accounting/upload-bookings", {
          method: "POST",
          body: fd,
        });
        const json = (await res.json()) as VillageAccountingPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || "Errore importazione file Octorate.");
        setData(json);
        const s = json.syncSummary;
        setBanner({
          type: "ok",
          text: `File "${file.name}" importato: ${s?.syncedCount ?? 0} prenotazioni salvate, ${s?.skippedMirrors ?? 0} mirror esclusi.`,
        });
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore upload file.",
        });
      } finally {
        setBusy(false);
      }
    },
    [season, period]
  );

  const handleExportPdf = useCallback(
    async (partner: PartnerCode) => {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/acc/village-accounting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "export-partner-pdf",
            season,
            period,
            weeMode,
            partner,
          }),
        });
        const json = (await res.json()) as {
          fileName?: string;
          filePath?: string;
          files?: Array<{ fileName: string; filePath: string }>;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Errore esportazione PDF.");
        const names =
          json.files && json.files.length > 0
            ? json.files.map((f) => f.fileName).join(" + ")
            : json.fileName;
        setBanner({
          type: "ok",
          text: `PDF ${partner} salvati su Google Drive: ${names}`,
        });
        void loadData(season, period, weeMode);
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore esportazione PDF.",
        });
      } finally {
        setBusy(false);
      }
    },
    [season, period, weeMode, loadData]
  );

  const handleExportAllPdfs = useCallback(async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/acc/village-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export-all-partner-pdfs",
          season,
          period,
          weeMode,
        }),
      });
      const json = (await res.json()) as {
        files?: Array<{ fileName: string; filePath: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Errore esportazione batch PDF.");
      const names = (json.files || []).map((f) => f.fileName).join(", ");
      setBanner({
        type: "ok",
        text: `Esportati tutti i ${json.files?.length ?? 5} PDF su Google Drive: ${names}`,
      });
      void loadData(season, period, weeMode);
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Errore esportazione batch PDF.",
      });
    } finally {
      setBusy(false);
    }
  }, [season, period, weeMode, loadData]);

  const handlePreviewPdf = useCallback(
    async (partner: PartnerCode) => {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/acc/village-accounting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "preview-partner-pdf-html",
            season,
            period,
            weeMode,
            partner,
          }),
        });
        const json = (await res.json()) as { html?: string; error?: string };
        if (!res.ok || !json.html) throw new Error(json.error || "Errore anteprima PDF.");
        const win = window.open("", "_blank");
        if (!win) {
          throw new Error("Popup bloccato dal browser: consenti i popup per aprire l'anteprima.");
        }
        win.document.open();
        win.document.write(json.html);
        win.document.close();
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore anteprima PDF.",
        });
      } finally {
        setBusy(false);
      }
    },
    [season, period, weeMode]
  );

  const handlePreviewSavedInvoice = useCallback(
    async (inv: { partner: PartnerCode; period: string; season: string }) => {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/acc/village-accounting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "preview-saved-invoice-html",
            season: inv.season,
            period: inv.period,
            partner: inv.partner,
          }),
        });
        const json = (await res.json()) as { html?: string; error?: string };
        if (!res.ok || !json.html) throw new Error(json.error || "Errore anteprima fattura archiviata.");
        const win = window.open("", "_blank");
        if (!win) {
          throw new Error("Popup bloccato dal browser: consenti i popup per aprire l'anteprima.");
        }
        win.document.open();
        win.document.write(json.html);
        win.document.close();
      } catch (err) {
        setBanner({
          type: "err",
          text: err instanceof Error ? err.message : "Errore anteprima archivio.",
        });
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const tabs: Array<{ id: TabId; label: string; icon: JSX.Element }> = [
    { id: "balance", label: "Bilancio & Storico", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: "bookings", label: "Prenotazioni (File 01)", icon: <Calendar className="h-3.5 w-3.5" /> },
    { id: "daily-costs", label: "Giornaliero & Costi", icon: <Receipt className="h-3.5 w-3.5" /> },
    { id: "energy", label: "Energia (17)", icon: <Zap className="h-3.5 w-3.5" /> },
    { id: "staff", label: "Staff & Stipendi", icon: <Users className="h-3.5 w-3.5" /> },
    { id: "partners", label: "Fatture Partner", icon: <FileText className="h-3.5 w-3.5" /> },
    { id: "settings", label: "Impostazioni", icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  const finalizedCount = data
    ? data.savedInvoices.filter((i) => i.period === data.period && i.status === "finalized").length
    : 0;

  return (
    <div className="p-5 sm:p-6 space-y-5 bg-slate-50 min-h-[70vh]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Torna alla Panoramica"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-teal-700" />
              Accounting — Flower Power Village (Koh Phayam)
            </h2>
            <p className="text-xs text-slate-500">
              Cuore desktop (ex File 01 + File 02) sincronizzato live con l&apos;App Mobile{" "}
              <code className="rounded bg-slate-200 px-1">/fp-accounting</code> su Supabase <code className="rounded bg-slate-200 px-1">acc_village_*</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="village-season-select"
            aria-label="Stagione"
            value={season}
            onChange={(e) => {
              const next = e.target.value;
              setSeason(next);
              void loadData(next, undefined, weeMode);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            {(data?.availableSeasons || ["2025-26", "2026-27"]).map((s) => (
              <option key={s} value={s}>
                Stagione {s}
              </option>
            ))}
          </select>

          <select
            id="village-period-select"
            aria-label="Mese"
            value={period}
            onChange={(e) => {
              const next = e.target.value;
              setPeriod(next);
              void loadData(season, next, weeMode);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            {(data?.seasonMonths || []).map((m) => (
              <option key={m.period} value={m.period}>
                {MONTHS_IT_FULL[m.month]} {m.year} ({m.half === "high" ? "High" : "Low"})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(season, period, weeMode)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Ricarica dati"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <a
            id="village-open-mobile-app-btn"
            href="/fp-village-accounting"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800 transition"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Apri App Mobile</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Top KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-500">Ricavi Stagione {data.season}</div>
            <div className="mt-1 text-lg font-black text-slate-900 tabular-nums">
              {fmtThb(data.seasonBalance.year.grossIncomeAll)}
            </div>
            <div className="text-xs font-semibold text-slate-500 tabular-nums">
              {fmtEur(data.seasonBalance.year.grossIncomeAllEur)}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-emerald-800">Netto Stagione (con DEV)</div>
            <div className="mt-1 text-lg font-black text-emerald-950 tabular-nums">
              {fmtThb(data.seasonBalance.year.netGainAll)}
            </div>
            <div className="text-xs font-semibold text-emerald-800 tabular-nums">
              Senza DEV: {fmtThb(data.seasonBalance.year.netGainNoDev)}
            </div>
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-teal-800">Prenotazioni Stagione</div>
            <div className="mt-1 text-lg font-black text-teal-950 tabular-nums">
              {data.bookings.length}
            </div>
            <div className="text-xs font-semibold text-teal-800">
              {data.dailyRecords.length} giorni · {data.costs.length} costi
            </div>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-indigo-800">Fatture Partner {data.period}</div>
            <div className="mt-1 text-lg font-black text-indigo-950">
              {finalizedCount}/3 Finalizzate
            </div>
            <div className="text-xs font-semibold text-indigo-800">
              PON: {fmtThb(data.ponInvoice.commissionAmount)}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <nav className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm" aria-label="Sezioni Accounting Village">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            id={`village-tab-${t.id}`}
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === t.id
                ? "bg-teal-700 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {/* Body */}
      {loading && !data ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-8">
          <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
        </div>
      ) : data ? (
        <>
          {activeTab === "balance" && <VillageBalanceTab data={data} />}
          {activeTab === "bookings" && (
            <VillageBookingsTab
              data={data}
              busy={busy}
              onAction={handleAction}
              onUploadFile={handleUploadBookings}
            />
          )}
          {activeTab === "daily-costs" && (
            <VillageDailyCostsTab data={data} busy={busy} onAction={handleAction} />
          )}
          {activeTab === "energy" && (
            <VillageEnergyTab data={data} busy={busy} onAction={handleAction} />
          )}
          {activeTab === "staff" && (
            <VillageStaffTab data={data} busy={busy} onAction={handleAction} />
          )}
          {activeTab === "partners" && (
            <VillagePartnersTab
              data={data}
              busy={busy}
              weeMode={weeMode}
              onChangeWeeMode={(m) => {
                setWeeMode(m);
                void loadData(season, period, m);
              }}
              onAction={handleAction}
              onExportPdf={handleExportPdf}
              onExportAllPdfs={handleExportAllPdfs}
              onPreviewPdf={handlePreviewPdf}
              onPreviewSavedInvoice={handlePreviewSavedInvoice}
            />
          )}
          {activeTab === "settings" && (
            <VillageSettingsTab data={data} busy={busy} onAction={handleAction} />
          )}
        </>
      ) : null}
    </div>
  );
}

export default AccountingVillageView;
