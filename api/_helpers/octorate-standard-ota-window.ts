/**
 * 🛡️ Motore Puro Serverless — Finestra Dinamica Tariffe Standard 7d OTA & MinStay Peak 5➔3
 *
 * Gestisce in modo deterministico, sicuro e 100% offline-testabile:
 * 1. L'apertura rolling della sola Tariffa Standard `7d` (Booking.com, Expedia, Agoda)
 *    sulle 18 camere reali della struttura attiva (rispettando Jungle Villas vs FPV):
 *    - Fascia 1 (oggi .. oggi + openDays): APERTO completo (arrivi + partenze)
 *    - Fascia 2 (oggi + openDays + 1 .. oggi + openDays + onlyCheckOutDays): ONLY CHECK-OUT (closedArrival: true)
 *    - Fascia 3 (oltre .. fine stagione): STOP-SELL TOTALE
 * 2. L'integrazione con Hard-Lock stanze chiuse e Firewall AC (zero tariffe AC mai toccate).
 * 3. La riduzione opzionale del MinStay Peak (5 ➔ N notti) solo dentro `oggi .. oggi + openDays`.
 * 4. La persistenza condivisa su Supabase (`telegram_config`, id = `resort_standard_ota_config`).
 */

import {
  ALL_ACCOMMODATIONS_MAP,
  HUBITAT_RATE_PAIRS,
  HubitatSourceStructureId,
  JUNGLE_RATE_PAIRS,
  JungleSourceStructureId,
  REAL_PRODUCTS_BY_PLAN,
  validateRestrictionWritePayload
} from './octorate-catalog.js';
import {
  ClosedRoomLock,
  isDateLockedForRoom
} from './octorate-closed-room-lock.js';

export const STANDARD_OTA_CONFIG_ROW_ID = 'resort_standard_ota_config';
export const PEAK_MIN_STAY_START_DATE = '2026-12-16';
export const PEAK_MIN_STAY_END_DATE = '2027-01-15';

