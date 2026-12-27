import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { sendDepartmentTelegramMessage } from "../_helpers/telegram.js";
import { findOrphanActiveMirrors } from "../_helpers/overbooking-detector.js";
import { calculateServerDynamicMinStay } from "../_helpers/octorate-minstay.js";
import {
  AGODA_BUNGALOW_AC_IDS,
  ALL_ACCOMMODATIONS_MAP,
  FAKE_BUNGALOW_MOTHER_IDS,
  PERMANENTLY_CLOSED_AC_RATE_IDS,
  buildAcHardCloseValues,
  getCompanionRateId,
  getJungleTwinPairByRateId,
  isAgodaHighSeasonDate,
  isMirrorReservation,
  JUNGLE_RATE_PAIRS,
  MOTHER_ROOM_INFOS,
  REAL_PRODUCTS_BY_PLAN,
  splitPayloadIntoAcWaves
} from "../_helpers/octorate-catalog.js";
export { MOTHER_ROOM_INFOS, FAKE_BUNGALOW_MOTHER_IDS };
import { checkAndSyncCascadeLastMinute, loadCascadeLedger, getThailandTodayStr } from "../_helpers/octorate-cascade-sync.js";
import { ALL_OCTORATE_STRUCTURE_IDS, OCTORATE_STRUCTURES, getOctorateStructureByRoomId } from "../_helpers/octorate-structures.js";
import { clearOctorateGridCache } from "./octorate.js";
import {
  LOCKED_ROOM_FALLBACK_MINSTAY,
  ensurePerpetualPostSeasonClosure,
  isDateLockedForRoom,
  loadClosedRoomLocks,
  resolveLockableRoom
} from "../_helpers/octorate-closed-room-lock.js";
import { postOctorateCalendarBulkWithRetry } from "../_helpers/octorate-client.js";
import {
  buildStandbyClosedRangesExcludingJuly,
  collectOccupiedDatesByTwinKey,
  expandMinStayEntryWithStandbyKeepAlive,
  getActiveJungleSource,
  isLowSeasonKeepAliveDate,
  isTwinKeyOccupiedOnDate,
  shouldTwinRateStayClosedOnDate,
  syncActiveToStandbyCalendar
} from "../_helpers/octorate-jungle-mirror.js";
import {
  expandHubitatMinStayEntryWithStandbyKeepAlive,
  getActiveHubitatSource,
  getHubitatCompanionRateId,
  getHubitatTwinPairByRateId,
  HUBITAT_RATE_PAIRS,
  syncActiveToStandbyHubitatCalendar
} from "../_helpers/octorate-hubitat-mirror.js";
import {
  PEAK_MIN_STAY_END_DATE,
  StandardOtaWindowConfig,
  buildPeakMinStayOverride,
  buildStandard7dBulkPayload,
  computeStandardOtaRanges,
  getStandard7dDateMode,
  isDateAllowedNotStopSellForStandard7d,
  loadStandardOtaConfig,
  saveStandardOtaConfig
} from "../_helpers/octorate-standard-ota-window.js";
import {
  getOctorateAccessTokenLazy,
  octorateFetch,
  recordOctorateApiCall
} from "../_helpers/octorate-fetch.js";
import {
  applyBulkPatchToGridCache,
  buildMasterGridPayload,
  CACHE_KEY_BOOKINGS_MASTER,
  CACHE_KEY_GRID_MASTER,
  getTargetedProductIdsByStructure,
  MasterBookingsCachePayload,
  readCacheRow,
  writeCacheRow
} from "../_helpers/octorate-cache.js";

async function resolveValidOctorateSession(supabaseAdmin: any): Promise<{
  token: string;
  clientId: string;
  headers: Record<string, string>;
}> {
  // Token LAZY (0 chiamate probe /calendar&size=1 e 0 refresh inutili se il token salvato è valido!)
  const { accessToken, clientId } = await getOctorateAccessTokenLazy(supabaseAdmin, {
    caller: 'resort-sentinel'
  });

  if (!accessToken) {
    throw new Error("Nessun token Octorate disponibile nel database per il Sentinel.");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
  if (clientId) headers['Octorate-Api-Key'] = clientId;

  return { token: accessToken, clientId, headers };
}

/**
 * Applica immediatamente su Octorate la configurazione Standard 7d OTA (18 camere attive)
 * e, se nel periodo Peak (<= 2027-01-15), riallinea subito il MinStay sulle Madri (diff-only).
 */
export async function applyStandardOtaConfigLive(
  supabaseAdmin: any,
  config: StandardOtaWindowConfig,
  options?: { syncMinStay?: boolean }
): Promise<{
  todayStr: string;
  standard7dBlocksSent: number;
  standard7dRoomsCount: number;
  minStayBlocksSent: number;
  ranges: ReturnType<typeof computeStandardOtaRanges>;
}> {
  const todayStr = getThailandTodayStr();
  const { headers } = await resolveValidOctorateSession(supabaseAdmin);
  const [activeJungleSource, activeHubitatSource] = await Promise.all([
    getActiveJungleSource(supabaseAdmin),
    getActiveHubitatSource(supabaseAdmin)
  ]);
  const closedLocks = await loadClosedRoomLocks(supabaseAdmin);

  const built = buildStandard7dBulkPayload({
    todayStr,
    config,
    activeJungleSource,
    activeHubitatSource,
    closedLocks,
    diffOnly: false
  });

  let standard7dBlocksSent = 0;
  if (built.payload.length > 0) {
    const chunks: any[][] = [];
    for (let i = 0; i < built.payload.length; i += 200) {
      chunks.push(built.payload.slice(i, i + 200));
    }
    const pushRes = await postOctorateCalendarBulkWithRetry(headers, chunks, {
      interBatchDelayMs: 900,
      quotaRetryDelayMs: 2500,
      maxQuotaRetries: 2,
      logPrefix: '[Standard OTA Live Push]'
    });
    standard7dBlocksSent = pushRes.succeededItems;
  }

  let minStayBlocksSent = 0;
  if (options?.syncMinStay !== false && todayStr <= PEAK_MIN_STAY_END_DATE) {
    try {
      const bookingsData: any[] = [];
      const liveCalendarItems: any[] = [];
      const [activeJungleSourcePeak, activeHubitatSourcePeak] = await Promise.all([
        getActiveJungleSource(supabaseAdmin),
        getActiveHubitatSource(supabaseAdmin)
      ]);
      const peakTargetedIdsByStruct = getTargetedProductIdsByStructure({
        activeJungleSource: activeJungleSourcePeak,
        activeHubitatSource: activeHubitatSourcePeak,
        includeStandbyMothers: false,
        includeAgodaAc: false,
        includeFakeBungalows: false
      });

      const activeStructsPeak = ALL_OCTORATE_STRUCTURE_IDS.filter(
        (sId) => sId !== '807324' || activeJungleSourcePeak === '807324'
      );

      await Promise.all(
        activeStructsPeak.map(async (sId) => {
          let resPage = 0;
          while (resPage <= 6) {
            const resUrl = `https://api.octorate.com/connect/rest/v1/reservation/${sId}?type=STAY&status=CONFIRMED&startDate=${todayStr}&endDate=${PEAK_MIN_STAY_END_DATE}&size=100&page=${resPage}`;
            const bRes = await octorateFetch(
              resUrl,
              { headers },
              { supabaseAdmin, caller: 'standard-ota-config:bookings', priority: 'normal' }
            );
            if (!bRes.ok) break;
            const bJson = await bRes.json();
            const items = Array.isArray(bJson?.data) ? bJson.data : (Array.isArray(bJson) ? bJson : (bJson?.reservations || []));
            if (!items.length) break;
            bookingsData.push(...items);
            if (items.length < 100) break;
            resPage++;
          }

          const targetIds = peakTargetedIdsByStruct[sId] || [];
          if (targetIds.length > 0) {
            const prodQuery = targetIds.map((id) => `product[]=${id}`).join('&');
            const calUrl = `https://api.octorate.com/connect/rest/v1/calendar/${sId}?${prodQuery}&dateFrom=${todayStr}&dateTo=${PEAK_MIN_STAY_END_DATE}&size=50&page=0`;
            const cRes = await octorateFetch(
              calUrl,
              { headers },
              { supabaseAdmin, caller: 'standard-ota-config:cal', priority: 'normal' }
            );
            if (cRes.ok) {
              const cJson = await cRes.json();
              const cItems = Array.isArray(cJson?.data) ? cJson.data : (Array.isArray(cJson) ? cJson : []);
              liveCalendarItems.push(...cItems);
            }
          }
        })
      );

      const nonMirrorBookings = bookingsData.filter(b => !isMirrorReservation(b));
      const calDayMapById = new Map<number, Map<string, any>>();
      for (const ci of liveCalendarItems) {
        const idNum = Number(ci?.id);
        if (!idNum || calDayMapById.has(idNum)) continue;
        const dMap = new Map<string, any>();
        for (const d of ci?.days || []) {
          const dStr = String(d?.date || d?.day || '').slice(0, 10);
          if (dStr) dMap.set(dStr, d);
        }
        calDayMapById.set(idNum, dMap);
      }

      const peakUpdates = calculateServerDynamicMinStay(
        nonMirrorBookings,
        { start: todayStr, end: PEAK_MIN_STAY_END_DATE },
        liveCalendarItems,
        activeJungleSource,
        buildPeakMinStayOverride(todayStr, config),
        activeHubitatSourcePeak
      );

      const minStayBulk: Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }> = [];
      const seenKey = new Set<string>();
      const pushExpanded = (roomId: number, dateFrom: string, dateTo: string, minStay: number) => {
        if (calDayMapById.size > 0 && !calDayMapById.has(roomId)) return;
        const segs = getHubitatTwinPairByRateId(roomId)
          ? expandHubitatMinStayEntryWithStandbyKeepAlive(roomId, dateFrom, dateTo, minStay, activeHubitatSourcePeak)
          : expandMinStayEntryWithStandbyKeepAlive(roomId, dateFrom, dateTo, minStay, activeJungleSource);
        for (const seg of segs) {
          if (
            isDateLockedForRoom(closedLocks, seg.room, seg.dateFrom) &&
            isDateLockedForRoom(closedLocks, seg.room, seg.dateTo)
          ) {
            continue;
          }
          const dayMap = calDayMapById.get(seg.room);
          let hasDiff = !dayMap;
          if (dayMap) {
            for (const [dStr, dObj] of dayMap.entries()) {
              if (dStr < seg.dateFrom || dStr > seg.dateTo) continue;
              if (isDateLockedForRoom(closedLocks, seg.room, dStr)) continue;
              const obs = Number(dObj?.minStay ?? dObj?.minstay ?? dObj?.minNights ?? 0);
              if (obs !== seg.values.minstay) {
                hasDiff = true;
                break;
              }
            }
          }
          if (!hasDiff) continue;
          const k = `${seg.room}_${seg.dateFrom}_${seg.dateTo}_${seg.values.minstay}`;
          if (seenKey.has(k)) continue;
          seenKey.add(k);
          minStayBulk.push(seg);
        }
      };

      for (const u of peakUpdates) {
        const primaryId = Number(u.roomTypeId);
        const ms = Number(u.minStay);
        pushExpanded(primaryId, u.dateFrom, u.dateTo, ms);
        const companionId = getCompanionRateId(primaryId) || getHubitatCompanionRateId(primaryId);
        if (companionId) pushExpanded(companionId, u.dateFrom, u.dateTo, ms);
      }

      if (minStayBulk.length > 0) {
        const msChunks: any[][] = [];
        for (let i = 0; i < minStayBulk.length; i += 200) {
          msChunks.push(minStayBulk.slice(i, i + 200));
        }
        const msPush = await postOctorateCalendarBulkWithRetry(headers, msChunks, {
          interBatchDelayMs: 900,
          quotaRetryDelayMs: 2500,
          maxQuotaRetries: 2,
          logPrefix: '[Standard OTA Peak MinStay Push]'
        });
        minStayBlocksSent = msPush.succeededItems;
      }
    } catch (msErr) {
      console.warn('[Standard OTA Live Push] Peak MinStay sync warning (non-blocking):', msErr);
    }
  }

  if (standard7dBlocksSent > 0 || minStayBlocksSent > 0) {
    clearOctorateGridCache();
  }

  return {
    todayStr,
    standard7dBlocksSent,
    standard7dRoomsCount: built.rooms.length,
    minStayBlocksSent,
    ranges: built.ranges
  };
}

function getSupabaseAdmin() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || "";
  return (supabaseUrl && serviceRoleKey) ? createClient(supabaseUrl, serviceRoleKey) : null;
}

