import { createClient } from "@supabase/supabase-js";
import { ACCOMMODATIONS, ACCOMMODATION_IDENTITIES } from "../../src/booking/resort/config/accommodations.js";
import { ALL_OCTORATE_STRUCTURE_IDS } from "./octorate-structures.js";
import { getActiveJungleSource, getCompanionRateId } from "./octorate-jungle-mirror.js";
import {
  ALL_ACCOMMODATIONS_MAP,
  getJungleTwinPairByRateId,
  JUNGLE_RATE_PAIRS,
  getHubitatTwinPairByRateId,
  HUBITAT_RATE_PAIRS
} from "./octorate-catalog.js";
import {
  CACHE_KEY_GRID_MASTER,
  doesSnapshotCoverRange,
  MasterGridCachePayload,
  readCacheRow,
  refreshMasterGridFromOctorate,
  sliceGridPayloadForRange
} from "./octorate-cache.js";

export interface LiveRoomStatus {
  slug: string;
  name: string;
  capacity: number;
  isAvailable: boolean;
  minPrice: number;
  unavailableDates: string[];
}

export interface LiveAvailabilityResult {
  hasLivePmsData: boolean;
  checkIn: string;
  checkOut: string;
  totalNights: number;
  availableRooms: LiveRoomStatus[];
  occupiedRooms: LiveRoomStatus[];
  recommendedRoomsForGuests: LiveRoomStatus[];
}

function getSupabaseAdmin() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  if (!url || !key) return null;
  return createClient(url, key);
}

/**
 * Recupera il token di accesso Octorate
 */
async function getOctorateAccessToken(): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { data } = await sb
        .from('octorate_tokens')
        .select('access_token')
        .eq('id', 'singleton')
        .maybeSingle();
      if (data?.access_token) return data.access_token;
    } catch {}
  }
  return process.env.OCTORATE_ACCESS_TOKEN || null;
}

/**
 * Genera l'elenco delle date 'YYYY-MM-DD' comprese nel soggiorno (notte per notte)
 */
