/**
 * 💾 Layer Cache Condivisa Supabase per Octorate API (Supabase-First Mirror Cache)
 *
 * Scopo:
 *  - Servire sito pubblico (/village, /calendar), Social Studio (LM1), Chatbot AI e Dashboard Admin
 *    con 0 chiamate verso api.octorate.com (€0,00).
 *  - Aggiornare lo snapshot solo su eventi reali (Webhook OTA, Cron Sentinel 07:45 TH, scritture Admin
 *    o pulsante manuale "Sincronizza Live"), usando sempre query mirate `product[]=` + `size=50`
 *    (2-3 chiamate totali invece di 17-18!).
 */

import { ALL_OCTORATE_STRUCTURE_IDS, getOctorateStructureByRoomId } from './octorate-structures.js';
import {
  AGODA_BUNGALOW_AC_IDS,
  ALL_ACCOMMODATIONS_MAP,
  getCompanionRateId,
  getHubitatCompanionRateId,
  getHubitatTwinPairByRateId,
  getJungleTwinPairByRateId,
  HUBITAT_RATE_PAIRS,
  JUNGLE_RATE_PAIRS,
  MOTHER_ROOM_INFOS
} from './octorate-catalog.js';
import { getActiveJungleSource, JungleSourceStructureId } from './octorate-jungle-mirror.js';
import { getActiveHubitatSource, HubitatSourceStructureId } from './octorate-hubitat-mirror.js';
import {
  getOctorateAccessTokenLazy,
  getThailandTodayISO,
  octorateFetch,
  OctorateCallPriority
} from './octorate-fetch.js';

export const CACHE_KEY_GRID_MASTER = 'grid_master_v1';
export const CACHE_KEY_BOOKINGS_MASTER = 'bookings_master_v1';
export const CACHE_KEY_RESTRICTIONS_MASTER = 'restrictions_master_v1';

// Tutti gli ID ufficiali Booking Engine (BE) + Mother IDs
export const OFFICIAL_BE_RATE_IDS_ARRAY = [
  529784, 495807, 495980, 495566, 960403, 960415, 960427, 960391,
  449348, 449385, 449422, 449668, 449675, 449674, 449678, 449684,
  449699, 449724, 449730, 449736, 923905, 449742, 932243, 932256,
  971329, 971338, 971347, 971356, 971365, 971374, 971383
];

export const OFFICIAL_MOTHER_RATE_IDS_ARRAY = [
  529773, 495795, 495796, 494840, 960383, 960385, 960387, 960389,
  421511, 293957, 293954, 293962,
  293965, 293955, 293963, 293959, 293948, 293945, 293943, 293951,
  883795, 293942, 649669, 921799,
  971315, 971317, 971319, 971321, 971323, 971325, 971327
];

export const OFFICIAL_BE_RATE_ID_SET = new Set<number>(OFFICIAL_BE_RATE_IDS_ARRAY);
export const OFFICIAL_MOTHER_RATE_ID_SET = new Set<number>(OFFICIAL_MOTHER_RATE_IDS_ARRAY);

export interface MasterGridCachePayload {
  success: true;
  activeJungleSource: JungleSourceStructureId;
  activeHubitatSource?: HubitatSourceStructureId;
  dateFrom: string;
  dateTo: string;
  updatedAt: string;
  source: string;
  data: any[];
  grid: any[];
  beGrid: any[];
  standbyTwins: any[];
  totalFetched: number;
  structuresQueried: number;
}

export interface MasterBookingsCachePayload {
  success: true;
  dateFrom: string;
  dateTo: string;
  updatedAt: string;
  source: string;
  data: any[];
  count: number;
}

// Micro-cache in RAM (10 min) per proteggere il piano gratuito Supabase Egress (5 GB/mese)
const memCache = new Map<string, { ts: number; payload: any; updatedAt: string }>();
const MEM_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Compatta un singolo oggetto `day` Octorate tenendo SOLO i campi realmente usati da sito, LM1, admin e Sentinel.
 * Riduce il peso JSON su Supabase di oltre il 70% proteggendo il piano gratuito (5 GB egress / 500 MB DB).
 */
function compactCalendarDay(d: any): Record<string, any> | null {
  const ds = String(d?.date || d?.day || d?.dateStr || '').slice(0, 10);
  if (!ds) return null;
  const out: Record<string, any> = { date: ds };
  const avail = d?.availability ?? d?.avail;
  if (avail !== undefined) out.availability = Number(avail);
  const price = d?.price ?? d?.value ?? d?.amount;
  if (price !== undefined && Number(price) > 0) out.price = Number(price);
  const ms = d?.minStay ?? d?.minstay ?? d?.minNights;
  if (ms !== undefined && Number(ms) > 0) out.minStay = Number(ms);
  if (d?.stopSells === true || d?.stopSell === true) out.stopSells = true;
  if (d?.closed === true) out.closed = true;
  if (d?.closeToArrival === true || d?.closedArrival === true) out.closeToArrival = true;
  if (d?.closeToDeparture === true || d?.closedDeparture === true) out.closeToDeparture = true;
  if (d?.bookable === false) out.bookable = false;
  return out;
}

function compactCalendarItems(items: any[]): any[] {
  return (Array.isArray(items) ? items : []).map((it: any) => ({
    id: Number(it?.id || 0),
    name: it?.name || '',
    _structureId: it?._structureId || undefined,
    days: (Array.isArray(it?.days) ? it.days : []).map(compactCalendarDay).filter(Boolean)
  }));
}

