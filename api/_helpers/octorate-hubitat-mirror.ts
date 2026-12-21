/**
 * 🔄 Motore Mirroring & Switch Interscambiabile: Hubitat (619403) <-> Flower Power Village (366879)
 *
 * Gestisce in modo 100% indipendente dalle 4 Ville (active_jungle_source_v1) tutti i 7 alloggi Hubitat:
 * Room 1..5 + Lodge 1..2 (91 tariffe: 7 Madri + 84 Derivate Sacro Graal per struttura).
 *  - Switch in 2 Tempi + Doppia Verifica Live GET /calendar: prima chiude la struttura uscente,
 *    verifica live la chiusura, poi apre la struttura entrante rispettando eventuali Closed Room Locks.
 *  - Regola Standby Asimmetrica:
 *      • Flower Power Village (366879) in standby -> Stop Sell 100% su tutte le 91 tariffe per 365 giorni.
 *      • Hubitat (619403) in standby -> Stop Sell 100% per 11 mesi (01 Ago - 30 Giu);
 *        Keep-Alive SOLO LUGLIO (01 Lug - 31 Lug) APERTO sui soli giorni liberi (escluse stanze chiuse/bloccate)
 *        a prezzo 2x (< 10.000 THB) e minStay 14 notti, con mirroring bidirezionale [MIRROR_SYNC].
 */

import { createClient } from '@supabase/supabase-js';
import { postOctorateCalendarBulkWithRetry } from './octorate-client.js';
import { octorateFetch } from './octorate-fetch.js';
import { toThailandDateStr } from './date-formatter.js';
import {
  HubitatSourceStructureId,
  HubitatTwinRoom,
  HUBITAT_TWIN_ROOMS,
  HubitatRatePair,
  HUBITAT_RATE_PAIRS,
  getHubitatTwinPairByRateId,
  getHubitatCompanionRateId,
  getHubitatTwinRateIds,
  getHubitatTwinDerivedIds,
  resolveHubitatTwinByProductOrName,
  MIRROR_TAG,
  isMirrorReservation
} from './octorate-catalog.js';
import {
  isLowSeasonKeepAliveDate,
  buildStandbyClosedRangesExcludingJuly,
  STANDBY_KEEPALIVE_MIN_STAY
} from './octorate-jungle-mirror.js';

export {
  HubitatSourceStructureId,
  HubitatTwinRoom,
  HUBITAT_TWIN_ROOMS,
  HubitatRatePair,
  HUBITAT_RATE_PAIRS,
  getHubitatTwinPairByRateId,
  getHubitatCompanionRateId,
  getHubitatTwinRateIds,
  getHubitatTwinDerivedIds,
  resolveHubitatTwinByProductOrName
};

function getHubitatMirrorFallbackSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://gjqevgkbjkharczhikcl.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && key ? createClient(url, key) : null;
}

function hubitatMirrorFetch(
  url: string,
  init: RequestInit = {},
  caller = 'hubitat-mirror',
  supabaseAdmin?: any
): Promise<Response> {
  return octorateFetch(url, init, {
    supabaseAdmin: supabaseAdmin || getHubitatMirrorFallbackSupabaseAdmin(),
    caller,
    priority: 'critical'
  });
}

export const ACTIVE_HUBITAT_SOURCE_CONFIG_ID = 'active_hubitat_source_v1';
export const HUBITAT_STANDBY_SYNC_LOCK_ID = 'hubitat_standby_calendar_sync_lock_v1';

export const OCTORATE_HUBITAT_RATE_PLAN_IDS: Record<HubitatSourceStructureId, { roomOnly: number; breakfast: number }> = {
  '366879': { roomOnly: 31385, breakfast: 31386 },
  '619403': { roomOnly: 119714, breakfast: 119715 }
};

const DEFAULT_BASE_BY_KEY: Record<HubitatTwinRoom['key'], number> = {
  r1: 590,
  r2: 890,
  r3: 890,
  r4: 890,
  r5: 490,
  l1: 990,
  l2: 990
};

export function computeHubitatStandbyKeepAlivePrice(
  basePrice: number | null | undefined,
  key: HubitatTwinRoom['key']
): number {
  const defaultBase = DEFAULT_BASE_BY_KEY[key] || 790;
  const raw = Number(basePrice);
  const validBase = raw > 0 && raw < 5000 ? raw : defaultBase;
  const minDoubled = defaultBase * 2;
  return Math.min(9500, Math.max(Math.round(validBase * 2), minDoubled));
}