function getStayNights(checkIn: string, checkOut: string): string[] {
  const nights: string[] = [];
  const start = new Date(checkIn);
  const end = new Date(checkOut);

  const cur = new Date(start);
  while (cur < end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    nights.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return nights;
}

/**
 * Controlla in tempo reale su Octorate PMS quali camere sono disponibili notte per notte
 */
export async function checkOctorateLiveAvailability(params: {
  checkIn: string;
  checkOut: string;
  numGuests?: number | null;
}): Promise<LiveAvailabilityResult> {
  const { checkIn, checkOut, numGuests = 2 } = params;
  const nights = getStayNights(checkIn, checkOut);
  const totalNights = nights.length;

  const defaultResult: LiveAvailabilityResult = {
    hasLivePmsData: false,
    checkIn,
    checkOut,
    totalNights,
    availableRooms: [],
    occupiedRooms: [],
    recommendedRoomsForGuests: []
  };

  if (nights.length === 0) return defaultResult;

  const sb = getSupabaseAdmin();
  const activeJungleSource = await getActiveJungleSource(sb);

  try {
    // 💾 SUPABASE-FIRST (0 chiamate Octorate per il Chatbot AI!)
    let ratePlans: any[] = [];
    const cachedGrid = await readCacheRow<MasterGridCachePayload>(sb, CACHE_KEY_GRID_MASTER);
    if (cachedGrid?.payload && doesSnapshotCoverRange(cachedGrid.payload, checkIn, checkOut)) {
      const sliced = sliceGridPayloadForRange(cachedGrid.payload, checkIn, checkOut);
      ratePlans = Array.isArray(sliced.grid) ? sliced.grid : (sliced.data || []);
    } else {
      // Fallback mirato con product[]= + size=50 (solo se la cache Supabase non è ancora calda)
      const refreshed = await refreshMasterGridFromOctorate(sb, {
        caller: "octorate-live-checker",
        priority: "low",
        includeStandbyMothers: false
      });
      if (refreshed) {
        const sliced = sliceGridPayloadForRange(refreshed, checkIn, checkOut);
        ratePlans = Array.isArray(sliced.grid) ? sliced.grid : (sliced.data || []);
      }
    }

    if (ratePlans.length === 0) {
      return defaultResult;
    }

    // Mappa id octorate rate plan -> mappa date -> stato
    const ratePlanDayMap = new Map<number, Map<string, { available: boolean; stopSell: boolean; price: number }>>();

    for (const rp of ratePlans) {
      const rpId = Number(rp.id);
      const dayMap = new Map<string, { available: boolean; stopSell: boolean; price: number }>();
      if (Array.isArray(rp.days)) {
        for (const day of rp.days) {
          const dStr = String(day.date || "").slice(0, 10);
          const priceNum = Number(day.price || 0);
          const isAvail =
            (day.availability === undefined || Number(day.availability) > 0) &&
            day.available !== false &&
            day.available !== 0 &&
            day.bookable !== false &&
            !day.stopSell &&
            !day.stopSells &&
            !day.closed &&
            priceNum < 10000;
          dayMap.set(dStr, {
            available: isAvail,
            stopSell: Boolean(day.stopSell || day.stopSells || day.closed),
            price: priceNum
          });
        }
      }
      ratePlanDayMap.set(rpId, dayMap);
    }

    const availableRooms: LiveRoomStatus[] = [];
    const occupiedRooms: LiveRoomStatus[] = [];

    // Mappa ciascun alloggio canonico del resort (con supporto Twin Jungle + Fail-Closed)
    for (const ident of ACCOMMODATION_IDENTITIES) {
      const octorateId = ident.octorateId;
      const companionId = octorateId ? getCompanionRateId(octorateId) : null;
      const roomConf = ACCOMMODATIONS.find(a => a.name.toLowerCase() === ident.name.toLowerCase() || a.octorateId === octorateId);
      const capacity = roomConf ? (roomConf.baseGuests + roomConf.maxExtraGuests) : 2;

      let isFullyFree = true;
      const unavailableDates: string[] = [];
      let minPrice = roomConf ? roomConf.pricePerNight : 1800;

      // Controlla TUTTI i rate plan presenti in griglia per questo alloggio (sia Madre che BE):
      // una notte è libera SOLO se nessun rate plan attivo (Madre/BE) la segnala chiusa/occupata.
      const candidateMaps: Array<Map<string, { available: boolean; stopSell: boolean; price: number }>> = [];
      const seenRpIds = new Set<number>();
      const pushRpId = (rid: number | null | undefined) => {
        const n = Number(rid || 0);
        if (!n || seenRpIds.has(n)) return;
        seenRpIds.add(n);
        const m = ratePlanDayMap.get(n);
        if (m) candidateMaps.push(m);
      };
      pushRpId(octorateId);
      pushRpId(companionId);
      const jPair = getJungleTwinPairByRateId(octorateId);
      if (jPair) {
        for (const p of JUNGLE_RATE_PAIRS) {
          if (p.key === jPair.key && (p.isMother || p.isBe)) {
            pushRpId(p.fpvId);
            pushRpId(p.jungleId);
          }
        }
      }
      const hPair = getHubitatTwinPairByRateId(octorateId);
      if (hPair) {
        for (const p of HUBITAT_RATE_PAIRS) {
          if (p.key === hPair.key && (p.isMother || p.isBe)) {
            pushRpId(p.fpvId);
            pushRpId(p.hubitatId);
          }
        }
      }
      const mapEntry = Object.values(ALL_ACCOMMODATIONS_MAP).find(
        (a) => a.motherId === octorateId || a.ids.includes(String(octorateId))
      );
      if (mapEntry) {
        pushRpId(mapEntry.motherId);
        if (mapEntry.ids[1]) pushRpId(Number(mapEntry.ids[1]));
      }

      if (candidateMaps.length > 0) {
        for (const night of nights) {
          let nightFree = true;
          let nightPrice = 0;
          for (const dMap of candidateMaps) {
            const dInfo = dMap.get(night);
            if (!dInfo || !dInfo.available) {
              nightFree = false;
              break;
            }
            if (dInfo.price > 0 && dInfo.price < 10000) {
              nightPrice = dInfo.price;
            }
          }
          if (!nightFree) {
            isFullyFree = false;
            unavailableDates.push(night);
          } else if (nightPrice > 0) {
            minPrice = nightPrice;
          }
        }
      } else {
        // Fail-Closed: se non presente nei dati live Octorate, non dichiarare mai la camera libera
        isFullyFree = false;
        unavailableDates.push(...nights);
      }

      const statusItem: LiveRoomStatus = {
        slug: ident.canonicalSlug,
        name: ident.name,
        capacity,
        isAvailable: isFullyFree,
        minPrice,
        unavailableDates
      };

      if (isFullyFree) {
        availableRooms.push(statusItem);
      } else {
        occupiedRooms.push(statusItem);
      }
    }

    // Filtra le stanze raccomandate per la capienza richiesta (con tolleranza)
    const targetGuests = numGuests || 2;
    const recommendedRoomsForGuests = availableRooms.filter(r => r.capacity >= targetGuests);

    return {
      hasLivePmsData: true,
      checkIn,
      checkOut,
      totalNights,
      availableRooms,
      occupiedRooms,
      recommendedRoomsForGuests
    };
  } catch (err) {
    console.warn("[OctorateLiveChecker] Errore verifica disponibilità live:", err);
    return defaultResult;
  }
}

