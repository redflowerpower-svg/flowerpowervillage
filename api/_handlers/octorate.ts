import fs from "fs";
import path from "path";
import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { sendDepartmentTelegramMessage } from "../_helpers/telegram.js";
import { ALL_OCTORATE_STRUCTURE_IDS, OCTORATE_STRUCTURES, getOctorateStructureByRoomId } from "../_helpers/octorate-structures.js";
import { executeOctorateMove } from "../_helpers/octorate-move.js";
import { postOctorateCalendarBulkWithRetry } from "../_helpers/octorate-client.js";
import {
  computeStandbyKeepAlivePrice,
  expandMinStayEntryWithStandbyKeepAlive,
  getActiveJungleSource,
  getCompanionRateId,
  getJungleTwinPairByRateId,
  isLowSeasonKeepAliveDate,
  switchActiveJungleStructure,
  syncActiveToStandbyCalendar,
  JungleSourceStructureId
} from "../_helpers/octorate-jungle-mirror.js";
import {
  expandHubitatMinStayEntryWithStandbyKeepAlive,
  getActiveHubitatSource,
  getHubitatCompanionRateId,
  getHubitatTwinPairByRateId,
  HUBITAT_TWIN_ROOMS,
  HUBITAT_RATE_PAIRS,
  HubitatSourceStructureId,
  switchActiveHubitatStructure,
  syncActiveToStandbyHubitatCalendar
} from "../_helpers/octorate-hubitat-mirror.js";
import {
  ClosedRoomLock,
  LOCKABLE_ROOMS,
  loadClosedRoomLocks,
  resolveLockableRoom,
  saveClosedRoomLocks,
  sealLockedRoomRangeOnOctorate
} from "../_helpers/octorate-closed-room-lock.js";
import {
  getOctorateAccessTokenLazy,
  getOctorateDailyCap,
  getOctorateDiscretionaryCaps,
  getThailandTodayISO,
  OCTORATE_COST_PER_CALL_EUR,
  OctorateBudgetExceededError,
  octorateFetch
} from "../_helpers/octorate-fetch.js";
import {
  applyBulkPatchToGridCache,
  CACHE_KEY_BOOKINGS_MASTER,
  CACHE_KEY_GRID_MASTER,
  clearLocalMemoryCache,
  compactAndDiffMinStayUpdates,
  doesSnapshotCoverRange,
  getDefaultSeasonRange,
  MasterBookingsCachePayload,
  MasterGridCachePayload,
  readCacheRow,
  refreshMasterGridFromOctorate,
  sliceGridPayloadForRange,
  writeCacheRow
} from "../_helpers/octorate-cache.js";