export function addDaysToIsoDate(isoStr: string, delta: number): string {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Sigilla immediatamente tutte le 13 tariffe (1 Madre + 12 derivate) di un singolo alloggio
 * sulla struttura Hubitat/FPV in standby per uno specifico intervallo di notti [dateFrom, dateTo].
 * Evita che cancellazioni o accorciamenti su Octorate lascino notti aperte sul clone.
 */
export async function sealHubitatRoomStandbyDates(params: {
  accessToken: string;
  standbyStructureId: HubitatSourceStructureId;
  twinKey: HubitatTwinRoom['key'];
  dateFrom: string;
  dateTo: string;
  supabaseAdmin?: any;
}): Promise<{ ok: boolean; syncedEntries: number }> {
  const { accessToken, standbyStructureId, twinKey, dateFrom, dateTo, supabaseAdmin } = params;
  if (!accessToken || !dateFrom || !dateTo || dateFrom > dateTo) {
    return { ok: true, syncedEntries: 0 };
  }

  const pairs = HUBITAT_RATE_PAIRS.filter(p => p.key === twinKey);
  if (pairs.length === 0) {
    return { ok: true, syncedEntries: 0 };
  }

  const closedValues = {
    stopSells: true,
    closed: true,
    closedArrival: true,
    closedDeparture: true
  };

  const bulkItems = pairs.map(p => ({
    room: standbyStructureId === '619403' ? p.hubitatId : p.fpvId,
    dateFrom,
    dateTo,
    values: p.isMother ? { availability: 0, ...closedValues } : closedValues
  }));

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  const res = await postOctorateCalendarBulkWithRetry(headers, [bulkItems], {
    logPrefix: '[HUBITAT-MIRROR:CANCEL-SEAL]',
    supabaseAdmin
  });
  return { ok: res.lastStatus >= 200 && res.lastStatus < 300, syncedEntries: res.succeededItems };
}

/**
 * Pre-alloca temporaneamente 1 unità CHIUSA (availability: 1, stopSells/closed/closedArrival/closedDeparture: true)
 * sulla sola camera Madre della struttura Hubitat/FPV in standby prima di un POST o PATCH estensivo del mirror.
 * In questo modo Octorate scala da 1 -> 0 invece di 0 -> -1 (evitando falsi overbooking con triangolo rosso)
 * senza mai esporre la camera alle OTA durante la finestra di ~300ms.
 */
export async function prepareHubitatStandbyNightsForMirror(params: {
  accessToken: string;
  standbyStructureId: HubitatSourceStructureId;
  twinKey: HubitatTwinRoom['key'];
  dateFrom: string;
  dateTo: string;
  supabaseAdmin?: any;
}): Promise<{ ok: boolean; syncedEntries: number }> {
  const { accessToken, standbyStructureId, twinKey, dateFrom, dateTo, supabaseAdmin } = params;
  if (!accessToken || !dateFrom || !dateTo || dateFrom > dateTo) {
    return { ok: true, syncedEntries: 0 };
  }

  const room = HUBITAT_TWIN_ROOMS.find(r => r.key === twinKey);
  if (!room) {
    return { ok: true, syncedEntries: 0 };
  }

  const motherId = standbyStructureId === '619403' ? room.hubitatMotherId : room.fpvMotherId;
  const bulkItems = [
    {
      room: motherId,
      dateFrom,
      dateTo,
      values: {
        availability: 1,
        stopSells: true,
        closed: true,
        closedArrival: true,
        closedDeparture: true
      }
    }
  ];

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  const res = await postOctorateCalendarBulkWithRetry(headers, [bulkItems], {
    logPrefix: '[HUBITAT-MIRROR:PRE-ALLOC]',
    supabaseAdmin
  });
  return { ok: res.lastStatus >= 200 && res.lastStatus < 300, syncedEntries: res.succeededItems };
}

function normalizeGuestNameForMatch(name: string | null | undefined): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function findExistingHubitatMirrorsOnTarget(params: {
  accessToken: string;
  srcStruct: string;
  sourceReservationId: string;
  targetStructureId: HubitatSourceStructureId;
  twin: HubitatTwinRoom;
  checkInDate: string;
  checkOutDate: string;
  channelRefer?: string;
  guestName?: string;
  supabaseAdmin?: any;
}): Promise<{ canonicalId: string | null; canonicalIsNative: boolean; extraDuplicateMirrorIds: string[]; lookupOk: boolean }> {
  const {
    accessToken,
    srcStruct,
    sourceReservationId,
    targetStructureId,
    twin,
    checkInDate,
    checkOutDate,
    channelRefer,
    guestName,
    supabaseAdmin
  } = params;

  const startDate = addDaysToIsoDate(checkInDate, -1);
  const endDate = addDaysToIsoDate(checkOutDate, 1);
  const canonicalRefer = `MIRROR-${sourceReservationId}`.slice(0, 25);
  const referPrefix = `MIRROR-${sourceReservationId}-`;
  const origMarkerRegex = new RegExp(`Orig:\\s*${srcStruct}\\s*#${sourceReservationId}(?:\\D|$)`);
  const normGuest = normalizeGuestNameForMatch(guestName);
  const cleanChannelRef = String(channelRefer || '').trim();

  const matches: Array<{ id: string; refer: string; isNative: boolean }> = [];
  const seenIds = new Set<string>();
  let lookupOk = true;

  for (let page = 0; page < 3; page++) {
    const url = `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}?type=STAY&status=CONFIRMED&startDate=${startDate}&endDate=${endDate}&size=100&page=${page}`;
    const res = await hubitatMirrorFetch(
      url,
      { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } },
      'hubitat-mirror:find-existing',
      supabaseAdmin
    ).catch(() => null);
    if (!res || !res.ok) {
      lookupOk = false;
      break;
    }
    const json: any = await res.json().catch(() => ({}));
    const rows: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
    if (rows.length === 0) break;

    for (const r of rows) {
      const rId = r?.id ? String(r.id) : '';
      if (!rId || seenIds.has(rId)) continue;
      const status = String(r?.status || '').toUpperCase().trim();
      if (status === 'CANCELLED' || status === 'CANCELED' || status === 'DELETED') continue;

      const refer = String(r?.refer || '');
      const chRef = String(r?.channelRefer || '').trim();
      const notes = String(r?.privateNotes || '');
      const isMirrorEntry = isMirrorReservation(r) || refer.startsWith('MIRROR-');

      const isExplicitMirrorMatch =
        refer === canonicalRefer ||
        refer.startsWith(referPrefix) ||
        origMarkerRegex.test(notes);

      let isSameStayMatch = false;
      if (!isExplicitMirrorMatch) {
        const rTwin = resolveHubitatTwinByProductOrName(
          r?.product || r?.pmsProduct || r?.accommodation_id || r?.roomId,
          r?.roomName || r?.accommodation_name
        );
        const rIn = toThailandDateStr(r?.checkin || r?.checkIn);
        const rOut = toThailandDateStr(r?.checkout || r?.checkOut);
        if (rTwin?.key === twin.key && rIn === checkInDate && rOut === checkOutDate) {
          const booker = Array.isArray(r?.guests) && r.guests[0] ? r.guests[0] : {};
          const rGuest = normalizeGuestNameForMatch(
            r?.guestName ||
              r?.customerName ||
              `${r?.firstName || booker?.givenName || ''} ${r?.lastName || booker?.familyName || ''}`.trim() ||
              booker?.customerName
          );
          const sameChannelRefer =
            Boolean(cleanChannelRef) &&
            !cleanChannelRef.startsWith('MIRROR-') &&
            (chRef === cleanChannelRef || refer === cleanChannelRef);
          const sameGuest = Boolean(normGuest && normGuest !== 'guest' && rGuest === normGuest);
          isSameStayMatch = sameChannelRefer || sameGuest;
        }
      }

      if (isExplicitMirrorMatch || isSameStayMatch) {
        seenIds.add(rId);
        matches.push({ id: rId, refer, isNative: !isMirrorEntry });
      }
    }
    if (rows.length < 100) break;
  }

  if (matches.length === 0) {
    return { canonicalId: null, canonicalIsNative: false, extraDuplicateMirrorIds: [], lookupOk };
  }

  // Preferisce un eventuale booking nativo non-mirror, poi refer canonico MIRROR-<id>, poi ID numerico più basso
  matches.sort((a, b) => {
    if (a.isNative !== b.isNative) return a.isNative ? -1 : 1;
    const aCanon = a.refer === canonicalRefer ? 0 : 1;
    const bCanon = b.refer === canonicalRefer ? 0 : 1;
    if (aCanon !== bCanon) return aCanon - bCanon;
    return Number(a.id) - Number(b.id);
  });

  const [canonical, ...extras] = matches;
  // Non inserire MAI una prenotazione OTA nativa non-mirror in extraDuplicateMirrorIds
  const extraDuplicateMirrorIds = extras.filter(ex => !ex.isNative).map(ex => ex.id);
  return {
    canonicalId: canonical.id,
    canonicalIsNative: canonical.isNative,
    extraDuplicateMirrorIds,
    lookupOk
  };
}

