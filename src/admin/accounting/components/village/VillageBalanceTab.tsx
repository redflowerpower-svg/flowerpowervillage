import { useMemo } from "react";
import { History, TrendingDown, TrendingUp } from "lucide-react";
import type { VillageAccountingPayload } from "./types";
import { fmtEur, fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
}

export function VillageBalanceTab({ data }: Props) {
  const { seasonBalance, history } = data;
  const { high, low, year, exchangeRateEur } = seasonBalance;

  const roomHistoryRows = useMemo(() => {
    const map = new Map<
      string,
      { season: string; fp: number; gh: number; jv: number; total: number; rows: number }
    >();
    for (const h of history) {
      if (h.dataset !== "room_monthly") continue;
      const pl = h.payload as Record<string, unknown>;
      const fp = Number(pl.fp ?? pl.FP ?? pl.fpNetGain ?? 0) || 0;
      const gh = Number(pl.gh ?? pl.GH ?? pl.ghNetGain ?? 0) || 0;
      const jv = Number(pl.jv ?? pl.JV ?? pl.jvNetGain ?? 0) || 0;
      const structure = String(pl.structure || "").toUpperCase();
      const net = Number(pl.netGain ?? pl.net_gain ?? pl.total ?? 0) || 0;

      const cur = map.get(h.season) || {
        season: h.season,
        fp: 0,
        gh: 0,
        jv: 0,
        total: 0,
        rows: 0,
      };
      if (fp || gh || jv) {
        cur.fp += fp;
        cur.gh += gh;
        cur.jv += jv;
        cur.total += fp + gh + jv * 0.5;
      } else if (structure === "FP") {
        cur.fp += net;
        cur.total += net;
      } else if (structure === "GH") {
        cur.gh += net;
        cur.total += net;
      } else if (structure === "JV") {
        cur.jv += net;
        cur.total += net * 0.5;
      }
      cur.rows += 1;
      map.set(h.season, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.season.localeCompare(a.season));
  }, [history]);

  const incomeRows: Array<{ label: string; h: number; l: number; y: number; bold?: boolean }> = [
    { label: "Alloggi FP (Bungalows & Tents)", h: high.accommodations.fp, l: low.accommodations.fp, y: year.accommodations.fp },
    { label: "Alloggi GH (Hubitat GuestHouse)", h: high.accommodations.gh, l: low.accommodations.gh, y: year.accommodations.gh },
    { label: "Alloggi JV (50% quota FP)", h: high.accommodations.jvHalf, l: low.accommodations.jvHalf, y: year.accommodations.jvHalf },
    { label: "Ristorante (Incasso lordo FP)", h: high.restaurant.incomeFp, l: low.restaurant.incomeFp, y: year.restaurant.incomeFp },
    { label: "Ristorante (Colazioni BnB incluse)", h: high.restaurant.bnbFpBaht, l: low.restaurant.bnbFpBaht, y: year.restaurant.bnbFpBaht },
    { label: "Extra AC (netto energia)", h: high.extra.acNetGain, l: low.extra.acNetGain, y: year.extra.acNetGain },
    { label: "Lavanderia", h: high.extra.laundry, l: low.extra.laundry, y: year.extra.laundry },
    { label: "Motorini", h: high.extra.motorbike, l: low.extra.motorbike, y: year.extra.motorbike },
    { label: "Biglietti / Tickets", h: high.extra.tickets, l: low.extra.tickets, y: year.extra.tickets },
    { label: "Tuk Tuk", h: high.extra.tukTuk, l: low.extra.tukTuk, y: year.extra.tukTuk },
    { label: "Ganja (margine netto)", h: high.extra.ganjaGain, l: low.extra.ganjaGain, y: year.extra.ganjaGain },
    { label: "Attività (Massage, Sauna, Yoga...)", h: high.activities.total, l: low.activities.total, y: year.activities.total },
    { label: "Market (incasso)", h: high.market.income, l: low.market.income, y: year.market.income },
    { label: "TOTALE RICAVI STAGIONE", h: high.grossIncomeAll, l: low.grossIncomeAll, y: year.grossIncomeAll, bold: true },
  ];

  const costRows: Array<{ label: string; h: number; l: number; y: number; bold?: boolean }> = [
    { label: "Ristorante (costi + esterni + help)", h: high.restaurant.costs + high.restaurant.outCosts + high.restaurant.help, l: low.restaurant.costs + low.restaurant.outCosts + low.restaurant.help, y: year.restaurant.costs + year.restaurant.outCosts + year.restaurant.help },
    { label: "Market (costi)", h: high.market.costs + high.market.outCost, l: low.market.costs + low.market.outCost, y: year.market.costs + year.market.outCost },
    { label: "Spese Ordinarie (ORDINARY)", h: high.costs.ordinary, l: low.costs.ordinary, y: year.costs.ordinary },
    { label: "Manutenzione FP (MAINT-FP)", h: high.costs.maintFp, l: low.costs.maintFp, y: year.costs.maintFp },
    { label: "Investimenti / Costruzioni FP (DEV-FP)", h: high.costs.devFp, l: low.costs.devFp, y: year.costs.devFp },
    { label: "Manutenzione GH (MAINT-GH)", h: high.costs.maintGh, l: low.costs.maintGh, y: year.costs.maintGh },
    { label: "Investimenti GH (DEV-GH)", h: high.costs.devGh, l: low.costs.devGh, y: year.costs.devGh },
    { label: "Spese JV (50% quota FP)", h: high.costs.costsJvHalf, l: low.costs.costsJvHalf, y: year.costs.costsJvHalf },
    { label: "Investimenti JV (50% quota FP)", h: high.costs.devJvHalf, l: low.costs.devJvHalf, y: year.costs.devJvHalf },
    { label: "Cibo Staff", h: high.costs.foodStaff, l: low.costs.foodStaff, y: year.costs.foodStaff },
    { label: "Diesel Generatore", h: high.costs.diesel, l: low.costs.diesel, y: year.costs.diesel },
    { label: "Energia FP + Public 2", h: high.costs.energyFp + high.costs.public2Fp, l: low.costs.energyFp + low.costs.public2Fp, y: year.costs.energyFp + year.costs.public2Fp },
    { label: "Energia JV (50% quota FP)", h: high.costs.energyJvHalf, l: low.costs.energyJvHalf, y: year.costs.energyJvHalf },
    { label: "Acqua Pubblica", h: high.costs.water, l: low.costs.water, y: year.costs.water },
    { label: "Commercialista & Tasse (ACCOUNT)", h: high.costs.accounting, l: low.costs.accounting, y: year.costs.accounting },
    { label: "Nominee FP (PON)", h: high.costs.nomineeFp, l: low.costs.nomineeFp, y: year.costs.nomineeFp },
    { label: "Stipendi FP / JV / SPA", h: high.costs.salaryTotal, l: low.costs.salaryTotal, y: year.costs.salaryTotal },
    { label: "TOTALE COSTI (con DEV)", h: high.costs.totalAllCosts, l: low.costs.totalAllCosts, y: year.costs.totalAllCosts, bold: true },
    { label: "TOTALE COSTI (senza DEV)", h: high.costs.totalNoDev, l: low.costs.totalNoDev, y: year.costs.totalNoDev },
  ];

  return (
    <div className="space-y-6">
      {/* Season Summary Table (ex 02 - FULL BALANCE) */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Bilancio Stagionale {data.season} (ex 02 - FULL BALANCE)
            </h3>
            <p className="text-xs text-slate-500">
              Cambio applicato: <strong>1 € = {exchangeRateEur.toFixed(2)} ฿</strong> · Alta Stagione (Nov–Apr) · Bassa Stagione (Mag–Ott)
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-emerald-800">
              <TrendingUp className="h-3.5 w-3.5" />
              Netto: {fmtThb(year.netGainAll)} ({fmtEur(year.netGainAllEur)})
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-3 py-1 text-sky-800">
              <TrendingDown className="h-3.5 w-3.5" />
              Senza DEV: {fmtThb(year.netGainNoDev)} ({fmtEur(year.netGainNoDevEur)})
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2.5 text-left font-bold">Voce di Bilancio</th>
                <th className="px-4 py-2.5 text-right font-bold">High (Nov–Apr)</th>
                <th className="px-4 py-2.5 text-right font-bold">Low (Mag–Ott)</th>
                <th className="px-4 py-2.5 text-right font-bold">Anno Intero (THB)</th>
                <th className="px-4 py-2.5 text-right font-bold">Anno Intero (EUR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-emerald-50/70">
                <td colSpan={5} className="px-4 py-1.5 text-[11px] font-black uppercase text-emerald-900">
                  Entrate &amp; Ricavi
                </td>
              </tr>
              {incomeRows.map((r) => (
                <tr key={r.label} className={r.bold ? "bg-emerald-50 font-black text-slate-900" : "hover:bg-slate-50"}>
                  <td className="px-4 py-2">{r.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.h)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.l)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.y)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-500">{fmtEur(r.y / exchangeRateEur)}</td>
                </tr>
              ))}

              <tr className="bg-rose-50/70">
                <td colSpan={5} className="px-4 py-1.5 text-[11px] font-black uppercase text-rose-900">
                  Costi &amp; Investimenti
                </td>
              </tr>
              {costRows.map((r) => (
                <tr key={r.label} className={r.bold ? "bg-rose-50 font-black text-slate-900" : "hover:bg-slate-50"}>
                  <td className="px-4 py-2">{r.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.h)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.l)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.y)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-500">{fmtEur(r.y / exchangeRateEur)}</td>
                </tr>
              ))}

              <tr className="bg-teal-900 text-white font-black text-xs">
                <td className="px-4 py-3">UTILE NETTO TOTALE (inclusi DEV)</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtThb(high.netGainAll)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtThb(low.netGainAll)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtThb(year.netGainAll)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtEur(year.netGainAllEur)}</td>
              </tr>
              <tr className="bg-sky-900 text-white font-bold text-xs">
                <td className="px-4 py-2.5">UTILE NETTO OPERATIVO (esclusi DEV)</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmtThb(high.netGainNoDev)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmtThb(low.netGainNoDev)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmtThb(year.netGainNoDev)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmtEur(year.netGainNoDevEur)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Historical Multi-Season Archive (2016–2026) */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <History className="h-4 w-4 text-teal-700" />
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Archivio Storico Alloggi (2016–2026)
            </h3>
            <p className="text-xs text-slate-500">
              Letto direttamente da <code className="rounded bg-slate-200 px-1">acc_village_history</code> ({history.length} record importati da Dropbox in sola lettura).
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Stagione</th>
                <th className="px-4 py-2 text-right">FP (100%)</th>
                <th className="px-4 py-2 text-right">GH (100%)</th>
                <th className="px-4 py-2 text-right">JV (100%)</th>
                <th className="px-4 py-2 text-right">Totale Quota FP (JV 50%)</th>
                <th className="px-4 py-2 text-right">Righe Archivio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roomHistoryRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    Nessun dato storico alloggi disponibile in acc_village_history.
                  </td>
                </tr>
              ) : (
                roomHistoryRows.map((r) => (
                  <tr key={r.season} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-bold text-slate-900">{r.season}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.fp)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.gh)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtThb(r.jv)}</td>
                    <td className="px-4 py-2 text-right tabular-nums font-bold text-teal-800">{fmtThb(r.total)}</td>
                    <td className="px-4 py-2 text-right text-slate-500">{r.rows}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
