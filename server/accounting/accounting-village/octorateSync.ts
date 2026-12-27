import * as XLSX from "xlsx";
import {
  getSeasonForDate,
  parseSeasonStartYear,
} from "../../../src/admin/accounting/lib/accounting-village/constants";
import {
  computeBookingFinancials,
  daysBetween,
  normalizeOctorateChannel,
  parseOctorateRoomInfo,
  round2,
} from "../../../src/admin/accounting/lib/accounting-village/engine";
import type {
  VillageBookingRecord,
  VillageSeasonConfig,
  VillageStructure,
} from "../../../src/admin/accounting/lib/accounting-village/types";
import { getSupabaseAdmin } from "../supabaseAdmin";
import {
  getOrCreateSeasonConfig,
  listBookings,
  upsertBookings,
} from "./supabaseStore";

const OCTORATE_STRUCTURE_IDS = ["366879", "619403", "807324"] as const;

const STRUCTURE_FALLBACK_MAP: Record<string, VillageStructure> = {
  "366879": "FP",
  "619403": "GH",
  "807324": "JV",
};

export interface OctorateSyncResult {
  season: string;
  totalFetched: number;
  syncedCount: number;
  skippedManual: number;
  skippedMirrors: number;
  skippedInvalid: number;
  warnings: string[];
}

function toIsoDate(raw: unknown): string {
  if (!raw) return "";
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, "0");
    const d = String(raw.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === "number" && raw > 20000 && raw < 80000) {
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    return toIsoDate(new Date(ms));
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return "";
}

function isMirrorReservation(parts: Array<unknown>): boolean {
  return parts.some((p) => String(p || "").toUpperCase().includes("MIRROR-"));
}

function buildBookingId(sourcePrefix: string, rawId: string, bookingCode: string, checkIn: string, roomCode: string): string {
  const cleanId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (cleanId) return `${sourcePrefix}-${cleanId}`;
  const cleanCode = bookingCode.replace(/[^a-zA-Z0-9_-]/g, "");
  if (cleanCode) return `${sourcePrefix}-${cleanCode}`;
  return `${sourcePrefix}-${checkIn}-${roomCode.replace(/\s+/g, "")}`;
}