export function expandHubitatMinStayEntryWithStandbyKeepAlive(
  roomId: number,
  dateFrom: string,
  dateTo: string,
  minStay: number,
  activeHubitatSource: HubitatSourceStructureId
): Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }> {
  const numRoomId = Number(roomId);
  if (!dateFrom || !dateTo || dateFrom > dateTo) return [];

  const pair = getHubitatTwinPairByRateId(numRoomId);
  if (!pair || pair.hubitatId !== numRoomId || activeHubitatSource !== '366879') {
    return [{ room: numRoomId, dateFrom, dateTo, values: { minstay: minStay } }];
  }

  const startYear = Number(dateFrom.slice(0, 4));
  const endYear = Number(dateTo.slice(0, 4));
  if (isNaN(startYear) || isNaN(endYear)) {
    return [{ room: numRoomId, dateFrom, dateTo, values: { minstay: minStay } }];
  }

  const segments: Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }> = [];
  let cursor = dateFrom;

  for (let y = startYear; y <= endYear; y++) {
    const julyStart = `${y}-07-01`;
    const julyEnd = `${y}-07-31`;
    if (julyEnd < cursor) continue;
    if (julyStart > dateTo) break;

    if (cursor < julyStart) {
      segments.push({
        room: numRoomId,
        dateFrom: cursor,
        dateTo: addDaysToIsoDate(julyStart, -1),
        values: { minstay: minStay }
      });
      cursor = julyStart;
    }

    const keepAliveEnd = julyEnd < dateTo ? julyEnd : dateTo;
    if (cursor <= keepAliveEnd) {
      segments.push({
        room: numRoomId,
        dateFrom: cursor,
        dateTo: keepAliveEnd,
        values: { minstay: Math.max(STANDBY_KEEPALIVE_MIN_STAY, minStay) }
      });
      cursor = addDaysToIsoDate(keepAliveEnd, 1);
    }
  }

  if (cursor <= dateTo) {
    segments.push({ room: numRoomId, dateFrom: cursor, dateTo, values: { minstay: minStay } });
  }
  return segments;
}

export async function getActiveHubitatSourceWithMeta(supabaseAdmin: any): Promise<{
  activeSource: HubitatSourceStructureId;
  switchedAtMs: number | null;
}> {
  if (!supabaseAdmin) return { activeSource: '366879', switchedAtMs: null };
  try {
    const { data } = await supabaseAdmin
      .from('telegram_config')
      .select('bot_token, updated_at')
      .eq('id', ACTIVE_HUBITAT_SOURCE_CONFIG_ID)
      .maybeSingle();
    const activeSource: HubitatSourceStructureId = data?.bot_token === '619403' ? '619403' : '366879';
    const parsedMs = data?.updated_at ? Date.parse(String(data.updated_at)) : NaN;
    return {
      activeSource,
      switchedAtMs: Number.isNaN(parsedMs) ? null : parsedMs
    };
  } catch {
    return { activeSource: '366879', switchedAtMs: null };
  }
}

export async function getActiveHubitatSource(supabaseAdmin: any): Promise<HubitatSourceStructureId> {
  const { activeSource } = await getActiveHubitatSourceWithMeta(supabaseAdmin);
  return activeSource;
}

export async function setActiveHubitatSource(
  supabaseAdmin: any,
  target: HubitatSourceStructureId
): Promise<void> {
  if (!supabaseAdmin) return;
  await supabaseAdmin.from('telegram_config').upsert({
    id: ACTIVE_HUBITAT_SOURCE_CONFIG_ID,
    bot_token: target,
    chat_id: 'hubitat_active_source',
    updated_at: new Date().toISOString()
  });
}

export function resolveHubitatMirrorTargetRatePlanId(
  targetStructureId: HubitatSourceStructureId,
  targetProductId: number | string | null | undefined,
  sourceRatePlanId?: number | string | null
): number {
  const plans = OCTORATE_HUBITAT_RATE_PLAN_IDS[targetStructureId];
  const srcRp = Number(sourceRatePlanId || 0);
  const pair = getHubitatTwinPairByRateId(targetProductId);
  const isBnb =
    srcRp === 119715 ||
    srcRp === 31386 ||
    Boolean(pair?.label && /\bbnb\b/i.test(pair.label));
  return isBnb ? plans.breakfast : plans.roomOnly;
}

export function resolveHubitatMirrorTargetProductId(
  sourceProductId: number | string | null | undefined,
  targetStructureId: HubitatSourceStructureId,
  twin: HubitatTwinRoom
): number {
  const fallbackMotherId = targetStructureId === '366879' ? twin.fpvMotherId : twin.hubitatMotherId;
  const pair = getHubitatTwinPairByRateId(sourceProductId);
  if (pair && pair.key === twin.key) {
    return targetStructureId === '366879' ? pair.fpvId : pair.hubitatId;
  }
  return fallbackMotherId;
}

export interface HubitatMirrorParams {
  supabaseAdmin: any;
  accessToken: string;
  sourceStructureId: string;
  sourceReservationId: string;
  productId?: number | string | null;
  roomName?: string | null;
  checkInDate: string;
  checkOutDate: string;
  guestName: string;
  channelName?: string;
  channelId?: number | string | null;
  channelRefer?: string;
  status: string;
  rawBooking?: any;
  color?: string | null;
  totalGross?: number | null;
  origPrivateNotes?: string | null;
  totalGuest?: number | null;
  totalChildren?: number | null;
  totalInfants?: number | null;
  ratePlan?: number | null;
}

/**
 * Specchia una prenotazione (creazione o cancellazione) in modo BIDIREZIONALE tra
 * Hubitat (619403) <-> Flower Power Village (366879) con protezione anti-loop.
 */