export function clearLocalMemoryCache(): void {
  memCache.clear();
}

export function getDefaultSeasonRange(now: Date = new Date()): { dateFrom: string; dateTo: string } {
  const today = getThailandTodayISO(now);
  const currentYear = Number(today.slice(0, 4)) || now.getFullYear();
  const dateTo = `${currentYear + 1}-10-31`;
  return { dateFrom: today, dateTo };
}

/**
 * Restituisce gli ID prodotto mirati (Mother + BE + opzionali Agoda AC) raggruppati per struttura,
 * evitando di scaricare tutti i 298 rate plans quando ne servono solo ~40!
 */
export function getTargetedProductIdsByStructure(options: {
  activeJungleSource: JungleSourceStructureId;
  activeHubitatSource?: HubitatSourceStructureId;
  includeStandbyMothers?: boolean;
  includeAgodaAc?: boolean;
  includeFakeBungalows?: boolean;
}): Record<string, number[]> {
  const activeHubitatSource: HubitatSourceStructureId = options.activeHubitatSource || '619403';
  const byStruct: Record<string, Set<number>> = {
    '366879': new Set<number>(),
    '807324': new Set<number>(),
    '619403': new Set<number>()
  };

  const addId = (id: number) => {
    const structId = getOctorateStructureByRoomId(id).id;
    if (!byStruct[structId]) byStruct[structId] = new Set<number>();
    byStruct[structId].add(id);
  };

  for (const id of OFFICIAL_MOTHER_RATE_IDS_ARRAY) {
    if (!options.includeFakeBungalows && (id === 649669 || id === 921799)) continue;
    const pair = getJungleTwinPairByRateId(id);
    if (pair) {
      const isStandby =
        options.activeJungleSource === '807324'
          ? pair.fpvId === id
          : pair.jungleId === id;
      if (isStandby && !options.includeStandbyMothers) continue;
    }
    const hubPair = getHubitatTwinPairByRateId(id);
    if (hubPair) {
      const isStandby =
        activeHubitatSource === '619403'
          ? hubPair.fpvId === id
          : hubPair.hubitatId === id;
      if (isStandby && !options.includeStandbyMothers) continue;
    }
    addId(id);
  }

  for (const id of OFFICIAL_BE_RATE_IDS_ARRAY) {
    if (!options.includeFakeBungalows && (id === 932243 || id === 932256)) continue;
    const pair = getJungleTwinPairByRateId(id);
    if (pair) {
      const isStandby =
        options.activeJungleSource === '807324'
          ? pair.fpvId === id
          : pair.jungleId === id;
      if (isStandby) continue;
    }
    const hubPair = getHubitatTwinPairByRateId(id);
    if (hubPair) {
      const isStandby =
        activeHubitatSource === '619403'
          ? hubPair.fpvId === id
          : hubPair.hubitatId === id;
      if (isStandby) continue;
    }
    addId(id);
  }

  if (options.includeAgodaAc) {
    for (const id of AGODA_BUNGALOW_AC_IDS) {
      addId(id);
    }
  }

  const out: Record<string, number[]> = {};
  for (const [sId, set] of Object.entries(byStruct)) {
    if (set.size > 0) {
      out[sId] = Array.from(set).sort((a, b) => a - b);
    }
  }
  return out;
}

/**
 * Costruisce il payload standard di /api/octorate-grid a partire dagli item scaricati.
 */
export function buildMasterGridPayload(params: {
  allFetchedItems: any[];
  activeJungleSource: JungleSourceStructureId;
  activeHubitatSource?: HubitatSourceStructureId;
  dateFrom: string;
  dateTo: string;
  source: string;
  structuresQueried: number;
}): MasterGridCachePayload {
  const { allFetchedItems, activeJungleSource, dateFrom, dateTo, source, structuresQueried } = params;
  const activeHubitatSource: HubitatSourceStructureId = params.activeHubitatSource || '619403';

  const visibleItems = allFetchedItems.filter((item: any) => {
    const idNum = Number(item?.id);
    if (activeJungleSource === '807324') {
      if (item._structureId === '366879' && idNum >= 960378 && idNum <= 960438) return false;
    } else if (item._structureId === '807324') {
      return false;
    }
    const hubPair = getHubitatTwinPairByRateId(idNum);
    if (hubPair) {
      if (activeHubitatSource === '619403' && hubPair.fpvId === idNum) return false;
      if (activeHubitatSource === '366879' && hubPair.hubitatId === idNum) return false;
    } else if (activeHubitatSource === '366879' && item._structureId === '619403') {
      return false;
    }
    return true;
  });

  const standbyTwins = allFetchedItems
    .filter((item: any) => {
      const idNum = Number(item?.id);
      const jPair = getJungleTwinPairByRateId(idNum);
      if (jPair && jPair.isMother) {
        return activeJungleSource === '807324' ? jPair.fpvId === idNum : jPair.jungleId === idNum;
      }
      const hPair = getHubitatTwinPairByRateId(idNum);
      if (hPair && hPair.isMother) {
        return activeHubitatSource === '619403' ? hPair.fpvId === idNum : hPair.hubitatId === idNum;
      }
      return false;
    })
    .map((item: any) => {
      const idNum = Number(item.id);
      const jPair = getJungleTwinPairByRateId(idNum);
      if (jPair) {
        return {
          id: idNum,
          companionActiveId: getCompanionRateId(idNum),
          key: jPair.key,
          name: item.name || jPair.label,
          structureId: item._structureId || (activeJungleSource === '807324' ? '366879' : '807324'),
          days: Array.isArray(item.days) ? item.days : []
        };
      }
      const hPair = getHubitatTwinPairByRateId(idNum)!;
      return {
        id: idNum,
        companionActiveId: getHubitatCompanionRateId(idNum),
        key: hPair.key,
        name: item.name || hPair.label,
        structureId: item._structureId || (activeHubitatSource === '619403' ? '366879' : '619403'),
        days: Array.isArray(item.days) ? item.days : []
      };
    });

  const filteredBEItems = visibleItems.filter((item: any) => {
    const idNum = Number(item?.id);
    const nameStr = String(item?.name || '').toLowerCase();
    return (
      OFFICIAL_BE_RATE_ID_SET.has(idNum) ||
      OFFICIAL_MOTHER_RATE_ID_SET.has(idNum) ||
      nameStr.endsWith('be') ||
      nameStr.includes('booking engine')
    );
  });

  return {
    success: true,
    activeJungleSource,
    activeHubitatSource,
    dateFrom,
    dateTo,
    updatedAt: new Date().toISOString(),
    source,
    data: visibleItems,
    grid: visibleItems,
    beGrid: filteredBEItems,
    standbyTwins,
    totalFetched: visibleItems.length,
    structuresQueried
  };
}