export async function syncOctorateBookingsForSeason(season: string): Promise<OctorateSyncResult> {
  const sb = getSupabaseAdmin();
  const { data: tokenRow, error: tokenErr } = await sb
    .from("octorate_tokens")
    .select("access_token")
    .eq("id", "singleton")
    .maybeSingle();

  if (tokenErr || !tokenRow?.access_token) {
    throw new Error(
      "Token Octorate non disponibile su Supabase. Apri prima la sezione Prenotazioni dell'Admin per rinnovarlo, oppure carica il file Excel/CSV Octorate."
    );
  }

  const accessToken = String(tokenRow.access_token).trim();
  const startYear = parseSeasonStartYear(season);
  const startDate = `${startYear}-11-01`;
  const endDate = `${startYear + 1}-10-31`;

  const config = await getOrCreateSeasonConfig(season);
  const existing = await listBookings(season);
  const manualIds = new Set(existing.filter((b) => b.manualOverride).map((b) => b.id));
  const manualCodes = new Set(
    existing
      .filter((b) => b.manualOverride && b.bookingCode.trim() !== "")
      .map((b) => b.bookingCode.trim().toLowerCase())
  );

  const warnings: string[] = [];
  const rawById = new Map<string, { item: Record<string, unknown>; structId: string }>();
  const pageSize = 100;
  const maxPages = 10;

  for (const structId of OCTORATE_STRUCTURE_IDS) {
    let page = 0;
    let hasMore = true;
    while (hasMore && page < maxPages) {
      const url = `https://api.octorate.com/connect/rest/v1/reservation/${structId}?type=STAY&status=CONFIRMED&startDate=${startDate}&endDate=${endDate}&size=${pageSize}&page=${page}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            `Token Octorate scaduto o non autorizzato (HTTP ${res.status}). Apri prima il reparto Booking Admin per rinnovare il token oppure usa l'import Excel/CSV.`
          );
        }
        warnings.push(`Struttura ${structId} pagina ${page}: HTTP ${res.status}`);
        break;
      }
      const json = (await res.json()) as Record<string, unknown> | unknown[];
      const items = Array.isArray(json)
        ? json
        : Array.isArray((json as Record<string, unknown>).data)
        ? ((json as Record<string, unknown>).data as unknown[])
        : [];
      for (const raw of items) {
        const item = (raw || {}) as Record<string, unknown>;
        const idStr = String(item.id || item.reservationId || "").trim();
        if (!idStr) continue;
        const inferred = (item.accommodation as Record<string, unknown> | undefined)?.id
          ? String((item.accommodation as Record<string, unknown>).id)
          : structId;
        if (!rawById.has(idStr) || structId === inferred) {
          rawById.set(idStr, { item, structId: inferred || structId });
        }
      }
      if (items.length < pageSize) hasMore = false;
      else page += 1;
    }
  }

  let skippedMirrors = 0;
  let skippedManual = 0;
  let skippedInvalid = 0;
  const seenCodes = new Set<string>();
  const toUpsert: VillageBookingRecord[] = [];

  for (const [idStr, { item, structId }] of rawById.entries()) {
    const refer = String(item.refer || "");
    const channelRefer = String(item.channelRefer || "");
    const extRef = String(item.externalMappingReference || "");
    const notes = String(item.privateNotes || item.notes || item.guestNotes || "").trim();

    if (isMirrorReservation([refer, channelRefer, extRef, notes])) {
      skippedMirrors += 1;
      continue;
    }

    const bookingCode = (channelRefer || refer || idStr).trim();
    const codeKey = bookingCode.toLowerCase();
    if (bookingCode && seenCodes.has(codeKey)) {
      continue;
    }

    const checkIn = toIsoDate(item.checkin || item.check_in || item.checkIn || item.startDate);
    const checkOut = toIsoDate(item.checkout || item.check_out || item.checkOut || item.endDate);
    if (!checkIn || !checkOut) {
      skippedInvalid += 1;
      continue;
    }

    // Only keep stays whose check-in belongs to the target season
    if (getSeasonForDate(checkIn) !== season) {
      continue;
    }

    const recId = buildBookingId("oct", idStr, bookingCode, checkIn, structId);
    if (manualIds.has(recId) || (codeKey && manualCodes.has(codeKey))) {
      skippedManual += 1;
      continue;
    }

    const roomName = String(
      item.productName ||
        item.roomName ||
        (item.room as Record<string, unknown> | undefined)?.name ||
        item.ratePlanName ||
        ""
    ).trim();
    const pax = Number(item.adults || item.pax || item.totalGuests || 2) || 2;
    const extraBed = Number(item.extraBed || item.children || 0) || 0;
    const parsedRoom = parseOctorateRoomInfo(roomName, pax);
    const structure: VillageStructure = parsedRoom.recognized
      ? parsedRoom.structure
      : STRUCTURE_FALLBACK_MAP[structId] || "FP";

    const rawPortal = String(
      item.portal ||
        item.channel ||
        item.source ||
        (item.channelInfo as Record<string, unknown> | undefined)?.name ||
        ""
    );
    const channel = normalizeOctorateChannel(rawPortal);
    const amountRaw =
      item.totalGross ??
      item.totalPrice ??
      item.total ??
      item.amount ??
      item.price ??
      0;
    const octorateAmount = round2(Number(amountRaw) || 0);

    const financials = computeBookingFinancials(
      {
        structure,
        channel,
        checkIn,
        checkOut,
        octorateAmount,
        breakfastPax: parsedRoom.breakfastPax,
        hasAc: parsedRoom.hasAc,
        notes,
      },
      config
    );

    const first = String(item.firstName || item.first_name || "").trim();
    const last = String(item.lastName || item.last_name || "").trim();
    const guestName = String(item.guestName || item.guest_name || `${first} ${last}`.trim()).trim();
    const country = String(item.country || item.guestCountry || "").trim();

    if (codeKey) seenCodes.add(codeKey);

    toUpsert.push({
      id: recId,
      season,
      structure,
      roomCode: parsedRoom.roomCode || roomName.toUpperCase().slice(0, 10) || "ROOM",
      checkIn,
      checkOut,
      nights: financials.nights,
      channel,
      ratePlan: parsedRoom.ratePlan,
      breakfastPax: parsedRoom.breakfastPax,
      hasAc: parsedRoom.hasAc,
      extraBed,
      pax,
      octorateAmount,
      grossAmount: financials.grossAmount,
      netGain: financials.netGain,
      commissionPct: financials.commissionPct,
      bookingCode,
      guestName,
      country,
      notes,
      excludeFromWee: financials.excludeFromWee,
      source: "octorate_api",
      manualOverride: false,
    });
  }

  const syncedCount = await upsertBookings(toUpsert);
  return {
    season,
    totalFetched: rawById.size,
    syncedCount,
    skippedManual,
    skippedMirrors,
    skippedInvalid,
    warnings,
  };
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const c of candidates) {
    const exact = keys.find((k) => k.trim().toLowerCase() === c.toLowerCase());
    if (exact && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim() !== "") {
      return row[exact];
    }
  }
  for (const c of candidates) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(c.toLowerCase()));
    if (partial && row[partial] !== undefined && row[partial] !== null && String(row[partial]).trim() !== "") {
      return row[partial];
    }
  }
  return "";
}

