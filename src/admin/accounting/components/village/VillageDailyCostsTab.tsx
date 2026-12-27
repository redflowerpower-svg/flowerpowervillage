import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  FileSearch,
  Loader2,
  Plus,
  Smartphone,
  Trash2,
} from "lucide-react";
import {
  VILLAGE_COST_CODES,
  VILLAGE_COST_CODE_MAP,
  getSeasonForDate,
} from "../../lib/accounting-village/constants";
import type {
  VillageCostCode,
  VillageCostRecord,
  VillageDailyRecord,
} from "../../lib/accounting-village/types";
import type { KbankFpvScanResult, VillageAccountingPayload } from "./types";
import { fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
}

export function VillageDailyCostsTab({ data, busy, onAction }: Props) {
  const [costFilter, setCostFilter] = useState<string>("ALL");
  const [newDate, setNewDate] = useState(`${data.period}-01`);
  const [newCode, setNewCode] = useState<VillageCostCode>("ORDINARY");
  const [newDesc, setNewDesc] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newQty, setNewQty] = useState("");

  const [scanning, setScanning] = useState(false);
  const [kbankScan, setKbankScan] = useState<KbankFpvScanResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [editDaily, setEditDaily] = useState<VillageDailyRecord | null>(null);

  const monthDaily = useMemo(
    () =>
      data.dailyRecords
        .filter((d) => d.period === data.period)
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
    [data.dailyRecords, data.period]
  );

  const monthCosts = useMemo(
    () =>
      data.costs
        .filter((c) => c.period === data.period && (costFilter === "ALL" || c.code === costFilter))
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
    [data.costs, data.period, costFilter]
  );

  const monthCostTotal = useMemo(
    () => monthCosts.reduce((s, c) => s + Number(c.amount || 0), 0),
    [monthCosts]
  );

  const handleAddCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(newAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount === 0) return;
    const cost: VillageCostRecord = {
      id: `desk-${newDate}-${newCode}-${Date.now().toString(36)}`,
      season: getSeasonForDate(newDate),
      period: newDate.slice(0, 7),
      entryDate: newDate,
      code: newCode,
      description: newDesc.trim() || VILLAGE_COST_CODE_MAP[newCode].label,
      amount,
      quantity: newQty ? Number(newQty.replace(",", ".")) : null,
      partnerTag: VILLAGE_COST_CODE_MAP[newCode].partnerTag,
      source: "desktop",
    };
    await onAction({ action: "upsert-cost", cost }, "Spesa registrata.");
    setNewDesc("");
    setNewAmount("");
    setNewQty("");
  };

  const handleScanKbank = async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/acc/village-accounting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan-kbank-fpv",
          season: data.season,
          period: data.period,
        }),
      });
      const json = (await res.json()) as KbankFpvScanResult & { error?: string };
      if (!res.ok) throw new Error(json.error || "Errore lettura PDF KBank FPV.");
      setKbankScan(json);
      const fresh = new Set(json.candidates.filter((c) => !c.alreadyExists).map((c) => c.id));
      setSelectedIds(fresh);
    } catch (err) {
      setKbankScan({
        period: data.period,
        pdfFound: false,
        fileName: null,
        totalLinesParsed: 0,
        candidates: [],
        warnings: [err instanceof Error ? err.message : "Errore scansione KBank FPV."],
      });
    } finally {
      setScanning(false);
    }
  };

  const handleImportSelected = async () => {
    if (!kbankScan) return;
    const chosen = kbankScan.candidates.filter((c) => selectedIds.has(c.id));
    if (chosen.length === 0) return;
    const costs: VillageCostRecord[] = chosen.map((c) => ({
      id: `kbank-${c.entryDate}-${c.suggestedCode}-${Math.round(c.amount * 100)}`,
      season: getSeasonForDate(c.entryDate),
      period: c.entryDate.slice(0, 7),
      entryDate: c.entryDate,
      code: c.suggestedCode,
      description: c.description,
      amount: c.amount,
      quantity: null,
      partnerTag: VILLAGE_COST_CODE_MAP[c.suggestedCode]?.partnerTag || null,
      source: "kbank_fpv",
      notes: c.matchedRule,
    }));
    await onAction(
      { action: "upsert-costs-batch", costs },
      `Importati ${costs.length} movimenti da KBank FPV.`
    );
    setKbankScan(null);
    setSelectedIds(new Set());
  };

  return (
    <div className="space-y-6">
      {/* KBank FPV Reuse Bridge (Slot 2) */}
      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-indigo-950 flex items-center gap-1.5">
              <FileSearch className="h-4 w-4 text-indigo-700" />
              Hub Condiviso: Bonifici da KBank FPV 786-7 (Slot 2 Pon)
            </h3>
            <p className="text-xs text-indigo-800/80">
              {data.kbankFpvPdf.found
                ? `PDF pronto senza ricaricarlo: ${data.kbankFpvPdf.fileName}`
                : "PDF KBank FPV non ancora presente in Monthly Pon per questo mese."}
            </p>
          </div>
          <button
            id="village-scan-kbank-btn"
            type="button"
            disabled={scanning || !data.kbankFpvPdf.found}
            onClick={() => void handleScanKbank()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
            <span>Leggi Bonifici da KBank FPV</span>
          </button>
        </div>

        {kbankScan && (
          <div className="mt-3 space-y-2">
            {kbankScan.warnings.map((w, idx) => (
              <p key={idx} className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                {w}
              </p>
            ))}
            {kbankScan.candidates.length > 0 && (
              <div className="rounded-xl border border-indigo-200 bg-white overflow-hidden">
                <div className="flex items-center justify-between bg-indigo-50 px-3 py-2 text-xs">
                  <span className="font-bold text-indigo-900">
                    {kbankScan.candidates.length} movimenti riconosciuti su {kbankScan.totalLinesParsed} righe
                  </span>
                  <button
                    type="button"
                    disabled={busy || selectedIds.size === 0}
                    onClick={() => void handleImportSelected()}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Importa Selezionati ({selectedIds.size})
                  </button>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {kbankScan.candidates.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 w-8">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(c.id)}
                            onChange={(e) => {
                              const next = new Set(selectedIds);
                              if (e.target.checked) next.add(c.id);
                              else next.delete(c.id);
                              setSelectedIds(next);
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 tabular-nums">{c.entryDate}</td>
                        <td className="px-3 py-2 font-bold text-slate-800">{c.suggestedCode}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{c.description}</div>
                          <div className="text-[10px] text-slate-500">{c.matchedRule}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtThb(c.amount)}</td>
                        <td className="px-3 py-2 text-right">
                          {c.alreadyExists ? (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                              Già presente
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Nuovo
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Monthly Costs Section */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Costi &amp; Trasferimenti Partner — {data.period}
            </h3>
            <p className="text-xs text-slate-500">
              {monthCosts.length} righe · Totale filtro: <strong>{fmtThb(monthCostTotal)}</strong>
            </p>
          </div>
          <select
            aria-label="Filtra codice costo"
            value={costFilter}
            onChange={(e) => setCostFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
          >
            <option value="ALL">Tutti i codici</option>
            {VILLAGE_COST_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Shortcuts Strip */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50/50 px-4 py-2">
          {data.config.costShortcuts.slice(0, 10).map((s, idx) => (
            <button
              key={`${s.code}-${s.description}-${idx}`}
              type="button"
              onClick={() => {
                setNewCode(s.code);
                setNewDesc(s.description);
                setNewAmount(s.defaultAmount ? String(s.defaultAmount) : "");
              }}
              className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-700 hover:border-teal-400 hover:text-teal-800 cursor-pointer"
            >
              {s.code}: {s.description}
            </button>
          ))}
        </div>

        {/* Add Cost Form */}
        <form onSubmit={handleAddCost} className="grid grid-cols-2 sm:grid-cols-6 gap-2 border-b border-slate-200 p-4 text-xs">
          <input
            type="date"
            required
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          />
          <select
            value={newCode}
            onChange={(e) => setNewCode(e.target.value as VillageCostCode)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-bold"
          >
            {VILLAGE_COST_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Descrizione"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 sm:col-span-2"
          />
          <input
            type="number"
            step="0.01"
            required
            placeholder="Importo ฿"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Aggiungi
          </button>
        </form>

        <div className="overflow-x-auto max-h-[360px]">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-left">Codice</th>
                <th className="px-3 py-2 text-left">Descrizione</th>
                <th className="px-3 py-2 text-left">Origine</th>
                <th className="px-3 py-2 text-right">Importo</th>
                <th className="px-3 py-2 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthCosts.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 tabular-nums">{c.entryDate}</td>
                  <td className="px-3 py-2 font-bold text-slate-800">{c.code}</td>
                  <td className="px-3 py-2">{c.description}</td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {c.source || "manual"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtThb(c.amount)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Eliminare la spesa "${c.description}" (${fmtThb(c.amount)})?`)) {
                          void onAction({ action: "delete-cost", id: c.id }, "Spesa eliminata.");
                        }
                      }}
                      className="inline-flex rounded p-1 text-rose-500 hover:bg-rose-100 cursor-pointer"
                      aria-label="Elimina spesa"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Daily Entries from Mobile PWA (/fp-accounting) */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-teal-700" />
              Chiusure Giornaliere ({data.period}) — Sync Live da /fp-accounting
            </h3>
            <p className="text-xs text-slate-500">
              {monthDaily.length} giorni registrati · Ristorante netto:{" "}
              <strong>{fmtThb(data.sectionTotals.restaurant.netGain)}</strong> · Extra Attività:{" "}
              <strong>{fmtThb(data.sectionTotals.activities.total)}</strong>
            </p>
          </div>
          <a
            href="/fp-accounting"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
          >
            Apri Inserimento Cellulare
          </a>
        </div>

        <div className="overflow-x-auto max-h-[340px]">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-right">Rist. Incasso</th>
                <th className="px-3 py-2 text-right">Rist. Costi</th>
                <th className="px-3 py-2 text-right">BnB</th>
                <th className="px-3 py-2 text-right">AC Extra</th>
                <th className="px-3 py-2 text-right">Laundry/Moto</th>
                <th className="px-3 py-2 text-right">Market</th>
                <th className="px-3 py-2 text-right">Modifica</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthDaily.map((d) => (
                <tr key={d.entryDate} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold tabular-nums">{d.entryDate}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtThb(Number(d.restaurant?.incomeFp || 0))}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                    {fmtThb(Number(d.restaurant?.costs || 0) + Number(d.restaurant?.outCosts || 0))}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{d.restaurant?.nBnbFp || 0}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtThb(Number(d.extra?.ac || 0))}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmtThb(Number(d.extra?.laundry || 0) + Number(d.extra?.motorbike || 0))}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtThb(Number(d.market?.income || 0))}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setEditDaily(JSON.parse(JSON.stringify(d)) as VillageDailyRecord)}
                      className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Modifica
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editDaily && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-3 text-xs">
            <h4 className="text-sm font-black text-slate-900">
              Modifica Chiusura {editDaily.entryDate}
            </h4>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Ristorante Incasso FP</span>
                <input
                  type="number"
                  step="0.01"
                  value={editDaily.restaurant?.incomeFp ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      restaurant: { ...editDaily.restaurant, incomeFp: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Ristorante Costi</span>
                <input
                  type="number"
                  step="0.01"
                  value={editDaily.restaurant?.costs ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      restaurant: { ...editDaily.restaurant, costs: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">N. Colazioni BnB</span>
                <input
                  type="number"
                  value={editDaily.restaurant?.nBnbFp ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      restaurant: { ...editDaily.restaurant, nBnbFp: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Extra AC</span>
                <input
                  type="number"
                  step="0.01"
                  value={editDaily.extra?.ac ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      extra: { ...editDaily.extra, ac: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Laundry</span>
                <input
                  type="number"
                  step="0.01"
                  value={editDaily.extra?.laundry ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      extra: { ...editDaily.extra, laundry: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Motorbike</span>
                <input
                  type="number"
                  step="0.01"
                  value={editDaily.extra?.motorbike ?? 0}
                  onChange={(e) =>
                    setEditDaily({
                      ...editDaily,
                      extra: { ...editDaily.extra, motorbike: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditDaily(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700 cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onAction({ action: "upsert-daily", daily: editDaily }, "Chiusura aggiornata.");
                  setEditDaily(null);
                }}
                className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white cursor-pointer"
              >
                Salva Giorno
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