/**
 * Ritaglia uno snapshot stagionale sull'intervallo [dateFrom, dateTo] richiesto dal chiamante
 * mantenendo il 100% della retrocompatibilità di /api/octorate-grid.
 */
export function sliceGridPayloadForRange(
  master: MasterGridCachePayload,
  dateFrom: string,
  dateTo: string
): MasterGridCachePayload {
  const filterDays = (days: any[]) => {
    if (!Array.isArray(days)) return [];
    return days.filter((d: any) => {
      const ds = String(d?.date || d?.day || d?.dateStr || '').slice(0, 10);
      if (!ds) return false;
      return ds >= dateFrom && ds <= dateTo;
    });
  };

  const sliceList = (list: any[]) =>
    (Array.isArray(list) ? list : []).map((it: any) => ({
      ...it,
      days: filterDays(it.days)
    }));

  const slicedGrid = sliceList(master.grid || master.data);
  const slicedBe = sliceList(master.beGrid);
  const slicedStandby = sliceList(master.standbyTwins);

  return {
    ...master,
    dateFrom,
    dateTo,
    data: slicedGrid,
    grid: slicedGrid,
    beGrid: slicedBe,
    standbyTwins: slicedStandby,
    totalFetched: slicedGrid.length
  };
}

/**
 * Verifica se lo snapshot master copre l'intervallo richiesto [dateFrom, dateTo].
 */
export function doesSnapshotCoverRange(
  master: { dateFrom?: string; dateTo?: string } | null | undefined,
  dateFrom: string,
  dateTo: string
): boolean {
  if (!master?.dateFrom || !master?.dateTo) return false;
  return dateFrom >= master.dateFrom && dateTo <= master.dateTo;
}

export async function readCacheRow<T = any>(
  supabaseAdmin: any,
  key: string,
  bypassMem = false
): Promise<{ payload: T; updatedAt: string; meta?: any } | null> {
  if (!bypassMem) {
    const m = memCache.get(key);
    if (m && Date.now() - m.ts < MEM_CACHE_TTL_MS) {
      return { payload: m.payload as T, updatedAt: m.updatedAt };
    }
  }
  if (!supabaseAdmin) return null;

  try {
    const { data, error } = await supabaseAdmin
      .from('octorate_cache_store')
      .select('payload, meta, updated_at')
      .eq('key', key)
      .maybeSingle();

    if (!error && data?.payload && Object.keys(data.payload).length > 0) {
      const updatedAt = data.updated_at || new Date().toISOString();
      let hydrated: any = data.payload;
      // Reidrata in RAM il formato compatto di `grid_master_v1` (memorizzato 1 sola volta su DB invece di 3 copie!)
      if (key === CACHE_KEY_GRID_MASTER && Array.isArray(data.payload._compactItems)) {
        hydrated = buildMasterGridPayload({
          allFetchedItems: data.payload._compactItems,
          activeJungleSource: data.payload.activeJungleSource || '366879',
          activeHubitatSource: data.payload.activeHubitatSource || '619403',
          dateFrom: data.payload.dateFrom,
          dateTo: data.payload.dateTo,
          source: data.payload.source || 'supabase-cache',
          structuresQueried: Number(data.payload.structuresQueried || 2)
        });
        hydrated.updatedAt = data.payload.updatedAt || updatedAt;
      }
      memCache.set(key, { ts: Date.now(), payload: hydrated, updatedAt });
      return { payload: hydrated as T, updatedAt, meta: data.meta };
    }
  } catch {
    // Non bloccante se la tabella non è ancora creata
  }
  return null;
}

