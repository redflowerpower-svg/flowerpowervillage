import { isDirectReservation } from './cancellation-email.js';
import { isMirrorReservation, resolveAccommodationName } from './octorate-catalog.js';
import { parseOctorateTimestampMs } from './octorate-client.js';
import { octorateFetch } from './octorate-fetch.js';

export const ROOM4_EXPERIMENT_CONFIG_ID = 'room4_ac_experiment_v1';
export const ROOM4_AC_NOTE_HEADER = 'AIR CONDITIONER INCLUDED';

/**
 * Uniche 6 tariffe Room 4 target dell'esperimento +200 THB (Hubitat 619403 <-> FPV 366879):
 * R4 7d, R4 Main bnb-7d, R4 Main bnb-14d.
 */
export const ROOM4_TARGET_OTA_PRODUCT_IDS = new Set<number>([
  422265, 971357, // R4 7d
  332746, 971358, // R4 Main bnb-7d
  332759, 971359  // R4 Main bnb-14d
]);

/**
 * Tutti gli ID Octorate associati a Room 4 (Madre + BE + tutte le derivate Hubitat e FPV).
 */
export const ROOM4_ALL_PRODUCT_IDS = new Set<number>([
  293945, 971321,
  449724, 971356,
  422265, 971357,
  332746, 971358,
  332759, 971359,
  921894, 971360,
  921895, 971361,
  297029, 971362,
  331970, 971363,
  331971, 971364,
  421508, 971401,
  332123, 971402,
  332138, 971403
]);

export interface Room4ExperimentConfig {
  enabled: boolean;
  activatedAt: string | null; // ISO UTC timestamp
  bookingBreakfastIncluded?: boolean;
}

const DEFAULT_DISABLED_CONFIG: Room4ExperimentConfig = {
  enabled: false,
  activatedAt: null,
  bookingBreakfastIncluded: false
};

/**
 * Legge la configurazione dell'esperimento Room 4 da Supabase (`telegram_config.id = 'room4_ac_experiment_v1'`).
 * Fail-safe: su riga assente, JSON invalido o errore DB ritorna sempre `enabled: false`.
 */
export async function loadRoom4ExperimentConfig(supabaseAdmin: any): Promise<Room4ExperimentConfig> {
  if (!supabaseAdmin) return { ...DEFAULT_DISABLED_CONFIG };
  try {
    const { data, error } = await supabaseAdmin
      .from('telegram_config')
      .select('bot_token')
      .eq('id', ROOM4_EXPERIMENT_CONFIG_ID)
      .maybeSingle();

    if (error || !data?.bot_token) {
      return { ...DEFAULT_DISABLED_CONFIG };
    }

    const parsed = typeof data.bot_token === 'string' ? JSON.parse(data.bot_token) : data.bot_token;
    return {
      enabled: parsed?.enabled === true,
      activatedAt: typeof parsed?.activatedAt === 'string' && parsed.activatedAt.trim() ? parsed.activatedAt.trim() : null,
      bookingBreakfastIncluded: parsed?.bookingBreakfastIncluded === true
    };
  } catch (err) {
    console.warn('[Room4 Experiment] Errore lettura config Supabase (fallback disabled):', err);
    return { ...DEFAULT_DISABLED_CONFIG };
  }
}

export function isBookingOrExpediaChannel(booking: any): 'booking' | 'expedia' | null {
  if (!booking || typeof booking !== 'object') return null;
  if (isDirectReservation(booking)) return null;

  const raw = [
    booking?.channelName,
    booking?.channel,
    booking?.ota
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!raw) return null;
  if (raw.includes('booking engine') || raw.includes('octoevo') || raw.includes('website') || raw.includes('direct')) {
    return null;
  }
  if (raw.includes('booking.com') || raw.includes('bookingcom') || /\bbooking\b/.test(raw)) {
    return 'booking';
  }
  if (raw.includes('expedia')) return 'expedia';
  return null;
}

export function isRoom4Booking(booking: any): boolean {
  if (!booking || typeof booking !== 'object') return false;

  const candidateIds = [
    booking.product,
    booking.pmsProduct,
    booking.accommodation_id,
    booking.roomId,
    booking.roomTypeId,
    booking.rooms?.[0]?.product
  ];

  for (const rawId of candidateIds) {
    const num = Number(rawId);
    if (Number.isFinite(num) && num > 0 && ROOM4_ALL_PRODUCT_IDS.has(num)) {
      return true;
    }
  }

  const resolvedName = String(
    resolveAccommodationName(
      booking.product || booking.pmsProduct || booking.accommodation_id,
      booking.roomName || booking.accommodation_name || booking.rooms?.[0]?.roomName
    ) || ''
  )
    .trim()
    .toLowerCase();

  return resolvedName === 'room 4' || resolvedName === 'room 4 2';
}

/**
 * Verifica in modo deterministico se una prenotazione rientra nell'esperimento Room 4:
 * - Configurazione abilitata con `activatedAt` valido
 * - Non cancellata e non mirror
 * - Room 4
 * - Canale Booking.com oppure Expedia
 * - Data di creazione >= activatedAt (mai retroattivo)
 */
