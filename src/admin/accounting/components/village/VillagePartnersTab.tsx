import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileDown,
  Files,
  FolderOpen,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Unlock,
} from "lucide-react";
import type {
  DevInvestmentRecord,
  PartnerCode,
  PartnerCostLineItem,
  PartnerInvoiceRecord,
  PartnerTransferLineItem,
  PonInvoiceAdjustments,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";
import { fmtKwh, fmtThb } from "./types";

type PartnerViewTab = PartnerCode | "ARCHIVE";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  weeMode: "checkin_month" | "prorata";
  onChangeWeeMode: (mode: "checkin_month" | "prorata") => void;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
  onExportPdf: (partner: PartnerCode) => Promise<void>;
  onExportAllPdfs: () => Promise<void>;
  onPreviewPdf: (partner: PartnerCode) => Promise<void>;
  onPreviewSavedInvoice: (inv: PartnerInvoiceRecord) => Promise<void>;
}

export function VillagePartnersTab({
  data,
  busy,
  weeMode,
  onChangeWeeMode,
  onAction,
  onExportPdf,
  onExportAllPdfs,
  onPreviewPdf,
  onPreviewSavedInvoice,
}: Props) {
  const [activePartner, setActivePartner] = useState<PartnerViewTab>("PON");
  const [newDevTitle, setNewDevTitle] = useState("");
  const [newDevCost, setNewDevCost] = useState("");

  // Archive filters
  const [archivePartnerFilter, setArchivePartnerFilter] = useState<string>("ALL");
  const [archiveSeasonFilter, setArchiveSeasonFilter] = useState<string>("ALL");
  const [expandedArchiveKey, setExpandedArchiveKey] = useState<string | null>(null);

  // Red-cells (monthly adjustments) drafts
  const [ponAdj, setPonAdj] = useState<PonInvoiceAdjustments>({
    bungalowsCutPct: 0,
    restaurantCutPct: 0,
    marketCutPct: 0,
    extraCutPct: 0,
    extraCostAmount: 0,
  });
  const [weeRoomsDiscountPct, setWeeRoomsDiscountPct] = useState<number>(0);

  useEffect(() => {
    const a = data.ponInvoice.adjustments || {};
    setPonAdj({
      bungalowsCutPct: Number(a.bungalowsCutPct) || 0,
      restaurantCutPct: Number(a.restaurantCutPct) || 0,
      marketCutPct: Number(a.marketCutPct) || 0,
      extraCutPct: Number(a.extraCutPct) || 0,
      extraCostAmount: Number(a.extraCostAmount) || 0,
    });
  }, [data.period, data.ponInvoice.adjustments]);

  useEffect(() => {
    const a = data.weeInvoice.adjustments || {};
    setWeeRoomsDiscountPct(
      a.roomsDiscountPct !== undefined ? Number(a.roomsDiscountPct) || 0 : Number(data.weeInvoice.invoiceDiscountPct) || 0
    );
  }, [data.period, data.weeInvoice.adjustments, data.weeInvoice.invoiceDiscountPct]);

  // Live preview of PON with unsaved Red Cells draft
  const ponLivePreview = useMemo(() => {
    const raw = data.ponInvoice.rawIncomes || data.ponInvoice.incomes;
    const cut = (val: number, pct?: number) => val * (1 - (Number(pct) || 0) / 100);
    const bung = cut(raw.bungalowsFp, ponAdj.bungalowsCutPct);
    const rest = cut(raw.restaurant, ponAdj.restaurantCutPct);
    const mkt = cut(raw.market, ponAdj.marketCutPct);
    const extra = cut(raw.extra, ponAdj.extraCutPct);
    const totInc = bung + rest + mkt + extra;
    const extraCost = Math.max(0, Number(ponAdj.extraCostAmount) || 0);
    const totCost =
      data.ponInvoice.costs.salaryNet +
      data.ponInvoice.costs.electricityCost +
      data.ponInvoice.costs.ordinaryCosts +
      data.ponInvoice.costs.foodStaff +
      extraCost +
      data.ponInvoice.costs.maintenanceFp +
      data.ponInvoice.costs.accountingCosts;
    const net = totInc - totCost;
    const commBase = Math.max(0, net - data.ponInvoice.exemptDevAmount);
    const comm = (net >= 0 ? commBase : net) * (data.ponInvoice.commissionPct / 100);
    return { bung, rest, mkt, extra, totInc, totCost, net, comm };
  }, [data.ponInvoice, ponAdj]);

  // Multi-season Archive list
  const allInvoices = data.allPartnerInvoices || data.savedInvoices || [];
  const archiveSeasons = useMemo(() => {
    const set = new Set<string>(allInvoices.map((i) => i.season).filter(Boolean));
    return Array.from(set).sort().reverse();
  }, [allInvoices]);
  const filteredArchive = useMemo(() => {
    return allInvoices.filter((inv) => {
      if (archivePartnerFilter !== "ALL" && inv.partner !== archivePartnerFilter) return false;
      if (archiveSeasonFilter !== "ALL" && inv.season !== archiveSeasonFilter) return false;
      return true;
    });
  }, [allInvoices, archivePartnerFilter, archiveSeasonFilter]);

  const savedPon = data.savedInvoices.find((i) => i.partner === "PON" && i.period === data.period);
  const savedWee = data.savedInvoices.find((i) => i.partner === "WEE" && i.period === data.period);
  const savedSpa = data.savedInvoices.find((i) => i.partner === "SPA" && i.period === data.period);

  const renderPartnerHeader = (
    partner: PartnerCode,
    title: string,
    invoiceNo: string,
    buddhistYear: number,
    saved?: typeof savedPon
  ) => (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
      <div>
        <h3 className="text-sm font-black text-slate-900">
          {title} — Fattura {invoiceNo} (B.E. {buddhistYear})
        </h3>
        <p className="text-xs text-slate-500">
          Stato:{" "}
          {saved?.status === "finalized" ? (
            <span className="font-bold text-emerald-700">Finalizzata ✓</span>
          ) : (
            <span className="font-bold text-amber-700">Bozza (calcolo live)</span>
          )}
          {saved?.pdfExportedAt && ` · PDF esportato il ${saved.pdfExportedAt.slice(0, 10)}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {saved?.status === "finalized" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction(
                { action: "unfinalize-partner-invoice", partner },
                `Fattura ${partner} ${data.period} riaperta in bozza.`
              )
            }
            className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer"
          >
            <Unlock className="h-3.5 w-3.5" />
            Riapri Bozza
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction(
                { action: "finalize-partner-invoice", partner },
                `Fattura ${partner} ${data.period} finalizzata e salvata su Supabase.`
              )
            }
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            Finalizza Mese
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onPreviewPdf(partner)}
          className="inline-flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" />
          Anteprima 1:1
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onExportPdf(partner)}
          className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800 cursor-pointer"
        >
          <FileDown className="h-3.5 w-3.5" />
          {partner === "PON" ? "Esporta PDF su Drive" : "Esporta PDF (a + b)"}
        </button>
        <button
          type="button"
          onClick={() =>
            void onAction({ action: "open-invoices-folder" }, "Cartella fatture Drive aperta.")
          }
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Cartella Drive
        </button>
      </div>
    </div>
  );

  const handleAddDev = async () => {
    const total = Number(newDevCost.replace(",", "."));
    if (!newDevTitle.trim() || !Number.isFinite(total) || total <= 0) return;
    const inv: DevInvestmentRecord = {
      id: `dev-${Date.now().toString(36)}`,
      title: newDevTitle.trim(),
      category: "DEV-FP",
      totalCost: total,
      recoveredAmount: 0,
      startPeriod: data.period,
      notes: "",
      active: true,
    };
    await onAction({ action: "upsert-dev-investment", investment: inv }, "Investimento DEV aggiunto.");
    setNewDevTitle("");
    setNewDevCost("");
  };

  const renderSheetBPreview = (
    title: string,
    costItems: PartnerCostLineItem[] = [],
    transferItems: PartnerTransferLineItem[] = []
  ) => {
    const total100 = costItems.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 text-xs">
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-lime-50 px-3 py-2 font-black text-lime-950">
            {title} — Costs of the Month (Foglio b)
          </div>
          <table className="w-full text-[11px]">
            <tbody className="divide-y divide-slate-100">
              {costItems.length === 0 ? (
                <tr><td className="px-3 py-2 text-slate-400">Nessuna voce di costo nel mese.</td></tr>
              ) : (
                costItems.map((c, idx) => (
                  <tr key={`${c.date}-${c.description}-${idx}`}>
                    <td className="px-2.5 py-1.5 text-slate-500 whitespace-nowrap">{c.date}</td>
                    <td className="px-2.5 py-1.5">{c.description}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums font-semibold">{fmtThb(c.amount)}</td>
                  </tr>
                ))
              )}
              {costItems.length > 0 && (
                <>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={2} className="px-2.5 py-1 text-right">TOTAL (100%):</td>
                    <td className="px-2.5 py-1 text-right tabular-nums">{fmtThb(total100)}</td>
                  </tr>
                  <tr className="bg-lime-50 font-black">
                    <td colSpan={2} className="px-2.5 py-1 text-right">TOTAL 50%:</td>
                    <td className="px-2.5 py-1 text-right tabular-nums">{fmtThb(total100 * 0.5)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-lime-50 px-3 py-2 font-black text-lime-950">
            {title} — Money Transfers (Foglio b)
          </div>
          <table className="w-full text-[11px]">
            <tbody className="divide-y divide-slate-100">
              {transferItems.length === 0 ? (
                <tr><td className="px-3 py-2 text-slate-400">Nessun bonifico registrato nel mese.</td></tr>
              ) : (
                transferItems.map((t, idx) => (
                  <tr key={`${t.date}-${t.description}-${idx}`}>
                    <td className="px-2.5 py-1.5 text-slate-500 whitespace-nowrap">{t.date}</td>
                    <td className="px-2.5 py-1.5">{t.description}</td>
                    <td className={`px-2.5 py-1.5 text-right tabular-nums font-bold ${t.direction === "in" ? "text-emerald-700" : "text-rose-700"}`}>
                      {fmtThb(t.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Partner Tabs + Batch Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "PON", label: "PON (ONLY PON 10%)", saved: savedPon },
              { id: "WEE", label: "WEE (Jungle Villas 50%)", saved: savedWee },
              { id: "SPA", label: "SPA", saved: savedSpa },
            ] as Array<{ id: PartnerCode; label: string; saved?: typeof savedPon }>
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              id={`village-partner-tab-${p.id.toLowerCase()}`}
              onClick={() => setActivePartner(p.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                activePartner === p.id
                  ? "bg-teal-700 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{p.label}</span>
              {p.saved?.status === "finalized" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />}
            </button>
          ))}
          <button
            type="button"
            id="village-partner-tab-archive"
            onClick={() => setActivePartner("ARCHIVE")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activePartner === "ARCHIVE"
                ? "bg-amber-600 text-white shadow-sm"
                : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Archivio Storico ({allInvoices.length})</span>
          </button>
        </div>

        <button
          type="button"
          id="village-export-all-pdfs-btn"
          disabled={busy}
          onClick={() => void onExportAllPdfs()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <Files className="h-3.5 w-3.5" />
          Esporta Tutti i 5 PDF (PON + WEE + SPA)
        </button>
      </div>

      {/* PON Card */}
      {activePartner === "PON" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {renderPartnerHeader(
              "PON",
              "ONLY PON CO., LTD.",
              data.ponInvoice.invoiceNumber,
              data.ponInvoice.buddhistYear,
              savedPon
            )}

            {/* Celle Rosse — Decurtazioni Mensili (solo fattura PON) */}
            <div className="mx-5 mt-4 rounded-xl border-2 border-rose-300 bg-rose-50/70 p-3.5 text-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-black text-rose-900 uppercase">Celle Rosse — Decurtazioni Mensili ({data.period})</span>
                  <span className="ml-2 text-[11px] text-rose-700">Valgono solo per questa fattura PON (il bilancio reale non cambia)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const zero = { bungalowsCutPct: 0, restaurantCutPct: 0, marketCutPct: 0, extraCutPct: 0, extraCostAmount: 0 };
                      setPonAdj(zero);
                      void onAction(
                        { action: "save-partner-adjustments", partner: "PON", adjustments: zero },
                        `Decurtazioni PON ${data.period} azzerate (0%).`
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Azzera (0%)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        { action: "save-partner-adjustments", partner: "PON", adjustments: ponAdj },
                        `Decurtazioni PON ${data.period} salvate su Supabase.`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-800 cursor-pointer"
                  >
                    <Save className="h-3 w-3" /> Salva Decurtazioni Mese
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {(
                  [
                    ["Bungalows %", "bungalowsCutPct"],
                    ["Restaurant %", "restaurantCutPct"],
                    ["Market %", "marketCutPct"],
                    ["Extra / SPA %", "extraCutPct"],
                    ["Costo Extra ฿", "extraCostAmount"],
                  ] as const
                ).map(([label, key]) => (
                  <label key={key} className="space-y-0.5">
                    <span className="text-[10px] font-bold text-rose-900">{label}</span>
                    <input
                      type="number"
                      step="0.1"
                      value={Number(ponAdj[key] ?? 0)}
                      onChange={(e) => setPonAdj({ ...ponAdj, [key]: Number(e.target.value) || 0 })}
                      className="w-full rounded-lg border border-rose-300 bg-white px-2 py-1 text-xs font-bold tabular-nums text-rose-950"
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-4 text-[11px] text-rose-900 pt-1">
                <span>Anteprima Totale Entrate: <strong className="tabular-nums">{fmtThb(ponLivePreview.totInc)}</strong></span>
                <span>Netto Village: <strong className="tabular-nums">{fmtThb(ponLivePreview.net)}</strong></span>
                <span>Commissione {data.ponInvoice.commissionPct}%: <strong className="tabular-nums text-emerald-800">{fmtThb(ponLivePreview.comm)}</strong></span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 text-xs">
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-emerald-50 px-3 py-2 font-black text-emerald-900">1. Entrate Village</div>
                <table className="w-full">
                  <tbody className="divide-y divide-slate-100">
                    <tr><td className="px-3 py-2">Bungalows FP</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.incomes.bungalowsFp)}</td></tr>
                    <tr><td className="px-3 py-2">Ristorante (per PON)</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.incomes.restaurant)}</td></tr>
                    <tr><td className="px-3 py-2">Market (netto)</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.incomes.market)}</td></tr>
                    <tr><td className="px-3 py-2">Extra (Laundry/Moto/TukTuk/Tickets/Ganja)</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.incomes.extra)}</td></tr>
                    <tr className="bg-emerald-50 font-black"><td className="px-3 py-2">TOTALE ENTRATE</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.incomes.total)}</td></tr>
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-rose-50 px-3 py-2 font-black text-rose-900">2. Costi Village</div>
                <table className="w-full">
                  <tbody className="divide-y divide-slate-100">
                    <tr><td className="px-3 py-2">Stipendi (× {data.ponInvoice.costs.salaryMultiplier})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.salaryNet)}</td></tr>
                    <tr><td className="px-3 py-2">Elettricità ({fmtKwh(data.ponInvoice.costs.electricityUnits)})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.electricityCost)}</td></tr>
                    <tr><td className="px-3 py-2">Ordinary + Cibo Staff</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.ordinaryPlusFoodStaff)}</td></tr>
                    <tr><td className="px-3 py-2">Maintenance FP</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.maintenanceFp)}</td></tr>
                    <tr><td className="px-3 py-2">Accounting &amp; Tasse</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.accountingCosts)}</td></tr>
                    <tr className="bg-rose-50 font-black"><td className="px-3 py-2">TOTALE COSTI</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.ponInvoice.costs.total)}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mx-5 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-teal-700 bg-teal-50 px-5 py-3">
              <div>
                <div className="text-xs font-bold text-teal-900">
                  Netto Village: <strong>{fmtThb(data.ponInvoice.netVillageIncome)}</strong>
                  {data.ponInvoice.exemptDevAmount > 0 && ` · DEV esenti: ${fmtThb(data.ponInvoice.exemptDevAmount)}`}
                </div>
                <div className="text-[11px] text-teal-700">Aliquota commissione Nominee: {data.ponInvoice.commissionPct}%</div>
              </div>
              <div className="text-xl font-black text-slate-900">
                PON: {fmtThb(data.ponInvoice.commissionAmount)}
              </div>
            </div>
          </section>

          {/* DEV Investments (exempt from PON when active) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 text-xs">
            <h4 className="font-black text-slate-900">Investimenti Sviluppo (DEV esenti da commissione PON se attivi in Impostazioni)</h4>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Nome progetto (es. Solar Extension)"
                value={newDevTitle}
                onChange={(e) => setNewDevTitle(e.target.value)}
                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Costo totale ฿"
                value={newDevCost}
                onChange={(e) => setNewDevCost(e.target.value)}
                className="w-36 rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAddDev()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Aggiungi
              </button>
            </div>
            {data.devInvestments.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {data.devInvestments.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <span className="font-bold text-slate-900">{inv.title}</span>
                      <span className="ml-2 text-slate-500">({inv.startPeriod})</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span>Tot: <strong>{fmtThb(inv.totalCost)}</strong></span>
                      <span>Residuo: <strong className="text-teal-800">{fmtThb(Math.max(0, inv.totalCost - inv.recoveredAmount))}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* WEE Card */}
      {activePartner === "WEE" && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {renderPartnerHeader(
            "WEE",
            "JUNGLE VILLAS (WEE)",
            data.weeInvoice.invoiceNumber,
            data.weeInvoice.buddhistYear,
            savedWee
          )}
          <div className="p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-600">Modalità prenotazioni:</span>
                <button
                  type="button"
                  onClick={() => onChangeWeeMode("checkin_month")}
                  className={`rounded-lg px-3 py-1 font-bold cursor-pointer ${
                    weeMode === "checkin_month" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Check-In Mese
                </button>
                <button
                  type="button"
                  onClick={() => onChangeWeeMode("prorata")}
                  className={`rounded-lg px-3 py-1 font-bold cursor-pointer ${
                    weeMode === "prorata" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Pro-Rata Notti
                </button>
                <span className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1">
                  <span className="text-[11px] font-bold text-rose-900">Decurtazione Camere %:</span>
                  <input
                    type="number"
                    step="0.1"
                    value={weeRoomsDiscountPct}
                    onChange={(e) => setWeeRoomsDiscountPct(Number(e.target.value) || 0)}
                    className="w-16 rounded border border-rose-300 bg-white px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-rose-950"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        {
                          action: "save-partner-adjustments",
                          partner: "WEE",
                          adjustments: { roomsDiscountPct: weeRoomsDiscountPct },
                        },
                        `Decurtazione camere WEE ${data.period} salvata (${weeRoomsDiscountPct}%).`
                      )
                    }
                    className="rounded bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-800 cursor-pointer"
                  >
                    Salva
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setWeeRoomsDiscountPct(0);
                      void onAction(
                        {
                          action: "save-partner-adjustments",
                          partner: "WEE",
                          adjustments: { roomsDiscountPct: 0 },
                        },
                        `Decurtazione camere WEE ${data.period} azzerata (0%).`
                      );
                    }}
                    className="rounded border border-rose-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    0%
                  </button>
                </span>
              </div>
              <div className="font-bold text-teal-800">
                {data.weeInvoice.details.length} prenotazioni JV · Quota 50%: {fmtThb(data.weeInvoice.roomsRentalShare)}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-100 text-slate-700 uppercase">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Canale</th>
                    <th className="px-2.5 py-2 text-left">Camera</th>
                    <th className="px-2.5 py-2 text-left">Check-In</th>
                    <th className="px-2.5 py-2 text-left">Check-Out</th>
                    <th className="px-2.5 py-2 text-left">Ospite</th>
                    <th className="px-2.5 py-2 text-right">Notti</th>
                    <th className="px-2.5 py-2 text-right">Net Gain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.weeInvoice.details.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-slate-400">
                        Nessuna prenotazione Jungle Villas in {data.period}.
                      </td>
                    </tr>
                  ) : (
                    data.weeInvoice.details.map((d) => (
                      <tr key={d.bookingId}>
                        <td className="px-2.5 py-1.5">{d.channelLabel}</td>
                        <td className="px-2.5 py-1.5 font-bold">{d.roomCode}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{d.checkIn}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{d.checkOut}</td>
                        <td className="px-2.5 py-1.5">{d.guestName}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{d.days}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums font-bold">{fmtThb(d.netGain)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 font-black text-slate-800">Costi Condivisi (Quota WEE)</div>
                <table className="w-full">
                  <tbody className="divide-y divide-slate-100">
                    <tr><td className="px-3 py-1.5">Stipendi JV</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.salaryShare)}</td></tr>
                    <tr><td className="px-3 py-1.5">Elettricità ({fmtKwh(data.weeInvoice.costs.electricityUnitsShare)})</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.electricityCost)}</td></tr>
                    <tr><td className="px-3 py-1.5">Acqua</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.waterCost)}</td></tr>
                    <tr><td className="px-3 py-1.5">Spese Ordinarie JV</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.ordinaryShare)}</td></tr>
                    <tr><td className="px-3 py-1.5">Costruzioni / DEV JV</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.constructionShare)}</td></tr>
                    <tr className="bg-rose-50 font-black"><td className="px-3 py-2">TOTALE COSTI WEE</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.weeInvoice.costs.total)}</td></tr>
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border-2 border-teal-700 bg-teal-50 p-4 space-y-2">
                <div className="font-black text-teal-900 uppercase">Conto Cassa Perpetuo WEE</div>
                <div className="flex justify-between"><span>Saldo Apertura</span><strong className="tabular-nums">{fmtThb(data.weeInvoice.openingCashBalance)}</strong></div>
                <div className="flex justify-between"><span>Netto Mese (escl. DEV: {fmtThb(data.weeInvoice.gainWithoutConstructions)})</span><strong className="tabular-nums">{fmtThb(data.weeInvoice.totalNetGain)}</strong></div>
                <div className="flex justify-between text-rose-700"><span>Bonifici OUT (verso Wee)</span><strong className="tabular-nums">- {fmtThb(data.weeInvoice.transfersOut)}</strong></div>
                <div className="flex justify-between text-emerald-700"><span>Bonifici IN (da Wee)</span><strong className="tabular-nums">+ {fmtThb(data.weeInvoice.transfersIn)}</strong></div>
                <div className="flex justify-between border-t-2 border-teal-700 pt-2 text-base font-black text-slate-900">
                  <span>SALDO CHIUSURA</span>
                  <span className="tabular-nums">{fmtThb(data.weeInvoice.closingCashBalance)}</span>
                </div>
              </div>
            </div>

            {renderSheetBPreview("WEE", data.weeInvoice.costItems, data.weeInvoice.transferItems)}
          </div>
        </section>
      )}

      {/* SPA Card */}
      {activePartner === "SPA" && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {renderPartnerHeader(
            "SPA",
            "SPA",
            data.spaInvoice.invoiceNumber,
            data.spaInvoice.buddhistYear,
            savedSpa
          )}
          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-4">
                {(data.spaInvoice.incomes.total > 0 || data.config.partnerRules.spaIncludeLegacyItems || data.config.enabledModules.spaLegacy) && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-emerald-50 px-3 py-2 font-black text-emerald-900">Incomes SPA</div>
                    <table className="w-full">
                      <tbody className="divide-y divide-slate-100">
                        <tr><td className="px-3 py-1.5">Income Activities</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.spaInvoice.incomes.activities)}</td></tr>
                        <tr><td className="px-3 py-1.5">Income Retreats</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.spaInvoice.incomes.retreats)}</td></tr>
                        <tr><td className="px-3 py-1.5">Income Tuk Tuk 50%</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtThb(data.spaInvoice.incomes.tukTuk50)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-100 px-3 py-2 font-black text-slate-800">Ripartizione Spese Mensili SPA</div>
                  <table className="w-full">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="px-3 py-2">Stipendi SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.salaryShare)}</td></tr>
                      <tr><td className="px-3 py-2">Acqua</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.waterCost)}</td></tr>
                      {(data.spaInvoice.costs.yogaSaunaCost50 > 0 || data.config.partnerRules.spaIncludeLegacyItems || data.config.enabledModules.spaLegacy) && (
                        <tr><td className="px-3 py-2">Yoga &amp; Sauna 50% ({fmtKwh(data.spaInvoice.costs.yogaSaunaUnitsShare)})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.yogaSaunaCost50)}</td></tr>
                      )}
                      <tr><td className="px-3 py-2">Ice Machine 50% ({fmtKwh(data.spaInvoice.costs.iceUnitsShare)})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.iceCost50)}</td></tr>
                      <tr><td className="px-3 py-2">Elettricità Shop</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.shopCost50)}</td></tr>
                      <tr><td className="px-3 py-2">Fridge (netto 50% Ice: -{fmtThb(data.spaInvoice.costs.iceCost50)})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.fridgeNetCost)}</td></tr>
                      <tr><td className="px-3 py-2">Spese Ordinarie SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.ordinaryShare)}</td></tr>
                      {(data.spaInvoice.costs.constructionShare > 0 || data.config.partnerRules.spaIncludeLegacyItems || data.config.enabledModules.spaLegacy) && (
                        <tr><td className="px-3 py-2">Construction Costs 50%</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.constructionShare)}</td></tr>
                      )}
                      <tr><td className="px-3 py-2">Food Shop</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.foodShare)}</td></tr>
                      <tr className="bg-rose-50 font-black"><td className="px-3 py-2">TOTALE COSTI SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.total)}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border-2 border-indigo-700 bg-indigo-50 p-4 space-y-2 h-fit">
                <div className="font-black text-indigo-900 uppercase">Conto Cassa Perpetuo SPA</div>
                <div className="flex justify-between"><span>Saldo Apertura</span><strong className="tabular-nums">{fmtThb(data.spaInvoice.openingCashBalance)}</strong></div>
                <div className="flex justify-between"><span>Gain without Constructions</span><strong className="tabular-nums">{fmtThb(data.spaInvoice.gainWithoutConstructions)}</strong></div>
                <div className="flex justify-between"><span>Netto Mese</span><strong className="tabular-nums">{fmtThb(data.spaInvoice.totalNetGain)}</strong></div>
                <div className="flex justify-between text-emerald-700"><span>Bonifici IN (da SPA)</span><strong className="tabular-nums">+ {fmtThb(data.spaInvoice.transfersIn)}</strong></div>
                <div className="flex justify-between text-rose-700"><span>Bonifici OUT (verso SPA)</span><strong className="tabular-nums">- {fmtThb(data.spaInvoice.transfersOut)}</strong></div>
                <div className="flex justify-between border-t-2 border-indigo-700 pt-2 text-base font-black text-slate-900">
                  <span>SALDO CHIUSURA</span>
                  <span className="tabular-nums">{fmtThb(data.spaInvoice.closingCashBalance)}</span>
                </div>
              </div>
            </div>

            {renderSheetBPreview("SPA", data.spaInvoice.costItems, data.spaInvoice.transferItems)}
          </div>
        </section>
      )}

      {/* Multi-Season Historical Archive */}
      {activePartner === "ARCHIVE" && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-amber-50 px-5 py-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">Archivio Storico Fatture Soci (Multi-Stagione)</h3>
              <p className="text-xs text-slate-600">
                Tutte le fatture finalizzate e i PDF storici importati, consultabili e incrociabili con il database.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={archivePartnerFilter}
                onChange={(e) => setArchivePartnerFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold"
              >
                <option value="ALL">Tutti i Soci</option>
                <option value="PON">PON</option>
                <option value="WEE">WEE</option>
                <option value="SPA">SPA</option>
                <option value="GH">GH (GuestHouse — Chiuso 2022)</option>
              </select>
              <select
                value={archiveSeasonFilter}
                onChange={(e) => setArchiveSeasonFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold"
              >
                <option value="ALL">Tutte le Stagioni</option>
                {archiveSeasons.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-[10px] uppercase text-slate-700">
                <tr>
                  <th className="px-3 py-2 text-left">Periodo</th>
                  <th className="px-3 py-2 text-left">Stagione</th>
                  <th className="px-3 py-2 text-left">Socio</th>
                  <th className="px-3 py-2 text-left">N° Fattura</th>
                  <th className="px-3 py-2 text-left">Stato</th>
                  <th className="px-3 py-2 text-right">Netto Mese</th>
                  <th className="px-3 py-2 text-right">Bonifici</th>
                  <th className="px-3 py-2 text-right">Saldo Apertura</th>
                  <th className="px-3 py-2 text-right">Saldo Chiusura</th>
                  <th className="px-3 py-2 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredArchive.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                      Nessuna fattura trovata con i filtri selezionati.
                    </td>
                  </tr>
                ) : (
                  filteredArchive.map((inv) => {
                    const key = `${inv.partner}-${inv.period}`;
                    const isOpen = expandedArchiveKey === key;
                    const snap = (inv.snapshot || {}) as Record<string, unknown>;
                    const isLegacy =
                      snap.source === "legacy_pdf_2025_26" || snap.source === "legacy_pdf_archive";
                    const isGh = (inv.partner as string) === "GH";
                    const covidNotPaid = Boolean(snap.covidNotPaid);
                    const driveFileName = snap.driveFileName ? String(snap.driveFileName) : null;
                    const warning = snap.warning ? String(snap.warning) : null;
                    const pv = (snap.pdfValues || null) as Record<string, unknown> | null;
                    const adj = (snap.adjustments || null) as Record<string, unknown> | null;
                    return (
                      <tr key={key} className="hover:bg-slate-50 align-top">
                        <td className="px-3 py-2 font-bold tabular-nums">{inv.period}</td>
                        <td className="px-3 py-2 text-slate-600">{inv.season}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded px-2 py-0.5 text-[10px] font-black ${
                            inv.partner === "PON"
                              ? "bg-teal-100 text-teal-900"
                              : inv.partner === "WEE"
                              ? "bg-sky-100 text-sky-900"
                              : inv.partner === "SPA"
                              ? "bg-indigo-100 text-indigo-900"
                              : "bg-stone-200 text-stone-800"
                          }`}>
                            {inv.partner}
                          </span>
                        </td>
                        <td className="px-3 py-2 tabular-nums">{inv.invoiceNumber}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            inv.status === "finalized"
                              ? isLegacy
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-100 text-emerald-900"
                              : "bg-slate-100 text-slate-700"
                          }`}>
                            {inv.status === "finalized"
                              ? isLegacy
                                ? "Archivio PDF"
                                : "Finalizzata"
                              : "Bozza"}
                          </span>
                          {covidNotPaid && (
                            <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-800">
                              Covid NOT PAID
                            </span>
                          )}
                          {driveFileName && (
                            <span className="ml-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800" title={String(snap.driveRelativePath || driveFileName)}>
                              Drive ✓
                            </span>
                          )}
                          {warning && (
                            <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-800" title={warning}>
                              ⚠
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtThb(inv.monthlyNetGain)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtThb(inv.monthlyTransfersNet)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtThb(inv.openingCashBalance)}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold">{fmtThb(inv.closingCashBalance)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => setExpandedArchiveKey(isOpen ? null : key)}
                            className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            Dettagli
                          </button>
                          {!isGh && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onPreviewSavedInvoice(inv)}
                              className="inline-flex items-center gap-0.5 rounded border border-teal-300 bg-teal-50 px-2 py-1 text-[10px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                            >
                              <Eye className="h-3 w-3" /> 1:1
                            </button>
                          )}
                          {isOpen && (
                            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-left text-[10px] text-slate-700 whitespace-normal max-w-[380px] ml-auto space-y-1">
                              {Boolean(snap.source) && <div><strong>Fonte:</strong> {String(snap.source)}</div>}
                              {Boolean(snap.driveRelativePath) && (
                                <div><strong>Google Drive:</strong> <span className="font-mono text-[9.5px]">{String(snap.driveRelativePath)}</span></div>
                              )}
                              {warning && <div className="text-rose-700 font-bold">⚠ {warning}</div>}
                              {adj && (
                                <div>
                                  <strong>Decurtazioni:</strong>{" "}
                                  {Object.entries(adj)
                                    .filter(([, v]) => Number(v) !== 0)
                                    .map(([k, v]) => `${k}: ${String(v)}`)
                                    .join(" · ") || "0%"}
                                </div>
                              )}
                              {pv && (
                                <div className="font-mono text-[9.5px] break-all text-slate-600">
                                  {JSON.stringify(pv)}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