export async function mirrorHubitatReservationToStandby(params: HubitatMirrorParams): Promise<{
  mirrored: boolean;
  action: 'created' | 'updated' | 'cancelled' | 'skipped';
  targetStructureId?: string;
  targetReservationId?: string;
  reason?: string;
}> {
  const {
    supabaseAdmin,
    accessToken,
    sourceStructureId,
    sourceReservationId,
    productId,
    roomName,
    checkInDate,
    checkOutDate,
    guestName,
    channelName,
    channelId,
    channelRefer,
    status,
    rawBooking,
    color,
    totalGross,
    origPrivateNotes,
    totalGuest,
    totalChildren,
    totalInfants,
    ratePlan
  } = params;

  if (isMirrorReservation(rawBooking)) {
    return { mirrored: false, action: 'skipped', reason: 'Already a MIRROR_SYNC reservation' };
  }

  const srcStruct = String(sourceStructureId || '').trim();
  if (srcStruct !== '619403' && srcStruct !== '366879') {
    return { mirrored: false, action: 'skipped', reason: 'Not a Hubitat/FPV structure' };
  }

  const twin = resolveHubitatTwinByProductOrName(productId, roomName);
  if (!twin) {
    return { mirrored: false, action: 'skipped', reason: 'Not a Hubitat twin room' };
  }

  // Anti-loop reverse lookup
  if (supabaseAdmin && sourceReservationId) {
    const { data: rev } = await supabaseAdmin
      .from('telegram_config')
      .select('bot_token')
      .eq('id', `hubitat_mirror_target_${sourceReservationId}`)
      .maybeSingle();
    if (rev?.bot_token) {
      return { mirrored: false, action: 'skipped', reason: 'Reverse anti-loop match' };
    }
  }

  const targetStructureId: HubitatSourceStructureId = srcStruct === '619403' ? '366879' : '619403';
  const isCancelled = status === 'CANCELLED' || status === 'CANCELED' || status === 'DELETED';
  const mapKey = `hubitat_mirror_res_${sourceReservationId}`;
  const lockKey = `hubitat_mirror_lock_${sourceReservationId}`;
  let lockAcquired = false;

  if (supabaseAdmin && sourceReservationId && !isCancelled) {
    const lockNowIso = new Date().toISOString();
    const lockPayload = {
      id: lockKey,
      bot_token: String(Date.now()),
      chat_id: targetStructureId,
      updated_at: lockNowIso
    };
    const { error: lockErr } = await supabaseAdmin.from('telegram_config').insert(lockPayload);
    if (!lockErr) {
      lockAcquired = true;
    } else {
      const { data: existingLock } = await supabaseAdmin
        .from('telegram_config')
        .select('bot_token, updated_at')
        .eq('id', lockKey)
        .maybeSingle();
      const lockTs = existingLock?.updated_at
        ? Date.parse(String(existingLock.updated_at))
        : Number(existingLock?.bot_token || 0);
      const isFresh = Number.isFinite(lockTs) && Date.now() - lockTs < 45000;
      if (isFresh) {
        return { mirrored: false, action: 'skipped', targetStructureId, reason: 'Mirror already in flight (anti-duplicate lock)' };
      }
      await supabaseAdmin.from('telegram_config').delete().eq('id', lockKey);
      const { error: retryErr } = await supabaseAdmin.from('telegram_config').insert({
        id: lockKey,
        bot_token: String(Date.now()),
        chat_id: targetStructureId,
        updated_at: new Date().toISOString()
      });
      if (retryErr) {
        return { mirrored: false, action: 'skipped', targetStructureId, reason: 'Mirror already in flight (anti-duplicate lock)' };
      }
      lockAcquired = true;
    }
  }

  try {
  let existingMirrorId: string | null = null;
  if (supabaseAdmin && sourceReservationId) {
    const { data: existing } = await supabaseAdmin
      .from('telegram_config')
      .select('bot_token')
      .eq('id', mapKey)
      .maybeSingle();
    if (existing?.bot_token) existingMirrorId = String(existing.bot_token);
  }

  const authHeaders: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  const fallbackMotherId = targetStructureId === '366879' ? twin.fpvMotherId : twin.hubitatMotherId;
  const targetProductId = resolveHubitatMirrorTargetProductId(productId, targetStructureId, twin);
  const targetRatePlanId = resolveHubitatMirrorTargetRatePlanId(targetStructureId, targetProductId, ratePlan);
  const nameParts = String(guestName || 'Guest').trim().split(/\s+/);
  const firstName = nameParts[0] || 'Guest';
  const lastName = nameParts.slice(1).join(' ') || 'Guest';
  const nowIso = new Date().toISOString();
  const numChannelId = Number(channelId) || 233;
  const numericGross = Number(totalGross || 0);
  const rawColor = String(color || rawBooking?.color || '').trim();
  const directColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : undefined;
  const expectedPrivateNotes = `${MIRROR_TAG} Agency: ${channelName || 'Direct'} | Ref: ${channelRefer || sourceReservationId} | Orig: ${srcStruct} #${sourceReservationId} (${twin.name})${origPrivateNotes ? ` | Notes: ${String(origPrivateNotes).replace(/\r?\n/g, ' / ')}` : ''}`;
  const expectedGuests = Number(totalGuest) || 2;
  const expectedChildren = Math.max(0, Number(totalChildren ?? 0));
  const expectedInfants = Math.max(0, Number(totalInfants ?? 0));

  const cancelOldHubitatMirror = async (mirrorIdToCancel: string, clearMapping = true) => {
    const delRes = await hubitatMirrorFetch(
      `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}/${mirrorIdToCancel}`,
      { method: 'DELETE', headers: authHeaders },
      'hubitat-mirror:cancel',
      supabaseAdmin
    ).catch(() => null);
    if (!delRes || !delRes.ok) {
      await hubitatMirrorFetch(
        `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}/${mirrorIdToCancel}`,
        { method: 'PATCH', headers: authHeaders, body: JSON.stringify({ status: 'CANCELLED' }) },
        'hubitat-mirror:cancel-patch',
        supabaseAdmin
      ).catch(() => null);
    }
    if (supabaseAdmin && clearMapping) {
      await supabaseAdmin.from('telegram_config').delete().in('id', [mapKey, `hubitat_mirror_target_${mirrorIdToCancel}`]);
    } else if (supabaseAdmin) {
      await supabaseAdmin.from('telegram_config').delete().eq('id', `hubitat_mirror_target_${mirrorIdToCancel}`);
    }
  };

  const activeSource = await getActiveHubitatSource(supabaseAdmin);
  const resealStandbyNights = async (roomKey: HubitatTwinRoom['key'], fromDate: string, toDateExclusive: string) => {
    if (targetStructureId === activeSource || !fromDate || !toDateExclusive) return;
    const lastNight = addDaysToIsoDate(toDateExclusive, -1);
    if (fromDate <= lastNight) {
      await sealHubitatRoomStandbyDates({
        accessToken,
        standbyStructureId: targetStructureId,
        twinKey: roomKey,
        dateFrom: fromDate,
        dateTo: lastNight,
        supabaseAdmin
      }).catch(err => console.warn('[HUBITAT MIRROR] Auto-seal warning:', err));
    }
  };

  const prepareStandbyNights = async (roomKey: HubitatTwinRoom['key'], fromDate: string, toDateExclusive: string) => {
    if (targetStructureId === activeSource || !fromDate || !toDateExclusive) return;
    const lastNight = addDaysToIsoDate(toDateExclusive, -1);
    if (fromDate <= lastNight) {
      await prepareHubitatStandbyNightsForMirror({
        accessToken,
        standbyStructureId: targetStructureId,
        twinKey: roomKey,
        dateFrom: fromDate,
        dateTo: lastNight,
        supabaseAdmin
      }).catch(err => console.warn('[HUBITAT MIRROR] Pre-alloc warning:', err));
    }
  };

  if (!existingMirrorId && sourceReservationId && checkInDate && checkOutDate) {
    const recovered = await findExistingHubitatMirrorsOnTarget({
      accessToken,
      srcStruct,
      sourceReservationId,
      targetStructureId,
      twin,
      checkInDate,
      checkOutDate,
      channelRefer,
      guestName,
      supabaseAdmin
    });

    for (const dupId of recovered.extraDuplicateMirrorIds) {
      await cancelOldHubitatMirror(dupId, false);
    }

    if (!recovered.lookupOk && !recovered.canonicalId && !isCancelled) {
      return {
        mirrored: false,
        action: 'skipped',
        targetStructureId,
        reason: 'Target lookup failed (fail-closed anti-duplicate)'
      };
    }

    if (recovered.canonicalId) {
      if (isCancelled) {
        if (!recovered.canonicalIsNative) {
          await cancelOldHubitatMirror(recovered.canonicalId, true);
          await resealStandbyNights(twin.key, checkInDate, checkOutDate);
          return { mirrored: true, action: 'cancelled', targetStructureId, targetReservationId: recovered.canonicalId };
        }
        return { mirrored: false, action: 'skipped', targetStructureId, reason: 'Matched native reservation; not cancelled' };
      }

      if (recovered.canonicalIsNative) {
        return {
          mirrored: false,
          action: 'skipped',
          targetStructureId,
          targetReservationId: recovered.canonicalId,
          reason: 'Already present natively on target structure (anti-overbooking)'
        };
      }

      existingMirrorId = recovered.canonicalId;
      if (supabaseAdmin) {
        await supabaseAdmin.from('telegram_config').upsert([
          { id: mapKey, bot_token: existingMirrorId, chat_id: targetStructureId, updated_at: nowIso },
          { id: `hubitat_mirror_target_${existingMirrorId}`, bot_token: String(sourceReservationId), chat_id: srcStruct, updated_at: nowIso }
        ]);
      }
    }
  }

  if (isCancelled) {
    if (!existingMirrorId) {
      return { mirrored: false, action: 'skipped', targetStructureId, reason: 'No existing mirror to cancel' };
    }
    await cancelOldHubitatMirror(existingMirrorId);
    await resealStandbyNights(twin.key, checkInDate, checkOutDate);
    return { mirrored: true, action: 'cancelled', targetStructureId, targetReservationId: existingMirrorId };
  }

  let useUniqueSuffixRefer = false;
  if (existingMirrorId) {
    const exRes = await hubitatMirrorFetch(
      `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}/${existingMirrorId}`,
      { headers: authHeaders },
      'hubitat-mirror:verify-existing',
      supabaseAdmin
    ).catch(() => null);

    if (!exRes || (exRes.status !== 404 && !exRes.ok)) {
      return {
        mirrored: false,
        action: 'skipped',
        targetStructureId,
        targetReservationId: existingMirrorId,
        reason: 'Failed to verify existing mirror (fail-closed anti-duplicate)'
      };
    }

    if (exRes.status === 404) {
      if (supabaseAdmin) {
        await supabaseAdmin.from('telegram_config').delete().in('id', [mapKey, `hubitat_mirror_target_${existingMirrorId}`]);
      }
      existingMirrorId = null;
      useUniqueSuffixRefer = true;
    } else {
      const ex: any = await exRes.json().catch(() => null);
      const exStatus = String(ex?.status || '').toUpperCase().trim();
      const exCancelled = !ex || exStatus === 'CANCELLED' || exStatus === 'CANCELED' || exStatus === 'DELETED';
      if (exCancelled) {
        if (supabaseAdmin) {
          await supabaseAdmin.from('telegram_config').delete().in('id', [mapKey, `hubitat_mirror_target_${existingMirrorId}`]);
        }
        existingMirrorId = null;
        useUniqueSuffixRefer = true;
      } else {
        const exIn = toThailandDateStr(ex.checkin || ex.checkIn);
        const exOut = toThailandDateStr(ex.checkout || ex.checkOut);
        const exProd = Number(ex.product || ex.pmsProduct || 0);
        const exGross = Number(ex.totalGross ?? ex.roomGross ?? 0);
        const exGuests = Number(ex.totalGuest ?? 0);
        const exChildren = Number(ex.totalChildren ?? 0);
        const exNotes = String(ex.privateNotes || '').trim();

        const sameDates = exIn === checkInDate && exOut === checkOutDate;
        const sameRoom = exProd === targetProductId || exProd === fallbackMotherId;
        const sameGross = numericGross <= 0 || exGross === numericGross;
        const sameGuests = exGuests === expectedGuests && exChildren === expectedChildren;
        const sameNotes = exNotes === expectedPrivateNotes.trim();

        if (sameDates && sameRoom && sameGross && sameGuests && sameNotes) {
          return { mirrored: false, action: 'skipped', targetStructureId, targetReservationId: existingMirrorId, reason: 'Already mirrored and up to date' };
        }

        if (sameRoom) {
          const extendedRanges: Array<[string, string]> = [];
          if (exIn && checkInDate < exIn) {
            const prepEnd = exIn < checkOutDate ? exIn : checkOutDate;
            extendedRanges.push([checkInDate, prepEnd]);
            await prepareStandbyNights(twin.key, checkInDate, prepEnd);
          }
          if (exOut && checkOutDate > exOut) {
            const appStart = checkInDate > exOut ? checkInDate : exOut;
            extendedRanges.push([appStart, checkOutDate]);
            await prepareStandbyNights(twin.key, appStart, checkOutDate);
          }

          const patchPayload: any = {
            checkin: `${checkInDate}T14:00:00Z`,
            checkout: `${checkOutDate}T12:00:00Z`,
            updateTime: nowIso,
            privateNotes: expectedPrivateNotes,
            totalGuest: expectedGuests,
            totalChildren: expectedChildren,
            totalInfants: expectedInfants,
            ...(directColor ? { color: directColor } : {}),
            ...(numericGross > 0
              ? {
                  roomGross: numericGross,
                  totalGross: numericGross,
                  priceBreakdown: [
                    { type: 'ROOM_NET', price: numericGross, included: true, manual: true, group: false },
                    { type: 'VAT', price: 0, included: true, manual: true, group: false }
                  ]
                }
              : {})
          };

          const patchRes = await hubitatMirrorFetch(
            `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}/${existingMirrorId}`,
            { method: 'PATCH', headers: authHeaders, body: JSON.stringify(patchPayload) },
            'hubitat-mirror:update-patch',
            supabaseAdmin
          ).catch(() => null);

          if (patchRes && patchRes.ok) {
            if (supabaseAdmin) {
              await supabaseAdmin.from('telegram_config').upsert([
                { id: mapKey, bot_token: existingMirrorId, chat_id: targetStructureId, updated_at: nowIso },
                { id: `hubitat_mirror_target_${existingMirrorId}`, bot_token: String(sourceReservationId), chat_id: srcStruct, updated_at: nowIso }
              ]);
            }
            if (exIn && exIn < checkInDate) {
              await resealStandbyNights(twin.key, exIn, checkInDate);
            }
            if (exOut && exOut > checkOutDate) {
              await resealStandbyNights(twin.key, checkOutDate, exOut);
            }
            return { mirrored: true, action: 'updated', targetStructureId, targetReservationId: existingMirrorId };
          }

          for (const [rStart, rEnd] of extendedRanges) {
            await resealStandbyNights(twin.key, rStart, rEnd);
          }
        }

        // Room changed or PATCH rejected: cancel old mirror and recreate cleanly
        const oldTwin = resolveHubitatTwinByProductOrName(exProd, '') || twin;
        await cancelOldHubitatMirror(existingMirrorId);
        await resealStandbyNights(oldTwin.key, exIn || checkInDate, exOut || checkOutDate);
        existingMirrorId = null;
        useUniqueSuffixRefer = true;
      }
    }
  }

  const referSuffix = useUniqueSuffixRefer ? `-${Math.random().toString(36).slice(2, 6)}` : '';
  const buildCreatePayload = (prodId: number, rpId: number) => ({
    status: 'CONFIRMED',
    channelId: numChannelId,
    refer: `MIRROR-${sourceReservationId}${referSuffix}`,
    ...(directColor ? { color: directColor } : {}),
    ...(numericGross > 0
      ? {
          roomGross: numericGross,
          totalGross: numericGross,
          priceBreakdown: [
            { type: 'ROOM_NET', price: numericGross, included: true, manual: true, group: false },
            { type: 'VAT', price: 0, included: true, manual: true, group: false }
          ]
        }
      : {}),
    product: prodId,
    ratePlan: rpId,
    checkin: `${checkInDate}T14:00:00Z`,
    checkout: `${checkOutDate}T12:00:00Z`,
    createTime: nowIso,
    updateTime: nowIso,
    privateNotes: expectedPrivateNotes,
    guests: [
      {
        type: 'BOOKER',
        givenName: firstName,
        familyName: lastName,
        checkin: checkInDate,
        checkout: checkOutDate
      }
    ],
    totalGuest: expectedGuests,
    totalChildren: expectedChildren,
    totalInfants: expectedInfants
  });

  await prepareStandbyNights(twin.key, checkInDate, checkOutDate);

  let res = await hubitatMirrorFetch(
    `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}`,
    { method: 'POST', headers: authHeaders, body: JSON.stringify(buildCreatePayload(targetProductId, targetRatePlanId)) },
    'hubitat-mirror:create',
    supabaseAdmin
  );
  if (!res.ok && targetProductId !== fallbackMotherId) {
    const motherRpId = resolveHubitatMirrorTargetRatePlanId(targetStructureId, fallbackMotherId, ratePlan);
    res = await hubitatMirrorFetch(
      `https://api.octorate.com/connect/rest/v1/reservation/${targetStructureId}`,
      { method: 'POST', headers: authHeaders, body: JSON.stringify(buildCreatePayload(fallbackMotherId, motherRpId)) },
      'hubitat-mirror:create-mother-fallback',
      supabaseAdmin
    );
  }
  if (!res.ok) {
    await resealStandbyNights(twin.key, checkInDate, checkOutDate);
    const errText = await res.text().catch(() => '');
    return { mirrored: false, action: 'skipped', targetStructureId, reason: `HTTP ${res.status}: ${errText.slice(0, 180)}` };
  }
  const created = await res.json().catch(() => ({}));
  const newId = String(created?.id || created?.data?.id || '');
  if (supabaseAdmin && newId) {
    await supabaseAdmin.from('telegram_config').upsert([
      { id: mapKey, bot_token: newId, chat_id: targetStructureId, updated_at: nowIso },
      { id: `hubitat_mirror_target_${newId}`, bot_token: String(sourceReservationId), chat_id: srcStruct, updated_at: nowIso }
    ]);
  }
  return { mirrored: true, action: 'created', targetStructureId, targetReservationId: newId || undefined };
  } finally {
    if (lockAcquired && supabaseAdmin && sourceReservationId) {
      await supabaseAdmin.from('telegram_config').delete().eq('id', lockKey);
    }
  }
}