export async function writeCacheRow(
  supabaseAdmin: any,
  key: string,
  payload: any,
  meta: Record<string, any> = {}
): Promise<void> {
  const nowIso = new Date().toISOString();
  memCache.set(key, { ts: Date.now(), payload, updatedAt: nowIso });

  if (!supabaseAdmin) return;
  try {
    // Per `grid_master_v1` salva su Supabase SOLO 1 copia compatta (invece di 3 copie data+grid+beGrid): -85% egress Supabase!
    let dbPayload = payload;
    if (key === CACHE_KEY_GRID_MASTER && payload && Array.isArray(payload.grid)) {
      const combined = [...payload.grid, ...(Array.isArray(payload.standbyTwins) ? payload.standbyTwins : [])];
      const dedupById = new Map<number, any>();
      for (const it of combined) {
        const idNum = Number(it?.id || 0);
        if (idNum && !dedupById.has(idNum)) dedupById.set(idNum, it);
      }
      dbPayload = {
        activeJungleSource: payload.activeJungleSource || '366879',
        activeHubitatSource: payload.activeHubitatSource || '619403',
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo,
        updatedAt: payload.updatedAt || nowIso,
        source: payload.source || 'cache',
        structuresQueried: payload.structuresQueried || 2,
        _compactItems: compactCalendarItems(Array.from(dedupById.values()))
      };
    }

    await supabaseAdmin.from('octorate_cache_store').upsert({
      key,
      payload: dbPayload,
      meta,
      updated_at: nowIso
    });
  } catch (err) {
    console.warn(`[octorate-cache] writeCacheRow(${key}) warning:`, err);
  }
}

let inFlightGridRefresh: Promise<MasterGridCachePayload | null> | null = null;

/**
 * Esegue un refresh mirato della griglia su Octorate usando `product[]=` + `size=50`
 * (solo 2-3 chiamate HTTP totali invece di 17-18!) e salva lo snapshot in Supabase.
 * Include deduplicazione in-flight e lock distribuito 15s anti-doppio warm-up.
 */
export async function refreshMasterGridFromOctorate(
  supabaseAdmin: any,
  options?: {
    dateFrom?: string;
    dateTo?: string;
    caller?: string;
    priority?: OctorateCallPriority;
    includeStandbyMothers?: boolean;
    includeFakeBungalows?: boolean;
    requestedStructure?: string;
  }
): Promise<MasterGridCachePayload | null> {
  const isForce = String(options?.caller || '').includes('force-refresh');
  if (!options?.requestedStructure && !isForce && inFlightGridRefresh) {
    return inFlightGridRefresh;
  }

  const runRefresh = async (): Promise<MasterGridCachePayload | null> => {
    // Lock distribuito 15s anti-stampede tra istanze serverless parallele a cache fredda
    if (supabaseAdmin && !options?.requestedStructure && !isForce) {
      const lockKey = 'grid_warmup_lock';
      try {
        const { data: lockRow } = await supabaseAdmin
          .from('octorate_cache_store')
          .select('updated_at')
          .eq('key', lockKey)
          .maybeSingle();
        const lockAgeMs = lockRow?.updated_at ? Date.now() - Date.parse(lockRow.updated_at) : Infinity;
        if (!Number.isNaN(lockAgeMs) && lockAgeMs >= 0 && lockAgeMs < 15_000) {
          await new Promise((r) => setTimeout(r, 1500));
          const nowCached = await readCacheRow<MasterGridCachePayload>(supabaseAdmin, CACHE_KEY_GRID_MASTER, true);
          if (nowCached?.payload) {
            return nowCached.payload;
          }
        }
        await supabaseAdmin.from('octorate_cache_store').upsert({
          key: lockKey,
          payload: { caller: options?.caller || 'warmup', ts: Date.now() },
          updated_at: new Date().toISOString()
        });
      } catch {
        // non bloccante
      }
    }

    const def = getDefaultSeasonRange();
    const dateFrom = options?.dateFrom || def.dateFrom;
    const dateTo = options?.dateTo || def.dateTo;
    const caller = options?.caller || 'octorate-cache-refresh';
    const priority = options?.priority || 'normal';

    const { accessToken, clientId } = await getOctorateAccessTokenLazy(supabaseAdmin, { caller });
    if (!accessToken) return null;

    const [activeJungleSource, activeHubitatSource] = await Promise.all([
      getActiveJungleSource(supabaseAdmin),
      getActiveHubitatSource(supabaseAdmin)
    ]);
    const idsByStruct = getTargetedProductIdsByStructure({
      activeJungleSource,
      activeHubitatSource,
      includeStandbyMothers: options?.includeStandbyMothers ?? true,
      includeAgodaAc: false,
      includeFakeBungalows: options?.includeFakeBungalows ?? false
    });

    const targetStructures = options?.requestedStructure
      ? [options.requestedStructure]
      : Object.keys(idsByStruct);

    const allFetchedItems: any[] = [];
    const PAGE_SIZE = 50;

    await Promise.all(
      targetStructures.map(async (structId) => {
        const ids = idsByStruct[structId] || [];
        if (ids.length === 0) return;

        const productQuery = ids.map((id) => `product[]=${id}`).join('&');
        let page = 0;
        const maxPages = Math.max(2, Math.ceil(ids.length / PAGE_SIZE) + 1);

        while (page < maxPages) {
          const url = `https://api.octorate.com/connect/rest/v1/calendar/${structId}?${productQuery}&dateFrom=${dateFrom}&dateTo=${dateTo}&size=${PAGE_SIZE}&page=${page}`;
          const res = await octorateFetch(
            url,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                ...(clientId ? { 'Octorate-Api-Key': clientId } : {}),
                Accept: 'application/json'
              }
            },
            { supabaseAdmin, caller, priority }
          );

          if (!res.ok) {
            console.warn(`[octorate-cache] Struct ${structId} page ${page} HTTP ${res.status}`);
            break;
          }

          const json = await res.json();
          const pageItems = json && Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : []);
          if (pageItems.length === 0) break;

          for (const it of pageItems) {
            it._structureId = structId;
          }
          allFetchedItems.push(...pageItems);

          if (pageItems.length < PAGE_SIZE) break;
          page++;
        }
      })
    );

    if (allFetchedItems.length === 0) return null;

    const payload = buildMasterGridPayload({
      allFetchedItems,
      activeJungleSource,
      activeHubitatSource,
      dateFrom,
      dateTo,
      source: caller,
      structuresQueried: targetStructures.length
    });

    // Salva come master solo se non è una query filtrata su singola struttura
    if (!options?.requestedStructure) {
      await writeCacheRow(supabaseAdmin, CACHE_KEY_GRID_MASTER, payload, {
        dateFrom,
        dateTo,
        totalFetched: payload.totalFetched,
        source: caller
      });
    }

    return payload;
  };

  if (!options?.requestedStructure && !isForce) {
    inFlightGridRefresh = runRefresh().finally(() => {
      inFlightGridRefresh = null;
    });
    return inFlightGridRefresh;
  }

  return runRefresh();
}

