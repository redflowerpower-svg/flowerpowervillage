import { useEffect, useState } from "react";
import { Save, Settings } from "lucide-react";
import { BOOKING_CHANNELS } from "../../lib/accounting-village/constants";
import type {
  BookingChannel,
  VillageEnabledModules,
  VillageSeasonConfig,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
}

export function VillageSettingsTab({ data, busy, onAction }: Props) {
  const [cfg, setCfg] = useState<VillageSeasonConfig>(data.config);

  useEffect(() => {
    setCfg(data.config);
  }, [data.config]);

  const handleSave = async () => {
    await onAction(
      { action: "save-config", config: cfg },
      `Parametri stagione ${data.season} salvati (attivi subito anche su /fp-accounting).`
    );
  };

  const numField = (label: string, key: keyof VillageSeasonConfig) => (
    <label key={key} className="space-y-1 text-xs">
      <span className="font-bold text-slate-600">{label}</span>
      <input
        type="number"
        step="0.01"
        value={Number(cfg[key] ?? 0)}
        onChange={(e) => setCfg({ ...cfg, [key]: Number(e.target.value) || 0 })}
        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
      />
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <div>
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <Settings className="h-4 w-4 text-teal-700" />
            Parametri Stagione {data.season} (ex foglio REGOLE)
          </h3>
          <p className="text-xs text-slate-500">
            Condivisi live con l&apos;App Mobile <code className="rounded bg-slate-100 px-1">/fp-accounting</code>.
          </p>
        </div>
        <button
          id="village-save-config-btn"
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          Salva Parametri
        </button>
      </div>

      {/* Core Rates */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <h4 className="text-xs font-black uppercase text-slate-700">Parametri Generali</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {numField("Cambio EUR → THB", "exchangeRateEur")}
          {numField("Costo Energia (฿/kWh)", "energyCostPerKwh")}
          {numField("Costo Acqua (฿/unità)", "waterCostPerUnit")}
          {numField("Colazione Booking (฿)", "breakfastCost")}
          {numField("Ristorante BnB (฿)", "restaurantBnbRate")}
          {numField("Cibo Staff (฿/pasto)", "foodStaffRate")}
          {numField("AC Booking (฿/notte)", "acBookingCost")}
          {numField("Divisore Extra AC", "acExtraPriceDivisor")}
          {numField("Taniche Diesel default", "dieselTanicheDefault")}
        </div>
      </section>

      {/* OTA Commissions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <h4 className="text-xs font-black uppercase text-slate-700">Commissioni OTA (%)</h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {(Object.keys(BOOKING_CHANNELS) as BookingChannel[]).map((ch) => (
            <label key={ch} className="space-y-1 text-xs">
              <span className="font-bold text-slate-600">{BOOKING_CHANNELS[ch].shortCode} — {ch}</span>
              <input
                type="number"
                step="0.1"
                value={cfg.otaCommissions[ch] ?? 0}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    otaCommissions: {
                      ...cfg.otaCommissions,
                      [ch]: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Partner Rules & Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <h4 className="font-black uppercase text-slate-700">Regole Partner (PON / WEE / SPA)</h4>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-bold text-slate-600">PON Commissione (%)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.partnerRules.ponCommissionPct}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    partnerRules: { ...cfg.partnerRules, ponCommissionPct: Number(e.target.value) || 0 },
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600">PON Moltiplicatore Stipendi</span>
              <input
                type="number"
                step="0.01"
                value={cfg.partnerRules.ponSalaryMultiplier}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    partnerRules: { ...cfg.partnerRules, ponSalaryMultiplier: Number(e.target.value) || 0 },
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600">WEE Quota Camere (%)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.partnerRules.weeRoomSharePct}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    partnerRules: { ...cfg.partnerRules, weeRoomSharePct: Number(e.target.value) || 0 },
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600">SPA Quota Stipendi (%)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.partnerRules.spaSalarySharePct}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    partnerRules: { ...cfg.partnerRules, spaSalarySharePct: Number(e.target.value) || 0 },
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums font-bold"
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 pt-1 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={cfg.partnerRules.ponExemptDevInvestments}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  partnerRules: { ...cfg.partnerRules, ponExemptDevInvestments: e.target.checked },
                })
              }
            />
            Esenta investimenti DEV attivi dalla commissione PON
          </label>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <h4 className="font-black uppercase text-slate-700">Moduli Attivi App Mobile (/fp-accounting)</h4>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                ["market", "Market"],
                ["diesel", "Diesel Generatore"],
                ["ganja", "Ganja"],
                ["tukTuk", "Tuk Tuk"],
                ["activitiesExtras", "Extra X1–X3"],
                ["spaLegacy", "Voci SPA Legacy"],
              ] as Array<[keyof VillageEnabledModules, string]>
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.enabledModules[k])}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      enabledModules: { ...cfg.enabledModules, [k]: e.target.checked },
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* PDF Payment Footers (stored safely in Supabase, never hardcoded in Git) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
        <div>
          <h4 className="font-black uppercase text-slate-700">Footer Pagamento Fatture PDF (EN / TH)</h4>
          <p className="text-[11px] text-slate-500">
            Righe bancarie stampate in calce ai PDF <code className="rounded bg-slate-100 px-1">InvoicePon</code>,{" "}
            <code className="rounded bg-slate-100 px-1">InvoiceWee a</code> e{" "}
            <code className="rounded bg-slate-100 px-1">InvoiceSpa a</code>. Salvate solo su Supabase.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              ["PON", "ponPaymentFooterEn", "ponPaymentFooterTh"],
              ["WEE", "weePaymentFooterEn", "weePaymentFooterTh"],
              ["SPA", "spaPaymentFooterEn", "spaPaymentFooterTh"],
            ] as const
          ).map(([label, enKey, thKey]) => (
            <div key={label} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="font-black text-slate-800">{label}</div>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Riga Inglese</span>
                <input
                  type="text"
                  placeholder="Payed to ... by ... Account n° ..."
                  value={cfg.partnerRules[enKey] || ""}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      partnerRules: { ...cfg.partnerRules, [enKey]: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Riga Thai</span>
                <input
                  type="text"
                  placeholder="ชำระเงินให้..."
                  value={cfg.partnerRules[thKey] || ""}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      partnerRules: { ...cfg.partnerRules, [thKey]: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]"
                />
              </label>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
