import { useState } from "react";
import {
  CheckCircle2,
  FileDown,
  FolderOpen,
  Lock,
  Plus,
  Unlock,
} from "lucide-react";
import type {
  DevInvestmentRecord,
  PartnerCode,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";
import { fmtKwh, fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  weeMode: "checkin_month" | "prorata";
  onChangeWeeMode: (mode: "checkin_month" | "prorata") => void;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
  onExportPdf: (partner: PartnerCode) => Promise<void>;
}

export function VillagePartnersTab({
  data,
  busy,
  weeMode,
  onChangeWeeMode,
  onAction,
  onExportPdf,
}: Props) {
  const [activePartner, setActivePartner] = useState<PartnerCode>("PON");
  const [newDevTitle, setNewDevTitle] = useState("");
  const [newDevCost, setNewDevCost] = useState("");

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
          onClick={() => void onExportPdf(partner)}
          className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800 cursor-pointer"
        >
          <FileDown className="h-3.5 w-3.5" />
          Esporta PDF su Drive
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

  return (
    <div className="space-y-4">
      {/* Partner Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "PON", label: "PON (ONLY PON 10%)", saved: savedPon },
            { id: "WEE", label: "WEE (Jungle Villas 50%)", saved: savedWee },
            { id: "SPA", label: "SPA (Valerio)", saved: savedSpa },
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
              <div className="flex items-center gap-2">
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
          </div>
        </section>
      )}

      {/* SPA Card */}
      {activePartner === "SPA" && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {renderPartnerHeader(
            "SPA",
            "SPA / VALERIO",
            data.spaInvoice.invoiceNumber,
            data.spaInvoice.buddhistYear,
            savedSpa
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 text-xs">
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 font-black text-slate-800">Ripartizione Spese Mensili SPA</div>
              <table className="w-full">
                <tbody className="divide-y divide-slate-100">
                  <tr><td className="px-3 py-2">Stipendi SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.salaryShare)}</td></tr>
                  <tr><td className="px-3 py-2">Acqua</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.waterCost)}</td></tr>
                  <tr><td className="px-3 py-2">Elettricità Shop</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.shopCost50)}</td></tr>
                  <tr><td className="px-3 py-2">Fridge (netto 50% Ice: -{fmtThb(data.spaInvoice.costs.iceCost50)})</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.fridgeNetCost)}</td></tr>
                  <tr><td className="px-3 py-2">Spese Ordinarie SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.ordinaryShare)}</td></tr>
                  <tr><td className="px-3 py-2">Food Shop</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.foodShare)}</td></tr>
                  <tr className="bg-rose-50 font-black"><td className="px-3 py-2">TOTALE COSTI SPA</td><td className="px-3 py-2 text-right tabular-nums">{fmtThb(data.spaInvoice.costs.total)}</td></tr>
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border-2 border-indigo-700 bg-indigo-50 p-4 space-y-2">
              <div className="font-black text-indigo-900 uppercase">Conto Cassa Perpetuo SPA</div>
              <div className="flex justify-between"><span>Saldo Apertura</span><strong className="tabular-nums">{fmtThb(data.spaInvoice.openingCashBalance)}</strong></div>
              <div className="flex justify-between"><span>Netto Mese</span><strong className="tabular-nums">{fmtThb(data.spaInvoice.totalNetGain)}</strong></div>
              <div className="flex justify-between text-emerald-700"><span>Bonifici IN (da Valerio)</span><strong className="tabular-nums">+ {fmtThb(data.spaInvoice.transfersIn)}</strong></div>
              <div className="flex justify-between text-rose-700"><span>Bonifici OUT (verso Valerio)</span><strong className="tabular-nums">- {fmtThb(data.spaInvoice.transfersOut)}</strong></div>
              <div className="flex justify-between border-t-2 border-indigo-700 pt-2 text-base font-black text-slate-900">
                <span>SALDO CHIUSURA</span>
                <span className="tabular-nums">{fmtThb(data.spaInvoice.closingCashBalance)}</span>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