function getSupabaseAdmin() {
  let url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://gjqevgkbjkharczhikcl.supabase.co";
  let key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!key) {
    try {
      for (const fileName of ['.env.local', '.env']) {
        const envPath = path.resolve(process.cwd(), fileName);
        if (fs.existsSync(envPath)) {
          const content = fs.readFileSync(envPath, 'utf8');
          for (const line of content.split('\n')) {
            const trimmed = line.trim();
            if (trimmed && !trimmed.startsWith('#')) {
              if (trimmed.startsWith('SUPABASE_SERVICE_ROLE_KEY=')) {
                key = trimmed.replace('SUPABASE_SERVICE_ROLE_KEY=', '').trim().replace(/^["']|["']$/g, '');
              } else if (trimmed.startsWith('SUPABASE_URL=')) {
                if (!url) url = trimmed.replace('SUPABASE_URL=', '').trim().replace(/^["']|["']$/g, '');
              }
            }
          }
        }
        if (key) break;
      }
    } catch { }
  }

  return (url && key) ? createClient(url, key) : null;
}

const OFFICIAL_BE_RATE_IDS = new Set([
  529784, 495807, 495980, 495566, 960403, 960415, 960427, 960391,
  449348, 449385, 449422, 449668, 449675, 449674, 449678, 449684,
  449699, 449724, 449730, 449736, 923905, 449742, 932243, 932256,
  971329, 971338, 971347, 971356, 971365, 971374, 971383
]);

// 1. handleOctorateExchange
export async function handleOctorateExchange(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing (URL or Service Role Key)' });
  }

  const { code, redirectUri } = req.body;
  if (!code) {
    return res.status(400).json({ error: 'Authorization code is required' });
  }

  const clientId = process.env.VITE_OCTORATE_CLIENT_ID;
  const clientSecret = process.env.OCTORATE_SECRET_KEY;

  if (!clientId || !clientSecret) {
    return res.status(500).json({ error: 'Server configuration missing (Client ID or Secret)' });
  }

  try {
    const octorateUrl = "https://api.octorate.com/octobook/rest/v1/identity/token";

    const bodyParams = new URLSearchParams({
      grant_type: "code",
      code: code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri || "https://localhost/",
    });

    const response = await fetch(octorateUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyParams.toString(),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      return res.status(response.status).json({ error: `Octorate exchange failed: ${errorBody}` });
    }

    const tokens = await response.json();

    const { error: dbError } = await supabaseAdmin
      .from('octorate_tokens')
      .upsert({
        id: 'singleton',
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        updated_at: new Date().toISOString(),
      });

    if (dbError) {
      return res.status(500).json({ error: `Database storage failed: ${dbError.message}` });
    }

    return res.status(200).json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
}

// 2. handleOctorateRefresh
export async function handleOctorateRefresh(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing (URL or Service Role Key)' });
  }

  const clientId = process.env.VITE_OCTORATE_CLIENT_ID;
  const clientSecret = process.env.OCTORATE_SECRET_KEY;

  if (!clientId || !clientSecret) {
    return res.status(500).json({ error: 'Server configuration missing (Client ID or Secret)' });
  }

  try {
    const { data: currentTokens, error: fetchError } = await supabaseAdmin
      .from('octorate_tokens')
      .select('refresh_token')
      .eq('id', 'singleton')
      .maybeSingle();

    if (fetchError || !currentTokens?.refresh_token) {
      return res.status(400).json({ error: 'No refresh token available in database' });
    }

    const octorateUrl = "https://api.octorate.com/connect/rest/v1/identity/refresh";

    const bodyParams = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: currentTokens.refresh_token,
      client_id: clientId,
      client_secret: clientSecret,
    });

    const response = await fetch(octorateUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: bodyParams.toString(),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      return res.status(response.status).json({ error: `Octorate refresh failed: ${errorBody}` });
    }

    const tokens = await response.json();

    const { error: dbError } = await supabaseAdmin
      .from('octorate_tokens')
      .upsert({
        id: 'singleton',
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        updated_at: new Date().toISOString(),
      });

    if (dbError) {
      return res.status(500).json({ error: `Database storage update failed: ${dbError.message}` });
    }

    return res.status(200).json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
}

// 3. handleOctorateTokens
export async function handleOctorateTokens(req: VercelRequest, res: VercelResponse) {
  const internalSecret = req.headers['x-internal-secret'];
  if (!process.env.INTERNAL_API_SECRET || internalSecret !== process.env.INTERNAL_API_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  if (req.method === 'GET') {
    const { data, error } = await supabaseAdmin
      .from('octorate_tokens')
      .select('access_token, refresh_token, expires_in, updated_at')
      .eq('id', 'singleton')
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ data });
  }

  if (req.method === 'POST') {
    const { access_token, refresh_token, expires_in } = req.body;

    const { error } = await supabaseAdmin
      .from('octorate_tokens')
      .upsert({
        id: 'singleton',
        access_token,
        refresh_token,
        expires_in,
        updated_at: new Date().toISOString(),
      });

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ success: true });
  }

  if (req.method === 'DELETE') {
    const { error } = await supabaseAdmin
      .from('octorate_tokens')
      .delete()
      .eq('id', 'singleton');

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// 4. handleOctorateClientGet - SECURITY HARDENED
// Non espone MAI access_token o refresh_token a client non autorizzati.
// Restituisce solo lo stato di connessione booleano e data di aggiornamento.
export async function handleOctorateClientGet(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const internalSecret = req.headers['x-internal-secret'];
  const isAuthorized = process.env.INTERNAL_API_SECRET && internalSecret === process.env.INTERNAL_API_SECRET;

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing (URL or Service Role Key)' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('octorate_tokens')
      .select('access_token, refresh_token, expires_in, updated_at')
      .eq('id', 'singleton')
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });

    // Solo se fornito il segreto interno di sistema (es. script CLI o microservizio server)
    if (isAuthorized) {
      return res.status(200).json({ data });
    }

    // Risposta pubblica sicura: zero credenziali esposte
    const isConnected = Boolean(data?.access_token);
    return res.status(200).json({
      connected: isConnected,
      updated_at: data?.updated_at || null,
      data: {
        connected: isConnected,
        updated_at: data?.updated_at || null,
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
}

// 5. handleOctorateClientClear - SECURITY HARDENED
// Richiede tassativamente x-internal-secret per evitare cancellazioni non autorizzate.
export async function handleOctorateClientClear(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const internalSecret = req.headers['x-internal-secret'];
  if (!process.env.INTERNAL_API_SECRET || internalSecret !== process.env.INTERNAL_API_SECRET) {
    return res.status(401).json({ error: 'Unauthorized: internal secret required to clear tokens' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing (URL or Service Role Key)' });
  }

  try {
    const { error } = await supabaseAdmin
      .from('octorate_tokens')
      .delete()
      .eq('id', 'singleton');

    if (error) {
      return res.status(500).json({ error: `Database clear failed: ${error.message}` });
    }

    return res.status(200).json({ success: true, message: 'Tokens cleared successfully' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
}

function toThailandDateStr(raw: any): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s.slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch (e) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}

// 6. handleOctorateBookings (Supabase-First Mirror Cache — 0 chiamate Octorate salvo ?forceRefresh=1)
export async function handleOctorateBookings(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  try {
    const dateFrom = (req.query.dateFrom as string) || (req.query.startDate as string) || getThailandTodayISO();
    const dateToObj = new Date(Date.now() + 185 * 24 * 60 * 60 * 1000);
    const dateTo = (req.query.dateTo as string) || (req.query.endDate as string) || getThailandTodayISO(dateToObj);
    const forceRefresh = req.query.forceRefresh === '1' || req.query.forceRefresh === 'true';

    // 1. Supabase-First: servi dallo snapshot condiviso (0 chiamate Octorate!)
    if (!forceRefresh) {
      const cached = await readCacheRow<MasterBookingsCachePayload>(supabaseAdmin, CACHE_KEY_BOOKINGS_MASTER);
      if (cached?.payload && Array.isArray(cached.payload.data)) {
        const filtered = cached.payload.data.filter((b: any) => {
          const bIn = String(b?.check_in || b?.checkin || '').slice(0, 10);
          const bOut = String(b?.check_out || b?.checkout || '').slice(0, 10);
          if (!bIn || !bOut) return true;
          return bOut >= dateFrom && bIn <= dateTo;
        });
        return res.status(200).json({
          success: true,
          cached: true,
          cacheUpdatedAt: cached.updatedAt,
          data: filtered,
          count: filtered.length
        });
      }
    }

    const { accessToken } = await getOctorateAccessTokenLazy(supabaseAdmin, { caller: 'octorate-bookings' });

    let octorateReservations: any[] = [];
    if (accessToken) {
      try {
        const defRange = getDefaultSeasonRange();
        const fetchFrom = dateFrom < defRange.dateFrom ? dateFrom : defRange.dateFrom;
        const fetchTo = dateTo > defRange.dateTo ? dateTo : defRange.dateTo;
        const pageSize = 100;
        const maxPages = 25;
        const rawById = new Map<string, { item: any; fetchedStructureId: string }>();

        await Promise.all(
          ALL_OCTORATE_STRUCTURE_IDS.map(async (structId) => {
            let page = 0;
            let hasMore = true;
            while (hasMore && page < maxPages) {
              // Filtro ufficiale Octorate `status=CONFIRMED`: salta le vecchie cancellazioni evitando troncamenti e tagliando l'83% delle chiamate!
              const octUrl = `https://api.octorate.com/connect/rest/v1/reservation/${structId}?type=STAY&status=CONFIRMED&startDate=${fetchFrom}&endDate=${fetchTo}&size=${pageSize}&page=${page}`;
              const octRes = await octorateFetch(
                octUrl,
                {
                  method: 'GET',
                  headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json'
                  }
                },
                {
                  supabaseAdmin,
                  caller: 'octorate-bookings',
                  // Il click manuale esplicito dell'Admin (`forceRefresh=1`) non deve mai essere bloccato dal Circuit Breaker!
                  priority: forceRefresh ? 'critical' : 'low'
                }
              );

              if (octRes.ok) {
                const octJson = await octRes.json();
                const pageItems = octJson && Array.isArray(octJson.data)
                  ? octJson.data
                  : (Array.isArray(octJson) ? octJson : (octJson.reservations || []));

                if (Array.isArray(pageItems) && pageItems.length > 0) {
                  for (const item of pageItems) {
                    const idStr = String(item.id || item.reservationId || '');
                    if (!idStr) continue;
                    const prodId = item.product || item.roomTypeId || item.roomId || '';
                    const inferredStruct = item.accommodation?.id
                      ? String(item.accommodation.id)
                      : getOctorateStructureByRoomId(prodId).id;
                    const existing = rawById.get(idStr);
                    if (!existing || structId === inferredStruct) {
                      rawById.set(idStr, { item, fetchedStructureId: inferredStruct || structId });
                    }
                  }
                  if (pageItems.length < pageSize) {
                    hasMore = false;
                  } else {
                    page++;
                  }
                } else {
                  hasMore = false;
                }
              } else {
                console.warn(`[api/resort/octorate-bookings] Octorate API status ${octRes.status} for structure ${structId} on page ${page}`);
                hasMore = false;
              }
            }
          })
        );

        octorateReservations = Array.from(rawById.values()).map(({ item: r, fetchedStructureId }) => {
          const inStr = toThailandDateStr(r.checkin || r.check_in || r.checkIn || r.startDate);
          const outStr = toThailandDateStr(r.checkout || r.check_out || r.checkOut || r.endDate);
          const prodId = String(r.product || r.roomTypeId || r.roomId || r.accommodation_id || '');
          const structCfg = OCTORATE_STRUCTURES.find(s => s.id === fetchedStructureId) || getOctorateStructureByRoomId(prodId);
          return {
            id: String(r.id || r.reservationId || Math.random()),
            refer: r.refer ? String(r.refer) : undefined,
            channelRefer: r.channelRefer ? String(r.channelRefer) : undefined,
            externalMappingReference: r.externalMappingReference ? String(r.externalMappingReference) : undefined,
            createTime: r.createTime || undefined,
            updateTime: r.updateTime || undefined,
            guest_name: r.guestName || r.guest_name || `${r.firstName || r.first_name || 'Ospite'} ${r.lastName || r.last_name || ''}`.trim(),
            guest_email: r.guestMailAddress || r.email || r.guestEmail || r.customerEmail || (r.guests && r.guests[0]?.email) || (r.guests && r.guests[0]?.mailAddress) || '',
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
          };
        });

        // Tieni solo le prenotazioni confermate in cache Supabase (compatta il DB da ~800KB a ~30KB, 0 vecchie cancellazioni!)
        const activeBookingsOnly = octorateReservations.filter((b: any) => b.status !== 'cancelled');

        await writeCacheRow(
          supabaseAdmin,
          CACHE_KEY_BOOKINGS_MASTER,
          {
            success: true,
            dateFrom: fetchFrom,
            dateTo: fetchTo,
            updatedAt: new Date().toISOString(),
            source: forceRefresh ? 'admin-force-refresh' : 'bookings-warmup',
            data: activeBookingsOnly,
            count: activeBookingsOnly.length
          },
          { dateFrom: fetchFrom, dateTo: fetchTo, count: activeBookingsOnly.length, rawFetched: octorateReservations.length }
        );
        octorateReservations = activeBookingsOnly;
      } catch (octErr: any) {
        if (octErr instanceof OctorateBudgetExceededError) {
          const stale = await readCacheRow<MasterBookingsCachePayload>(supabaseAdmin, CACHE_KEY_BOOKINGS_MASTER, true);
          if (stale?.payload?.data) {
            return res.status(200).json({
              success: true,
              cached: true,
              budgetLimited: true,
              cacheUpdatedAt: stale.updatedAt,
              data: stale.payload.data,
              count: stale.payload.data.length
            });
          }
        }
        console.warn('[api/resort/octorate-bookings] Octorate reservations fetch notice:', octErr);
      }
    }

    const filtered = octorateReservations.filter((b: any) => {
      const bIn = String(b?.check_in || '').slice(0, 10);
      const bOut = String(b?.check_out || '').slice(0, 10);
      if (!bIn || !bOut) return true;
      return bOut >= dateFrom && bIn <= dateTo;
    });

    console.log(`[BACKEND Octorate Bookings] Trovate ${filtered.length}/${octorateReservations.length} prenotazioni Octorate dal ${dateFrom} al ${dateTo}`);

    return res.status(200).json({ success: true, cached: false, data: filtered, count: filtered.length });
  } catch (error: any) {
    console.error('[api/resort/octorate-bookings] Exception:', error);
    return res.status(500).json({ error: error.message });
  }
}

// In-memory grid cache (solo micro-cache locale; la fonte primaria è Supabase `octorate_cache_store`)
const gridCache = new Map<string, { timestamp: number; payload: any }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export function clearOctorateGridCache(): void {
  gridCache.clear();
  clearLocalMemoryCache();
}

// 7. handleOctorateGrid (Supabase-First Mirror Cache — 0 chiamate Octorate per sito pubblico, LM1 e admin!)
export async function handleOctorateGrid(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const dateFrom = (req.query.dateFrom as string) || getThailandTodayISO();
  const dateTo = req.query.dateTo as string;
  const structureId = process.env.VITE_OCTORATE_STRUCTURE_ID || "366879";
  const requestedStructure = (req.query.structureId as string) || (req.query.resortId as string) || '';
  // NOTA COSTI: `nocache=1` legacy viene intenzionalmente ignorato per non bruciare €0,17 a ricerca pubblica.
  // Solo `?forceRefresh=1` (pulsante esplicito Admin) forza una chiamata live mirata verso Octorate.
  // `?cacheOnly=1` (es. Social Studio LM1) forza la lettura 100% da Cache Supabase senza mai chiamare Octorate.
  const forceRefresh = req.query.forceRefresh === '1' || req.query.forceRefresh === 'true';
  const cacheOnly = !forceRefresh && (req.query.cacheOnly === '1' || req.query.cacheOnly === 'true');

  if (!dateTo) {
    return res.status(400).json({ error: 'Missing dateTo query parameter' });
  }

  const cacheKey = `${requestedStructure || structureId}_${dateFrom}_${dateTo}`;
  // Cache Edge CDN Vercel (3 min + 10 min SWR) sulle letture pubbliche: azzera sia egress Supabase sia invocazioni serverless!
  if (!forceRefresh) {
    res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  if (!forceRefresh) {
    const memHit = gridCache.get(cacheKey);
    if (memHit && Date.now() - memHit.timestamp < CACHE_TTL_MS) {
      return res.status(200).json(memHit.payload);
    }

    // 1. Leggi lo snapshot condiviso da Supabase `grid_master_v1` (0 chiamate Octorate!)
    if (!requestedStructure) {
      const sbCached = await readCacheRow<MasterGridCachePayload>(supabaseAdmin, CACHE_KEY_GRID_MASTER);
      const seasonBounds = getDefaultSeasonRange();
      // Protezione anti-bot: se la cache esiste e copre la finestra richiesta, OPPURE la richiesta è oltre la fine stagione
      // (date chiuse perpetuamente post-stagione), OPPURE il chiamante ha chiesto `cacheOnly=1`, servi dalla cache a €0,00!
      const isOutOfSeasonQuery = dateFrom > seasonBounds.dateTo || (dateTo > seasonBounds.dateTo && sbCached?.payload?.dateTo === seasonBounds.dateTo);
      if (sbCached?.payload && (cacheOnly || doesSnapshotCoverRange(sbCached.payload, dateFrom, dateTo) || isOutOfSeasonQuery)) {
        const sliced = {
          ...sliceGridPayloadForRange(sbCached.payload, dateFrom, dateTo),
          cached: true,
          cacheOnly: cacheOnly || undefined,
          cacheUpdatedAt: sbCached.updatedAt
        };
        gridCache.set(cacheKey, { timestamp: Date.now(), payload: sliced });
        return res.status(200).json(sliced);
      }
      if (cacheOnly) {
        return res.status(200).json({
          success: true,
          dateFrom,
          dateTo,
          data: [],
          grid: [],
          beGrid: [],
          standbyTwins: [],
          totalFetched: 0,
          cached: true,
          cacheOnly: true
        });
      }
    }
  }

  try {
    // 2. Refresh mirato con `product[]=` + `size=50` (solo ~2-3 chiamate Octorate invece di 17-18!)
    // Scarichiamo la finestra stagionale ampia in un colpo solo così tutte le richieste successive sono a 0 call.
    const defRange = getDefaultSeasonRange();
    const fetchFrom = requestedStructure ? dateFrom : (dateFrom < defRange.dateFrom ? dateFrom : defRange.dateFrom);
    const fetchTo = requestedStructure ? dateTo : (dateTo > defRange.dateTo ? dateTo : defRange.dateTo);

    const masterPayload = await refreshMasterGridFromOctorate(supabaseAdmin, {
      dateFrom: fetchFrom,
      dateTo: fetchTo,
      caller: forceRefresh ? 'octorate-grid:force-refresh' : 'octorate-grid:warmup',
      priority: forceRefresh ? 'critical' : 'low',
      includeStandbyMothers: forceRefresh,
      includeFakeBungalows: false,
      requestedStructure: requestedStructure || undefined
    });

    if (!masterPayload) {
      throw new Error('Impossibile recuperare la griglia da Octorate (token assente o risposta vuota).');
    }

    const sliced = {
      ...sliceGridPayloadForRange(masterPayload, dateFrom, dateTo),
      cached: false,
      cacheUpdatedAt: masterPayload.updatedAt
    };

    console.log(`[OCTORATE GRID] Refresh mirato completato (${masterPayload.totalFetched} rate plans, activeJungle=${masterPayload.activeJungleSource}) -> ritagliato ${dateFrom}..${dateTo}.`);
    gridCache.set(cacheKey, { timestamp: Date.now(), payload: sliced });
    return res.status(200).json(sliced);
  } catch (error: any) {
    // Fallback resiliente: servi lo snapshot Supabase anche se parziale/stale (es. Circuit Breaker attivo)
    const sbFallback = await readCacheRow<MasterGridCachePayload>(supabaseAdmin, CACHE_KEY_GRID_MASTER, true);
    if (sbFallback?.payload) {
      const sliced = {
        ...sliceGridPayloadForRange(sbFallback.payload, dateFrom, dateTo),
        cached: true,
        stale: true,
        budgetLimited: error instanceof OctorateBudgetExceededError,
        cacheUpdatedAt: sbFallback.updatedAt
      };
      console.warn(`[Octorate Grid] Serving Supabase fallback cache for ${dateFrom}..${dateTo} (${error?.message})`);
      return res.status(200).json(sliced);
    }

    console.error("[OCTORATE GRID ERROR CRITICO]:", error);
    const staleCached = gridCache.get(cacheKey);
    if (staleCached) {
      return res.status(200).json(staleCached.payload);
    }
    return res.status(500).json({ error: error.message || 'Error processing grid' });
  }
}

// Global DRY_RUN mode flag (simulazione in memoria / log per la massima sicurezza)
const DRY_RUN = true;
const STAGING_LOCK_IDS = new Set(['649669', '921799']);

// 8. handleOctorateMinStay - Dynamic Minimum Stay (Gap-Filling) & Rollback Handler
export async function handleOctorateMinStay(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { updates, resetToBaseline, dryRun, executionMode, isTestEnvironment } = req.body || {};
  const updateItems = Array.isArray(updates) ? updates : [];
  const isSimulation = dryRun !== undefined ? Boolean(dryRun) : (executionMode === 'simulation' || DRY_RUN);

  // STAGING LOCK CHECK: Se siamo in AMBIENTE DI TEST (test_bungalows / isTestEnvironment), consentiamo la scrittura solo per gli alloggi fittizi
  if (!isSimulation && (executionMode === 'test_bungalows' || isTestEnvironment)) {
    const invalidTarget = updateItems.find((item: any) => {
      const idStr = String(item.roomTypeId || item.motherId || item.id || item.octorateId || item.room || '');
      return !STAGING_LOCK_IDS.has(idStr);
    });

    if (invalidTarget) {
      const targetId = String(invalidTarget.roomTypeId || invalidTarget.motherId || invalidTarget.id || invalidTarget.octorateId);
      console.error(`[STAGING LOCK BLOCKED] Tentativo di scrittura in test_bungalows bloccato per l'alloggio non-staging ID ${targetId}`);
      return res.status(403).json({
        error: `Staging Lock Attivo: La scrittura reale in ambiente di test è consentita esclusivamente per gli alloggi fittizi #649669 e #921799. Target bloccato: ${targetId}`,
        blockedTarget: invalidTarget
      });
    }
  }

  if (isSimulation) {
    console.log(`[MIN-STAY DRY RUN SIMULATION] Elaborati ${updateItems.length} aggiornamenti dinamici (resetToBaseline: ${Boolean(resetToBaseline)})`);
    return res.status(200).json({
      success: true,
      dryRun: true,
      message: resetToBaseline
        ? `Ripristino Notte Stagionale Base (2/5 notti) simulato con successo (${updateItems.length} stanze).`
        : `Calcolo Soggiorno Minimo Dinamico (Gap-Fill) completato in modalità SIMULAZIONE (${updateItems.length} gap trovati).`,
      updatesCount: updateItems.length,
      updates: updateItems
    });
  }

  // Esecuzione Scrittura Reale Octorate (Produzione o Ambiente di Test)
  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Supabase configuration missing' });
    }

    // Recupero token LAZY (zero chiamate /identity/refresh inutili se il token è già valido!)
    const { accessToken } = await getOctorateAccessTokenLazy(supabaseAdmin, { caller: 'octorate-min-stay' });
    if (!accessToken) {
      return res.status(400).json({ error: 'No Octorate access token available in database' });
    }

    const activeJungleSource = await getActiveJungleSource(supabaseAdmin);
    const activeHubitatSource = await getActiveHubitatSource(supabaseAdmin);
    const expandRoomSegments = (roomId: number, df: string, dt: string, ms: number) =>
      getHubitatTwinPairByRateId(roomId)
        ? expandHubitatMinStayEntryWithStandbyKeepAlive(roomId, df, dt, ms, activeHubitatSource)
        : expandMinStayEntryWithStandbyKeepAlive(roomId, df, dt, ms, activeJungleSource);

    const roomsPayloadMap = new Map<string, any>();
    for (const item of updateItems) {
      const primaryRoom = Number(item.roomTypeId || item.motherId || item.id || item.octorateId || item.room);
      const df = item.dateFrom || item.date || item.from_date || item.startDate;
      const dt = item.dateTo || item.to_date || item.endDate;
      const ms = Number(item.minStay || item.min_stay || item.minimumStay || 2);

      for (const seg of expandRoomSegments(primaryRoom, df, dt, ms)) {
        roomsPayloadMap.set(`${seg.room}_${seg.dateFrom}_${seg.dateTo}`, seg);
      }

      const companionId = getCompanionRateId(primaryRoom) || getHubitatCompanionRateId(primaryRoom);
      if (companionId) {
        for (const seg of expandRoomSegments(companionId, df, dt, ms)) {
          roomsPayloadMap.set(`${seg.room}_${seg.dateFrom}_${seg.dateTo}`, seg);
        }
      }
    }
    const rawRoomsPayload = Array.from(roomsPayloadMap.values());

    // Compattazione intervalli contigui + DIFF-ONLY contro la cache Supabase (da 19 batch -> 0-1 batch!)
    const masterCache = await readCacheRow<MasterGridCachePayload>(supabaseAdmin, CACHE_KEY_GRID_MASTER, true);
    const roomsPayload = compactAndDiffMinStayUpdates(rawRoomsPayload, masterCache?.payload);

    // Invio sincronizzazione sequenziale con backoff anti-quota per Octorate API
    const chunkSize = 250;
    const chunks: any[][] = [];
    for (let c = 0; c < roomsPayload.length; c += chunkSize) {
      chunks.push(roomsPayload.slice(c, c + chunkSize));
    }

    if (chunks.length > 0) {
      const { lastStatus, succeededItems } = await postOctorateCalendarBulkWithRetry(
        {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        chunks,
        {
          interBatchDelayMs: 900,
          quotaRetryDelayMs: 2500,
          maxQuotaRetries: 2,
          logPrefix: '[handleOctorateMinStay]',
          supabaseAdmin
        }
      );
      if (succeededItems === 0 && lastStatus >= 400) {
        throw new Error(`Octorate MinStay bulk failed (HTTP ${lastStatus})`);
      }
      // Patch in-place della cache Supabase (0 chiamate extra di rilettura!)
      await applyBulkPatchToGridCache(supabaseAdmin, roomsPayload, 'octorate-min-stay');
    } else {
      console.log(`[handleOctorateMinStay] Diff-only: 0 differenze rispetto allo stato Octorate (${rawRoomsPayload.length} righe analizzate) -> 0 batch inviati!`);
    }
    clearOctorateGridCache();

    const isTest = executionMode === 'test_bungalows' || isTestEnvironment;
    const modeLabel = isTest ? 'Ambiente di Test (Fake Bungalows)' : 'Produzione Reale Resort';

    // 📲 [TELEGRAM NOTIFICATION] Notifica manuale/dashboard Minimo Notti Dinamico
    try {
      const roomsAffected = [...new Set(updateItems.map((u: any) => u.accommodationName || u.name).filter(Boolean))];
      const tgMsg = `📏 <b>[Soggiorno Minimo Dinamico]</b>\n` +
        `🏨 <b>Sincronizzazione Octorate Completata</b>\n\n` +
        `⚙️ Modalità: <b>${isTest ? '🧪 Ambiente di Test' : '🌐 Produzione Reale Resort'}</b>\n` +
        `📊 Aggiornamenti inviati: <b>${roomsPayload.length} blocchi</b> (${chunks.length} batch)\n` +
        `🛏️ Alloggi coinvolti: <b>${roomsAffected.length}</b>\n` +
        `✅ Valori MinStay applicati su Octorate PMS.`;
      sendDepartmentTelegramMessage('village', tgMsg, { topic: 'DAILY_REPORT' }).catch(err => {
        console.warn('[handleOctorateMinStay] Telegram alert warning:', err);
      });
    } catch (tgErr) {
      console.warn('[handleOctorateMinStay] Telegram notification error:', tgErr);
    }

    return res.status(200).json({
      success: true,
      dryRun: false,
      message: `Sincronizzazione Soggiorno Minimo ${modeLabel} completata su Octorate (${roomsPayload.length} blocchi inviati su ${chunks.length} batch)`,
      updatesCount: roomsPayload.length,
      chunksCount: chunks.length
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Serverless min-stay execution error' });
  }
}

// 9. handleOctorateEnrichEmails — Recupera le email cifrate alias OTA (guestMailAddress) dai singoli dettagli prenotazione
export async function handleOctorateEnrichEmails(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  const { data: tokenData } = await supabaseAdmin
    .from('octorate_tokens')
    .select('*')
    .eq('id', 'singleton')
    .maybeSingle();

  if (!tokenData?.access_token) {
    return res.status(500).json({ error: 'Octorate access token not found' });
  }

  const token = tokenData.access_token;
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const ids: (number | string)[] = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
  const structureMap: Record<string, string> = (body.structureMap && typeof body.structureMap === 'object') ? body.structureMap : {};

  if (ids.length === 0) {
    return res.status(400).json({ error: 'Nessun ID prenotazione fornito' });
  }

  // 1. Controllo preventivo nella cache Supabase `bookings_master_v1` (0 chiamate per ID già completi!)
  const cachedBookingsRow = await readCacheRow<MasterBookingsCachePayload>(supabaseAdmin, CACHE_KEY_BOOKINGS_MASTER);
  const cachedById = new Map<string, any>();
  if (cachedBookingsRow?.payload?.data) {
    for (const b of cachedBookingsRow.payload.data) {
      if (b?.id) cachedById.set(String(b.id), b);
    }
  }

  // Limite aumentato a 400 prenotazioni per batch (concorrenza 10 per non colpire rate limit)
  const targetIds = ids.slice(0, 400);
  const contacts: Record<string, { email: string; phone: string }> = {};
  const missingIds: (number | string)[] = [];

  for (const id of targetIds) {
    const cached = cachedById.get(String(id));
    const cachedEmail = String(cached?.guest_email || '').trim().toLowerCase();
    const cachedPhone = String(cached?.guest_phone || '').trim();
    if (cachedEmail) {
      contacts[String(id)] = { email: cachedEmail, phone: cachedPhone };
    } else {
      missingIds.push(id);
    }
  }

  const concurrency = 10;
  for (let i = 0; i < missingIds.length; i += concurrency) {
    const chunk = missingIds.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (id) => {
        try {
          const preferredStruct = structureMap[String(id)] || '366879';
          const detailRes = await octorateFetch(
            `https://api.octorate.com/connect/rest/v1/reservation/${preferredStruct}/${id}`,
            {
              headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
              }
            },
            { supabaseAdmin, caller: 'octorate-enrich-emails', priority: 'critical' }
          );
          if (detailRes.ok) {
            const dJson = await detailRes.json();
            const email = (dJson.guestMailAddress || dJson.email || dJson.guestEmail || (dJson.guests && dJson.guests[0]?.email) || '').trim().toLowerCase();
            const phone = (dJson.phone || (dJson.guests && dJson.guests[0]?.phone) || '').trim();
            contacts[String(id)] = { email, phone };
          }
        } catch (err) {
          console.warn(`[enrichEmails] Errore recupero ID ${id}:`, err);
        }
      })
    );
  }

  return res.status(200).json({
    success: true,
    count: Object.keys(contacts).length,
    contacts
  });
}

// 10. handleOctorateMoveReservation — Sposta una prenotazione tra alloggi (stessa struttura o cross-struttura Octorate)
export async function handleOctorateMoveReservation(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  try {
    const result = await executeOctorateMove({
      reservationId: String(body.reservationId || '').trim(),
      sourceStructureId: String(body.sourceStructureId || '').trim(),
      targetStructureId: String(body.targetStructureId || '').trim(),
      targetProductId: Number(body.targetProductId || 0),
      targetRoomName: String(body.targetRoomName || '').trim(),
      otaSourceAction: body.otaSourceAction === 'move_to_fake' ? 'move_to_fake' : 'note_only',
      holdingProductId: Number(body.holdingProductId || 649669),
      dryRun: Boolean(body.dryRun)
    }, supabaseAdmin);
    return res.status(result.status).json(result.body);
  } catch (error: any) {
    console.error('[moveReservation] Error:', error);
    return res.status(500).json({ error: error.message || 'Errore interno spostamento prenotazione' });
  }
}

// 11. handleOctorateJungleMirror — Stato attivo/standby, sync calendario bilaterale e switch sicuro 807324 <-> 366879
export async function handleOctorateJungleMirror(req: VercelRequest, res: VercelResponse) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  if (req.method === 'GET') {
    const active = await getActiveJungleSource(supabaseAdmin);
    return res.status(200).json({
      success: true,
      activeJungleSource: active,
      standbyJungleSource: active === '807324' ? '366879' : '807324'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { data: tokenData } = await supabaseAdmin
    .from('octorate_tokens')
    .select('access_token')
    .eq('id', 'singleton')
    .maybeSingle();

  if (!tokenData?.access_token) {
    return res.status(500).json({ error: 'Octorate access token not found' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const action = String(body.action || 'sync');

  try {
    if (action === 'switch') {
      const target = String(body.targetStructureId || '') as JungleSourceStructureId;
      if (target !== '807324' && target !== '366879') {
        return res.status(400).json({ error: 'targetStructureId must be 807324 or 366879' });
      }
      const result = await switchActiveJungleStructure(supabaseAdmin, tokenData.access_token, target);
      gridCache.clear();
      return res.status(200).json(result);
    }

    const daysAhead = Number(body.daysAhead || 365);
    const result = await syncActiveToStandbyCalendar(supabaseAdmin, tokenData.access_token, { daysAhead, force: true });
    gridCache.clear();
    return res.status(200).json(result);
  } catch (error: any) {
    console.error('[octorate-jungle-mirror] Error:', error);
    return res.status(500).json({ error: error.message || 'Jungle mirror sync error' });
  }
}

// 11b. handleOctorateHubitatMirror — Stato e Switch Interscambiabile Hubitat (619403) <-> FPV (366879)
export async function handleOctorateHubitatMirror(req: VercelRequest, res: VercelResponse) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  try {
    if (req.method === 'GET') {
      const activeHubitatSource = await getActiveHubitatSource(supabaseAdmin);
      return res.status(200).json({
        success: true,
        activeHubitatSource,
        standbyHubitatSource: activeHubitatSource === '619403' ? '366879' : '619403',
        twinRooms: HUBITAT_TWIN_ROOMS,
        ratePairsCount: HUBITAT_RATE_PAIRS.length
      });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const { accessToken } = await getOctorateAccessTokenLazy(supabaseAdmin, { caller: 'octorate-hubitat-mirror' });
    if (!accessToken) {
      return res.status(401).json({ error: 'Octorate access token non disponibile' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || 'sync');

    if (action === 'switch') {
      const target = String(body.targetStructureId || '') as HubitatSourceStructureId;
      if (target !== '619403' && target !== '366879') {
        return res.status(400).json({ error: 'targetStructureId must be 619403 or 366879' });
      }
      const result = await switchActiveHubitatStructure({
        supabaseAdmin,
        accessToken,
        targetStructureId: target,
        daysAhead: Number(body.daysAhead || 365),
        keepTargetClosed: Boolean(body.keepTargetClosed)
      });
      gridCache.clear();
      return res.status(200).json(result);
    }

    const result = await syncActiveToStandbyHubitatCalendar({
      supabaseAdmin,
      accessToken,
      daysAhead: Number(body.daysAhead || 365),
      allowJulyKeepAlive: Boolean(body.allowJulyKeepAlive)
    });
    gridCache.clear();
    return res.status(200).json(result);
  } catch (error: any) {
    console.error('[octorate-hubitat-mirror] Error:', error);
    return res.status(500).json({ error: error.message || 'Hubitat mirror sync error' });
  }
}

// 12. handleOctorateClosedRoomLocks — Gestione Hard-Lock Stanze Chiuse (Anti-Riapertura su cancellazione/riduzione)
export async function handleOctorateClosedRoomLocks(req: VercelRequest, res: VercelResponse) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  try {
    if (req.method === 'GET') {
      const locks = await loadClosedRoomLocks(supabaseAdmin);
      return res.status(200).json({
        success: true,
        locks,
        rooms: LOCKABLE_ROOMS.map(r => ({
          roomKey: r.roomKey,
          motherId: r.motherId,
          name: r.name,
          productsCount: r.productIds.length
        }))
      });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const locks = await loadClosedRoomLocks(supabaseAdmin);

    if (req.method === 'DELETE' || body.action === 'delete') {
      const lockId = String(body.id || req.query?.id || '').trim();
      if (!lockId) {
        return res.status(400).json({ error: 'id mancante per rimuovere il lock' });
      }
      const nextLocks = locks.filter(l => l.id !== lockId);
      await saveClosedRoomLocks(supabaseAdmin, nextLocks);
      return res.status(200).json({ success: true, locks: nextLocks });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const action = String(body.action || 'upsert');

    if (action === 'toggle') {
      const lockId = String(body.id || '').trim();
      const nextLocks = locks.map(l =>
        l.id === lockId ? { ...l, enabled: body.enabled !== undefined ? Boolean(body.enabled) : !l.enabled, updatedAt: new Date().toISOString() } : l
      );
      await saveClosedRoomLocks(supabaseAdmin, nextLocks);
      return res.status(200).json({ success: true, locks: nextLocks });
    }

    const room = resolveLockableRoom(body.roomKey || body.motherId || body.roomName);
    if (!room) {
      return res.status(400).json({ error: 'Alloggio non valido per Hard-Lock' });
    }

    const dateFrom = String(body.dateFrom || '').slice(0, 10);
    const dateTo = String(body.dateTo || '').slice(0, 10);
    if (!dateFrom || !dateTo || dateFrom > dateTo) {
      return res.status(400).json({ error: 'Intervallo date non valido (dateFrom <= dateTo)' });
    }

    const lockId = `${room.roomKey}_${dateFrom}_${dateTo}`;
    const newLock: ClosedRoomLock = {
      id: lockId,
      roomKey: room.roomKey,
      motherId: room.motherId,
      roomName: room.name,
      dateFrom,
      dateTo,
      reason: body.reason ? String(body.reason).slice(0, 140) : 'Chiusura protetta (Anti-Riapertura)',
      enabled: true,
      updatedAt: new Date().toISOString()
    };

    const nextLocks = [...locks.filter(l => l.id !== lockId), newLock];
    await saveClosedRoomLocks(supabaseAdmin, nextLocks);

    let sealResult = { sealedEntries: 0, sealedDatesCount: 0, lastStatus: 200 };
    if (body.sealNow !== false) {
      const { data: tokenData } = await supabaseAdmin
        .from('octorate_tokens')
        .select('access_token')
        .eq('id', 'singleton')
        .maybeSingle();

      if (tokenData?.access_token) {
        const clientId = process.env.VITE_OCTORATE_CLIENT_ID || process.env.OCTORATE_CLIENT_ID || '';
        const fullSealRes = await sealLockedRoomRangeOnOctorate({
          accessToken: tokenData.access_token,
          clientId,
          roomKeyOrId: room.roomKey,
          dateFrom,
          dateTo,
          logPrefix: '[ADMIN HARD-LOCK]'
        });
        if (fullSealRes.payloadItems && fullSealRes.payloadItems.length > 0) {
          await applyBulkPatchToGridCache(supabaseAdmin, fullSealRes.payloadItems, 'admin-hard-lock');
        }
        sealResult = {
          sealedEntries: fullSealRes.sealedEntries,
          sealedDatesCount: fullSealRes.sealedDatesCount,
          lastStatus: fullSealRes.lastStatus
        };
        gridCache.clear();
      }
    }

    return res.status(200).json({
      success: true,
      lock: newLock,
      locks: nextLocks,
      sealResult
    });
  } catch (error: any) {
    console.error('[octorate-closed-room-locks] Error:', error);
    return res.status(500).json({ error: error.message || 'Errore gestione Hard-Lock stanze chiuse' });
  }
}

// 13. handleOctorateUsage — Telemetria live chiamate API Octorate (€0,01/call) + stato cache Supabase
export async function handleOctorateUsage(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  try {
    const today = getThailandTodayISO();
    const monthStart = `${today.slice(0, 7)}-01`;
    const dailyCap = getOctorateDailyCap();

    const [{ data: usageRows, error: usageErr }, gridCacheMeta, bookingsCacheMeta] = await Promise.all([
      supabaseAdmin
        .from('octorate_api_usage')
        .select('usage_date, caller, endpoint_group, calls_count, error_count, updated_at')
        .gte('usage_date', monthStart)
        .order('usage_date', { ascending: false }),
      supabaseAdmin
        .from('octorate_cache_store')
        .select('updated_at, meta')
        .eq('key', CACHE_KEY_GRID_MASTER)
        .maybeSingle(),
      supabaseAdmin
        .from('octorate_cache_store')
        .select('updated_at, meta')
        .eq('key', CACHE_KEY_BOOKINGS_MASTER)
        .maybeSingle()
    ]);

    const rows = !usageErr && Array.isArray(usageRows) ? usageRows : [];
    let todayCalls = 0;
    let todayErrors = 0;
    let monthCalls = 0;
    let monthErrors = 0;
    const todayByCaller: Record<string, number> = {};
    const monthByCaller: Record<string, number> = {};

    for (const r of rows) {
      const calls = Number(r.calls_count || 0);
      const errs = Number(r.error_count || 0);
      const caller = String(r.caller || 'unknown');
      monthCalls += calls;
      monthErrors += errs;
      monthByCaller[caller] = (monthByCaller[caller] || 0) + calls;

      if (String(r.usage_date).slice(0, 10) === today) {
        todayCalls += calls;
        todayErrors += errs;
        todayByCaller[caller] = (todayByCaller[caller] || 0) + calls;
      }
    }

    return res.status(200).json({
      success: true,
      today,
      monthStart,
      costPerCallEur: OCTORATE_COST_PER_CALL_EUR,
      dailyCap,
      dailyCapEur: Number((dailyCap * OCTORATE_COST_PER_CALL_EUR).toFixed(2)),
      discretionaryCap: getOctorateDiscretionaryCaps(),
      todayCalls,
      todayErrors,
      todayCostEur: Number((todayCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)),
      monthCalls,
      monthErrors,
      monthCostEur: Number((monthCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)),
      todayByCaller,
      monthByCaller,
      cache: {
        gridUpdatedAt: gridCacheMeta?.data?.updated_at || null,
        gridMeta: gridCacheMeta?.data?.meta || null,
        bookingsUpdatedAt: bookingsCacheMeta?.data?.updated_at || null,
        bookingsMeta: bookingsCacheMeta?.data?.meta || null
      }
    });
  } catch (error: any) {
    console.error('[octorate-usage] Error:', error);
    return res.status(500).json({ error: error.message || 'Errore lettura telemetria Octorate' });
  }
}

// 14. handleOctorateDailyUsageReport — Report giornaliero su Telegram alle 08:00 TH sulle 24h precedenti (0 chiamate Octorate!)
export async function handleOctorateDailyUsageReport(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase configuration missing' });
  }

  try {
    const now = new Date();
    const todayISO = getThailandTodayISO(now);
    const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayISO = getThailandTodayISO(yesterdayDate);
    const monthStart = `${todayISO.slice(0, 7)}-01`;
    const queryFrom = yesterdayISO < monthStart ? yesterdayISO : monthStart;
    const dailyCap = getOctorateDailyCap();

    const [{ data: usageRows }, gridCacheMeta, bookingsCacheMeta] = await Promise.all([
      supabaseAdmin
        .from('octorate_api_usage')
        .select('usage_date, caller, endpoint_group, calls_count, error_count')
        .gte('usage_date', queryFrom)
        .order('usage_date', { ascending: false }),
      supabaseAdmin
        .from('octorate_cache_store')
        .select('updated_at')
        .eq('key', CACHE_KEY_GRID_MASTER)
        .maybeSingle(),
      supabaseAdmin
        .from('octorate_cache_store')
        .select('updated_at, meta')
        .eq('key', CACHE_KEY_BOOKINGS_MASTER)
        .maybeSingle()
    ]);

    const rows = Array.isArray(usageRows) ? usageRows : [];
    let yesterdayCalls = 0;
    let yesterdayErrors = 0;
    let todayCalls = 0;
    let monthCalls = 0;
    const yesterdayByCaller: Record<string, number> = {};
    const todayByCaller: Record<string, number> = {};

    for (const r of rows) {
      const dStr = String(r.usage_date || '').slice(0, 10);
      const calls = Number(r.calls_count || 0);
      const errs = Number(r.error_count || 0);
      const caller = String(r.caller || 'unknown');

      if (dStr >= monthStart) {
        monthCalls += calls;
      }
      if (dStr === yesterdayISO) {
        yesterdayCalls += calls;
        yesterdayErrors += errs;
        yesterdayByCaller[caller] = (yesterdayByCaller[caller] || 0) + calls;
      } else if (dStr === todayISO) {
        todayCalls += calls;
        todayByCaller[caller] = (todayByCaller[caller] || 0) + calls;
      }
    }

    const fmtEur = (n: number) => `€${(n * OCTORATE_COST_PER_CALL_EUR).toFixed(2)}`;
    const fmtDateIt = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };

    const topCallersYesterday = Object.entries(yesterdayByCaller)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([k, v]) => `  • <code>${k}</code>: <b>${v}</b> (${fmtEur(v)})`)
      .join('\n');

    const topCallersToday = Object.entries(todayByCaller)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, v]) => `  • <code>${k}</code>: <b>${v}</b> (${fmtEur(v)})`)
      .join('\n');

    const statusEmoji = yesterdayCalls <= 15 ? '🟢' : (yesterdayCalls <= dailyCap ? '🟡' : '🔴');
    const tgMessage =
      `${statusEmoji} <b>[REPORT COSTI API OCTORATE — 08:00]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `📅 <b>Ultime 24h (${fmtDateIt(yesterdayISO)}):</b>\n` +
      `• Chiamate totali: <b>${yesterdayCalls}</b>${yesterdayErrors > 0 ? ` <i>(${yesterdayErrors} errori)</i>` : ''}\n` +
      `• Costo giornata: <b>${fmtEur(yesterdayCalls)}</b> <i>(tetto: ${dailyCap} call / ${fmtEur(dailyCap)})</i>\n` +
      (topCallersYesterday ? `${topCallersYesterday}\n` : `  • <i>Nessuna chiamata API registrata ieri (0,00 €)</i>\n`) +
      `\n🌅 <b>Stamattina (${fmtDateIt(todayISO)} · 00:00–08:00):</b>\n` +
      `• Chiamate: <b>${todayCalls}</b> (<b>${fmtEur(todayCalls)}</b>)\n` +
      (topCallersToday ? `${topCallersToday}\n` : '') +
      `\n📊 <b>Cumulato Mese (${todayISO.slice(0, 7)}):</b> <b>${monthCalls} call</b> = <b>${fmtEur(monthCalls)}</b>\n` +
      `💾 <b>Cache Supabase:</b> Griglia ${gridCacheMeta?.data?.updated_at ? '✅ OK' : '⚠️ Vuota'} · Prenotazioni: <b>${bookingsCacheMeta?.data?.meta?.count ?? 'N/D'}</b>`;

    const skipTelegram = req.query?.notify === '0';
    if (!skipTelegram) {
      await sendDepartmentTelegramMessage('village', tgMessage, {
        topic: 'DAILY_REPORT',
        isCritical: false,
        isServiceSuccess: true
      });
    }

    return res.status(200).json({
      success: true,
      sentToTelegram: !skipTelegram,
      yesterday: { date: yesterdayISO, calls: yesterdayCalls, errors: yesterdayErrors, costEur: Number((yesterdayCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)), byCaller: yesterdayByCaller },
      todayMorning: { date: todayISO, calls: todayCalls, costEur: Number((todayCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)), byCaller: todayByCaller },
      month: { start: monthStart, calls: monthCalls, costEur: Number((monthCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)) }
    });
  } catch (error: any) {
    console.error('[octorate-daily-report] Error:', error);
    return res.status(500).json({ error: error.message || 'Errore invio report giornaliero Octorate' });
  }
}