export function isEligibleForRoom4AcExperiment(params: {
  booking: any;
  config: Room4ExperimentConfig;
  createTimeMs?: number;
  isCancelled?: boolean;
}): { eligible: boolean; channel: 'booking' | 'expedia' | null; reason: string } {
  const { booking, config, createTimeMs, isCancelled } = params;

  if (!config?.enabled || !config.activatedAt) {
    return { eligible: false, channel: null, reason: 'experiment_disabled' };
  }
  if (!booking || typeof booking !== 'object') {
    return { eligible: false, channel: null, reason: 'missing_booking' };
  }
  if (isCancelled) {
    return { eligible: false, channel: null, reason: 'cancelled' };
  }
  if (isMirrorReservation(booking)) {
    return { eligible: false, channel: null, reason: 'mirror' };
  }
  if (!isRoom4Booking(booking)) {
    return { eligible: false, channel: null, reason: 'not_room_4' };
  }

  const channel = isBookingOrExpediaChannel(booking);
  if (!channel) {
    return { eligible: false, channel: null, reason: 'channel_excluded' };
  }

  const activatedAtMs = Date.parse(config.activatedAt);
  if (!Number.isFinite(activatedAtMs)) {
    return { eligible: false, channel, reason: 'invalid_activated_at' };
  }

  const effectiveCreateMs =
    typeof createTimeMs === 'number' && createTimeMs > 0
      ? createTimeMs
      : parseOctorateTimestampMs(booking?.createTime);

  if (!effectiveCreateMs || effectiveCreateMs < activatedAtMs) {
    return { eligible: false, channel, reason: 'created_before_activation' };
  }

  return { eligible: true, channel, reason: 'eligible' };
}

/**
 * Antepone in modo idempotente `AIR CONDITIONER INCLUDED` come riga 1 assoluta in cima alle note private.
 * - Se e gia presente alla riga 1, non modifica nulla.
 * - Se e presente in una riga successiva, la sposta alla riga 1 senza duplicarla.
 * - Se manca, la inserisce come riga 1 lasciando il testo esistente sotto.
 * Conforme Regola 28 (100% Inglese, zero |, zero **).
 */
export function prependAcIncludedHeader(existingNotes: string | null | undefined): {
  changed: boolean;
  notes: string;
} {
  const raw = String(existingNotes ?? '').replace(/\r\n/g, '\n');
  const trimmed = raw.trim();

  if (!trimmed) {
    return { changed: true, notes: ROOM4_AC_NOTE_HEADER };
  }

  const lines = trimmed.split('\n');
  const firstLineNorm = lines[0].trim().toUpperCase();

  if (firstLineNorm === ROOM4_AC_NOTE_HEADER) {
    const normalizedRest = lines.slice(1).join('\n');
    const canonical = normalizedRest ? `${ROOM4_AC_NOTE_HEADER}\n${normalizedRest}` : ROOM4_AC_NOTE_HEADER;
    return { changed: false, notes: canonical };
  }

  const otherLines = lines.filter((line) => line.trim().toUpperCase() !== ROOM4_AC_NOTE_HEADER);
  const rest = otherLines.join('\n').trim();
  const nextNotes = rest ? `${ROOM4_AC_NOTE_HEADER}\n${rest}` : ROOM4_AC_NOTE_HEADER;
  return { changed: true, notes: nextNotes };
}

/**
 * Applica in modo sicuro e idempotente `AIR CONDITIONER INCLUDED` come prima riga di `privateNotes` su Octorate.
 */
export async function applyRoom4AcPrivateNoteOnOctorate(params: {
  structId: string;
  reservationId: string;
  existingNotes?: string | null;
  accessToken: string;
  clientId?: string;
  supabaseAdmin?: any;
}): Promise<{ updated: boolean; notes: string; skipped?: boolean }> {
  const { structId, reservationId, existingNotes, accessToken, clientId, supabaseAdmin } = params;
  const prep = prependAcIncludedHeader(existingNotes);

  if (!prep.changed) {
    return { updated: false, notes: prep.notes, skipped: true };
  }

  if (!structId || !reservationId || !accessToken) {
    return { updated: false, notes: prep.notes, skipped: false };
  }

  try {
    const res = await octorateFetch(
      `https://api.octorate.com/connect/rest/v1/reservation/${structId}/${reservationId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(clientId ? { 'Octorate-Api-Key': clientId } : {}),
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({ privateNotes: prep.notes })
      },
      {
        supabaseAdmin,
        caller: 'room4-ac-experiment',
        priority: 'critical'
      }
    );

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[Room4 Experiment] PATCH privateNotes fallito per #${reservationId} (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
      return { updated: false, notes: prep.notes };
    }

    return { updated: true, notes: prep.notes };
  } catch (err) {
    console.warn(`[Room4 Experiment] Errore PATCH privateNotes per #${reservationId}:`, err);
    return { updated: false, notes: prep.notes };
  }
}