/**
 * Applica una patch incrementale in Supabase `grid_master_v1` per 1 o più rate plans aggiornati
 * (es. dopo 1 singola chiamata mirata nel webhook o dopo una scrittura prezzi/min-stay).
 */
export async function patchGridMasterCacheItems(
  supabaseAdmin: any,
  updatedItems: any[],
  sourceLabel = 'incremental-patch',
  options?: { replaceDay?: boolean }
): Promise<boolean> {
  if (!supabaseAdmin || !Array.isArray(updatedItems) || updatedItems.length === 0) return false;

  const existing = await readCacheRow<MasterGridCachePayload>(supabaseAdmin, CACHE_KEY_GRID_MASTER, true);
  if (!existing?.payload) return false;

  const master = existing.payload;
  const patchById = new Map<number, Map<string, any>>();

  for (const item of updatedItems) {
    const idNum = Number(item?.id);
    if (!idNum || !Array.isArray(item?.days)) continue;
    let dayMap = patchById.get(idNum);
    if (!dayMap) {
      dayMap = new Map<string, any>();
      patchById.set(idNum, dayMap);
    }
    for (const d of item.days) {
      const ds = String(d?.date || d?.day || '').slice(0, 10);
      if (ds) dayMap.set(ds, d);
    }
  }

  if (patchById.size === 0) return false;

  const mergeList = (list: any[]) =>
    (Array.isArray(list) ? list : []).map((it: any) => {
      const idNum = Number(it?.id);
      const dayPatches = patchById.get(idNum);
      if (!dayPatches) return it;
      const existingDays = Array.isArray(it.days) ? [...it.days] : [];
      const idxByDate = new Map<string, number>();
      existingDays.forEach((d: any, idx: number) => {
        const ds = String(d?.date || d?.day || '').slice(0, 10);
        if (ds) idxByDate.set(ds, idx);
      });
      for (const [ds, newDay] of dayPatches.entries()) {
        const idx = idxByDate.get(ds);
        if (options?.replaceDay) {
          const normalizedDay = compactCalendarDay(newDay);
          if (!normalizedDay) continue;
          if (idx !== undefined) {
            const prevPrice = existingDays[idx]?.price;
            existingDays[idx] =
              normalizedDay.price === undefined && prevPrice !== undefined
                ? { ...normalizedDay, price: prevPrice }
                : normalizedDay;
          } else {
            existingDays.push(normalizedDay);
          }
        } else if (idx !== undefined) {
          const merged = { ...existingDays[idx], ...newDay };
          if (merged.bookable === true) {
            delete merged.bookable;
          }
          existingDays[idx] = merged;
        } else {
          const cloned = { ...newDay };
          if (cloned.bookable === true) {
            delete cloned.bookable;
          }
          existingDays.push(cloned);
        }
      }
      existingDays.sort((a: any, b: any) => String(a?.date || '').localeCompare(String(b?.date || '')));
      return { ...it, days: existingDays };
    });

  const mergedGrid = mergeList(master.grid || master.data);
  const mergedBe = mergeList(master.beGrid);
  const mergedStandby = mergeList(master.standbyTwins);

  const nextPayload: MasterGridCachePayload = {
    ...master,
    updatedAt: new Date().toISOString(),
    source: sourceLabel,
    data: mergedGrid,
    grid: mergedGrid,
    beGrid: mergedBe,
    standbyTwins: mergedStandby
  };

  await writeCacheRow(supabaseAdmin, CACHE_KEY_GRID_MASTER, nextPayload, {
    dateFrom: nextPayload.dateFrom,
    dateTo: nextPayload.dateTo,
    patchedIds: Array.from(patchById.keys()),
    source: sourceLabel
  });
  return true;
}

/**
 * Applica in-place una patch di valori calendario (`price`, `minstay`, `stopSells`, `availability`)
 * sulla cache Supabase subito dopo un POST /calendar/bulk riuscito (0 chiamate di rilettura!).
 */
