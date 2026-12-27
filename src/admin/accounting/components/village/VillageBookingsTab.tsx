import React, { useMemo, useRef, useState } from "react";
import {
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ALL_VILLAGE_ROOMS,
  BOOKING_CHANNELS,
} from "../../lib/accounting-village/constants";
import type {
  BookingChannel,
  VillageBookingRecord,
  VillageStructure,
} from "../../lib/accounting-village/types";
import type { VillageAccountingPayload } from "./types";
import { fmtThb } from "./types";

interface Props {
  data: VillageAccountingPayload;
  busy: boolean;
  onAction: (body: Record<string, unknown>, okMessage: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
}

const EMPTY_FORM: Partial<VillageBookingRecord> = {
  structure: "FP",
  roomCode: "RED",
  checkIn: "",
  checkOut: "",
  channel: "private",
  pax: 2,
  breakfastPax: 0,
  hasAc: false,
  extraBed: 0,
  octorateAmount: 0,
  bookingCode: "",
  guestName: "",
  country: "",
  notes: "",
  excludeFromWee: false,
  manualOverride: true,
};

export function VillageBookingsTab({ data, busy, onAction, onUploadFile }: Props) {
  const [structFilter, setStructFilter] = useState<"ALL" | VillageStructure>("ALL");
  const [channelFilter, setChannelFilter] = useState<"ALL" | BookingChannel>("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Partial<VillageBookingRecord> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.bookings.filter((b) => {
      if (structFilter !== "ALL" && b.structure !== structFilter) return false;
      if (channelFilter !== "ALL" && b.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        b.guestName.toLowerCase().includes(q) ||
        b.bookingCode.toLowerCase().includes(q) ||
        b.roomCode.toLowerCase().includes(q) ||
        b.notes.toLowerCase().includes(q)
      );
    });
  }, [data.bookings, structFilter, channelFilter, search]);

  const periodRoomKpis = useMemo(
    () =>
      data.roomKpis
        .filter((k) => k.period === data.period && k.roomCode !== "TOTAL")
        .sort((a, b) => a.structure.localeCompare(b.structure) || a.roomCode.localeCompare(b.roomCode)),
    [data.roomKpis, data.period]
  );

  const totals = useMemo(() => {
    return filteredBookings.reduce(
      (acc, b) => {
        acc.nights += b.nights;
        acc.gross += b.grossAmount;
        acc.net += b.netGain;
        return acc;
      },
      { nights: 0, gross: 0, net: 0 }
    );
  }, [filteredBookings]);

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.checkIn || !editing.checkOut) return;
    await onAction(
      { action: "upsert-booking", booking: editing },
      editing.id ? "Prenotazione aggiornata." : "Prenotazione aggiunta."
    );
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="village-sync-octorate-btn"
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction(
                { action: "sync-octorate" },
                `Sincronizzazione Octorate completata per ${data.season}.`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>Sincronizza Octorate Live</span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onUploadFile(f);
              e.target.value = "";
            }}
          />
          <button
            id="village-upload-octorate-btn"
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Importa Excel/CSV Octorate</span>
          </button>

          <button
            id="village-add-booking-btn"
            type="button"
            onClick={() => setEditing({ ...EMPTY_FORM, checkIn: `${data.period}-01`, checkOut: `${data.period}-02` })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nuova Prenotazione</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1 font-bold text-slate-700">
            {filteredBookings.length} prenotazioni · {totals.nights} notti
          </span>
          <span className="rounded-full bg-teal-50 border border-teal-200 px-3 py-1 font-bold text-teal-800">
            Netto: {fmtThb(totals.net)}
          </span>
        </div>
      </div>

      {/* Period Room KPI Strip (pro-rata multi-month split) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-xs font-black uppercase tracking-wide text-slate-600 mb-3">
          KPI Camere del Mese {data.period} (split multi-mese pro-rata)
        </h3>
        {periodRoomKpis.length === 0 ? (
          <p className="text-xs text-slate-400">Nessun pernottamento allocato su {data.period}.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {periodRoomKpis.map((k) => (
              <div
                key={`${k.structure}-${k.roomCode}`}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                  <span>{k.structure}</span>
                  <span>{k.days} gg</span>
                </div>
                <div className="text-xs font-black text-slate-900 truncate">{k.roomCode}</div>
                <div className="text-xs font-bold text-teal-700 tabular-nums">{fmtThb(k.netGain)}</div>
                <div className="text-[10px] text-slate-500 tabular-nums">ADR: {fmtThb(k.adr)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl border border-slate-200 bg-white p-0.5">
          {(["ALL", "FP", "GH", "JV"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStructFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                structFilter === st ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {st === "ALL" ? "Tutte" : st}
            </button>
          ))}
        </div>

        <select
          aria-label="Filtra per canale"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as "ALL" | BookingChannel)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
        >
          <option value="ALL">Tutti i canali</option>
          {Object.values(BOOKING_CHANNELS).map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.label}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca ospite, codice, camera, note..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Bookings Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-700 uppercase z-10">
              <tr>
                <th className="px-3 py-2 text-left">Str.</th>
                <th className="px-3 py-2 text-left">Camera</th>
                <th className="px-3 py-2 text-left">Check-In</th>
                <th className="px-3 py-2 text-left">Check-Out</th>
                <th className="px-3 py-2 text-right">Notti</th>
                <th className="px-3 py-2 text-left">Canale</th>
                <th className="px-3 py-2 text-left">Ospite / Codice</th>
                <th className="px-3 py-2 text-right">Lordo</th>
                <th className="px-3 py-2 text-right">Netto</th>
                <th className="px-3 py-2 text-center">Flag</th>
                <th className="px-3 py-2 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBookings.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-black text-slate-700">{b.structure}</td>
                  <td className="px-3 py-2 font-bold text-slate-900">{b.roomCode}</td>
                  <td className="px-3 py-2 tabular-nums">{b.checkIn}</td>
                  <td className="px-3 py-2 tabular-nums">{b.checkOut}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{b.nights}</td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {BOOKING_CHANNELS[b.channel]?.shortCode || b.channel}
                    </span>
                  </td>
                  <td className="px-3 py-2 max-w-[200px] truncate">
                    <span className="font-semibold text-slate-900">{b.guestName || "—"}</span>
                    {b.bookingCode && (
                      <span className="ml-1.5 text-[10px] text-slate-500">#{b.bookingCode}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{fmtThb(b.grossAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-bold text-teal-800">{fmtThb(b.netGain)}</td>
                  <td className="px-3 py-2 text-center space-x-1">
                    {b.hasAc && <span className="rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold text-sky-800">AC</span>}
                    {b.breakfastPax > 0 && <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">BF:{b.breakfastPax}</span>}
                    {b.excludeFromWee && <span className="rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-800">NoWEE</span>}
                    {b.manualOverride && <span className="rounded bg-indigo-100 px-1 py-0.5 text-[9px] font-bold text-indigo-800">MAN</span>}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => setEditing({ ...b })}
                      className="inline-flex rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
                      aria-label="Modifica prenotazione"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Eliminare la prenotazione di ${b.guestName || b.bookingCode || b.id}?`)) {
                          void onAction({ action: "delete-booking", id: b.id }, "Prenotazione eliminata.");
                        }
                      }}
                      className="inline-flex rounded p-1 text-rose-500 hover:bg-rose-100 cursor-pointer"
                      aria-label="Elimina prenotazione"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveBooking}
            className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h4 className="text-sm font-black text-slate-900">
                {editing.id ? "Modifica Prenotazione" : "Nuova Prenotazione Manuale"}
              </h4>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Struttura</span>
                <select
                  value={editing.structure || "FP"}
                  onChange={(e) => setEditing({ ...editing, structure: e.target.value as VillageStructure })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                >
                  <option value="FP">FP</option>
                  <option value="GH">GH</option>
                  <option value="JV">JV</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Camera</span>
                <select
                  value={editing.roomCode || "RED"}
                  onChange={(e) => setEditing({ ...editing, roomCode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                >
                  {ALL_VILLAGE_ROOMS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.structure} — {r.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Canale</span>
                <select
                  value={editing.channel || "private"}
                  onChange={(e) => setEditing({ ...editing, channel: e.target.value as BookingChannel })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                >
                  {Object.values(BOOKING_CHANNELS).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Check-In</span>
                <input
                  type="date"
                  required
                  value={editing.checkIn || ""}
                  onChange={(e) => setEditing({ ...editing, checkIn: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Check-Out</span>
                <input
                  type="date"
                  required
                  value={editing.checkOut || ""}
                  onChange={(e) => setEditing({ ...editing, checkOut: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Importo Octorate (฿)</span>
                <input
                  type="number"
                  step="0.01"
                  value={editing.octorateAmount ?? 0}
                  onChange={(e) => setEditing({ ...editing, octorateAmount: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Ospite</span>
                <input
                  type="text"
                  value={editing.guestName || ""}
                  onChange={(e) => setEditing({ ...editing, guestName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Codice Booking</span>
                <input
                  type="text"
                  value={editing.bookingCode || ""}
                  onChange={(e) => setEditing({ ...editing, bookingCode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">Colazioni (pax)</span>
                <input
                  type="number"
                  min="0"
                  value={editing.breakfastPax ?? 0}
                  onChange={(e) => setEditing({ ...editing, breakfastPax: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-600">Note</span>
              <input
                type="text"
                value={editing.notes || ""}
                onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
              />
            </label>

            <div className="flex flex-wrap gap-4 text-xs pt-1">
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editing.hasAc)}
                  onChange={(e) => setEditing({ ...editing, hasAc: e.target.checked })}
                />
                Aria Condizionata (AC)
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editing.excludeFromWee)}
                  onChange={(e) => setEditing({ ...editing, excludeFromWee: e.target.checked })}
                />
                Escludi da fattura WEE
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editing.manualOverride ?? true)}
                  onChange={(e) => setEditing({ ...editing, manualOverride: e.target.checked })}
                />
                Blocca sovrascrittura Sync Octorate
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                Salva Prenotazione
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
