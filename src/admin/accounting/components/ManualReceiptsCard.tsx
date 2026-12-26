import { Plus, Receipt, Trash2 } from "lucide-react";
import { ManualFixedReceipt } from "../lib/accounting/types";

interface ManualReceiptsCardProps {
  year: number;
  month: number;
  receipts: ManualFixedReceipt[];
  onChange: (next: ManualFixedReceipt[]) => void;
}

export function ManualReceiptsCard({
  year,
  month,
  receipts,
  onChange,
}: ManualReceiptsCardProps) {
  function addRow() {
    onChange([
      ...receipts,
      {
        id: `man-rcpt-${Date.now()}`,
        date: `${year}-${String(month).padStart(2, "0")}-01`,
        amount: 0,
        note: "",
      },
    ]);
  }

  function updateRow(id: string, patch: Partial<ManualFixedReceipt>) {
    onChange(receipts.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    onChange(receipts.filter((r) => r.id !== id));
  }

  const totalManual = receipts.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="h-4 w-4 text-sky-600" />
            Scontrini Manuali Fissi (Data e Importo)
          </h3>
          <p className="text-sm text-slate-600">
            Inserisci eventuali scontrini extra con data e importo esatto: verranno compilati con i piatti e posizionati cronologicamente nel punto giusto.
          </p>
        </div>

        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-sky-700 transition"
        >
          <Plus className="h-4 w-4" />
          Aggiungi scontrino manuale
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
              <th className="py-2 pr-2">Data</th>
              <th className="py-2 pr-2">Importo (฿)</th>
              <th className="py-2 pr-2">Nota (opzionale)</th>
              <th className="py-2 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {receipts.map((r) => (
              <tr key={r.id}>
                <td className="py-2 pr-2">
                  <input
                    type="date"
                    value={r.date}
                    onChange={(e) => updateRow(r.id, { date: e.target.value })}
                    className="rounded-md border border-slate-300 px-2 py-1 text-sm"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="number"
                    step="0.01"
                    value={r.amount}
                    onChange={(e) =>
                      updateRow(r.id, { amount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-32 rounded-md border border-slate-300 px-2 py-1 text-sm font-medium"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="text"
                    placeholder="Es. Tavolo riservato / Ricevuta manuale"
                    value={r.note || ""}
                    onChange={(e) => updateRow(r.id, { note: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                  />
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => removeRow(r.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Rimuovi scontrino"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
            {receipts.length === 0 && (
              <tr>
                <td colSpan={4} className="py-3 text-center text-slate-400">
                  Nessuno scontrino manuale inserito. Clicca &quot;Aggiungi scontrino manuale&quot; se vuoi fissarne qualcuno.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {receipts.length > 0 && (
        <div className="flex justify-end border-t border-slate-100 pt-2 text-sm font-semibold text-slate-800">
          Totale Scontrini Manuali:{" "}
          <span className="ml-1.5 text-sky-600">
            ฿{totalManual.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        </div>
      )}
    </div>
  );
}