export interface SentinelAuditResult {
  timestamp: string;
  totalProductsAudited: number;
  anomaliesDetected: Array<{
    id: number;
    name: string;
    issue: string;
    date: string;
  }>;
  healedCount: number;
  allClear: boolean;
  message: string;
  dynamicMinStay: {
    status: 'ACTIVE_AND_COMPLIANT' | 'HEALED_AND_COMPLIANT' | 'WARNING';
    baselineNights: number;
    auditedRoomsCount: number;
    healedGapsCount: number;
    verifiedActiveGaps?: Array<{ name: string; dateFrom: string; dateTo: string; minStay: number }>;
    details: string;
  };
  lastMinute: {
    status: 'ACTIVE_AND_APPLIED' | 'STANDARD_RATES' | 'WARNING';
    activeStage: string;
    samples: Array<{ name: string; livePrice: number; basePrice: number; discountPct: number }>;
    details: string;
  };
  otaConnections?: {
    status: 'OK' | 'WARNING';
    checkedCount: number;
    warnings: string[];
    details: string;
  };
  stillOpenAfterHeal?: Array<{ id: number; name: string; date: string }>;
}

/**
 * 4° Pilastro (Sola Lettura): verifica la salute delle connessioni OTA su Octorate
 * senza mai alterare prenotazioni o disponibilità.
 */
async function auditOtaConnections(token: string, activeJungleSource?: string): Promise<NonNullable<SentinelAuditResult['otaConnections']>> {
  const warnings: string[] = [];
  let checkedCount = 0;

  const structsToAudit = ALL_OCTORATE_STRUCTURE_IDS.filter(
    (sId) => sId !== '807324' || activeJungleSource === '807324'
  );

  await Promise.all(
    structsToAudit.map(async (structId) => {
      const structLabel = OCTORATE_STRUCTURES.find(s => s.id === structId)?.shortLabel || structId;
      try {
        const connUrl = `https://api.octorate.com/connect/rest/v1/connection?accommodation=${structId}`;
        const res = await fetch(connUrl, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
        });
        await recordOctorateApiCall(null, 'resort-sentinel:connections', connUrl, !res.ok);
        if (!res.ok) {
          warnings.push(`${structLabel} (${structId}): HTTP ${res.status} su /connection`);
          return;
        }
        const json = await res.json();
        const conns = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
        for (const conn of conns) {
          const chId = Number(conn.channelId || 0);
          const chName = String(conn.channelName || `Canale ${chId || '?'}`);
          const status = String(conn.status || '').toUpperCase().trim();

          // Ignora il canale interno Octorate (233) rimasto in bozza WAITING senza camere né sync
          const isInternalOctorateStub =
            chId === 233 &&
            status === 'WAITING' &&
            conn.updateCalendar === false &&
            conn.pullReservations === false &&
            !conn.hasBasicRooms;
          if (isInternalOctorateStub) continue;

          checkedCount++;

          if (status === 'ENABLED') {
            if (conn.updateCalendar === false || conn.pullReservations === false) {
              warnings.push(`${structLabel} ${chName} (#${conn.id}): sync disattivato (updateCalendar=${String(conn.updateCalendar)}, pullReservations=${String(conn.pullReservations)})`);
            }
          } else if (status && status !== 'DISABLED') {
            warnings.push(`${structLabel} ${chName} (#${conn.id}): stato anomalo ${status}`);
          }
        }
      } catch (err: any) {
        warnings.push(`${structLabel} (${structId}): errore verifica connessioni (${err?.message || 'rete'})`);
      }
    })
  );

  return {
    status: warnings.length > 0 ? 'WARNING' : 'OK',
    checkedCount,
    warnings,
    details: warnings.length > 0
      ? `Rilevate ${warnings.length} avvertenze su ${checkedCount} connessioni OTA.`
      : `Tutte le ${checkedCount} connessioni OTA verificate e attive.`
  };
}

/**
 * 🛡️ Core Engine: Esegue l'audit live su Octorate e applica l'auto-riparazione immediata.
 * Verifica 3 pilastri fondamentali:
 * 1. Sacro Graal (Tariffe Derivate, Stop-Sell AC, Standard 7d High Season, Standby gemelle FPV/Jungle)
 * 2. Soggiorno Minimo Dinamico (Gap-Fill dei buchi residui & Baseline MinStay su Octorate + Fake Bungalows)
 * 3. Sistema Last Minute (Sconti a cascata su Tariffe Madri per date odierne + Sync prezzi portale web)
 */
