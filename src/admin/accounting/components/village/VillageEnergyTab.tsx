import { useEffect, useState } from "react";
import { AlertTriangle, Save, Zap } from "lucide-react";
import {
  ENERGY_METERS,
  createEmptyEnergyMeters,
  getSeasonForPeriod,
} from "../../lib/accounting-village/constants";
import type {
  EnergyMetersMap,
  EnergyMetersReading,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";
import { fmtKwh, fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
}

const GROUP_LABELS: Record<string, string> = {
  solar: "Solare & Inverter",
  public: "Corrente Pubblica",
  gh: "GuestHouse (Hubitat)",
  jv: "Jungle Villas & Pool",
  spa: "SPA, Ice & Shop",
  other: "Generatore & Extra",
};

export function VillageEnergyTab({ data, busy, onAction }: Props) {
  const existing = data.energyReadings.find((r) => r.period === data.period) || null;
  const computed = data.energyByPeriod[data.period] || null;

  const [meters, setMeters] = useState<EnergyMetersMap>(
    existing ? { ...createEmptyEnergyMeters(), ...existing.meters } : createEmptyEnergyMeters()
  );
  const [readingDate, setReadingDate] = useState<string>(existing?.readingDate || `${data.period}-28`);
  const [notes, setNotes] = useState<string>(existing?.notes || "");

  useEffect(() => {
    const found = data.energyReadings.find((r) => r.period === data.period);
    setMeters(found ? { ...createEmptyEnergyMeters(), ...found.meters } : createEmptyEnergyMeters());
    setReadingDate(found?.readingDate || `${data.period}-28`);
    setNotes(found?.notes || "");
  }, [data.period, data.energyReadings]);

  const handleSave = async () => {
    const reading: EnergyMetersReading = {
      period: data.period,
      season: getSeasonForPeriod(data.period),
      readingDate: readingDate || null,
      meters,
      isBaseline: Boolean(existing?.isBaseline),
      notes,
      source: "desktop",
    };
    await onAction({ action: "upsert-energy", energy: reading }, `Letture energia ${data.period} salvate.`);
  };

  const groups = ["solar", "public", "gh", "jv", "spa", "other"] as const;

  return (
    <div className="space-y-5">
      {/* Summary KPIs */}
      {computed && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="text-[11px] font-bold uppercase text-amber-800">Solare Reale</div>
            <div className="mt-1 text-lg font-black text-slate-900">{fmtKwh(computed.realSolarUnits)}</div>
            <div className="text-xs font-semibold text-amber-800">Risparmio: {fmtThb(computed.solarSavedBaht)}</div>
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
            <div className="text-[11px] font-bold uppercase text-teal-800">Totale JV (kWh puri)</div>
            <div className="mt-1 text-lg font-black text-slate-900">{fmtKwh(computed.jvTotalUnits)}</div>
            <div className="text-xs font-semibold text-teal-800">{fmtThb(computed.jvTotalCost)}</div>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
            <div className="text-[11px] font-bold uppercase text-indigo-800">Totale per PON</div>
            <div className="mt-1 text-lg font-black text-slate-900">{fmtKwh(computed.totalUnitsForPon)}</div>
            <div className="text-xs font-semibold text-indigo-800">{fmtThb(computed.totalCostForPon)}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-600">Ice / Public 2</div>
            <div className="mt-1 text-lg font-black text-slate-900">{fmtKwh(computed.iceUnits)}</div>
            <div className="text-xs font-semibold text-slate-600">Public 2: {fmtKwh(computed.public2Units)}</div>
          </div>
        </div>
      )}

      {computed && computed.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
          {computed.warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Meter Editor */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" />
              Letture Contatori — {data.period} (Tariffa: {data.config.energyCostPerKwh} ฿/kWh)
            </h3>
            <p className="text-xs text-slate-500">
              Sincronizzate in tempo reale con l&apos;App Mobile <code className="rounded bg-slate-100 px-1">/fp-accounting</code>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={readingDate}
              onChange={(e) => setReadingDate(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
            />
            <button
              id="village-save-energy-btn"
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Salva Letture
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((grp) => {
            const list = ENERGY_METERS.filter((m) => m.group === grp);
            return (
              <div key={grp} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">
                  {GROUP_LABELS[grp]}
                </h4>
                {list.map((m) => (
                  <label key={m.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      <span className="inline-block w-7 text-[10px] font-black text-slate-400">#{m.number}</span>
                      {m.label}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={meters[m.key] ?? 0}
                      onChange={(e) =>
                        setMeters({
                          ...meters,
                          [m.key]: Number(e.target.value) || 0,
                        })
                      }
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right tabular-nums font-bold"
                    />
                  </label>
                ))}
              </div>
            );
          })}
        </div>

        <label className="block text-xs space-y-1">
          <span className="font-bold text-slate-600">Note lettura</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Eventuali cambi contatore o annotazioni..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
          />
        </label>
      </section>

      {/* Season Energy Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black uppercase text-slate-700">
          Riepilogo Stagione {data.season} (delta kWh mensili)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Mese</th>
                <th className="px-3 py-2 text-right">Solare Reale</th>
                <th className="px-3 py-2 text-right">Gen</th>
                <th className="px-3 py-2 text-right">Public 1</th>
                <th className="px-3 py-2 text-right">JV Tot</th>
                <th className="px-3 py-2 text-right">Ice</th>
                <th className="px-3 py-2 text-right">Shop</th>
                <th className="px-3 py-2 text-right">Totale PON (฿)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.seasonMonths.map((m) => {
                const e = data.energyByPeriod[m.period];
                return (
                  <tr
                    key={m.period}
                    className={m.period === data.period ? "bg-teal-50 font-bold" : "hover:bg-slate-50"}
                  >
                    <td className="px-3 py-2">{m.period} ({m.abbr})</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.realSolarUnits) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.genUnits) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.public1Units) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.jvTotalUnits) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.iceUnits) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e ? fmtKwh(e.shopUnits) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-teal-800">{e ? fmtThb(e.totalCostForPon) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
