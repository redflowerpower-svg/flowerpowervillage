import { useEffect, useState } from "react";
import type { AccountingSubView } from "../AccountingDashboard";
import { ArrowLeft, Plus, Save, Search, Trash2, CheckCircle2 } from "lucide-react";
import { Dish } from "../lib/accounting/types";

export function VillageListinoView({ onNavigate }: { onNavigate: (sub: AccountingSubView) => void }) {
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("TUTTE");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    fetch("/api/acc/database")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.dishes)) setDishes(d.dishes);
      });
  }, []);

  const categories = ["TUTTE", ...Array.from(new Set(dishes.map((d) => d.category)))];

  const filtered = dishes.filter((d) => {
    const matchCat = categoryFilter === "TUTTE" || d.category === categoryFilter;
    const matchText = d.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchText;
  });

  function updateDish(id: number, patch: Partial<Dish>) {
    setDishes((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  function addDish() {
    const nextId = dishes.reduce((m, d) => Math.max(m, d.id), 0) + 1;
    setDishes((prev) => [
      { id: nextId, name: "Nuovo Piatto", price: 100, category: "PIZZA", tier: "Tutti" },
      ...prev,
    ]);
  }

  function removeDish(id: number) {
    setDishes((prev) => prev.filter((d) => d.id !== id));
  }

  async function saveAll() {
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await fetch("/api/acc/database", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishes }),
      });
      if (res.ok) {
        setSavedMsg(`Listino salvato (${dishes.length} piatti).`);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onNavigate("village")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <ArrowLeft className="h-4 w-4" />
              Torna a Contabilità
            </button>
            <h1 className="text-lg font-bold text-slate-900">Listino Piatti (DataBase)</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addDish}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              Nuovo piatto
            </button>
            <button
              type="button"
              onClick={saveAll}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? "Salvataggio..." : "Salva listino"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8 space-y-4">
        {savedMsg && (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Cerca piatto..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome Piatto</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Prezzo (฿)</th>
                <th className="px-4 py-3">Fascia</th>
                <th className="px-4 py-3 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      value={d.name}
                      onChange={(e) => updateDish(d.id, { name: e.target.value })}
                      className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      value={d.category}
                      onChange={(e) => updateDish(d.id, { category: e.target.value })}
                      className="w-40 rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      value={d.price}
                      onChange={(e) =>
                        updateDish(d.id, { price: parseInt(e.target.value, 10) || 0 })
                      }
                      className="w-24 rounded border border-slate-200 px-2 py-1 text-sm font-medium"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      value={d.tier}
                      onChange={(e) => updateDish(d.id, { tier: e.target.value })}
                      className="w-28 rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeDish(d.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