export interface StandardOtaWindowConfig {
  enabled: boolean;
  seasonStartDate: string;
  seasonEndDate: string;
  openDays: number;
  onlyCheckOutDays: number;
  reducePeakMinStay5to3: boolean;
  reducedPeakMinStayNights: number;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_STANDARD_OTA_CONFIG: StandardOtaWindowConfig = {
  enabled: false,
  seasonStartDate: '2026-12-16',
  seasonEndDate: '2027-03-31',
  openDays: 15,
  onlyCheckOutDays: 10,
  reducePeakMinStay5to3: false,
  reducedPeakMinStayNights: 3
};

export interface IsoDateRange {
  dateFrom: string;
  dateTo: string;
}

export type Standard7dDateMode = 'outside' | 'open' | 'only_checkout' | 'closed';

export interface StandardOtaComputedRanges {
  todayStr: string;
  seasonStartDate: string;
  seasonEndDate: string;
  openUntilDate: string;
  onlyCheckOutUntilDate: string;
  openRange: IsoDateRange | null;
  onlyCheckOutRange: IsoDateRange | null;
  closedRange: IsoDateRange | null;
  minStayReducedRange: IsoDateRange | null;
}

export interface PeakMinStayOverrideOption {
  enabled: boolean;
  todayStr: string;
  openDays: number;
  reducedMinStay: number;
}

export interface ActiveStandard7dRoom {
  rateId: number;
  roomKey: string;
  roomName: string;
}

export interface Standard7dBulkItem {
  room: number;
  dateFrom: string;
  dateTo: string;
  values: Record<string, any>;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function addDaysIso(isoStr: string, days: number): string {
  const [y, m, d] = isoStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

function clampInt(val: any, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function sanitizeStandardOtaConfig(raw: any): StandardOtaWindowConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const seasonStartDate =
    typeof src.seasonStartDate === 'string' && ISO_DATE_RE.test(src.seasonStartDate.slice(0, 10))
      ? src.seasonStartDate.slice(0, 10)
      : DEFAULT_STANDARD_OTA_CONFIG.seasonStartDate;
  const rawEnd =
    typeof src.seasonEndDate === 'string' && ISO_DATE_RE.test(src.seasonEndDate.slice(0, 10))
      ? src.seasonEndDate.slice(0, 10)
      : DEFAULT_STANDARD_OTA_CONFIG.seasonEndDate;
  const seasonEndDate = rawEnd >= seasonStartDate ? rawEnd : seasonStartDate;

  return {
    enabled: Boolean(src.enabled),
    seasonStartDate,
    seasonEndDate,
    openDays: clampInt(src.openDays, DEFAULT_STANDARD_OTA_CONFIG.openDays, 1, 60),
    onlyCheckOutDays: clampInt(src.onlyCheckOutDays, DEFAULT_STANDARD_OTA_CONFIG.onlyCheckOutDays, 0, 30),
    reducePeakMinStay5to3: Boolean(src.reducePeakMinStay5to3),
    reducedPeakMinStayNights: clampInt(
      src.reducedPeakMinStayNights,
      DEFAULT_STANDARD_OTA_CONFIG.reducedPeakMinStayNights,
      2,
      5
    ),
    ...(typeof src.updatedAt === 'string' ? { updatedAt: src.updatedAt } : {}),
    ...(typeof src.updatedBy === 'string' ? { updatedBy: src.updatedBy } : {})
  };
}

/**
 * Classifica lo stato atteso di una singola data per la Tariffa Standard `7d`:
 * - Fuori `[seasonStartDate .. seasonEndDate]`: `'outside'`
 * - Se `enabled === true`:
 *   - `dateStr <= today + openDays`: `'open'`
 *   - `dateStr <= max(today + openDays + onlyCheckOutDays, preSeasonCtaEnd)`: `'only_checkout'`
 *   - altrimenti: `'closed'`
 * - Se `enabled === false` (Sacro Graal canonico):
 *   - `dateStr <= preSeasonCtaEnd` (cuscinetto 10gg Only Check-Out 16–25 Dic per arrivi pre-stagione): `'only_checkout'`
 *   - altrimenti (`26 Dic – 31 Mar`): `'closed'`
 */
export function getStandard7dDateMode(
  dateStr: string,
  todayStr: string,
  rawConfig: Partial<StandardOtaWindowConfig> | null | undefined
): Standard7dDateMode {
  const cfg = sanitizeStandardOtaConfig(rawConfig);
  const d = String(dateStr || '').slice(0, 10);
  const t = String(todayStr || '').slice(0, 10);
  if (!ISO_DATE_RE.test(d) || !ISO_DATE_RE.test(t)) return 'outside';

  if (d < cfg.seasonStartDate || d > cfg.seasonEndDate) {
    return 'outside';
  }

  const preSeasonCtaEnd =
    cfg.onlyCheckOutDays > 0
      ? addDaysIso(cfg.seasonStartDate, cfg.onlyCheckOutDays - 1)
      : addDaysIso(cfg.seasonStartDate, -1);

  if (!cfg.enabled) {
    return cfg.onlyCheckOutDays > 0 && d <= preSeasonCtaEnd ? 'only_checkout' : 'closed';
  }

  const openUntil = addDaysIso(t, cfg.openDays);
  if (d <= openUntil) {
    return 'open';
  }

  if (cfg.onlyCheckOutDays > 0) {
    const dynamicCtaEnd = addDaysIso(openUntil, cfg.onlyCheckOutDays);
    const effectiveCtaEnd = dynamicCtaEnd >= preSeasonCtaEnd ? dynamicCtaEnd : preSeasonCtaEnd;
    if (d <= effectiveCtaEnd) {
      return 'only_checkout';
    }
  }

  return 'closed';
}

/**
 * Restituisce true se `dateStr` sulla Standard `7d` NON deve essere in Stop-Sell
 * (cioè è in fascia `'open'`, `'only_checkout'` o `'outside'`).
 */
export function isDateAllowedNotStopSellForStandard7d(
  dateStr: string,
  todayStr: string,
  rawConfig: Partial<StandardOtaWindowConfig> | null | undefined
): boolean {
  return getStandard7dDateMode(dateStr, todayStr, rawConfig) !== 'closed';
}

/**
 * Calcola le 3 fasce contigue (Aperto / Only Check-Out / Chiuso) ritagliate su `[max(today, seasonStart) .. seasonEnd]`
 * più l'intervallo di riduzione MinStay Peak (se attivo).
 */
export function computeStandardOtaRanges(
  todayStr: string,
  rawConfig: Partial<StandardOtaWindowConfig> | null | undefined
): StandardOtaComputedRanges {
  const cfg = sanitizeStandardOtaConfig(rawConfig);
  const t = String(todayStr || '').slice(0, 10);
  const openUntilDate = addDaysIso(t, cfg.openDays);
  const onlyCheckOutUntilDate =
    cfg.onlyCheckOutDays > 0 ? addDaysIso(openUntilDate, cfg.onlyCheckOutDays) : openUntilDate;

  const effStart = t > cfg.seasonStartDate ? t : cfg.seasonStartDate;

  let openRange: IsoDateRange | null = null;
  let onlyCheckOutRange: IsoDateRange | null = null;
  let closedRange: IsoDateRange | null = null;

  if (effStart <= cfg.seasonEndDate) {
    let cur = effStart;
    let guard = 0;
    while (cur <= cfg.seasonEndDate && guard++ < 800) {
      const mode = getStandard7dDateMode(cur, t, cfg);
      if (mode === 'open') {
        if (!openRange) openRange = { dateFrom: cur, dateTo: cur };
        else openRange.dateTo = cur;
      } else if (mode === 'only_checkout') {
        if (!onlyCheckOutRange) onlyCheckOutRange = { dateFrom: cur, dateTo: cur };
        else onlyCheckOutRange.dateTo = cur;
      } else if (mode === 'closed') {
        if (!closedRange) closedRange = { dateFrom: cur, dateTo: cur };
        else closedRange.dateTo = cur;
      }
      cur = addDaysIso(cur, 1);
    }
  }

  let minStayReducedRange: IsoDateRange | null = null;
  if (cfg.reducePeakMinStay5to3) {
    const msStart = t > PEAK_MIN_STAY_START_DATE ? t : PEAK_MIN_STAY_START_DATE;
    const msEnd = openUntilDate < PEAK_MIN_STAY_END_DATE ? openUntilDate : PEAK_MIN_STAY_END_DATE;
    if (msStart <= msEnd) {
      minStayReducedRange = { dateFrom: msStart, dateTo: msEnd };
    }
  }

  return {
    todayStr: t,
    seasonStartDate: cfg.seasonStartDate,
    seasonEndDate: cfg.seasonEndDate,
    openUntilDate,
    onlyCheckOutUntilDate,
    openRange,
    onlyCheckOutRange,
    closedRange,
    minStayReducedRange
  };
}

export function buildPeakMinStayOverride(
  todayStr: string,
  rawConfig: Partial<StandardOtaWindowConfig> | null | undefined
): PeakMinStayOverrideOption | undefined {
  const cfg = sanitizeStandardOtaConfig(rawConfig);
  if (!cfg.reducePeakMinStay5to3) return undefined;
  return {
    enabled: true,
    todayStr: String(todayStr || '').slice(0, 10),
    openDays: cfg.openDays,
    reducedMinStay: cfg.reducedPeakMinStayNights
  };
}

export function buildStandard7dOpenValues() {
  return {
    stopSells: false,
    closed: false,
    closedArrival: false,
    closedDeparture: false,
    closeToArrival: false,
    closeToDeparture: false
  };
}

export function buildStandard7dOnlyCheckOutValues() {
  return {
    stopSells: false,
    closed: false,
    closedArrival: true,
    closedDeparture: false,
    closeToArrival: true,
    closeToDeparture: false
  };
}

export function buildStandard7dClosedValues() {
  return {
    stopSells: true,
    closed: true,
    closedArrival: true,
    closedDeparture: true,
    closeToArrival: true,
    closeToDeparture: true
  };
}

const ROOM_KEY_TO_TWIN_KEY: Record<string, 'jv' | 'jvl' | 'jvr' | 'pl'> = {
  'jungle villa': 'jv',
  'jungle villa left': 'jvl',
  'jungle villa right': 'jvr',
  'peace & love villa': 'pl'
};

const HUBITAT_ROOM_KEY_TO_TWIN_KEY: Record<string, 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'l1' | 'l2'> = {
  'room 1': 'r1',
  'room 2': 'r2',
  'room 3': 'r3',
  'room 4': 'r4',
  'room 5': 'r5',
  'lodge 1': 'l1',
  'lodge 2': 'l2'
};

/**
 * Restituisce esattamente i 18 piani tariffari `Standard 7d` reali della struttura attiva
 * (mai i 2 Fake Bungalow, mai tariffe AC, mai le gemelle in standby).
 */
export function getActiveStandard7dRooms(
  activeJungleSource: JungleSourceStructureId,
  activeHubitatSource: HubitatSourceStructureId = '619403'
): ActiveStandard7dRoom[] {
  const real7dSet = new Set<number>(REAL_PRODUCTS_BY_PLAN['7d'] || []);
  const rooms: ActiveStandard7dRoom[] = [];

  for (const [roomKey, entry] of Object.entries(ALL_ACCOMMODATIONS_MAP)) {
    if (roomKey === 'fake bungalow 1' || roomKey === 'fake bungalow 2') continue;
    const twinKey = ROOM_KEY_TO_TWIN_KEY[roomKey];
    if (twinKey) {
      const pair = JUNGLE_RATE_PAIRS.find(p => p.key === twinKey && p.isStandard7d);
      if (pair) {
        rooms.push({
          rateId: activeJungleSource === '366879' ? pair.fpvId : pair.jungleId,
          roomKey,
          roomName: entry.name
        });
      }
      continue;
    }

    const hubKey = HUBITAT_ROOM_KEY_TO_TWIN_KEY[roomKey];
    if (hubKey) {
      const pair = HUBITAT_RATE_PAIRS.find(p => p.key === hubKey && p.isStandard7d);
      if (pair) {
        rooms.push({
          rateId: activeHubitatSource === '366879' ? pair.fpvId : pair.hubitatId,
          roomKey,
          roomName: entry.name
        });
      }
      continue;
    }

    const foundId = entry.ids.map(Number).find(id => real7dSet.has(id));
    if (foundId) {
      rooms.push({
        rateId: foundId,
        roomKey,
        roomName: entry.name
      });
    }
  }

  return rooms;
}

function isLiveDayMatchingMode(dayObj: any, mode: Exclude<Standard7dDateMode, 'outside'>): boolean {
  if (!dayObj) return false;
  const isStopSell = dayObj.stopSells === true || dayObj.stopSell === true || dayObj.closed === true;
  const isCta =
    dayObj.closedArrival === true ||
    dayObj.closeToArrival === true ||
    dayObj.closed_to_arrival === true ||
    dayObj.cta === true;

  if (mode === 'open') {
    return !isStopSell && !isCta;
  }
  if (mode === 'only_checkout') {
    return !isStopSell && isCta;
  }
  return isStopSell;
}

function valuesForMode(mode: Exclude<Standard7dDateMode, 'outside'>): Record<string, any> {
  if (mode === 'open') return buildStandard7dOpenValues();
  if (mode === 'only_checkout') return buildStandard7dOnlyCheckOutValues();
  return buildStandard7dClosedValues();
}

/**
 * Costruisce il payload Octorate bulk minimale e contiguo per i 18 piani Standard `7d` attivi.
 * - Salta automaticamente qualsiasi data coperta da Hard-Lock Stanze Chiuse (`closedLocks`).
 * - Se `diffOnly: true` e `calDayMapById` è fornito, include solo i giorni realmente disallineati.
 * - Valida il payload contro il Firewall AC (`validateRestrictionWritePayload`) prima di restituirlo.
 */
export function buildStandard7dBulkPayload(params: {
  todayStr: string;
  config: Partial<StandardOtaWindowConfig>;
  activeJungleSource: JungleSourceStructureId;
  activeHubitatSource?: HubitatSourceStructureId;
  closedLocks?: ClosedRoomLock[];
  calDayMapById?: Map<number, Map<string, any>>;
  diffOnly?: boolean;
}): {
  payload: Standard7dBulkItem[];
  rooms: ActiveStandard7dRoom[];
  ranges: StandardOtaComputedRanges;
  driftedDaysCount: number;
} {
  const cfg = sanitizeStandardOtaConfig(params.config);
  const t = String(params.todayStr || '').slice(0, 10);
  const ranges = computeStandardOtaRanges(t, cfg);
  const rooms = getActiveStandard7dRooms(params.activeJungleSource, params.activeHubitatSource || '619403');
  const locks = params.closedLocks || [];
  const payload: Standard7dBulkItem[] = [];
  let driftedDaysCount = 0;

  const effStart = t > cfg.seasonStartDate ? t : cfg.seasonStartDate;
  if (effStart <= cfg.seasonEndDate) {
    for (const room of rooms) {
      const liveDayMap = params.calDayMapById?.get(room.rateId);

      let blockStart: string | null = null;
      let blockEnd: string | null = null;
      let blockMode: Exclude<Standard7dDateMode, 'outside'> | null = null;

      const flushBlock = () => {
        if (blockStart && blockEnd && blockMode) {
          payload.push({
            room: room.rateId,
            dateFrom: blockStart,
            dateTo: blockEnd,
            values: valuesForMode(blockMode)
          });
        }
        blockStart = null;
        blockEnd = null;
        blockMode = null;
      };

      let cur = effStart;
      let guard = 0;
      while (cur <= cfg.seasonEndDate && guard++ < 800) {
        // Hard-Lock Stanze Chiuse vince SEMPRE
        const isLocked =
          isDateLockedForRoom(locks, room.roomKey, cur) ||
          (room.roomKey === 'jungle villa' &&
            (isDateLockedForRoom(locks, 'jungle villa left', cur) ||
              isDateLockedForRoom(locks, 'jungle villa right', cur)));

        if (isLocked) {
          flushBlock();
          cur = addDaysIso(cur, 1);
          continue;
        }

        const expectedMode = getStandard7dDateMode(cur, t, cfg);
        if (expectedMode === 'outside') {
          flushBlock();
          cur = addDaysIso(cur, 1);
          continue;
        }

        if (params.diffOnly && liveDayMap) {
          const liveDay = liveDayMap.get(cur);
          if (liveDay && isLiveDayMatchingMode(liveDay, expectedMode)) {
            flushBlock();
            cur = addDaysIso(cur, 1);
            continue;
          }
        }

        driftedDaysCount++;
        if (blockMode === expectedMode && blockEnd && addDaysIso(blockEnd, 1) === cur) {
          blockEnd = cur;
        } else {
          flushBlock();
          blockStart = cur;
          blockEnd = cur;
          blockMode = expectedMode;
        }

        cur = addDaysIso(cur, 1);
      }

      flushBlock();
    }
  }

  // 🛡️ Doppia garanzia: il payload deve superare sempre il Firewall AC
  const fw = validateRestrictionWritePayload(payload);
  if (!fw.ok) {
    throw new Error(
      `AC_FIREWALL_BLOCKED in Standard 7d builder: ${fw.violations.map(v => v.reason).join('; ')}`
    );
  }

  return { payload, rooms, ranges, driftedDaysCount };
}

export async function loadStandardOtaConfig(supabaseAdmin: any): Promise<StandardOtaWindowConfig> {
  if (!supabaseAdmin) return { ...DEFAULT_STANDARD_OTA_CONFIG };
  try {
    const { data, error } = await supabaseAdmin
      .from('telegram_config')
      .select('bot_token, updated_at')
      .eq('id', STANDARD_OTA_CONFIG_ROW_ID)
      .maybeSingle();

    if (error || !data?.bot_token) {
      return { ...DEFAULT_STANDARD_OTA_CONFIG };
    }

    const parsed = JSON.parse(data.bot_token);
    return sanitizeStandardOtaConfig({
      ...parsed,
      updatedAt: parsed?.updatedAt || data.updated_at || undefined
    });
  } catch (err) {
    console.warn('[Standard OTA Window] Errore lettura configurazione Supabase (fallback default OFF):', err);
    return { ...DEFAULT_STANDARD_OTA_CONFIG };
  }
}

export async function saveStandardOtaConfig(
  supabaseAdmin: any,
  rawConfig: Partial<StandardOtaWindowConfig>,
  updatedBy: string = 'admin_dashboard'
): Promise<StandardOtaWindowConfig> {
  const sanitized = sanitizeStandardOtaConfig({
    ...rawConfig,
    updatedAt: new Date().toISOString(),
    updatedBy
  });

  if (!supabaseAdmin) {
    throw new Error('Configurazione Supabase mancante per salvare Standard OTA Window.');
  }

  const { error } = await supabaseAdmin.from('telegram_config').upsert({
    id: STANDARD_OTA_CONFIG_ROW_ID,
    bot_token: JSON.stringify(sanitized),
    chat_id: 'standard_ota_window',
    updated_at: sanitized.updatedAt
  });

  if (error) {
    throw new Error(`Errore salvataggio configurazione Standard OTA su Supabase: ${error.message}`);
  }

  return sanitized;
}