export async function applyBulkPatchToGridCache(
  supabaseAdmin: any,
  blocks: Array<{ room: number; dateFrom: string; dateTo: string; values: Record<string, any> }>,
  sourceLabel = 'bulk-write-patch'
): Promise<void> {
  if (!supabaseAdmin || !Array.isArray(blocks) || blocks.length === 0) return;

  const resolveBeRateIdForMother = (roomId: number): number | null => {
    const jPair = getJungleTwinPairByRateId(roomId);
    if (jPair?.isMother) {
      const isFpv = jPair.fpvId === roomId;
      const bePair = JUNGLE_RATE_PAIRS.find((p) => p.key === jPair.key && p.isBe);
      return bePair ? (isFpv ? bePair.fpvId : bePair.jungleId) : null;
    }
    const hPair = getHubitatTwinPairByRateId(roomId);
    if (hPair?.isMother) {
      const isFpv = hPair.fpvId === roomId;
      const bePair = HUBITAT_RATE_PAIRS.find((p) => p.key === hPair.key && p.isBe);
      return bePair ? (isFpv ? bePair.fpvId : bePair.hubitatId) : null;
    }
    const entry = Object.values(ALL_ACCOMMODATIONS_MAP).find((a) => a.motherId === roomId);
    const beId = entry?.ids?.[1] ? Number(entry.ids[1]) : 0;
    return beId > 0 ? beId : null;
  };

  const resolveMotherRateIdForBe = (roomId: number): number | null => {
    const jPair = getJungleTwinPairByRateId(roomId);
    if (jPair?.isBe) {
      const isFpv = jPair.fpvId === roomId;
      const mPair = JUNGLE_RATE_PAIRS.find((p) => p.key === jPair.key && p.isMother);
      return mPair ? (isFpv ? mPair.fpvId : mPair.jungleId) : null;
    }
    const hPair = getHubitatTwinPairByRateId(roomId);
    if (hPair?.isBe) {
      const isFpv = hPair.fpvId === roomId;
      const mPair = HUBITAT_RATE_PAIRS.find((p) => p.key === hPair.key && p.isMother);
      return mPair ? (isFpv ? mPair.fpvId : mPair.hubitatId) : null;
    }
    const entry = Object.values(ALL_ACCOMMODATIONS_MAP).find((a) => a.ids?.[1] && Number(a.ids[1]) === roomId);
    return entry?.motherId ? Number(entry.motherId) : null;
  };

  const resolveJungleSuitePeerIdsSameStructure = (roomId: number): number[] => {
    const jPair = getJungleTwinPairByRateId(roomId);
    if (!jPair || (!jPair.isMother && !jPair.isBe)) return [];
    const isFpv = jPair.fpvId === roomId;
    const peerKeys =
      jPair.key === 'jvl' || jPair.key === 'jvr'
        ? ['jv']
        : jPair.key === 'jv'
          ? ['jvl', 'jvr']
          : [];
    if (peerKeys.length === 0) return [];
    return JUNGLE_RATE_PAIRS.filter((p) => peerKeys.includes(p.key) && (p.isMother || p.isBe)).map((p) =>
      isFpv ? p.fpvId : p.jungleId
    );
  };

  const syntheticByRoom = new Map<number, Map<string, any>>();
  const explicitMinStayRoomDates = new Set<string>();
  const explicitFieldRoomDates = new Set<string>();
  const mirroredBeMinStay: Array<{ beId: number; date: string; minstay: number }> = [];
  const propagatedStatePatches: Array<{ targetId: number; date: string; fields: Record<string, any> }> = [];

  for (const b of blocks) {
    const roomId = Number(b?.room);
    if (!roomId || !b?.dateFrom || !b?.dateTo || !b?.values) continue;
    let dMap = syntheticByRoom.get(roomId);
    if (!dMap) {
      dMap = new Map<string, any>();
      syntheticByRoom.set(roomId, dMap);
    }

    const start = new Date(`${b.dateFrom.slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${b.dateTo.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

    const beRateId = resolveBeRateIdForMother(roomId);
    const motherRateId = resolveMotherRateIdForBe(roomId);
    const suitePeerIds = resolveJungleSuitePeerIdsSameStructure(roomId);

    // Cap a 400 giorni per sicurezza
    for (let i = 0; i < 400 && start <= end; i++) {
      const ds = start.toISOString().slice(0, 10);
      const patch: Record<string, any> = { date: ds };
      const motherToBeState: Record<string, any> = {};
      if (b.values.price !== undefined) patch.price = Number(b.values.price);
      if (b.values.minstay !== undefined) {
        const msVal = Number(b.values.minstay);
        patch.minStay = msVal;
        patch.minstay = msVal;
        explicitMinStayRoomDates.add(`${roomId}_${ds}`);
        if (beRateId && beRateId !== roomId) {
          mirroredBeMinStay.push({ beId: beRateId, date: ds, minstay: msVal });
        }
      }
      if (b.values.stopSells !== undefined) {
        const ssVal = Boolean(b.values.stopSells);
        patch.stopSells = ssVal;
        explicitFieldRoomDates.add(`${roomId}_${ds}_stopSells`);
        motherToBeState.stopSells = ssVal;
        if (ssVal) {
          patch.bookable = false;
          explicitFieldRoomDates.add(`${roomId}_${ds}_bookable`);
          motherToBeState.bookable = false;
        }
      }
      if (b.values.closed !== undefined) {
        const clVal = Boolean(b.values.closed);
        patch.closed = clVal;
        explicitFieldRoomDates.add(`${roomId}_${ds}_closed`);
        motherToBeState.closed = clVal;
        if (clVal) {
          patch.bookable = false;
          explicitFieldRoomDates.add(`${roomId}_${ds}_bookable`);
          motherToBeState.bookable = false;
        }
      }
      if (b.values.availability !== undefined) {
        const availNum = Number(b.values.availability);
        patch.availability = availNum;
        explicitFieldRoomDates.add(`${roomId}_${ds}_availability`);
        motherToBeState.availability = availNum;
        if (availNum <= 0) {
          patch.bookable = false;
          explicitFieldRoomDates.add(`${roomId}_${ds}_bookable`);
          motherToBeState.bookable = false;
          // BE -> Madre (stessa struttura, solo chiusure)
          if (motherRateId && motherRateId !== roomId) {
            propagatedStatePatches.push({
              targetId: motherRateId,
              date: ds,
              fields: { availability: 0, bookable: false }
            });
          }
          // Legame Suite Jungle in cache (JVL/JVR <-> JV, stessa struttura)
          for (const peerId of suitePeerIds) {
            if (peerId !== roomId) {
              propagatedStatePatches.push({
                targetId: peerId,
                date: ds,
                fields: { availability: 0, bookable: false }
              });
            }
          }
        } else if (b.values.stopSells === false && b.values.closed === false) {
          patch.bookable = true;
          explicitFieldRoomDates.add(`${roomId}_${ds}_bookable`);
          motherToBeState.bookable = true;
        }
      }
      if (b.values.bookable !== undefined) {
        patch.bookable = Boolean(b.values.bookable);
        explicitFieldRoomDates.add(`${roomId}_${ds}_bookable`);
      }

      // Madre -> BE (stessa struttura): propaga availability/stopSells/closed (e bookable coerente)
      if (beRateId && beRateId !== roomId && Object.keys(motherToBeState).length > 0) {
        propagatedStatePatches.push({
          targetId: beRateId,
          date: ds,
          fields: motherToBeState
        });
      }

      dMap.set(ds, { ...(dMap.get(ds) || {}), ...patch });
      start.setUTCDate(start.getUTCDate() + 1);
    }
  }

  // Applica propagazioni di disponibilità/chiusura solo sui campi non già esplicitati in blocks
  for (const prop of propagatedStatePatches) {
    let targetMap = syntheticByRoom.get(prop.targetId);
    const filteredFields: Record<string, any> = {};
    for (const [k, v] of Object.entries(prop.fields)) {
      if (!explicitFieldRoomDates.has(`${prop.targetId}_${prop.date}_${k}`)) {
        filteredFields[k] = v;
      }
    }
    if (Object.keys(filteredFields).length === 0) continue;
    if (!targetMap) {
      targetMap = new Map<string, any>();
      syntheticByRoom.set(prop.targetId, targetMap);
    }
    targetMap.set(prop.date, {
      ...(targetMap.get(prop.date) || {}),
      date: prop.date,
      ...filteredFields
    });
  }

  // Propaga in cache il minStay dalla Madre alla corrispondente BE (solo se non esiste un blocco BE esplicito)
  for (const m of mirroredBeMinStay) {
    if (explicitMinStayRoomDates.has(`${m.beId}_${m.date}`)) continue;
    let beMap = syntheticByRoom.get(m.beId);
    if (!beMap) {
      beMap = new Map<string, any>();
      syntheticByRoom.set(m.beId, beMap);
    }
    beMap.set(m.date, {
      ...(beMap.get(m.date) || {}),
      date: m.date,
      minStay: m.minstay,
      minstay: m.minstay
    });
  }

  const updatedItems = Array.from(syntheticByRoom.entries()).map(([id, dMap]) => ({
    id,
    days: Array.from(dMap.values())
  }));

  await patchGridMasterCacheItems(supabaseAdmin, updatedItems, sourceLabel);
}

/**
 * Aggiorna o inserisce una singola prenotazione dentro `bookings_master_v1` su Supabase.
 */
export async function upsertBookingInMasterCache(
  supabaseAdmin: any,
  normalizedBooking: any,
  sourceLabel = 'webhook-upsert'
): Promise<void> {
  if (!supabaseAdmin || !normalizedBooking?.id) return;

  const existing = await readCacheRow<MasterBookingsCachePayload>(supabaseAdmin, CACHE_KEY_BOOKINGS_MASTER, true);
  if (!existing?.payload || !Array.isArray(existing.payload.data)) return;

  const idStr = String(normalizedBooking.id);
  const nextData = [...existing.payload.data];
  const idx = nextData.findIndex((b: any) => String(b?.id || '') === idStr);
  if (idx >= 0) {
    nextData[idx] = { ...nextData[idx], ...normalizedBooking };
  } else {
    nextData.push(normalizedBooking);
  }

  await writeCacheRow(
    supabaseAdmin,
    CACHE_KEY_BOOKINGS_MASTER,
    {
      ...existing.payload,
      updatedAt: new Date().toISOString(),
      source: sourceLabel,
      data: nextData,
      count: nextData.length
    },
    { count: nextData.length, source: sourceLabel }
  );
}

/**
 * Coalescing / Deduplicazione Webhook su Supabase (finestra default 45s):
 * Restituisce `true` se il webhook è un duplicato recente e va saltato a 0 chiamate Octorate.
 */
export async function isDuplicateWebhookEvent(
  supabaseAdmin: any,
  dedupKey: string,
  windowSeconds = 45
): Promise<boolean> {
  if (!supabaseAdmin || !dedupKey) return false;
  const fullKey = `wh_dedup_${dedupKey}`;

  try {
    const { data } = await supabaseAdmin
      .from('octorate_cache_store')
      .select('updated_at')
      .eq('key', fullKey)
      .maybeSingle();

    if (data?.updated_at) {
      const ageMs = Date.now() - Date.parse(data.updated_at);
      if (!Number.isNaN(ageMs) && ageMs >= 0 && ageMs < windowSeconds * 1000) {
        return true;
      }
    }

    await supabaseAdmin.from('octorate_cache_store').upsert({
      key: fullKey,
      payload: { dedupKey, ts: Date.now() },
      updated_at: new Date().toISOString()
    });
  } catch {
    // Non bloccante
  }

  return false;
}

/**
 * Compatta blocchi giornalieri/contigui MinStay e filtra solo le reali differenze
 * rispetto alla cache Supabase `grid_master_v1`.
 */
export function compactAndDiffMinStayUpdates(
  entries: Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }>,
  masterGrid: MasterGridCachePayload | null | undefined
): Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }> {
  const liveMinStayByRoomDate = new Map<string, number>();

  if (masterGrid) {
    const items = [...(masterGrid.grid || masterGrid.data || []), ...(masterGrid.standbyTwins || [])];
    for (const it of items) {
      const rId = Number(it?.id);
      if (!rId || !Array.isArray(it?.days)) continue;
      for (const d of it.days) {
        const ds = String(d?.date || d?.day || '').slice(0, 10);
        const ms = Number(d?.minStay ?? d?.minstay ?? d?.minNights ?? 0);
        if (ds && ms > 0) {
          liveMinStayByRoomDate.set(`${rId}_${ds}`, ms);
        }
      }
    }
  }

  // 1. Espandi per stanza->data e filtra solo dove diverso dallo stato noto
  const changedByRoom = new Map<number, Map<string, number>>();
  for (const e of entries) {
    const rId = Number(e?.room);
    const ms = Number(e?.values?.minstay ?? 0);
    if (!rId || ms <= 0 || !e?.dateFrom || !e?.dateTo) continue;

    const cur = new Date(`${e.dateFrom.slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${e.dateTo.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) continue;

    for (let guard = 0; guard < 400 && cur <= end; guard++) {
      const ds = cur.toISOString().slice(0, 10);
      const currentLive = liveMinStayByRoomDate.get(`${rId}_${ds}`);
      if (currentLive === undefined || currentLive !== ms) {
        let map = changedByRoom.get(rId);
        if (!map) {
          map = new Map<string, number>();
          changedByRoom.set(rId, map);
        }
        map.set(ds, ms);
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }

  // 2. Compatta i giorni contigui con lo stesso minstay in un unico blocco { dateFrom, dateTo }
  const addOneDay = (iso: string) => {
    const dt = new Date(`${iso}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
  };

  const compacted: Array<{ room: number; dateFrom: string; dateTo: string; values: { minstay: number } }> = [];
  for (const [roomId, dayMap] of changedByRoom.entries()) {
    const sortedDates = Array.from(dayMap.keys()).sort();
    if (sortedDates.length === 0) continue;

    let segFrom = sortedDates[0];
    let segTo = sortedDates[0];
    let segMs = dayMap.get(sortedDates[0])!;

    for (let i = 1; i < sortedDates.length; i++) {
      const ds = sortedDates[i];
      const ms = dayMap.get(ds)!;
      if (ds === addOneDay(segTo) && ms === segMs) {
        segTo = ds;
      } else {
        compacted.push({ room: roomId, dateFrom: segFrom, dateTo: segTo, values: { minstay: segMs } });
        segFrom = ds;
        segTo = ds;
        segMs = ms;
      }
    }
    compacted.push({ room: roomId, dateFrom: segFrom, dateTo: segTo, values: { minstay: segMs } });
  }

  return compacted;
}

/**
 * Restituisce tutti gli ID delle 4 Madri attive + 4 Madri Standby Jungle (per sync mirato).
 */
export function getJungleMotherIds(): { fpvIds: number[]; jungleIds: number[] } {
  const mothers = JUNGLE_RATE_PAIRS.filter((p) => p.isMother);
  return {
    fpvIds: mothers.map((m) => m.fpvId),
    jungleIds: mothers.map((m) => m.jungleId)
  };
}

export function getAllActiveMotherIds(activeJungleSource: JungleSourceStructureId): Record<string, number[]> {
  const res: Record<string, number[]> = { '366879': [], '807324': [], '619403': [] };
  for (const idStr of Object.keys(MOTHER_ROOM_INFOS)) {
    const id = Number(idStr);
    const pair = getJungleTwinPairByRateId(id);
    if (pair) {
      const isStandby = activeJungleSource === '807324' ? pair.fpvId === id : pair.jungleId === id;
      if (isStandby) continue;
    }
    const sId = getOctorateStructureByRoomId(id).id;
    if (!res[sId]) res[sId] = [];
    res[sId].push(id);
  }
  return res;
}