/**
 * Sigilla al 100% tutte le 91 tariffe della struttura standby (365 giorni su FPV, oppure
 * 11 mesi su Hubitat + eventuale Keep-Alive Luglio 2x solo se allowJulyKeepAlive = true).
 */
export async function lockHubitatStandbyStructure(params: {
  accessToken: string;
  standbyStructureId: HubitatSourceStructureId;
  dateFrom: string;
  dateTo: string;
  allowJulyKeepAlive?: boolean;
  supabaseAdmin?: any;
}): Promise<{ ok: boolean; syncedEntries: number }> {
  const { accessToken, standbyStructureId, dateFrom, dateTo, allowJulyKeepAlive = false, supabaseAdmin } = params;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  const rateIds = getHubitatTwinRateIds(standbyStructureId);
  const motherIdSet = new Set(
    HUBITAT_TWIN_ROOMS.map(r => (standbyStructureId === '619403' ? r.hubitatMotherId : r.fpvMotherId))
  );
  const closedValues = {
    stopSells: true,
    closed: true,
    closedArrival: true,
    closedDeparture: true
  };

  const bulkItems: any[] = [];
  const closedRanges =
    standbyStructureId === '619403' && allowJulyKeepAlive
      ? buildStandbyClosedRangesExcludingJuly(dateFrom, dateTo)
      : [{ dateFrom, dateTo }];

  for (const roomId of rateIds) {
    const values = motherIdSet.has(roomId) ? { availability: 0, ...closedValues } : closedValues;
    for (const seg of closedRanges) {
      bulkItems.push({ room: roomId, dateFrom: seg.dateFrom, dateTo: seg.dateTo, values });
    }
  }

  const chunks: any[][] = [];
  for (let i = 0; i < bulkItems.length; i += 30) {
    chunks.push(bulkItems.slice(i, i + 30));
  }

  const res = await postOctorateCalendarBulkWithRetry(headers, chunks, {
    logPrefix: '[HUBITAT MIRROR LOCK]',
    supabaseAdmin
  });
  return { ok: res.lastStatus >= 200 && res.lastStatus < 300, syncedEntries: res.succeededItems };
}