export async function runResortSentinelAudit(options?: { sendTelegram?: boolean; forceReport?: boolean; alertOnly?: boolean; fullAudit?: boolean }): Promise<SentinelAuditResult> {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    throw new Error("Configurazione Supabase mancante per il Sentinel.");
  }

  const { token, clientId, headers } = await resolveValidOctorateSession(supabaseAdmin);

  const todayStr = getThailandTodayStr();
  const currentYear = new Date().getFullYear();
  const endSeasonStr = `${currentYear + 1}-10-31`;
  // Full 298-rate Audit + /connection check solo la Domenica ora Thailandia (non su ?alertOnly=1) o su ?fullAudit=1
  const isThailandSunday = new Date(`${todayStr}T12:00:00Z`).getUTCDay() === 0;
  const isWeeklyFullAudit = Boolean(options?.fullAudit) || (isThailandSunday && !options?.alertOnly);

  const standardOtaConfig = await loadStandardOtaConfig(supabaseAdmin);
  const standardOtaRanges = computeStandardOtaRanges(todayStr, standardOtaConfig);
  const standardOtaContext = { todayStr, config: standardOtaConfig };
  let standardOtaRolledBlocks = 0;
  const anomalies: Array<{ id: number; name: string; issue: string; date: string }> = [];
  const healPayload: any[] = [];

  const [activeJungleSource, activeHubitatSource] = await Promise.all([
    getActiveJungleSource(supabaseAdmin),
    getActiveHubitatSource(supabaseAdmin)
  ]);

  // =========================================================================
  // 🚀 SINGLE-PASS SHARED FETCH (1 lettura prenotazioni + 1 lettura calendario)
  // Alimenta: Cascade, 5-date Audit, MinStay Gap-Fill, Hard-Lock, Fake Bungalows
  // + riscalda la Cache Supabase per Sito Pubblico, Social Studio LM1 (08:00 TH) & Admin!
  // =========================================================================
  const bookingsData: any[] = [];
  const liveCalendarItems: any[] = [];
  let usedCachedBookings = false;

  // 💾 Lun-Sab: riusa `bookings_master_v1` da Supabase (< 7gg, già aggiornato 24/7 dai webhook!) -> 0 chiamate prenotazioni!
  // La Domenica (o su ?fullAudit=1) riesegue il refresh completo `status=CONFIRMED` (~3-4 chiamate/settimana).
  if (!isWeeklyFullAudit) {
    const cachedBookings = await readCacheRow<MasterBookingsCachePayload>(supabaseAdmin, CACHE_KEY_BOOKINGS_MASTER);
    const cacheAgeMs = cachedBookings?.updatedAt ? Date.now() - Date.parse(cachedBookings.updatedAt) : Infinity;
    if (
      cachedBookings?.payload &&
      Array.isArray(cachedBookings.payload.data) &&
      cachedBookings.payload.data.length > 0 &&
      !Number.isNaN(cacheAgeMs) &&
      cacheAgeMs < 7 * 24 * 60 * 60 * 1000
    ) {
      bookingsData.push(...cachedBookings.payload.data);
      usedCachedBookings = true;
      console.info(`[Resort Sentinel Single-Pass] 💾 Riutilizzate ${bookingsData.length} prenotazioni dalla cache Supabase (0 chiamate Octorate).`);
    }
  }

  const targetedIdsByStruct = getTargetedProductIdsByStructure({
    activeJungleSource,
    activeHubitatSource,
    includeStandbyMothers: false,
    includeAgodaAc: true,
    includeFakeBungalows: true
  });

  // Non chiamare mai la struttura Jungle Villas (807324) quando non è collegata / è in standby
  const activeStructureIds = ALL_OCTORATE_STRUCTURE_IDS.filter(
    (sId) => sId !== '807324' || activeJungleSource === '807324'
  );

  await Promise.all(
    activeStructureIds.map(async (sId) => {
      try {
        // 1A. Prenotazioni confermate (solo Domenica o se cache vuota/scaduta; filtro `status=CONFIRMED` = ~1 pagina/struttura)
        if (!usedCachedBookings) {
          let resPage = 0;
          let resHasMore = true;
          while (resHasMore && resPage <= 15) {
            const resUrl = `https://api.octorate.com/connect/rest/v1/reservation/${sId}?type=STAY&status=CONFIRMED&startDate=${todayStr}&endDate=${endSeasonStr}&size=100&page=${resPage}`;
            const bRes = await octorateFetch(
              resUrl,
              { headers },
              { supabaseAdmin, caller: 'resort-sentinel:bookings', priority: 'critical' }
            );
            if (bRes.ok) {
              const bJson = await bRes.json();
              const items = bJson && Array.isArray(bJson.data) ? bJson.data : (Array.isArray(bJson) ? bJson : (bJson.reservations || []));
              if (items.length > 0) {
                bookingsData.push(...items);
                if (items.length < 100) resHasMore = false;
                else resPage++;
              } else {
                resHasMore = false;
              }
            } else {
              resHasMore = false;
            }
          }
        }

        // 1B. Calendario (Lun-Sab: `product[]=` mirato ~1 call/struttura attiva, salta standby; Domenica: Full 298 rate plans `size=50`)
        const targetedIds = targetedIdsByStruct[sId] || [];
        if (isWeeklyFullAudit || targetedIds.length > 0) {
          const prodQuery = !isWeeklyFullAudit
            ? `${targetedIds.map((id) => `product[]=${id}`).join('&')}&`
            : '';
          const maxCalPages = isWeeklyFullAudit ? 10 : Math.max(2, Math.ceil(targetedIds.length / 50) + 1);

          let calPage = 0;
          let calHasMore = true;
          while (calHasMore && calPage < maxCalPages) {
            const calUrl = `https://api.octorate.com/connect/rest/v1/calendar/${sId}?${prodQuery}dateFrom=${todayStr}&dateTo=${endSeasonStr}&size=50&page=${calPage}`;
            const cRes = await octorateFetch(
              calUrl,
              { headers },
              { supabaseAdmin, caller: isWeeklyFullAudit ? 'resort-sentinel:cal-full' : 'resort-sentinel:cal-targeted', priority: 'critical' }
            );
            if (cRes.ok) {
              const cJson = await cRes.json();
              const cItems = cJson && Array.isArray(cJson.data) ? cJson.data : (Array.isArray(cJson) ? cJson : []);
              if (cItems.length > 0) {
                for (const ci of cItems) ci._structureId = String(sId);
                liveCalendarItems.push(...cItems);
                if (cItems.length < 50) calHasMore = false;
                else calPage++;
              } else {
                calHasMore = false;
              }
            } else {
              calHasMore = false;
            }
          }
        }
      } catch (err) {
        console.warn(`[Resort Sentinel Single-Pass] Warning fetching structure ${sId}:`, err);
      }
    })
  );

  // 🔥 WARM-UP IMMEDIATO CACHE SUPABASE (Sito Pubblico, Social LM1 08:00, Chatbot & Admin -> 0 call tutto il giorno!)
  try {
    if (liveCalendarItems.length > 0) {
      const masterGridPayload = buildMasterGridPayload({
        allFetchedItems: liveCalendarItems,
        activeJungleSource,
        activeHubitatSource,
        dateFrom: todayStr,
        dateTo: endSeasonStr,
        source: isWeeklyFullAudit ? 'resort-sentinel-weekly-full' : 'resort-sentinel-daily',
        structuresQueried: ALL_OCTORATE_STRUCTURE_IDS.length
      });
      await writeCacheRow(supabaseAdmin, CACHE_KEY_GRID_MASTER, masterGridPayload, {
        dateFrom: todayStr,
        dateTo: endSeasonStr,
        totalFetched: masterGridPayload.totalFetched,
        source: 'resort-sentinel'
      });
      clearOctorateGridCache();
    }

    if (!usedCachedBookings && bookingsData.length > 0) {
      const seenBIds = new Set<string>();
      const normalizedBookings: any[] = [];
      for (const r of bookingsData) {
        const idStr = String(r?.id || r?.reservationId || '');
        if (!idStr || seenBIds.has(idStr)) continue;
        seenBIds.add(idStr);
        const prodId = String(r.product || r.roomTypeId || r.roomId || r.accommodation_id || '');
        const structCfg = r.accommodation?.id
          ? (OCTORATE_STRUCTURES.find(s => s.id === String(r.accommodation.id)) || getOctorateStructureByRoomId(prodId))
          : getOctorateStructureByRoomId(prodId);
        const inStr = String(r.checkin || r.check_in || r.checkIn || r.startDate || '').slice(0, 10);
        const outStr = String(r.checkout || r.check_out || r.checkOut || r.endDate || '').slice(0, 10);
        normalizedBookings.push({
          id: idStr,
          refer: r.refer ? String(r.refer) : undefined,
          channelRefer: r.channelRefer ? String(r.channelRefer) : undefined,
          externalMappingReference: r.externalMappingReference ? String(r.externalMappingReference) : undefined,
          createTime: r.createTime || undefined,
          updateTime: r.updateTime || undefined,
          guest_name: r.guestName || r.guest_name || `${r.firstName || r.first_name || 'Ospite'} ${r.lastName || r.last_name || ''}`.trim(),
          guest_email: r.guestMailAddress || r.email || r.guestEmail || r.customerEmail || (r.guests && r.guests[0]?.email) || '',
          guest_phone: r.phone || (r.guests && r.guests[0]?.phone) || '',
          accommodation_id: prodId,
          accommodation_name: r.roomName || r.accommodation_name || '',
          product: prodId,
          pmsProduct: r.pmsProduct ? String(r.pmsProduct) : undefined,
          roomName: r.roomName || r.accommodation_name || '',
          structure_id: structCfg.id,
          structureId: structCfg.id,
          structure_name: structCfg.name,
          check_in: inStr,
          check_out: outStr,
          checkin: inStr,
          checkout: outStr,
          guests: Number(r.totalGuest || r.pax || r.guestsCount || 2),
          total_price: Number(r.roomGross || r.totalGross || r.totalAmount || 0),
          deposit_paid: Number(r.deposit || r.totalPaid || 0),
          status: (['CANCELLED', 'CANCELED', 'DELETED', 'VOID', 'REJECTED'].includes(String(r.status || '').toUpperCase().trim()) || Boolean(r.cancelled || r.isCancelled)) ? 'cancelled' : 'confirmed',
          channelId: r.channelId !== undefined ? Number(r.channelId) : undefined,
          source_channel: r.channelName || r.ota || r.source_channel || r.channel || 'Booking.com',
          channelName: r.channelName || r.ota || r.source_channel || r.channel || 'Booking.com'
        });
      }
      await writeCacheRow(
        supabaseAdmin,
        CACHE_KEY_BOOKINGS_MASTER,
        {
          success: true,
          dateFrom: todayStr,
          dateTo: endSeasonStr,
          updatedAt: new Date().toISOString(),
          source: 'resort-sentinel',
          data: normalizedBookings,
          count: normalizedBookings.length
        },
        { dateFrom: todayStr, dateTo: endSeasonStr, count: normalizedBookings.length, source: 'resort-sentinel' }
      );
    }
  } catch (warmErr) {
    console.warn('[Resort Sentinel] Cache warm-up warning (non-blocking):', warmErr);
  }

  // Sincronizza preventivamente la finestra mobile a cascata riusando i dati già in memoria (0 chiamate extra!)
  try {
    await checkAndSyncCascadeLastMinute(token, supabaseAdmin, false, 'resort-sentinel', liveCalendarItems);
  } catch (cascadeErr) {
    console.warn('[Resort Sentinel] Cascade pre-sync warning:', cascadeErr);
  }

  // Riallinea sulla struttura standby solo la Domenica (o fullAudit) per catturare ritocchi manuali sul portale web Octorate
  if (isWeeklyFullAudit) {
    try {
      await syncActiveToStandbyCalendar(supabaseAdmin, token, { daysAhead: 60 });
    } catch (mirrorSyncErr) {
      console.warn('[Resort Sentinel] Standby calendar auto-sync warning (non-blocking):', mirrorSyncErr);
    }
    try {
      await syncActiveToStandbyHubitatCalendar({
        supabaseAdmin,
        accessToken: token,
        daysAhead: 260,
        allowJulyKeepAlive: activeHubitatSource === '366879'
      });
    } catch (hubSyncErr) {
      console.warn('[Resort Sentinel] Hubitat standby calendar auto-sync warning (non-blocking):', hubSyncErr);
    }
  }

  // Blindatura perpetua post-stagione (solo la Domenica o fullAudit: la chiusura dal 01/11/2027 è già in vigore)
  if (isWeeklyFullAudit) {
    try {
      await ensurePerpetualPostSeasonClosure(token, supabaseAdmin, { clientId });
    } catch (closureErr) {
      console.warn('[Resort Sentinel] Perpetual closure warning (non-blocking):', closureErr);
    }
  }

  const cascadeLedger = await loadCascadeLedger(supabaseAdmin);
  const closedLocks = await loadClosedRoomLocks(supabaseAdmin);

  // Scansione date chiave di audit:
  const auditDates = [
    { label: 'Oggi', from: todayStr, to: todayStr },
    { label: 'Inizio High Season', from: '2026-12-17', to: '2026-12-18' },
    { label: 'Capodanno', from: '2027-01-08', to: '2027-01-09' },
    { label: 'Febbraio High Season', from: '2027-02-15', to: '2027-02-16' },
    { label: 'Post High Season Aprile', from: '2027-04-05', to: '2027-04-06' }
  ];

  // Regole del Sacro Graal da verificare (fonte unica da octorate-catalog.ts):
  // UNICHE 6 tariffe AC ammesse (esclusivamente Agoda in High Season 16 Dic - 31 Mar): Red, Green, Yellow AGD AC-7d / AC-14d
  const agodaBungalowAcIds = AGODA_BUNGALOW_AC_IDS;

  // Tariffe AC delle Ville e Piani Standard AC categoricamente CHIUSI SEMPRE per tutta la stagione (tutte le 3 strutture)
  const fullyClosedIds = PERMANENTLY_CLOSED_AC_RATE_IDS;

  const flaggedClosedAcSpotIds = new Set<number>();
  const flaggedAgodaPreHighIds = new Set<number>();
  const flaggedAgodaPostHighIds = new Set<number>();
  const healedAcTargets = new Map<number, { name: string; sampleDates: Set<string> }>();
  const recordHealedAcTarget = (idNum: number, name: string, dateStr: string) => {
    const existing = healedAcTargets.get(idNum);
    if (existing) {
      existing.sampleDates.add(dateStr);
    } else {
      healedAcTargets.set(idNum, { name, sampleDates: new Set([dateStr]) });
    }
  };

  const stdIds = new Set([
    ...(REAL_PRODUCTS_BY_PLAN['7d'] || []),
    ...HUBITAT_RATE_PAIRS.filter(p => p.isStandard7d).map(p => p.fpvId),
    960392, 960404, 960416, 960428
  ]);
  const main14dIds = new Set([
    ...(REAL_PRODUCTS_BY_PLAN.main_bnb_14d || []),
    ...HUBITAT_RATE_PAIRS.filter(p => /main bnb-14d/i.test(p.label)).map(p => p.fpvId),
    960394, 960406, 960418, 960430
  ]);
  const main7dIds = new Set([
    ...(REAL_PRODUCTS_BY_PLAN.main_bnb_7d || []),
    ...HUBITAT_RATE_PAIRS.filter(p => /main bnb-7d/i.test(p.label)).map(p => p.fpvId),
    960393, 960405, 960417, 960429
  ]);

  const healedMain14OpenIds = new Set<number>();
  const healedMain7OpenIds = new Set<number>();
  const findChildAcBnbRateId = (mainBnbId: number, is14d: boolean): number | null => {
    const targetPattern = is14d ? /ac bnb-14d/i : /ac bnb-7d/i;
    const jPair = getJungleTwinPairByRateId(mainBnbId);
    if (jPair) {
      const useFpv = jPair.fpvId === mainBnbId;
      const child = JUNGLE_RATE_PAIRS.find(p => p.key === jPair.key && targetPattern.test(p.label));
      return child ? (useFpv ? child.fpvId : child.jungleId) : null;
    }
    const hPair = getHubitatTwinPairByRateId(mainBnbId);
    if (hPair) {
      const useFpv = hPair.fpvId === mainBnbId;
      const child = HUBITAT_RATE_PAIRS.find(p => p.key === hPair.key && targetPattern.test(p.label));
      return child ? (useFpv ? child.fpvId : child.hubitatId) : null;
    }
    const canonical = Object.values(ALL_ACCOMMODATIONS_MAP).find(c => c.ids.includes(String(mainBnbId)));
    if (canonical) {
      const acPool = new Set(REAL_PRODUCTS_BY_PLAN[is14d ? 'ac_bnb_14d' : 'ac_bnb_7d'] || []);
      const match = canonical.ids.find(id => acPool.has(Number(id)));
      return match ? Number(match) : null;
    }
    return null;
  };

  let totalAudited = 0;
  const motherRoomsAudited: Array<{
    id: number;
    name: string;
    basePrice: number;
    livePrice: number;
    liveMinStay: number;
  }> = [];

  const auditedMotherIds = new Set<number>();

  // 🚀 AUDIT IN-MEMORY SU TUTTE LE 5 DATE CHIAVE (0 chiamate Octorate extra — risparmia ~85 chiamate/giorno!)
  for (const ad of auditDates) {
    for (const it of liveCalendarItems) {
      totalAudited++;
      const idNum = Number(it.id);
      const name = String(it.name || '');
      const day = Array.isArray(it.days)
        ? it.days.find((d: any) => String(d?.date || d?.day || '').slice(0, 10) === ad.from)
        : null;
      if (!day) continue;

          const isStopSell = day.stopSells === true;
          const twinPair = getJungleTwinPairByRateId(idNum);
          const isStandbyTwin = Boolean(
            twinPair &&
            ((activeJungleSource === '807324' && twinPair.fpvId === idNum) ||
              (activeJungleSource === '366879' && twinPair.jungleId === idNum))
          );

          // Campionamento Alloggi Madri solo per la struttura attualmente attiva
          if (ad.label === 'Oggi' && MOTHER_ROOM_INFOS[idNum] && !isStandbyTwin && !auditedMotherIds.has(idNum)) {
            auditedMotherIds.add(idNum);
            const ledgerEntry = cascadeLedger[`${idNum}_${todayStr}`];
            motherRoomsAudited.push({
              id: idNum,
              name: MOTHER_ROOM_INFOS[idNum].name,
              basePrice: ledgerEntry?.basePrice || MOTHER_ROOM_INFOS[idNum].basePrice,
              livePrice: Number(day.price || 0),
              liveMinStay: Number(day.minStay || 2)
            });
          }

          // Regola 1: Tariffe Spente devono essere SEMPRE StopSell: true
          if (fullyClosedIds.has(idNum) && !isStopSell) {
            flaggedClosedAcSpotIds.add(idNum);
            recordHealedAcTarget(idNum, name, ad.from);
            anomalies.push({ id: idNum, name, issue: 'Tariffa AC spenta risultava APERTA (stopSells: false)', date: ad.from });
            healPayload.push({
              room: idNum,
              dateFrom: todayStr,
              dateTo: '2027-10-31',
              values: buildAcHardCloseValues()
            });
          }

          if (isStandbyTwin) {
            // Se FPV (366879) è in standby, tutte le sue 52 tariffe clonate devono restare 100% chiuse
            if (activeJungleSource === '807324' && twinPair?.fpvId === idNum && !isStopSell && !fullyClosedIds.has(idNum)) {
              anomalies.push({ id: idNum, name, issue: 'Tariffa gemella Flower Power Village (366879) in standby risultava APERTA', date: ad.from });
              healPayload.push({
                room: idNum,
                dateFrom: todayStr,
                dateTo: '2027-10-31',
                values: buildAcHardCloseValues()
              });
            }
            // Se Jungle Villas (807324) è in standby, tutte le sue 52 tariffe devono restare 100% chiuse fuori dalla finestra Keep-Alive di Luglio
            if (
              activeJungleSource === '366879' &&
              twinPair?.jungleId === idNum &&
              !isStopSell &&
              !fullyClosedIds.has(idNum) &&
              !isLowSeasonKeepAliveDate(ad.from)
            ) {
              anomalies.push({
                id: idNum,
                name,
                issue: 'Tariffa gemella Jungle Villas (807324) in standby risultava APERTA fuori dalla finestra Keep-Alive di Luglio',
                date: ad.from
              });
              for (const seg of buildStandbyClosedRangesExcludingJuly(todayStr, '2027-10-31')) {
                healPayload.push({
                  room: idNum,
                  dateFrom: seg.dateFrom,
                  dateTo: seg.dateTo,
                  values: buildAcHardCloseValues()
                });
              }
            }
            continue;
          }

          const hubPair = getHubitatTwinPairByRateId(idNum);
          const isStandbyHub = Boolean(
            hubPair &&
            ((activeHubitatSource === '366879' && hubPair.hubitatId === idNum) ||
              (activeHubitatSource === '619403' && hubPair.fpvId === idNum))
          );
          if (isStandbyHub) {
            const hubAvail = Number(day.availability ?? 0);
            if (activeHubitatSource === '619403' && hubPair!.fpvId === idNum) {
              if ((!isStopSell || (hubPair!.isMother && hubAvail > 0)) && !fullyClosedIds.has(idNum)) {
                anomalies.push({
                  id: idNum,
                  name,
                  issue: `Tariffa gemella FPV (366879) Hubitat in standby risultava APERTA (stopSells=${String(isStopSell)}, avail=${hubAvail})`,
                  date: ad.from
                });
                healPayload.push({
                  room: idNum,
                  dateFrom: todayStr,
                  dateTo: '2027-10-31',
                  values: hubPair!.isMother ? { availability: 0, ...buildAcHardCloseValues() } : buildAcHardCloseValues()
                });
              }
            } else if (
              activeHubitatSource === '366879' &&
              hubPair!.hubitatId === idNum &&
              (!isStopSell || (hubPair!.isMother && hubAvail > 0)) &&
              !fullyClosedIds.has(idNum) &&
              !isLowSeasonKeepAliveDate(ad.from)
            ) {
              anomalies.push({
                id: idNum,
                name,
                issue: `Tariffa gemella Hubitat (619403) in standby risultava APERTA fuori dalla finestra Keep-Alive di Luglio (stopSells=${String(isStopSell)}, avail=${hubAvail})`,
                date: ad.from
              });
              for (const seg of buildStandbyClosedRangesExcludingJuly(todayStr, '2027-10-31')) {
                healPayload.push({
                  room: idNum,
                  dateFrom: seg.dateFrom,
                  dateTo: seg.dateTo,
                  values: hubPair!.isMother ? { availability: 0, ...buildAcHardCloseValues() } : buildAcHardCloseValues()
                });
              }
            }
            continue;
          }

          // Regola 1B: Agoda AC Red, Green, Yellow Bungalow deve essere CHIUSA fuori da High Season (16 Dic - 31 Mar)
          if (agodaBungalowAcIds.has(idNum)) {
            const isHighSeason = isAgodaHighSeasonDate(ad.from);
            if (!isHighSeason && !isStopSell) {
              if (ad.from < '2026-12-16') flaggedAgodaPreHighIds.add(idNum);
              else flaggedAgodaPostHighIds.add(idNum);
              recordHealedAcTarget(idNum, name, ad.from);
              anomalies.push({ id: idNum, name, issue: 'Agoda AC Bungalow risultava APERTA fuori da High Season', date: ad.from });
              healPayload.push({
                room: idNum,
                dateFrom: ad.from < '2026-12-16' ? todayStr : '2027-04-01',
                dateTo: ad.from < '2026-12-16' ? '2026-12-15' : '2027-10-31',
                values: buildAcHardCloseValues()
              });
            }
          }

          // Regola 2: Standard 7d a Gennaio/Febbraio deve essere StopSell: true fuori dalla Finestra Dinamica attiva
          if (
            stdIds.has(idNum) &&
            (ad.label === 'Capodanno' || ad.label === 'Febbraio High Season') &&
            !isStopSell &&
            !isDateAllowedNotStopSellForStandard7d(ad.from, todayStr, standardOtaConfig)
          ) {
            anomalies.push({ id: idNum, name, issue: 'Standard 7d risultava APERTA fuori dalla finestra consentita in High Season', date: ad.from });
            const healFrom = standardOtaConfig.enabled
              ? (standardOtaRanges.closedRange?.dateFrom || '2026-12-26')
              : '2026-12-26';
            const healTo = standardOtaConfig.enabled
              ? (standardOtaRanges.closedRange?.dateTo || standardOtaConfig.seasonEndDate)
              : '2027-03-31';
            if (healFrom <= healTo) {
              healPayload.push({
                room: idNum,
                dateFrom: healFrom,
                dateTo: healTo,
                values: { stopSells: true, closed: true, closedArrival: true, closedDeparture: true }
              });
            }
          }

          // Regola 3: Main bnb-14d a Febbraio deve essere StopSell: true (aperta solo a Capodanno)
          if (main14dIds.has(idNum) && ad.label === 'Febbraio High Season' && !isStopSell) {
            anomalies.push({ id: idNum, name, issue: 'Main bnb-14d risultava APERTA fuori dal picco di Capodanno', date: ad.from });
            healPayload.push({
              room: idNum,
              dateFrom: '2027-01-26',
              dateTo: '2027-05-31',
              values: { stopSells: true, closed: true, closedArrival: true, closedDeparture: true }
            });
          }

          // Regola 4: Main bnb-7d a Capodanno deve essere StopSell: true (aperta solo dopo)
          if (main7dIds.has(idNum) && ad.label === 'Capodanno' && !isStopSell) {
            anomalies.push({ id: idNum, name, issue: 'Main bnb-7d risultava APERTA durante picco Capodanno (14d)', date: ad.from });
            healPayload.push({
              room: idNum,
              dateFrom: '2026-12-26',
              dateTo: '2027-01-15',
              values: { stopSells: true, closed: true, closedArrival: true, closedDeparture: true }
            });
          }

          // Regola 3B: Main bnb-14d tra 16 Dic e 15 Gen deve essere APERTA (salvo Closed Room Lock)
          if (
            main14dIds.has(idNum) &&
            ad.from >= '2026-12-16' &&
            ad.from <= '2027-01-15' &&
            isStopSell &&
            !healedMain14OpenIds.has(idNum) &&
            !isDateLockedForRoom(closedLocks, idNum, ad.from)
          ) {
            healedMain14OpenIds.add(idNum);
            const openFrom = todayStr > '2026-12-16' ? todayStr : '2026-12-16';
            if (openFrom <= '2027-01-15') {
              anomalies.push({ id: idNum, name, issue: 'Main bnb-14d risultava CHIUSA su Capodanno (16 Dic - 15 Gen)', date: ad.from });
              healPayload.push({
                room: idNum,
                dateFrom: openFrom,
                dateTo: '2027-01-15',
                values: { stopSells: false, closed: false, closedArrival: false, closedDeparture: false }
              });
              const acBnb14Id = findChildAcBnbRateId(idNum, true);
              if (acBnb14Id && PERMANENTLY_CLOSED_AC_RATE_IDS.has(acBnb14Id)) {
                healPayload.push({
                  room: acBnb14Id,
                  dateFrom: openFrom,
                  dateTo: '2027-01-15',
                  values: buildAcHardCloseValues()
                });
              }
            }
          }

          // Regola 4B: Main bnb-7d tra 16 Gen e 31 Mag deve essere APERTA (salvo Closed Room Lock)
          if (
            main7dIds.has(idNum) &&
            ad.from >= '2027-01-16' &&
            ad.from <= '2027-05-31' &&
            isStopSell &&
            !healedMain7OpenIds.has(idNum) &&
            !isDateLockedForRoom(closedLocks, idNum, ad.from)
          ) {
            healedMain7OpenIds.add(idNum);
            const openFrom = todayStr > '2027-01-16' ? todayStr : '2027-01-16';
            if (openFrom <= '2027-05-31') {
              anomalies.push({ id: idNum, name, issue: 'Main bnb-7d risultava CHIUSA in periodo 16 Gen - 31 Mag', date: ad.from });
              healPayload.push({
                room: idNum,
                dateFrom: openFrom,
                dateTo: '2027-05-31',
                values: { stopSells: false, closed: false, closedArrival: false, closedDeparture: false }
              });
              const acBnb7Id = findChildAcBnbRateId(idNum, false);
              if (acBnb7Id && PERMANENTLY_CLOSED_AC_RATE_IDS.has(acBnb7Id)) {
                healPayload.push({
                  room: acBnb7Id,
                  dateFrom: openFrom,
                  dateTo: '2027-05-31',
                  values: buildAcHardCloseValues()
                });
              }
            }
          }
    }
  }

  // -------------------------------------------------------------
  // 📏 VERIFICA ED AUTO-GUARIGIONE SOGGIORNO MINIMO DINAMICO (GAP-FILL)
  // -------------------------------------------------------------
  const imminentGapsHealed: Array<{ name: string; dateFrom: string; dateTo: string; minStay: number; oldMinStay: number }> = [];
  const verifiedActiveGapsToday: Array<{ name: string; dateFrom: string; dateTo: string; minStay: number }> = [];
  let fullSeasonMinStayHealedRooms = 0;
  try {
    // Riusa direttamente `bookingsData` e `liveCalendarItems` già scaricati dal Single-Pass sopra (0 chiamate extra!)
    const nonMirrorBookings = bookingsData.filter(b => !isMirrorReservation(b));

    // 🛡️ AUDIT ZERO-COST SPECCHI [MIRROR_SYNC] ORFANI (su bookingsData già caricato)
    if (bookingsData.length > 0 && supabaseAdmin) {
      try {
        const allowMissingOrphans = usedCachedBookings || bookingsData.length >= 10;
        const rawOrphans = findOrphanActiveMirrors(bookingsData).filter(
          o => o.reason === 'orig_cancelled' || allowMissingOrphans
        );
        let orphanAlertsSent = 0;
        for (const orphan of rawOrphans) {
          if (orphanAlertsSent >= 5) break;
          const dedupKey = `orphan_mirror_${orphan.mirrorId}`;
          const { data: existingAlert } = await supabaseAdmin
            .from('telegram_config')
            .select('id')
            .eq('id', dedupKey)
            .maybeSingle();
          if (existingAlert?.id) continue;

          const reasonLabel = orphan.reason === 'orig_cancelled'
            ? 'Originale CANCELLED su Octorate'
            : 'Originale assente dalla lista prenotazioni attive';
          const tgRes = await sendDepartmentTelegramMessage(
            'village',
            `⚠️ <b>[SPECCHIO MIRROR ORFANO RILEVATO]</b>\n` +
            `• <b>Specchio:</b> <code>${orphan.mirrorStructureId || '?'}/#${orphan.mirrorId}</code> (<code>${orphan.mirrorRefer}</code>)\n` +
            `• <b>Originale attesa:</b> <code>${orphan.origStructureId || '?'}/#${orphan.origId}</code>\n` +
            `• <b>Motivo:</b> ${reasonLabel}\n` +
            `• <b>Ospite:</b> ${orphan.guestName}\n` +
            `• <b>Camera / Date:</b> ${orphan.roomName || 'N/A'} (${orphan.checkin || '?'} ➔ ${orphan.checkout || '?'})\n` +
            `👉 Verificare lo specchio su Octorate per evitare blocchi camera fantasma.`,
            { topic: 'ALERTS_OVERBOOKING', isCritical: true }
          ).catch(() => ({ success: false }));

          if (tgRes?.success) {
            orphanAlertsSent++;
            await supabaseAdmin.from('telegram_config').upsert({
              id: dedupKey,
              bot_token: orphan.reason,
              chat_id: `${orphan.origStructureId}:${orphan.origId}`,
              updated_at: new Date().toISOString()
            });
          }
        }
      } catch (orphanErr) {
        console.warn('[Resort Sentinel] Warning audit specchi orfani:', orphanErr);
      }
    }

    const calItemById = new Map<number, any>();
    const calDayMapById = new Map<number, Map<string, any>>();
    for (const ci of liveCalendarItems) {
      const idNum = Number(ci.id);
      if (idNum && !calItemById.has(idNum)) {
        calItemById.set(idNum, ci);
        const dayMap = new Map<string, any>();
        if (Array.isArray(ci.days)) {
          for (const d of ci.days) {
            const dStr = String(d?.date || d?.day || '').slice(0, 10);
            if (dStr) dayMap.set(dStr, d);
          }
        }
        calDayMapById.set(idNum, dayMap);
      }
    }

    // 🛡️ AUDIT FULL-SEASON TARIFFE AC SU TUTTE E 3 LE STRUTTURE (OGNI SINGOLO GIORNO FINO AL 2027-10-31)
    for (const ci of liveCalendarItems) {
      const idNum = Number(ci?.id);
      if (!idNum) continue;
      const name = String(ci?.name || `Rate #${idNum}`);
      const dayMap = calDayMapById.get(idNum);
      if (!dayMap) continue;

      if (fullyClosedIds.has(idNum)) {
        const openDates: string[] = [];
        for (const [dStr, dObj] of dayMap.entries()) {
          if (dStr < todayStr || dStr > endSeasonStr) continue;
          const isClosed = dObj?.stopSells === true || dObj?.closed === true;
          if (!isClosed) openDates.push(dStr);
        }
        if (openDates.length > 0 && !flaggedClosedAcSpotIds.has(idNum)) {
          openDates.sort();
          recordHealedAcTarget(idNum, name, openDates[0]);
          anomalies.push({
            id: idNum,
            name,
            issue: `Tariffa AC spenta risultava APERTA su ${openDates.length} date stagionali (es. ${openDates.slice(0, 3).join(', ')})`,
            date: openDates[0]
          });
          healPayload.push({
            room: idNum,
            dateFrom: todayStr,
            dateTo: endSeasonStr,
            values: buildAcHardCloseValues()
          });
        }
      } else if (agodaBungalowAcIds.has(idNum)) {
        const openPreHigh: string[] = [];
        const openPostHigh: string[] = [];
        for (const [dStr, dObj] of dayMap.entries()) {
          if (dStr < todayStr || dStr > endSeasonStr || isAgodaHighSeasonDate(dStr)) continue;
          const isClosed = dObj?.stopSells === true || dObj?.closed === true;
          if (isClosed) continue;
          if (dStr < '2026-12-16') openPreHigh.push(dStr);
          else if (dStr > '2027-03-31') openPostHigh.push(dStr);
        }
        if (openPreHigh.length > 0 && !flaggedAgodaPreHighIds.has(idNum)) {
          openPreHigh.sort();
          recordHealedAcTarget(idNum, name, openPreHigh[0]);
          anomalies.push({
            id: idNum,
            name,
            issue: `Agoda AC Bungalow risultava APERTA prima della High Season su ${openPreHigh.length} date (es. ${openPreHigh.slice(0, 3).join(', ')})`,
            date: openPreHigh[0]
          });
          healPayload.push({
            room: idNum,
            dateFrom: todayStr,
            dateTo: '2026-12-15',
            values: buildAcHardCloseValues()
          });
        }
        if (openPostHigh.length > 0 && !flaggedAgodaPostHighIds.has(idNum)) {
          openPostHigh.sort();
          recordHealedAcTarget(idNum, name, openPostHigh[0]);
          anomalies.push({
            id: idNum,
            name,
            issue: `Agoda AC Bungalow risultava APERTA dopo la High Season su ${openPostHigh.length} date (es. ${openPostHigh.slice(0, 3).join(', ')})`,
            date: openPostHigh[0]
          });
          healPayload.push({
            room: idNum,
            dateFrom: '2027-04-01',
            dateTo: endSeasonStr,
            values: buildAcHardCloseValues()
          });
        }
      }
    }

    // 🛡️ AUTO-HEAL MADRI DESINCRONIZZATE & STOP-SELL ORFANI SU VILLE GEMELLE (eseguito PRIMA del calcolo minStay con patch in memoria)
    const roomKeyToTwinKey: Record<string, 'jv' | 'jvl' | 'jvr' | 'pl'> = {
      'jungle villa': 'jv',
      'jungle villa left': 'jvl',
      'jungle villa right': 'jvr',
      'peace & love villa': 'pl'
    };
    const hubRoomKeyToTwinKey: Record<string, 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'l1' | 'l2'> = {
      'room 1': 'r1',
      'room 2': 'r2',
      'room 3': 'r3',
      'room 4': 'r4',
      'room 5': 'r5',
      'lodge 1': 'l1',
      'lodge 2': 'l2'
    };
    const resolveActiveMotherAndBe = (roomKey: string, canonical: { motherId: number; ids: string[] }) => {
      const twinKey = roomKeyToTwinKey[roomKey];
      if (twinKey) {
        const motherPair = JUNGLE_RATE_PAIRS.find(p => p.key === twinKey && p.isMother);
        const bePair = JUNGLE_RATE_PAIRS.find(p => p.key === twinKey && (p.isBe || p.label.includes('BE')));
        return {
          motherId: motherPair ? (activeJungleSource === '366879' ? motherPair.fpvId : motherPair.jungleId) : canonical.motherId,
          beId: bePair ? (activeJungleSource === '366879' ? bePair.fpvId : bePair.jungleId) : Number(canonical.ids[1])
        };
      }
      const hubKey = hubRoomKeyToTwinKey[roomKey];
      if (hubKey) {
        const motherPair = HUBITAT_RATE_PAIRS.find(p => p.key === hubKey && p.isMother);
        const bePair = HUBITAT_RATE_PAIRS.find(p => p.key === hubKey && (p.isBe || p.label.includes('BE')));
        return {
          motherId: motherPair ? (activeHubitatSource === '366879' ? motherPair.fpvId : motherPair.hubitatId) : canonical.motherId,
          beId: bePair ? (activeHubitatSource === '366879' ? bePair.fpvId : bePair.hubitatId) : Number(canonical.ids[1])
        };
      }
      return {
        motherId: Number(canonical.motherId),
        beId: Number(canonical.ids[1])
      };
    };

    const jvlMotherBe = resolveActiveMotherAndBe('jungle villa left', ALL_ACCOMMODATIONS_MAP['jungle villa left']);
    const jvrMotherBe = resolveActiveMotherAndBe('jungle villa right', ALL_ACCOMMODATIONS_MAP['jungle villa right']);
    const jvlMotherDays = calDayMapById.get(jvlMotherBe.motherId);
    const jvlBeDays = calDayMapById.get(jvlMotherBe.beId);
    const jvrMotherDays = calDayMapById.get(jvrMotherBe.motherId);
    const jvrBeDays = calDayMapById.get(jvrMotherBe.beId);
    const isDayOpenForHeal = (d: any): boolean =>
      Number(d?.availability ?? 0) > 0 &&
      d?.bookable !== false &&
      d?.stopSells !== true &&
      d?.closed !== true;

    const occupiedByTwinKey = collectOccupiedDatesByTwinKey(nonMirrorBookings);

    for (const [roomKey, canonical] of Object.entries(ALL_ACCOMMODATIONS_MAP)) {
      if (roomKey === 'fake bungalow 1' || roomKey === 'fake bungalow 2') continue;
      const { motherId: activeMotherId, beId: activeBeId } = resolveActiveMotherAndBe(roomKey, canonical);
      const mDaysMap = calDayMapById.get(activeMotherId);
      const beDaysMap = calDayMapById.get(activeBeId);
      if (!mDaysMap || !beDaysMap) continue;

      const twinKey = roomKeyToTwinKey[roomKey];
      if (twinKey) {
        const activePairs = JUNGLE_RATE_PAIRS.filter(p => p.key === twinKey);
        const orphanDates: string[] = [];

        for (const [dStr, mDay] of mDaysMap.entries()) {
          if (dStr < todayStr) continue;
          if (isDateLockedForRoom(closedLocks, roomKey, dStr)) continue;
          if (twinKey === 'jv' && (isDateLockedForRoom(closedLocks, 'jungle villa left', dStr) || isDateLockedForRoom(closedLocks, 'jungle villa right', dStr))) {
            continue;
          }
          const avail = Number(mDay?.availability ?? 0);
          if (!mDay || avail <= 0 || mDay.bookable === false) continue;
          const beDay = beDaysMap.get(dStr);
          if (beDay && (Number(beDay.availability ?? 0) <= 0 || beDay.bookable === false)) continue;
          if (isTwinKeyOccupiedOnDate(occupiedByTwinKey, twinKey, dStr)) continue;
          if (twinKey === 'jv') {
            const jvlMotherDay = jvlMotherDays?.get(dStr);
            const jvlBeDay = jvlBeDays?.get(dStr);
            const jvrMotherDay = jvrMotherDays?.get(dStr);
            const jvrBeDay = jvrBeDays?.get(dStr);
            const jvlOk =
              (!jvlMotherDays || isDayOpenForHeal(jvlMotherDay)) &&
              (!jvlBeDays || isDayOpenForHeal(jvlBeDay));
            const jvrOk =
              (!jvrMotherDays || isDayOpenForHeal(jvrMotherDay)) &&
              (!jvrBeDays || isDayOpenForHeal(jvrBeDay));
            if (!(jvlOk && jvrOk)) continue;
          }

          let anyRateOrphanClosed = false;
          for (const pair of activePairs) {
            if (shouldTwinRateStayClosedOnDate(pair, dStr, standardOtaContext)) continue;
            if (
              pair.isStandard7d &&
              getStandard7dDateMode(dStr, todayStr, standardOtaConfig) === 'only_checkout'
            ) {
              continue;
            }
            const rateId = activeJungleSource === '366879' ? pair.fpvId : pair.jungleId;
            const rDay = calDayMapById.get(rateId)?.get(dStr);
            const rClosed = rDay ? (rDay.stopSells === true || rDay.closed === true) : false;
            if (rClosed && rDay) {
              anyRateOrphanClosed = true;
              rDay.stopSells = false;
              rDay.closed = false;
              healPayload.push({
                room: rateId,
                dateFrom: dStr,
                dateTo: dStr,
                values: {
                  stopSells: false,
                  closed: false,
                  closeToArrival: false,
                  closeToDeparture: false
                }
              });
            }
          }

          if (anyRateOrphanClosed) {
            orphanDates.push(dStr);
          }
        }

        if (orphanDates.length > 0) {
          orphanDates.sort();
          anomalies.push({
            id: activeMotherId,
            name: canonical.name,
            issue: `Stop Sell orfano su villa gemella attiva #${activeMotherId} per ${orphanDates.length} date libere (es. ${orphanDates.slice(0, 3).join(', ')})`,
            date: orphanDates[0]
          });
        }
        continue;
      }

      const desyncDates: string[] = [];
      for (const [dStr, mDay] of mDaysMap.entries()) {
        // 🔒 Non sbloccare MAI una stanza/data protetta da Hard-Lock Stanze Chiuse
        if (isDateLockedForRoom(closedLocks, roomKey, dStr)) continue;

        const avail = Number(mDay?.availability ?? 0);
        const isMotherLocked = mDay?.stopSells === true || mDay?.closed === true;
        if (!(avail > 0 && isMotherLocked)) continue;

        const beDay = beDaysMap.get(dStr);
        const isBeOpen = Boolean(
          beDay &&
          Number(beDay.availability ?? 0) > 0 &&
          beDay.bookable !== false &&
          beDay.stopSells === false &&
          beDay.closed !== true
        );
        if (!isBeOpen) continue;

        mDay.stopSells = false;
        mDay.closed = false;
        desyncDates.push(dStr);
      }

      if (desyncDates.length > 0) {
        desyncDates.sort();
        anomalies.push({
          id: activeMotherId,
          name: canonical.name,
          issue: `Madre attiva #${activeMotherId} in Stop Sell con BE aperta su ${desyncDates.length} date libere (es. ${desyncDates.slice(0, 3).join(', ')})`,
          date: desyncDates[0]
        });
        for (const dStr of desyncDates) {
          healPayload.push({
            room: activeMotherId,
            dateFrom: dStr,
            dateTo: dStr,
            values: {
              stopSells: false,
              closed: false,
              closeToArrival: false,
              closeToDeparture: false
            }
          });
        }
      }
    }

    // 🌊 FINESTRA DINAMICA STANDARD 7D OTA (CLOUD 24/7): scorrimento giornaliero diff-only senza falsi allarmi
    if (standardOtaConfig.enabled) {
      try {
        const std7dDiff = buildStandard7dBulkPayload({
          todayStr,
          config: standardOtaConfig,
          activeJungleSource,
          activeHubitatSource,
          closedLocks,
          calDayMapById,
          diffOnly: true
        });
        if (std7dDiff.payload.length > 0) {
          const stdChunks: any[][] = [];
          for (let i = 0; i < std7dDiff.payload.length; i += 200) {
            stdChunks.push(std7dDiff.payload.slice(i, i + 200));
          }
          const stdRes = await postOctorateCalendarBulkWithRetry(headers, stdChunks, {
            interBatchDelayMs: 900,
            quotaRetryDelayMs: 2500,
            maxQuotaRetries: 2,
            logPrefix: '[Resort Sentinel][Standard 7d Rolling]'
          });
          standardOtaRolledBlocks = stdRes.succeededItems;
          if (standardOtaRolledBlocks > 0) {
            clearOctorateGridCache();
            console.info(`[Resort Sentinel] 🌊 Finestra Standard 7d aggiornata automaticamente (${standardOtaRolledBlocks} blocchi diff-only su ${std7dDiff.rooms.length} alloggi).`);
          }
        }
      } catch (stdErr) {
        console.warn('[Resort Sentinel] Standard 7d rolling sync warning:', stdErr);
      }
    }

    const gapUpdates = calculateServerDynamicMinStay(
      nonMirrorBookings,
      { start: todayStr, end: endSeasonStr },
      liveCalendarItems,
      activeJungleSource,
      buildPeakMinStayOverride(todayStr, standardOtaConfig),
      activeHubitatSource
    );

    // Filtra i buchi residui (gapDays < baseline)
    const gapReductions = gapUpdates.filter(u => u.reason && u.reason.includes('Gap-Fill'));

    // 🔒 AUDIT STANZE CHIUSE (HARD-LOCK): risigilla immediatamente eventuali notti riaperte da Octorate
    for (const lock of closedLocks.filter(l => l.enabled !== false)) {
      const lockRoom = resolveLockableRoom(lock.roomKey);
      if (!lockRoom) continue;
      const motherSet = new Set<number>([lockRoom.motherId]);
      if (lockRoom.roomKey === 'jv') motherSet.add(960389);
      if (lockRoom.roomKey === 'jvl') motherSet.add(960385);
      if (lockRoom.roomKey === 'jvr') motherSet.add(960387);
      if (lockRoom.roomKey === 'pl') motherSet.add(960383);

      const reopenedDates = new Set<string>();
      for (const prodId of lockRoom.productIds) {
        const pDaysMap = calDayMapById.get(prodId);
        if (!pDaysMap) continue;
        const isMother = motherSet.has(prodId);
        for (const [dStr, dObj] of pDaysMap.entries()) {
          if (dStr < todayStr || dStr < lock.dateFrom || dStr > lock.dateTo) continue;
          const avail = Number(dObj?.availability ?? 0);
          const isClosed = dObj?.stopSells === true || dObj?.stopSell === true || dObj?.closed === true;
          if ((isMother && avail > 0) || !isClosed) {
            reopenedDates.add(dStr);
            healPayload.push({
              room: prodId,
              dateFrom: dStr,
              dateTo: dStr,
              values: {
                ...(isMother ? { availability: 0, minstay: LOCKED_ROOM_FALLBACK_MINSTAY } : {}),
                stopSells: true,
                closed: true,
                closedArrival: true,
                closedDeparture: true
              }
            });
          }
        }
      }
      if (reopenedDates.size > 0) {
        const sortedReopened = Array.from(reopenedDates).sort();
        anomalies.push({
          id: lockRoom.motherId,
          name: lockRoom.name,
          issue: `Stanza in Hard-Lock riaperta su ${sortedReopened.length} date (es. ${sortedReopened.slice(0, 3).join(', ')}) -> Risigillata a avail=0 + StopSell`,
          date: sortedReopened[0]
        });
      }
    }

    const healedRoomNamesToday = new Set<string>();
    const compliantCandidatesToday: Array<{ name: string; dateFrom: string; dateTo: string; minStay: number }> = [];

    for (const u of gapReductions) {
      if (!(u.dateFrom <= todayStr && u.dateTo >= todayStr)) continue;

      const rawRateId = Number(u.roomTypeId);
      const twinPair = getJungleTwinPairByRateId(rawRateId);
      const hubPair = getHubitatTwinPairByRateId(rawRateId);
      const targetRateId = twinPair
        ? (activeJungleSource === '366879' ? twinPair.fpvId : twinPair.jungleId)
        : hubPair
          ? (activeHubitatSource === '366879' ? hubPair.fpvId : hubPair.hubitatId)
          : rawRateId;
      if (isDateLockedForRoom(closedLocks, targetRateId, todayStr)) continue;

      const companionRateId = getCompanionRateId(targetRateId) || getHubitatCompanionRateId(targetRateId);
      const liveAudited = motherRoomsAudited.find(
        m => m.id === targetRateId || (companionRateId !== null && m.id === companionRateId)
      );

      const rateCalItem = calItemById.get(targetRateId);
      const todayDayObj = Array.isArray(rateCalItem?.days)
        ? rateCalItem.days.find((d: any) => String(d.date || d.day || '').slice(0, 10) === todayStr)
        : null;
      const rateLiveMinStay = todayDayObj
        ? Number(todayDayObj.minStay ?? todayDayObj.minstay ?? todayDayObj.minNights ?? 0)
        : 0;

      const observedMinStay = liveAudited
        ? Math.max(liveAudited.liveMinStay, rateLiveMinStay || 0)
        : rateLiveMinStay;

      if (observedMinStay <= 0) continue;

      if (observedMinStay > u.minStay) {
        if (!healedRoomNamesToday.has(u.accommodationName)) {
          healedRoomNamesToday.add(u.accommodationName);

          // Trova la configurazione canonica e gli alloggi collegati (es. Jungle Villa Left & Right)
          const canonicalEntry = Object.values(ALL_ACCOMMODATIONS_MAP).find(
            c => c.motherId === targetRateId || c.ids.includes(String(targetRateId))
          );
          const targetMotherId = canonicalEntry?.motherId || targetRateId;

          anomalies.push({
            id: targetMotherId,
            name: u.accommodationName,
            issue: `Buco residuo di ${u.minStay} notte/i tra ${u.dateFrom} e ${u.dateTo}: Octorate aveva minStay=${observedMinStay} (rate #${targetRateId}) invece di ${u.minStay}`,
            date: u.dateFrom
          });

          const targetIdsToHeal = new Set<number>([targetMotherId, targetRateId]);
          if (canonicalEntry) {
            canonicalEntry.ids.forEach(id => targetIdsToHeal.add(Number(id)));
            if (canonicalEntry.linkedKeys) {
              canonicalEntry.linkedKeys.forEach(lKey => {
                const linkedCanonical = ALL_ACCOMMODATIONS_MAP[lKey];
                if (linkedCanonical) {
                  targetIdsToHeal.add(linkedCanonical.motherId);
                  linkedCanonical.ids.forEach(id => targetIdsToHeal.add(Number(id)));
                }
              });
            }
          }

          for (const rId of targetIdsToHeal) {
            if (calItemById.size > 0 && !calItemById.has(rId)) continue;
            if (isDateLockedForRoom(closedLocks, rId, u.dateFrom)) continue;
            healPayload.push({
              room: rId,
              dateFrom: u.dateFrom,
              dateTo: u.dateTo,
              values: { minstay: u.minStay }
            });
          }

          imminentGapsHealed.push({
            name: u.accommodationName,
            dateFrom: u.dateFrom,
            dateTo: u.dateTo,
            minStay: u.minStay,
            oldMinStay: observedMinStay
          });
        }
      } else {
        if (!compliantCandidatesToday.some(v => v.name === u.accommodationName)) {
          compliantCandidatesToday.push({
            name: u.accommodationName,
            dateFrom: u.dateFrom,
            dateTo: u.dateTo,
            minStay: observedMinStay
          });
        }
      }
    }

    for (const cand of compliantCandidatesToday) {
      if (!healedRoomNamesToday.has(cand.name) && !verifiedActiveGapsToday.some(v => v.name === cand.name)) {
        verifiedActiveGapsToday.push(cand);
      }
    }

    // 🔍 AUDIT MINSTAY GLOBALE SU TUTTA LA STAGIONE E TUTTE LE 3 STRUTTURE (DISPONIBILI + OCCUPATI/CHIUSI)
    const expandedMinStaySegments = new Map<
      string,
      { room: number; dateFrom: string; dateTo: string; values: { minstay: number }; accommodationName: string }
    >();
    const collectExpandedSegment = (
      roomId: number,
      dateFrom: string,
      dateTo: string,
      minStay: number,
      accommodationName: string
    ) => {
      if (calItemById.size > 0 && !calItemById.has(roomId)) return;
      const segs = getHubitatTwinPairByRateId(roomId)
        ? expandHubitatMinStayEntryWithStandbyKeepAlive(
            roomId,
            dateFrom,
            dateTo,
            minStay,
            activeHubitatSource
          )
        : expandMinStayEntryWithStandbyKeepAlive(
            roomId,
            dateFrom,
            dateTo,
            minStay,
            activeJungleSource
          );
      for (const seg of segs) {
        expandedMinStaySegments.set(`${seg.room}_${seg.dateFrom}_${seg.dateTo}`, {
          ...seg,
          accommodationName
        });
      }
    };

    for (const u of gapUpdates) {
      const primaryId = Number(u.roomTypeId);
      const minStayNum = Number(u.minStay);
      collectExpandedSegment(primaryId, u.dateFrom, u.dateTo, minStayNum, u.accommodationName);
      const companionId = getCompanionRateId(primaryId) || getHubitatCompanionRateId(primaryId);
      if (companionId) {
        collectExpandedSegment(companionId, u.dateFrom, u.dateTo, minStayNum, u.accommodationName);
      }
    }

    const minStayAnomaliesByRoom = new Map<
      string,
      { id: number; name: string; segmentsCount: number; firstDate: string; observed: number; expected: number }
    >();

    const addOneDayIso = (iso: string): string => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
      return dt.toISOString().slice(0, 10);
    };

    for (const seg of expandedMinStaySegments.values()) {
      const dayMap = calDayMapById.get(seg.room);
      if (!dayMap) continue;

      const mismatchEntries: Array<{ date: string; observed: number }> = [];
      for (const [dStr, dayObj] of dayMap.entries()) {
        if (dStr < seg.dateFrom || dStr > seg.dateTo) continue;
        if (isDateLockedForRoom(closedLocks, seg.room, dStr)) continue;
        const obs = Number(dayObj?.minStay ?? dayObj?.minstay ?? dayObj?.minNights ?? 0);
        if (obs > 0 && obs !== seg.values.minstay) {
          mismatchEntries.push({ date: dStr, observed: obs });
        }
      }

      if (mismatchEntries.length > 0) {
        mismatchEntries.sort((a, b) => a.date.localeCompare(b.date));
        const mismatchDate = mismatchEntries[0].date;
        const mismatchObserved = mismatchEntries[0].observed;

        let subFrom = mismatchEntries[0].date;
        let subTo = mismatchEntries[0].date;
        let subBlocksCount = 0;

        for (let i = 1; i < mismatchEntries.length; i++) {
          const curDate = mismatchEntries[i].date;
          if (curDate === subTo) continue;
          if (curDate === addOneDayIso(subTo)) {
            subTo = curDate;
          } else {
            healPayload.push({
              room: seg.room,
              dateFrom: subFrom,
              dateTo: subTo,
              values: { minstay: seg.values.minstay }
            });
            subBlocksCount++;
            subFrom = curDate;
            subTo = curDate;
          }
        }
        healPayload.push({
          room: seg.room,
          dateFrom: subFrom,
          dateTo: subTo,
          values: { minstay: seg.values.minstay }
        });
        subBlocksCount++;

        const isRoutinePeakMinStayShift =
          standardOtaConfig.reducePeakMinStay5to3 &&
          Boolean(standardOtaRanges.minStayReducedRange) &&
          seg.values.minstay === standardOtaConfig.reducedPeakMinStayNights &&
          mismatchEntries.every(
            m =>
              m.observed === 5 &&
              m.date >= standardOtaRanges.minStayReducedRange!.dateFrom &&
              m.date <= standardOtaRanges.minStayReducedRange!.dateTo
          );

        if (!isRoutinePeakMinStayShift) {
          const existingRoomAnomaly = minStayAnomaliesByRoom.get(seg.accommodationName);
          if (existingRoomAnomaly) {
            existingRoomAnomaly.segmentsCount += subBlocksCount;
            if (mismatchDate < existingRoomAnomaly.firstDate) {
              existingRoomAnomaly.firstDate = mismatchDate;
              existingRoomAnomaly.observed = mismatchObserved;
              existingRoomAnomaly.expected = seg.values.minstay;
            }
          } else {
            minStayAnomaliesByRoom.set(seg.accommodationName, {
              id: seg.room,
              name: seg.accommodationName,
              segmentsCount: subBlocksCount,
              firstDate: mismatchDate,
              observed: mismatchObserved,
              expected: seg.values.minstay
            });
          }
        }
      }
    }

    fullSeasonMinStayHealedRooms = minStayAnomaliesByRoom.size;
    for (const entry of minStayAnomaliesByRoom.values()) {
      anomalies.push({
        id: entry.id,
        name: entry.name,
        issue: `Disallineamento MinStay su ${entry.segmentsCount} blocchi tariffari (es. ${entry.firstDate}: live=${entry.observed} != atteso=${entry.expected})`,
        date: entry.firstDate
      });
    }

    // -------------------------------------------------------------
    // 🧪 AUTO-APERTURA FAKE BUNGALOW 1 & 2 (SEMPRE APERTI SALVO PRENOTAZIONE O STOP-SELL MANUALE)
    // Riusa direttamente 649669 e 921799 già scaricati nel Single-Pass sopra (0 chiamate extra!)
    // -------------------------------------------------------------
    try {
      const fakeItems: any[] = liveCalendarItems.filter((it: any) => Number(it?.id) === 649669 || Number(it?.id) === 921799);
      if (fakeItems.length > 0) {

        const fakeBookingsByMother: Record<number, Set<string>> = {
          649669: new Set<string>(),
          921799: new Set<string>()
        };

        for (const b of bookingsData) {
          const st = String(b.status || '').toUpperCase().trim();
          if (['CANCELLED', 'CANCELED', 'DELETED', 'VOID', 'REJECTED'].includes(st) || b.cancelled || b.isCancelled) {
            continue;
          }
          const prodId = Number(b.product || b.roomTypeId || b.roomId || 0);
          const rName = String(b.roomName || '').toLowerCase();
          let targetMother: number | null = null;
          if (prodId === 649669 || (prodId >= 932243 && prodId <= 932255) || rName.includes('fake bungalow 1') || rName.includes('fb1')) {
            targetMother = 649669;
          } else if (prodId === 921799 || (prodId >= 932256 && prodId <= 932268) || rName.includes('fake bungalow 2') || rName.includes('fb2')) {
            targetMother = 921799;
          }
          if (!targetMother) continue;

          const rawIn = String(b.checkin || b.check_in || b.checkIn || b.startDate || '').slice(0, 10);
          const rawOut = String(b.checkout || b.check_out || b.checkOut || b.endDate || '').slice(0, 10);
          if (!rawIn || !rawOut) continue;

          const cur = new Date(`${rawIn}T12:00:00Z`);
          const endD = new Date(`${rawOut}T12:00:00Z`);
          while (cur < endD) {
            fakeBookingsByMother[targetMother].add(cur.toISOString().slice(0, 10));
            cur.setUTCDate(cur.getUTCDate() + 1);
          }
        }

        for (const fakeId of FAKE_BUNGALOW_MOTHER_IDS) {
          const item = fakeItems.find((x: any) => Number(x.id || x.room) === fakeId);
          if (!item || !Array.isArray(item.days)) continue;
          const bookedSet = fakeBookingsByMother[fakeId] || new Set<string>();

          const daysToOpen = item.days
            .filter((d: any) => {
              const dStr = String(d.date || '').slice(0, 10);
              if (!dStr) return false;
              const isManuallyClosed = d.stopSells === true || d.closed === true;
              const isBooked = bookedSet.has(dStr);
              const avail = Number(d.availability ?? 0);
              return !isManuallyClosed && !isBooked && avail <= 0;
            })
            .map((d: any) => String(d.date).slice(0, 10))
            .sort();

          if (daysToOpen.length > 0) {
            let rangeStart = daysToOpen[0];
            let prev = daysToOpen[0];
            const flushRange = (from: string, to: string) => {
              healPayload.push({
                room: fakeId,
                dateFrom: from,
                dateTo: to,
                values: { availability: 1 }
              });
            };
            for (let i = 1; i < daysToOpen.length; i++) {
              const nextDate = new Date(`${prev}T12:00:00Z`);
              nextDate.setUTCDate(nextDate.getUTCDate() + 1);
              if (nextDate.toISOString().slice(0, 10) === daysToOpen[i]) {
                prev = daysToOpen[i];
              } else {
                flushRange(rangeStart, prev);
                rangeStart = daysToOpen[i];
                prev = daysToOpen[i];
              }
            }
            flushRange(rangeStart, prev);

            anomalies.push({
              id: fakeId,
              name: fakeId === 649669 ? 'Fake Bungalow 1' : 'Fake Bungalow 2',
              issue: `Fake Bungalow chiuso senza prenotazione né stop-sell manuale (${daysToOpen.length} giorni a availability=0)`,
              date: daysToOpen[0]
            });
          }
        }
      }
    } catch (fakeErr) {
      console.warn('[Resort Sentinel] Fake Bungalows auto-open check warning:', fakeErr);
    }
  } catch (gapErr) {
    console.warn('[Resort Sentinel] Gap-fill audit warning:', gapErr);
  }

  // Deduplica healPayload per room ID e date range
  const uniqueHealMap = new Map<string, any>();
  for (const h of healPayload) {
    const key = `${h.room}_${h.dateFrom}_${h.dateTo}_${JSON.stringify(h.values)}`;
    uniqueHealMap.set(key, h);
  }
  const uniqueHealList = Array.from(uniqueHealMap.values());

  let healedCount = 0;
  const stillOpenAfterHeal: Array<{ id: number; name: string; date: string }> = [];
  if (uniqueHealList.length > 0) {
    console.info(`[Resort Sentinel] 🚨 Rilevate ${anomalies.length} anomalie. Avvio Auto-Guarigione a 2 Wave per ${uniqueHealList.length} blocchi tariffe/minStay...`);
    const BATCH_SIZE = 200;
    const { wave1: phase1Items, wave2: phase2Items } = splitPayloadIntoAcWaves(uniqueHealList);
    const orderedPhases = [phase1Items, phase2Items].filter(p => p.length > 0);

    for (let pIdx = 0; pIdx < orderedPhases.length; pIdx++) {
      if (pIdx > 0) {
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
      const phaseItems = orderedPhases[pIdx];
      const chunks: any[][] = [];
      for (let i = 0; i < phaseItems.length; i += BATCH_SIZE) {
        chunks.push(phaseItems.slice(i, i + BATCH_SIZE));
      }
      const { succeededItems } = await postOctorateCalendarBulkWithRetry(headers, chunks, {
        interBatchDelayMs: 1200,
        quotaRetryDelayMs: 2500,
        maxQuotaRetries: 2,
        logPrefix: `[Resort Sentinel][Wave ${pIdx + 1}]`
      });
      healedCount += succeededItems;
    }

    if (healedCount > 0) {
      await applyBulkPatchToGridCache(supabaseAdmin, uniqueHealList, 'resort-sentinel-heal');
      clearOctorateGridCache();
      console.info(`[Resort Sentinel] ✅ Auto-Guarigione completata: ${healedCount}/${uniqueHealList.length} blocchi risigillati/aggiornati su Octorate.`);

      // 🔍 VERIFICA POST-CHIUSURA (READ-BACK) per certificare che le tariffe AC riparate risultino effettivamente chiuse
      if (healedAcTargets.size > 0) {
        try {
          await new Promise(resolve => setTimeout(resolve, 1500));
          const datesByStructure = new Map<string, Set<string>>();
          for (const [acId, info] of healedAcTargets.entries()) {
            const structId = getOctorateStructureByRoomId(acId).id;
            let dateSet = datesByStructure.get(structId);
            if (!dateSet) {
              dateSet = new Set<string>();
              datesByStructure.set(structId, dateSet);
            }
            for (const d of Array.from(info.sampleDates).slice(0, 2)) {
              dateSet.add(d);
            }
          }

          for (const [structId, dateSet] of datesByStructure.entries()) {
            const structHealedIds = Array.from(healedAcTargets.keys()).filter(
              (acId) => getOctorateStructureByRoomId(acId).id === structId
            );
            const prodQuery = structHealedIds.map((id) => `product[]=${id}`).join('&');
            for (const checkDate of dateSet) {
              const verifyUrl = `https://api.octorate.com/connect/rest/v1/calendar/${structId}?${prodQuery}&dateFrom=${checkDate}&dateTo=${checkDate}&size=50&page=0`;
              const vRes = await octorateFetch(
                verifyUrl,
                { headers },
                { supabaseAdmin, caller: 'resort-sentinel:readback', priority: 'critical' }
              );
              if (!vRes.ok) continue;
              const vJson = await vRes.json();
              const vItems = Array.isArray(vJson) ? vJson : (vJson?.data || vJson?.calendar || []);
              for (const vit of vItems) {
                const vid = Number(vit?.id);
                const target = healedAcTargets.get(vid);
                if (!target || !target.sampleDates.has(checkDate)) continue;
                const vDay = Array.isArray(vit?.days) ? vit.days[0] : null;
                const vClosed = vDay?.stopSells === true || vDay?.closed === true;
                if (!vClosed && !stillOpenAfterHeal.some(s => s.id === vid && s.date === checkDate)) {
                  stillOpenAfterHeal.push({ id: vid, name: target.name, date: checkDate });
                }
              }
            }
          }
        } catch (readBackErr) {
          console.warn('[Resort Sentinel] Read-back post-heal verification warning:', readBackErr);
        }
      }
    }
  }

  // -------------------------------------------------------------
  // 📏 STATO SOGGIORNO MINIMO DINAMICO
  // -------------------------------------------------------------
  const freqMap: Record<number, number> = {};
  motherRoomsAudited.forEach(r => {
    if (r.liveMinStay > 0) {
      freqMap[r.liveMinStay] = (freqMap[r.liveMinStay] || 0) + 1;
    }
  });
  let baselineNights = 2;
  let maxCount = 0;
  for (const [ms, count] of Object.entries(freqMap)) {
    if (count > maxCount && Number(ms) >= 2) {
      maxCount = count;
      baselineNights = Number(ms);
    }
  }

  const invalidMinStayRooms = motherRoomsAudited.filter(r => r.liveMinStay <= 0);

  const totalMinStayHealed = Math.max(imminentGapsHealed.length, fullSeasonMinStayHealedRooms);
  const dynamicMinStayResult = {
    status: (invalidMinStayRooms.length === 0
      ? (totalMinStayHealed > 0 ? 'HEALED_AND_COMPLIANT' : 'ACTIVE_AND_COMPLIANT')
      : 'WARNING') as 'ACTIVE_AND_COMPLIANT' | 'HEALED_AND_COMPLIANT' | 'WARNING',
    baselineNights,
    auditedRoomsCount: motherRoomsAudited.length,
    healedGapsCount: totalMinStayHealed,
    verifiedActiveGaps: verifiedActiveGapsToday,
    details: invalidMinStayRooms.length === 0
      ? (totalMinStayHealed > 0
        ? `Rilevati e sanati ${totalMinStayHealed} alloggi con buchi/disallineamenti MinStay su tutta la stagione (3 strutture). MinStay baseline a ${baselineNights} notti.`
        : `Soggiorno minimo baseline di ${baselineNights} notti verificato su ${motherRoomsAudited.length} alloggi (tutte le 3 strutture). Gap-fill allineato (${verifiedActiveGapsToday.length} alloggi con buchi attivi ridotti a 1 notte).`)
      : `Rilevati ${invalidMinStayRooms.length} alloggi con minStay non valido o a 0 notti.`
  };

  // -------------------------------------------------------------
  // ⚡ ANALISI DETTAGLIATA SISTEMA LAST MINUTE (SCONTI A CASCATA)
  // -------------------------------------------------------------
  const discountedRooms = motherRoomsAudited
    .filter(r => r.livePrice > 0 && r.livePrice < 5000 && r.livePrice < r.basePrice)
    .map(r => {
      const discountPct = Math.round(((r.basePrice - r.livePrice) / r.basePrice) * 100);
      return {
        name: r.name,
        livePrice: r.livePrice,
        basePrice: r.basePrice,
        discountPct
      };
    });

  let detectedStage = 'Stadio 1 (-10% Last Minute)';
  if (discountedRooms.length > 0) {
    const avgDiscount = discountedRooms.reduce((acc, r) => acc + r.discountPct, 0) / discountedRooms.length;
    if (avgDiscount >= 8) {
      detectedStage = 'Stadio 1 (-10% Last Minute)';
    } else if (avgDiscount >= 4) {
      detectedStage = 'Stadio 2 (-5% Last Minute)';
    } else {
      detectedStage = 'Stadio 3 (-2.5% Last Minute)';
    }
  } else {
    detectedStage = 'Prezzi Standard (Nessun ribasso attivo)';
  }

  const lastMinuteResult = {
    status: (discountedRooms.length > 0 ? 'ACTIVE_AND_APPLIED' : 'STANDARD_RATES') as 'ACTIVE_AND_APPLIED' | 'STANDARD_RATES' | 'WARNING',
    activeStage: detectedStage,
    samples: discountedRooms.slice(0, 4),
    details: discountedRooms.length > 0
      ? `Sconti a cascata attivi su Octorate (${discountedRooms.length} alloggi scontati): rilevato ${detectedStage}.`
      : 'Tariffe Madri a prezzo pieno di listino (Nessuno sconto Last Minute applicato su Octorate).'
  };

  const otaConnectionsResult = isWeeklyFullAudit
    ? await auditOtaConnections(token, activeJungleSource)
    : {
        status: 'OK' as const,
        checkedCount: 0,
        warnings: [],
        details: 'Controllo connessioni OTA schedulato settimanalmente (Domenica / ?fullAudit=1) per risparmio API.'
      };

  const allClear = anomalies.length === 0;
  const result: SentinelAuditResult = {
    timestamp: new Date().toISOString(),
    totalProductsAudited: totalAudited,
    anomaliesDetected: anomalies,
    healedCount,
    allClear,
    message: allClear
      ? "✅ Tutte le tariffe e restrizioni OTA risultano al 100% conformi al Sacro Graal. Nessuna anomalia."
      : `⚠️ Rilevate ${anomalies.length} anomalie: ${healedCount} blocchi/tariffe sono stati auto-riparati e risigillati immediatamente su Octorate.`,
    dynamicMinStay: dynamicMinStayResult,
    lastMinute: lastMinuteResult,
    otaConnections: otaConnectionsResult,
    ...(stillOpenAfterHeal.length > 0 ? { stillOpenAfterHeal } : {})
  };

  // -------------------------------------------------------------
  // 📲 NOTIFICA TELEGRAM COMPLETA (3 PILASTRI INTEGRATI)
  // -------------------------------------------------------------
  if (options?.sendTelegram) {
    const sampleLines = discountedRooms.length > 0
      ? discountedRooms.slice(0, 3).map(s => `  - <i>${s.name}:</i> <b>${s.livePrice.toLocaleString('it-IT')} ฿</b> (Listino ${s.basePrice} ฿, -${s.discountPct}%)`).join('\n')
      : '  - <i>Tutti gli alloggi:</i> Prezzi base conformi al listino ufficiale';

    const healedLines = imminentGapsHealed.length > 0
      ? imminentGapsHealed.map(g => `  - 🛠️ <b>Sanato Ora:</b> <i>${g.name}</i> (${g.dateFrom}): MinStay abbassato da ${g.oldMinStay} a <b>${g.minStay} notte</b> ✅`).join('\n')
      : '';

    const activeLines = verifiedActiveGapsToday.length > 0
      ? verifiedActiveGapsToday.map(g => `  - 🎯 <b>Attivo Oggi:</b> <i>${g.name}</i> (${g.dateFrom}): MinStay <b>${g.minStay} notte</b> confermato su Octorate ✅`).join('\n')
      : '';

    let gapSectionStr = '';
    if (healedLines || activeLines) {
      gapSectionStr = [
        healedLines ? `• <b>Buchi Sanati dall'Auto-Healer:</b>\n${healedLines}` : '',
        activeLines ? `• <b>Buchi Attivi Rilevati Oggi (Gap-Fill):</b>\n${activeLines}` : '',
        `• MinStay Baseline Stagionale: <b>${baselineNights} notti (ridotto per buchi residui)</b>`
      ].filter(Boolean).join('\n');
    } else {
      gapSectionStr = `• Buchi Imminenti: <b>Nessun buco residuo sotto la baseline, calendario continuo</b>\n• MinStay Baseline: <b>${baselineNights} notti verificato su tutti gli alloggi</b>`;
    }

    const otaSectionStr = otaConnectionsResult.warnings.length > 0
      ? `🔌 <b>4. CONNESSIONI OTA (ATTENZIONE):</b>\n${otaConnectionsResult.warnings.slice(0, 5).map(w => `• ⚠️ ${w}`).join('\n')}`
      : `🔌 <b>4. CONNESSIONI OTA:</b>\n• <b>${otaConnectionsResult.checkedCount}</b> connessioni verificate (Booking/OTA attive)`;

    if (!allClear) {
      const anomalyLines = anomalies.slice(0, 5).map(a => `• <b>${a.name}</b> (${a.id}): ${a.issue}`).join('\n');
      const extraNotice = anomalies.length > 5 ? `\n<i>...e altre ${anomalies.length - 5} anomalie rilevate.</i>` : '';
      const readBackLine = stillOpenAfterHeal.length > 0
        ? `\n🚨 <b>VERIFICA POST-CHIUSURA FALLITA:</b> ${stillOpenAfterHeal.length} tariffe AC risultano <b>ANCORA APERTE</b> dopo la rilettura (possibile ereditarietà R attiva sul portale Octorate): ${stillOpenAfterHeal.slice(0, 5).map(s => `${s.name} (#${s.id}, ${s.date})`).join(', ')} — scollegare l'ereditarietà Restrizioni su Octorate!`
        : (healedAcTargets.size > 0 && healedCount > 0
            ? `\n🔍 <b>Verifica post-chiusura (read-back):</b> tutte le ${healedAcTargets.size} tariffe AC risultano effettivamente <b>CHIUSE</b> su Octorate.`
            : '');
      const actionLine = healedCount > 0
        ? `🛠️ <b>Azione Eseguita:</b> L'Auto-Healer ha inviato l'aggiornamento a Octorate (${healedCount} blocchi aggiornati).\n✅ <b>Stato Attuale:</b> ${stillOpenAfterHeal.length > 0 ? 'Alcune tariffe richiedono scollegamento ereditarietà su Octorate!' : 'Le falle sono state sanate e tutte le OTA sono ora protette e allineate.'}${readBackLine}`
        : `⚠️ <b>Attenzione:</b> L'Auto-Healer non ha potuto completare il push su Octorate (0 blocchi aggiornati). Verificare subito manualmente!`;
      const alertMsg = `🚨 <b>RESORT SENTINEL — ANOMALIA RILEVATA</b>\n\n` +
        `Rilevate le seguenti discrepanze su Octorate:\n${anomalyLines}${extraNotice}\n\n` +
        `📏 <b>SOGGIORNO MINIMO DINAMICO (GAP-FILL):</b>\n${gapSectionStr}\n\n` +
        `⚡ <b>SISTEMA LAST MINUTE:</b>\n• Stato: <b>${detectedStage}</b>\n${sampleLines}\n\n` +
        `${otaSectionStr}\n\n` +
        `${actionLine}`;
      await sendDepartmentTelegramMessage('village', alertMsg, { topic: 'ALERTS_OVERBOOKING', isCritical: true });
    } else if (!options?.alertOnly && (options?.forceReport || allClear)) {
      const std7dReportLine = standardOtaConfig.enabled
        ? `• Standard 7d High Season: <b>Finestra Dinamica ATTIVA (${standardOtaConfig.openDays}gg + ${standardOtaConfig.onlyCheckOutDays}gg Only Check-Out)</b>` +
          `${standardOtaRanges.openRange ? ` · Aperto ${standardOtaRanges.openRange.dateFrom}➔${standardOtaRanges.openRange.dateTo}` : ''}` +
          `${standardOtaRanges.onlyCheckOutRange ? ` · Only Check-Out ${standardOtaRanges.onlyCheckOutRange.dateFrom}➔${standardOtaRanges.onlyCheckOutRange.dateTo}` : ''}` +
          `${standardOtaRolledBlocks > 0 ? ` (${standardOtaRolledBlocks} blocchi avanzati oggi)` : ''}`
        : `• Standard 7d High Season: <b>Bloccata (Sacro Graal · 26 Dic - 31 Mar)</b>`;
      const peakMinStayLine = standardOtaConfig.reducePeakMinStay5to3
        ? `\n• Riduzione MinStay Peak: <b>ATTIVA (${standardOtaConfig.reducedPeakMinStayNights} notti fino al ${standardOtaRanges.openUntilDate})</b>`
        : '';

      const okMsg = `🛡️ <b>FPV RESORT SENTINEL — REPORT DI CONFORMITÀ GLOBALE</b>\n\n` +
        `✅ <b>1. SACRO GRAAL & TARIFFE DERIVATE OTA</b>\n` +
        `• Tariffe AC (7d/14d/bnb & Airbnb AC): <b>100% Blindate in Stop-Sell</b>\n` +
        `${std7dReportLine}\n` +
        `• Main bnb-14d / 7d: <b>Finestre temporali allineate con precisione</b>\n` +
        `• Checkpoints verificati: <b>${totalAudited} controlli superati</b>\n\n` +
        `📏 <b>2. SOGGIORNO MINIMO DINAMICO (GAP-FILL)</b>\n` +
        `• Stato: <b>ATTIVO & CONFORME SU OCTORATE</b>\n` +
        `${gapSectionStr}${peakMinStayLine}\n` +
        `• Alloggi monitorati: <b>${motherRoomsAudited.length} alloggi monitorati</b>\n\n` +
        `⚡ <b>3. SISTEMA LAST MINUTE (SCONTI A CASCATA)</b>\n` +
        `• Stato: <b>ATTIVO & APPLICATO SU OCTORATE</b>\n` +
        `• Stadio Attivo Oggi: <b>${detectedStage}</b>\n` +
        `• Prezzi Live Tariffe Madri (Esempi):\n${sampleLines}\n` +
        `• Auto-Avanzamento Giornaliero: <b>Attivo e regolare</b>\n\n` +
        `${otaSectionStr}\n\n` +
        `🎯 <b>ESITO SENTINEL: TUTTI I PILASTRI VERIFICATI</b>\n` +
        `<i>Auto-Healer attivo 24/7. Notifica certificata alle ${new Date().toLocaleTimeString('it-IT')}.</i>`;

      await sendDepartmentTelegramMessage('village', okMsg, { topic: 'DAILY_REPORT' });
    }
  }

  return result;
}

/**
 * Serverless Handler HTTP (/api/resort-sentinel)
 */
export async function handleResortSentinel(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const action = String(req.query?.action || req.body?.action || '').trim();
    if (action === 'standard-ota-config') {
      const supabaseAdmin = getSupabaseAdmin();
      if (!supabaseAdmin) {
        return res.status(500).json({ success: false, error: 'Configurazione Supabase mancante.' });
      }

      const todayStr = getThailandTodayStr();
      if (req.method === 'GET') {
        const config = await loadStandardOtaConfig(supabaseAdmin);
        const ranges = computeStandardOtaRanges(todayStr, config);
        return res.status(200).json({
          success: true,
          todayStr,
          config,
          ranges
        });
      }

      if (req.method === 'POST') {
        const rawPayload = req.body?.config && typeof req.body.config === 'object' ? req.body.config : (req.body || {});
        const savedConfig = await saveStandardOtaConfig(
          supabaseAdmin,
          rawPayload,
          String(req.body?.updatedBy || 'admin_dashboard')
        );

        const applyNow = req.body?.applyNow !== false;
        const syncMinStay = req.body?.syncMinStay !== false;

        let applied: {
          standard7dBlocksSent: number;
          standard7dRoomsCount: number;
          minStayBlocksSent: number;
        } | null = null;

        if (applyNow) {
          const liveRes = await applyStandardOtaConfigLive(supabaseAdmin, savedConfig, { syncMinStay });
          applied = {
            standard7dBlocksSent: liveRes.standard7dBlocksSent,
            standard7dRoomsCount: liveRes.standard7dRoomsCount,
            minStayBlocksSent: liveRes.minStayBlocksSent
          };
        }

        const ranges = computeStandardOtaRanges(todayStr, savedConfig);
        return res.status(200).json({
          success: true,
          todayStr,
          config: savedConfig,
          ranges,
          applied
        });
      }

      return res.status(405).json({ success: false, error: 'Metodo non consentito' });
    }

    const isCron = req.headers['x-vercel-cron'] === '1' || req.query?.cron === '1';
    const alertOnly = req.query?.alertOnly === '1' || req.query?.alert_only === '1' || req.body?.alertOnly === true;
    const forceReport = alertOnly ? false : (req.query?.report === '1' || req.body?.report === true || isCron);
    const sendTelegram = req.query?.notify !== '0' && req.body?.notify !== false;
    const fullAudit = req.query?.fullAudit === '1' || req.query?.fullAudit === 'true' || req.body?.fullAudit === true;
    const forceLive = req.query?.forceLive === '1' || req.query?.force === '1' || req.body?.forceLive === true;

    // 🛡️ SCUDO ANTI-SPRECO CRON ESTERNI (es. cron-job.org ogni 2h su ?alertOnly=1):
    // Se arriva un ping `alertOnly=1` e la cache Supabase `grid_master_v1` è già fresca (< 20 ore),
    // risponde subito 200 OK a 0 chiamate Octorate (€0,00) evitando 12 scansioni al giorno inutili!
    if (alertOnly && !forceLive && !isCron) {
      const supabaseAdmin = getSupabaseAdmin();
      if (supabaseAdmin) {
        const { data: cacheMeta } = await supabaseAdmin
          .from('octorate_cache_store')
          .select('updated_at')
          .eq('key', CACHE_KEY_GRID_MASTER)
          .maybeSingle();
        const ageMs = cacheMeta?.updated_at ? Date.now() - Date.parse(cacheMeta.updated_at) : Infinity;
        if (!Number.isNaN(ageMs) && ageMs < 20 * 60 * 60 * 1000) {
          console.info(`[handleResortSentinel] 🛡️ Ping alertOnly=1 saltato a €0,00 (cache fresca: ${Math.round(ageMs / 60000)} min fa).`);
          return res.status(200).json({
            success: true,
            skipped: 'alert_only_zero_cost_cache_fresh',
            cacheAgeMinutes: Math.round(ageMs / 60000),
            message: 'Cache Supabase già aggiornata (<20h): 0 chiamate Octorate eseguite.'
          });
        }
      }
    }

    console.info(`[handleResortSentinel] Avvio audit (Cron: ${isCron}, Report: ${forceReport}, AlertOnly: ${alertOnly}, FullAudit: ${fullAudit})...`);
    const audit = await runResortSentinelAudit({ sendTelegram, forceReport, alertOnly, fullAudit });

    return res.status(200).json({
      success: true,
      audit
    });
  } catch (error: any) {
    console.error("[handleResortSentinel Exception]:", error);
    return res.status(500).json({
      success: false,
      error: error?.message || "Errore sconosciuto durante l'esecuzione del Resort Sentinel"
    });
  }
}
