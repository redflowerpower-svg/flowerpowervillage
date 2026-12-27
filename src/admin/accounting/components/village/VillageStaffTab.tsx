import { useEffect, useState } from "react";
import { Save, UserPlus, Users } from "lucide-react";
import type {
  StaffDepartment,
  VillageSalaryEntry,
  VillageStaffMember,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";
import { fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
}

export function VillageStaffTab({ data, busy, onAction }: Props) {
  const [roster, setRoster] = useState<VillageStaffMember[]>(data.staff);
  const [salaryMap, setSalaryMap] = useState<Record<string, { amount: number; loan: number; statusNote: string }>>({});
  const [newName, setNewName] = useState("");
  const [newDept, setNewDept] = useState<StaffDepartment>("FP");
  const [newRole, setNewRole] = useState("");

  useEffect(() => {
    setRoster(data.staff);
    const map: Record<string, { amount: number; loan: number; statusNote: string }> = {};
    for (const s of data.staff) {
      const existing = data.salaries.find((x) => x.period === data.period && x.staffId === s.id);
      map[s.id] = {
        amount: existing ? existing.amount : 0,
        loan: existing ? existing.loan : 0,
        statusNote: existing ? existing.statusNote : "",
      };
    }
    setSalaryMap(map);
  }, [data.staff, data.salaries, data.period]);

  const deptTotals = roster.reduce(
    (acc, s) => {
      const amt = salaryMap[s.id]?.amount || 0;
      acc[s.department] = (acc[s.department] || 0) + amt;
      acc.total += amt;
      return acc;
    },
    { FP: 0, JV: 0, SPA: 0, total: 0 }
  );

  const handleSaveSalaries = async () => {
    const entries: VillageSalaryEntry[] = roster
      .filter((s) => (salaryMap[s.id]?.amount || 0) > 0 || (salaryMap[s.id]?.loan || 0) > 0 || (salaryMap[s.id]?.statusNote || "").trim() !== "")
      .map((s) => ({
        period: data.period,
        staffId: s.id,
        season: data.season,
        staffName: s.name,
        department: s.department,
        amount: Number(salaryMap[s.id]?.amount || 0),
        loan: Number(salaryMap[s.id]?.loan || 0),
        statusNote: salaryMap[s.id]?.statusNote || "",
      }));
    await onAction({ action: "save-salaries", salaries: entries }, `Stipendi ${data.period} salvati.`);
  };

  const handleAddStaff = async () => {
    const name = newName.trim();
    if (!name) return;
    const member: VillageStaffMember = {
      id: `stf-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`,
      name,
      department: newDept,
      role: newRole.trim(),
      active: true,
      sortOrder: roster.length,
    };
    const next = [...roster, member];
    setRoster(next);
    setNewName("");
    setNewRole("");
    await onAction({ action: "save-staff", staff: next }, `Membro "${name}" aggiunto.`);
  };

  const handleToggleActive = async (id: string) => {
    const next = roster.map((s) => (s.id === id ? { ...s, active: !s.active } : s));
    setRoster(next);
    await onAction({ action: "save-staff", staff: next }, "Anagrafica staff aggiornata.");
  };

  return (
    <div className="space-y-5">
      {/* Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-[11px] font-bold uppercase text-emerald-800">Stipendi FP</div>
          <div className="mt-1 text-lg font-black text-slate-900">{fmtThb(deptTotals.FP)}</div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
          <div className="text-[11px] font-bold uppercase text-teal-800">Stipendi JV (WEE)</div>
          <div className="mt-1 text-lg font-black text-slate-900">{fmtThb(deptTotals.JV)}</div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <div className="text-[11px] font-bold uppercase text-indigo-800">Stipendi SPA</div>
          <div className="mt-1 text-lg font-black text-slate-900">{fmtThb(deptTotals.SPA)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white">
          <div className="text-[11px] font-bold uppercase text-slate-300">Totale Mese {data.period}</div>
          <div className="mt-1 text-lg font-black">{fmtThb(deptTotals.total)}</div>
        </div>
      </div>

      {/* Salaries Grid */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-teal-700" />
            Stipendi &amp; Prestiti Staff — {data.period}
          </h3>
          <button
            id="village-save-salaries-btn"
            type="button"
            disabled={busy}
            onClick={() => void handleSaveSalaries()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Salva Stipendi Mese
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700 uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Staff</th>
                <th className="px-3 py-2 text-left">Reparto</th>
                <th className="px-3 py-2 text-left">Ruolo</th>
                <th className="px-3 py-2 text-right">Stipendio (฿)</th>
                <th className="px-3 py-2 text-right">Prestito / Loan (฿)</th>
                <th className="px-3 py-2 text-left">Note</th>
                <th className="px-3 py-2 text-center">Stato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roster.map((s) => {
                const entry = salaryMap[s.id] || { amount: 0, loan: 0, statusNote: "" };
                return (
                  <tr key={s.id} className={s.active ? "hover:bg-slate-50" : "bg-slate-50/60 opacity-60"}>
                    <td className="px-3 py-2 font-bold text-slate-900">{s.name}</td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                        {s.department}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500">{s.role || "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={entry.amount}
                        onChange={(e) =>
                          setSalaryMap({
                            ...salaryMap,
                            [s.id]: { ...entry, amount: Number(e.target.value) || 0 },
                          })
                        }
                        className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right tabular-nums font-bold"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={entry.loan}
                        onChange={(e) =>
                          setSalaryMap({
                            ...salaryMap,
                            [s.id]: { ...entry, loan: Number(e.target.value) || 0 },
                          })
                        }
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={entry.statusNote}
                        onChange={(e) =>
                          setSalaryMap({
                            ...salaryMap,
                            [s.id]: { ...entry, statusNote: e.target.value },
                          })
                        }
                        className="w-full min-w-[140px] rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(s.id)}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                          s.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {s.active ? "Attivo" : "Off"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Staff Member */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm text-xs">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nome nuovo collaboratore"
          className="rounded-xl border border-slate-300 px-3 py-2 flex-1 min-w-[180px]"
        />
        <select
          value={newDept}
          onChange={(e) => setNewDept(e.target.value as StaffDepartment)}
          className="rounded-xl border border-slate-300 px-3 py-2 font-bold"
        >
          <option value="FP">FP</option>
          <option value="JV">JV</option>
          <option value="SPA">SPA</option>
        </select>
        <input
          type="text"
          value={newRole}
          onChange={(e) => setNewRole(e.target.value)}
          placeholder="Ruolo (opzionale)"
          className="rounded-xl border border-slate-300 px-3 py-2"
        />
        <button
          type="button"
          disabled={busy || !newName.trim()}
          onClick={() => void handleAddStaff()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Aggiungi Staff
        </button>
      </div>
    </div>
  );
}