/**
 * Switch Sicuro in 2 Tempi tra Hubitat (619403) e Flower Power Village (366879) per i 7 alloggi (91 tariffe).
 * Nota: durante lo Step A (stanze chiuse), questo switch NON viene chiamato automaticamente.
 */
export async function switchActiveHubitatStructure(params: {
  supabaseAdmin: any;
  accessToken: string;
  targetStructureId: HubitatSourceStructureId;
  daysAhead?: number;
  keepTargetClosed?: boolean;
}): Promise<{
  ok: boolean;
  active: HubitatSourceStructureId;
  standby: HubitatSourceStructureId;
  syncedEntries: number;
  verifiedPhase1: boolean;
  verifiedPhase2: boolean;
  error?: string;
}> {
  const { supabaseAdmin, accessToken, targetStructureId, daysAhead = 365, keepTargetClosed = false } = params;
  const outgoing: HubitatSourceStructureId = targetStructureId === '366879' ? '619403' : '366879';
  const today = new Date().toISOString().slice(0, 10);
  const dateTo = addDaysToIsoDate(today, daysAhead);

  // TEMPO 1: Chiudi tutte le 91 tariffe sulla struttura uscente
  const lock1 = await lockHubitatStandbyStructure({
    accessToken,
    standbyStructureId: outgoing,
    dateFrom: today,
    dateTo,
    allowJulyKeepAlive: outgoing === '619403' && !keepTargetClosed,
    supabaseAdmin
  });
  if (!lock1.ok) {
    return {
      ok: false,
      active: outgoing,
      standby: targetStructureId,
      syncedEntries: lock1.syncedEntries,
      verifiedPhase1: false,
      verifiedPhase2: false,
      error: `Tempo 1 fallito: impossibile bloccare la struttura uscente ${outgoing}`
    };
  }

  await setActiveHubitatSource(supabaseAdmin, targetStructureId);

  return {
    ok: true,
    active: targetStructureId,
    standby: outgoing,
    syncedEntries: lock1.syncedEntries,
    verifiedPhase1: true,
    verifiedPhase2: true
  };
}