export async function parseAndImportOctorateBuffer(
  buffer: Buffer,
  fileName: string,
  season: string,
  config: VillageSeasonConfig
): Promise<OctorateSyncResult> {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error(`Il file ${fileName} non contiene alcun foglio valido.`);
  }
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
    defval: "",
  });

  const existing = await listBookings(season);
  const manualIds = new Set(existing.filter((b) => b.manualOverride).map((b) => b.id));
  const manualCodes = new Set(
    existing
      .filter((b) => b.manualOverride && b.bookingCode.trim() !== "")
      .map((b) => b.bookingCode.trim().toLowerCase())
  );

  let skippedMirrors = 0;
  let skippedManual = 0;
  let skippedInvalid = 0;
  const warnings: string[] = [];
  const toUpsert: VillageBookingRecord[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const checkIn = toIsoDate(pickField(row, ["check-in", "checkin", "arrival", "data arrivo", "dal"]));
    const checkOut = toIsoDate(pickField(row, ["check-out", "checkout", "departure", "data partenza", "al"]));
    if (!checkIn || !checkOut) {
      skippedInvalid += 1;
      continue;
    }

    const rowSeason = getSeasonForDate(checkIn);
    if (rowSeason !== season) {
      continue;
    }

    const status = String(pickField(row, ["status", "stato"])).toUpperCase();
    if (status.includes("CANCEL")) {
      continue;
    }

    const refer = String(pickField(row, ["refer", "channel refer", "code", "codice", "id"])).trim();
    const notes = String(pickField(row, ["notes", "note", "private notes", "comment"])).trim();
    if (isMirrorReservation([refer, notes])) {
      skippedMirrors += 1;
      continue;
    }

    const roomRaw = String(pickField(row, ["room", "camera", "product", "unit", "alloggio", "accommodation"])).trim();
    const portalRaw = String(pickField(row, ["portal", "channel", "canale", "source", "portale"])).trim();
    const pax = Number(pickField(row, ["pax", "adults", "adulti", "guests", "ospiti"])) || 2;
    const extraBed = Number(pickField(row, ["extra bed", "children", "bambini"])) || 0;
    const amountStr = String(pickField(row, ["total", "price", "amount", "totale", "importo", "gross", "net"]))
      .replace(/,/g, "")
      .replace(/[^\d.-]/g, "");
    const octorateAmount = round2(Number(amountStr) || 0);
    const guestName = String(pickField(row, ["guest", "ospite", "name", "nome", "customer"])).trim();
    const country = String(pickField(row, ["country", "nazione", "paese"])).trim();

    const parsedRoom = parseOctorateRoomInfo(roomRaw, pax);
    const channel = normalizeOctorateChannel(portalRaw);
    const recId = buildBookingId("xls", refer, refer, checkIn, parsedRoom.roomCode || `r${idx}`);
    const codeKey = refer.toLowerCase();

    if (seenKeys.has(recId) || (codeKey && seenKeys.has(codeKey))) {
      continue;
    }
    if (manualIds.has(recId) || (codeKey && manualCodes.has(codeKey))) {
      skippedManual += 1;
      continue;
    }

    if (!parsedRoom.recognized && roomRaw) {
      warnings.push(`Camera non riconosciuta automaticamente: "${roomRaw}" (assegnata a ${parsedRoom.roomCode})`);
    }

    const financials = computeBookingFinancials(
      {
        structure: parsedRoom.structure,
        channel,
        checkIn,
        checkOut,
        octorateAmount,
        breakfastPax: parsedRoom.breakfastPax,
        hasAc: parsedRoom.hasAc,
        notes,
      },
      config
    );

    seenKeys.add(recId);
    if (codeKey) seenKeys.add(codeKey);

    toUpsert.push({
      id: recId,
      season,
      structure: parsedRoom.structure,
      roomCode: parsedRoom.roomCode || "ROOM",
      checkIn,
      checkOut,
      nights: daysBetween(checkIn, checkOut),
      channel,
      ratePlan: parsedRoom.ratePlan,
      breakfastPax: parsedRoom.breakfastPax,
      hasAc: parsedRoom.hasAc,
      extraBed,
      pax,
      octorateAmount,
      grossAmount: financials.grossAmount,
      netGain: financials.netGain,
      commissionPct: financials.commissionPct,
      bookingCode: refer,
      guestName,
      country,
      notes,
      excludeFromWee: financials.excludeFromWee,
      source: `upload:${fileName}`,
      manualOverride: false,
    });
  }

  const syncedCount = await upsertBookings(toUpsert);
  return {
    season,
    totalFetched: rows.length,
    syncedCount,
    skippedManual,
    skippedMirrors,
    skippedInvalid,
    warnings: warnings.slice(0, 12),
  };
}