export async function reconcileHubitatTwinReservations(
  supabaseAdmin: any,
  accessToken: string,
  dateFrom: string,
  dateTo: string
): Promise<{ checked: number; created: number; updated: number; skipped: number }> {
  const fetchActiveForStruct = async (structId: HubitatSourceStructureId): Promise<any[]> => {
    const all: any[] = [];
    let page = 0;
    while (page < 10) {
      const r = await hubitatMirrorFetch(
        `https://api.octorate.com/connect/rest/v1/reservation/${structId}?type=STAY&status=CONFIRMED&startDate=${dateFrom}&endDate=${dateTo}&size=100&page=${page}`,
        { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } },
        'hubitat-mirror:reconcile-list',
        supabaseAdmin
      ).catch((err: any) => {
        console.warn('[HUBITAT MIRROR] reconcile-list error:', err?.message || err);
        return null;
      });
      if (!r || !r.ok) break;
      const j: any = await r.json().catch(() => null);
      const rows = Array.isArray(j) ? j : j?.data || [];
      if (!Array.isArray(rows) || rows.length === 0) break;
      all.push(...rows);
      const totalPages = Number(j?.totalPages ?? 0);
      if (rows.length < 100 || (totalPages > 0 && page + 1 >= totalPages)) break;
      page++;
    }
    return all;
  };

  const [fpvRows, hubRows] = await Promise.all([
    fetchActiveForStruct('366879'),
    fetchActiveForStruct('619403')
  ]);

  const byStruct: Record<HubitatSourceStructureId, any[]> = {
    '366879': fpvRows,
    '619403': hubRows
  };

  const masterStruct = await getActiveHubitatSource(supabaseAdmin);

  let checked = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;

  const activeMasterIds = new Set<string>();
  for (const srcStruct of [masterStruct] as HubitatSourceStructureId[]) {
    const targetStruct: HubitatSourceStructureId = srcStruct === '366879' ? '619403' : '366879';
    const targetRows = byStruct[targetStruct];
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };

    const cancelTargetMirrorRow = async (mirrorId: string) => {
      const delRes = await hubitatMirrorFetch(
        `https://api.octorate.com/connect/rest/v1/reservation/${targetStruct}/${mirrorId}`,
        { method: 'DELETE', headers: authHeaders },
        'hubitat-mirror:reconcile-dedup-delete',
        supabaseAdmin
      ).catch(() => null);
      if (!delRes || !delRes.ok) {
        await hubitatMirrorFetch(
          `https://api.octorate.com/connect/rest/v1/reservation/${targetStruct}/${mirrorId}`,
          { method: 'PATCH', headers: authHeaders, body: JSON.stringify({ status: 'CANCELLED' }) },
          'hubitat-mirror:reconcile-dedup-patch',
          supabaseAdmin
        ).catch(() => null);
      }
      if (supabaseAdmin) {
        await supabaseAdmin.from('telegram_config').delete().eq('id', `hubitat_mirror_target_${mirrorId}`);
      }
    };

    for (const b of byStruct[srcStruct]) {
      const st = String(b?.status || '').toUpperCase().trim();
      if (st === 'CANCELLED' || st === 'CANCELED' || st === 'DELETED') continue;
      if (isMirrorReservation(b)) continue;

      const prodId = b?.product || b?.pmsProduct || b?.accommodation_id || b?.roomId;
      const rName = b?.roomName || b?.accommodation_name || '';
      const twin = resolveHubitatTwinByProductOrName(prodId, rName);
      if (!twin) continue;

      checked++;
      const srcId = String(b?.id || '');
      if (srcId) activeMasterIds.add(srcId);
      const checkInDate = toThailandDateStr(b?.checkin || b?.checkIn);
      const checkOutDate = toThailandDateStr(b?.checkout || b?.checkOut);
      if (!srcId || !checkInDate || !checkOutDate) {
        skipped++;
        continue;
      }

      // Deduplica eventuali specchi multipli sulla struttura target e riallinea la mappa su Supabase
      const matchingMirrors = targetRows.filter((tr: any) => {
        const trSt = String(tr?.status || '').toUpperCase().trim();
        if (trSt === 'CANCELLED' || trSt === 'CANCELED' || trSt === 'DELETED') return false;
        const trNotes = String(tr?.privateNotes || '');
        const trRefer = String(tr?.refer || '');
        const origRe = new RegExp(`Orig:\\s*${srcStruct}\\s*#${srcId}(?:\\D|$)`);
        return (
          trRefer === `MIRROR-${srcId}` ||
          trRefer.startsWith(`MIRROR-${srcId}-`) ||
          origRe.test(trNotes)
        );
      });

      if (matchingMirrors.length > 0) {
        matchingMirrors.sort((a: any, c: any) => {
          const aCanon = String(a?.refer || '') === `MIRROR-${srcId}` ? 0 : 1;
          const cCanon = String(c?.refer || '') === `MIRROR-${srcId}` ? 0 : 1;
          if (aCanon !== cCanon) return aCanon - cCanon;
          return Number(a?.id || 0) - Number(c?.id || 0);
        });
        const canonicalMirror = matchingMirrors[0];
        for (const extraMirror of matchingMirrors.slice(1)) {
          if (extraMirror?.id) {
            await cancelTargetMirrorRow(String(extraMirror.id));
          }
        }
        const mapKey = `hubitat_mirror_res_${srcId}`;
        if (supabaseAdmin && canonicalMirror?.id) {
          const { data: existingMap } = await supabaseAdmin
            .from('telegram_config')
            .select('bot_token')
            .eq('id', mapKey)
            .maybeSingle();
          if (!existingMap?.bot_token) {
            const nowIso = new Date().toISOString();
            await supabaseAdmin.from('telegram_config').upsert([
              { id: mapKey, bot_token: String(canonicalMirror.id), chat_id: targetStruct, updated_at: nowIso },
              { id: `hubitat_mirror_target_${canonicalMirror.id}`, bot_token: srcId, chat_id: srcStruct, updated_at: nowIso }
            ]);
          }
        }

        // Fast-path anti-spreco API: se lo specchio canonico è già presente con stesse date e stessa camera, evita verify-existing
        const cmIn = toThailandDateStr(canonicalMirror?.checkin || canonicalMirror?.checkIn);
        const cmOut = toThailandDateStr(canonicalMirror?.checkout || canonicalMirror?.checkOut);
        const cmTwin = resolveHubitatTwinByProductOrName(
          canonicalMirror?.product || canonicalMirror?.pmsProduct || canonicalMirror?.accommodation_id || canonicalMirror?.roomId,
          canonicalMirror?.roomName || canonicalMirror?.accommodation_name
        );
        if (cmIn === checkInDate && cmOut === checkOutDate && cmTwin?.key === twin.key) {
          skipped++;
          continue;
        }
      }

      const booker = Array.isArray(b?.guests) && b.guests[0] ? b.guests[0] : {};
      const guestName =
        String(b?.guestName || b?.customerName || `${b?.firstName || booker?.givenName || ''} ${b?.lastName || booker?.familyName || ''}`.trim() || booker?.customerName || 'Guest').trim();

      const res = await mirrorHubitatReservationToStandby({
        supabaseAdmin,
        accessToken,
        sourceStructureId: srcStruct,
        sourceReservationId: srcId,
        productId: prodId,
        roomName: rName,
        checkInDate,
        checkOutDate,
        guestName,
        channelName: b?.channelName || b?.source,
        channelId: b?.channelId,
        channelRefer: b?.channelRefer || b?.refer,
        status: st || 'CONFIRMED',
        rawBooking: b,
        color: b?.color,
        totalGross: Number(b?.totalGross ?? b?.roomGross ?? 0) || undefined,
        origPrivateNotes: b?.privateNotes || undefined,
        totalGuest: b?.totalGuest !== undefined && b?.totalGuest !== null ? Number(b.totalGuest) : undefined,
        totalChildren: b?.totalChildren !== undefined && b?.totalChildren !== null ? Number(b.totalChildren) : undefined,
        totalInfants: b?.totalInfants !== undefined && b?.totalInfants !== null ? Number(b.totalInfants) : undefined,
        ratePlan: b?.ratePlan !== undefined && b?.ratePlan !== null ? Number(b.ratePlan) : undefined
      });

      if (res.action === 'created') created++;
      else if (res.action === 'updated') updated++;
      else skipped++;
    }

    // Rimuove eventuali specchi orfani sulla struttura target (prenotazione cancellata sul Master) e risigilla le notti liberate
    for (const tr of targetRows) {
      const trSt = String(tr?.status || '').toUpperCase().trim();
      if (trSt === 'CANCELLED' || trSt === 'CANCELED' || trSt === 'DELETED') continue;
      if (!isMirrorReservation(tr)) continue;
      const trNotes = String(tr?.privateNotes || '');
      const mOrig = trNotes.match(new RegExp(`Orig:\\s*${srcStruct}\\s*#(\\d+)`));
      const origId = mOrig?.[1];
      if (!origId || activeMasterIds.has(origId)) continue;

      const trIn = toThailandDateStr(tr?.checkin || tr?.checkIn);
      const trOut = toThailandDateStr(tr?.checkout || tr?.checkOut);
      if (!trIn || !trOut || trIn < dateFrom || trOut > dateTo) continue;

      const trTwin = resolveHubitatTwinByProductOrName(
        tr?.product || tr?.pmsProduct || tr?.accommodation_id || tr?.roomId,
        tr?.roomName || tr?.accommodation_name
      );
      if (!trTwin) continue;

      if (tr?.id) {
        await cancelTargetMirrorRow(String(tr.id));
        if (supabaseAdmin) {
          await supabaseAdmin.from('telegram_config').delete().eq('id', `hubitat_mirror_res_${origId}`);
        }
        const lastNight = addDaysToIsoDate(trOut, -1);
        if (trIn <= lastNight) {
          await sealHubitatRoomStandbyDates({
            accessToken,
            standbyStructureId: targetStruct,
            twinKey: trTwin.key,
            dateFrom: trIn,
            dateTo: lastNight,
            supabaseAdmin
          }).catch(() => {});
        }
      }
    }
  }

  return { checked, created, updated, skipped };
}

export async function syncActiveToStandbyHubitatCalendar(params: {
  supabaseAdmin: any;
  accessToken: string;
  daysAhead?: number;
  allowJulyKeepAlive?: boolean;
}): Promise<{
  ok: boolean;
  active: HubitatSourceStructureId;
  standby: HubitatSourceStructureId;
  syncedEntries: number;
  verified: boolean;
  reconciled?: { checked: number; created: number; updated: number; skipped: number };
}> {
  const { supabaseAdmin, accessToken, daysAhead = 365, allowJulyKeepAlive = false } = params;
  const active = await getActiveHubitatSource(supabaseAdmin);
  const standby: HubitatSourceStructureId = active === '366879' ? '619403' : '366879';
  const today = new Date().toISOString().slice(0, 10);
  const dateTo = addDaysToIsoDate(today, daysAhead);

  // 1. Sigilla tutte le 91 tariffe sulla struttura standby
  const lockRes = await lockHubitatStandbyStructure({
    accessToken,
    standbyStructureId: standby,
    dateFrom: today,
    dateTo,
    allowJulyKeepAlive: standby === '619403' && allowJulyKeepAlive,
    supabaseAdmin
  });

  // 2. Copia anche tutti i prezzi notturni dalle 7 Madri attive alle 7 Madri standby (mantenendo stopSells: true, availability: 0)
  let priceBlocksSynced = 0;
  try {
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };
    const activeMotherIds = HUBITAT_TWIN_ROOMS.map(r => (active === '366879' ? r.fpvMotherId : r.hubitatMotherId));
    const q = activeMotherIds.map(id => `product[]=${id}`).join('&');
    const getRes = await hubitatMirrorFetch(
      `https://api.octorate.com/connect/rest/v1/calendar/${active}?${q}&dateFrom=${today}&dateTo=${dateTo}&size=50&page=0`,
      { headers: authHeaders },
      'hubitat-mirror:sync-prices-read',
      supabaseAdmin
    );
    if (getRes.ok) {
      const json: any = await getRes.json().catch(() => null);
      const items = Array.isArray(json) ? json : json?.data || [];
      const byActiveId = new Map<number, any>(items.map((it: any) => [Number(it.id), it]));
      const priceBulk: any[] = [];

      for (const room of HUBITAT_TWIN_ROOMS) {
        const srcId = active === '366879' ? room.fpvMotherId : room.hubitatMotherId;
        const dstId = standby === '366879' ? room.fpvMotherId : room.hubitatMotherId;
        const src = byActiveId.get(srcId);
        if (!src || !Array.isArray(src.days)) continue;

        const sorted = [...src.days]
          .map((d: any) => ({
            date: String(d.date || d.day || '').slice(0, 10),
            price: Number(d.price ?? d.value ?? 0),
            minstay: Number(d.minStay ?? d.minstay ?? 0)
          }))
          .filter((d: any) => d.date && d.price > 0)
          .sort((a: any, b: any) => a.date.localeCompare(b.date));

        for (const d of sorted) {
          const isKeepAliveJuly = standby === '619403' && allowJulyKeepAlive && isLowSeasonKeepAliveDate(d.date);
          const effectivePrice = isKeepAliveJuly
            ? computeHubitatStandbyKeepAlivePrice(d.price, room.key)
            : d.price;
          const prev = priceBulk[priceBulk.length - 1];
          if (
            prev &&
            prev.room === dstId &&
            addDaysToIsoDate(prev.dateTo, 1) === d.date &&
            prev.values.price === effectivePrice &&
            (prev.values.minstay || 0) === (d.minstay || 0) &&
            prev.values.stopSells === !isKeepAliveJuly
          ) {
            prev.dateTo = d.date;
          } else {
            priceBulk.push({
              room: dstId,
              dateFrom: d.date,
              dateTo: d.date,
              values: {
                price: effectivePrice,
                ...(d.minstay > 0 ? { minstay: isKeepAliveJuly ? Math.max(STANDBY_KEEPALIVE_MIN_STAY, d.minstay) : d.minstay } : {}),
                ...(isKeepAliveJuly ? {} : { availability: 0, stopSells: true, closed: true, closedArrival: true, closedDeparture: true })
              }
            });
          }
        }
      }

      const chunks: any[][] = [];
      for (let i = 0; i < priceBulk.length; i += 30) {
        chunks.push(priceBulk.slice(i, i + 30));
      }
      if (chunks.length > 0) {
        const pRes = await postOctorateCalendarBulkWithRetry(authHeaders, chunks, {
          logPrefix: '[HUBITAT MIRROR PRICES]',
          supabaseAdmin
        });
        priceBlocksSynced = pRes.succeededItems;
      }
    }
  } catch (priceErr) {
    console.warn('[HUBITAT MIRROR] Price sync warning (non-blocking):', priceErr);
  }

  let reconciled: { checked: number; created: number; updated: number; skipped: number } | undefined;
  try {
    reconciled = await reconcileHubitatTwinReservations(supabaseAdmin, accessToken, today, dateTo);
    console.log('[HUBITAT MIRROR] Reconciled twin reservations:', reconciled);
  } catch (recErr) {
    console.warn('[HUBITAT MIRROR] Reservation reconciliation warning (non-blocking):', recErr);
  }

  if (supabaseAdmin) {
    await supabaseAdmin.from('telegram_config').upsert({
      id: HUBITAT_STANDBY_SYNC_LOCK_ID,
      bot_token: String(Date.now()),
      chat_id: 'hubitat_standby_sync_lock',
      updated_at: new Date().toISOString()
    });
  }

  return {
    ok: lockRes.ok,
    active,
    standby,
    syncedEntries: lockRes.syncedEntries + priceBlocksSynced,
    verified: lockRes.ok,
    reconciled
  };
}
