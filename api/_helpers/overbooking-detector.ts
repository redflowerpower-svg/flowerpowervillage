import { sendDepartmentTelegramMessage } from "./telegram.js";
import { formatDateDMY, toThailandDateStr } from "./date-formatter.js";
import { isMirrorReservation } from "./octorate-catalog.js";

export interface CanonicalAccommodation {
  key: string;
  name: string;
  motherId: number;
  linkedKeys?: string[];
}

function resolveCanonicalAccommodation(
  booking: any,
  accommodationsMap?: Record<string, { motherId: number; name: string; ids: string[]; keywords: string[][]; linkedKeys?: string[] }>
): CanonicalAccommodation | null {
  if (!booking || !accommodationsMap) return null;
  const bProduct = String(booking.product || booking.pmsProduct || booking.accommodation_id || booking.roomId || '').trim();
  const bName = String(booking.roomName || booking.accommodation_name || booking.room_name || '').toLowerCase().trim();

  // 1. Direct match by Product ID in rate plans map
  if (bProduct) {
    for (const [key, entry] of Object.entries(accommodationsMap)) {
      if (entry.ids.includes(bProduct)) {
        return { key, name: entry.name, motherId: entry.motherId, linkedKeys: entry.linkedKeys };
      }
    }
  }

  // 2. Fuzzy match by name/keywords
  if (bName) {
    if (bName.includes('jvr') || bName.includes('right')) {
      return { key: 'jungle villa right', name: 'Jungle Villa Right', motherId: 495796, linkedKeys: ['jungle villa'] };
    }
    if (bName.includes('jvl') || bName.includes('left')) {
      return { key: 'jungle villa left', name: 'Jungle Villa Left', motherId: 495795, linkedKeys: ['jungle villa'] };
    }

    for (const [key, entry] of Object.entries(accommodationsMap)) {
      const matchAllGroups = entry.keywords.every(group => group.some(kw => bName.includes(kw)));
      if (matchAllGroups) {
        return { key, name: entry.name, motherId: entry.motherId, linkedKeys: entry.linkedKeys };
      }
    }
  }

  return null;
}

function formatDeltaTime(date1Str: string, date2Str: string): string {
  if (!date1Str || !date2Str) return 'N/A';
  const t1 = new Date(date1Str).getTime();
  const t2 = new Date(date2Str).getTime();
  if (isNaN(t1) || isNaN(t2)) return 'N/A';
  const diffSec = Math.abs(Math.round((t2 - t1) / 1000));
  if (diffSec < 60) return `${diffSec} secondi di distanza`;
  const diffMin = Math.floor(diffSec / 60);
  const remSec = diffSec % 60;
  if (diffMin < 60) return `${diffMin} min e ${remSec} sec di distanza`;
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  return `${diffHours} ore e ${remMin} min di distanza`;
}

function formatThaiDateTime(raw: string): string {
  if (!raw) return 'N/A';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return new Intl.DateTimeFormat('it-IT', {
      timeZone: 'Asia/Bangkok',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(d) + ' (Thailandia UTC+7)';
  } catch {
    return raw;
  }
}

const INACTIVE_STATUSES = new Set([
  'CANCELLED', 'CANCELED', 'CANCELLATION', 'CANCELLED_BY_GUEST',
  'DELETED', 'VOID', 'REJECTED', 'NO_SHOW', 'NOSHOW',
  'EXPIRED', 'REFUSED', 'DENIED', 'FAILED'
]);

const GENERIC_GUEST_NAMES = new Set([
  'ospite ota',
  'ospite non specificato',
  'guest',
  'guest guest',
  'n/a',
  'na',
  'unknown'
]);

function normalizeGuestTokens(rawName: string): string[] {
  const cleaned = String(rawName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || GENERIC_GUEST_NAMES.has(cleaned)) return [];
  return Array.from(new Set(cleaned.split(' ').filter(tok => tok.length >= 2)));
}

/**
 * Confronta due nomi ospite in modo indipendente dall'ordine (es. "Dana Korandova" == "Korandova Dana"),
 * ignorando placeholder generici come "Ospite OTA".
 */
export function isSameGuestName(nameA: string, nameB: string): boolean {
  const tokensA = normalizeGuestTokens(nameA);
  const tokensB = normalizeGuestTokens(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  if (tokensA.length === 1 && tokensB.length === 1) return tokensA[0] === tokensB[0];
  const setB = new Set(tokensB);
  const matches = tokensA.filter(t => setB.has(t)).length;
  return matches >= Math.min(tokensA.length, tokensB.length) && matches >= 2;
}

/**
 * Riconosce se una prenotazione proviene da un canale diretto (Booking Engine Octorate / Ksher / sito).
 */
export function isDirectBookingChannel(booking: any): boolean {
  if (!booking) return false;
  if (Number(booking.channelId) === 233) return true;
  const channelHay = `${booking.channelName || ''} ${booking.channel || ''} ${booking.ota || ''}`.toLowerCase();
  if (
    channelHay.includes('octorate') ||
    channelHay.includes('direct') ||
    channelHay.includes('booking engine') ||
    channelHay.includes('website') ||
    channelHay.includes('ksher')
  ) {
    return true;
  }
  const notesHay = String(booking.privateNotes || '').toLowerCase();
  if (notesHay.includes('flower power village — booking summary') || notesHay.includes('flower power village - booking summary') || notesHay.includes('ksher')) {
    return true;
  }
  return false;
}

export interface OrphanActiveMirror {
  mirrorId: string;
  mirrorRefer: string;
  mirrorStructureId: string;
  origStructureId: string;
  origId: string;
  reason: 'orig_cancelled' | 'orig_missing';
  guestName: string;
  checkin: string;
  checkout: string;
  roomName: string;
}

function isBookingInactive(b: any): boolean {
  const st = String(b?.status || '').toUpperCase().trim();
  return INACTIVE_STATUSES.has(st) || Boolean(b?.cancelled) || Boolean(b?.isCancelled);
}

/**
 * Scansiona un elenco di prenotazioni (zero chiamate API extra) e restituisce eventuali
 * specchi [MIRROR_SYNC] ancora attivi la cui prenotazione originale risulta CANCELLED o assente.
 */
export function findOrphanActiveMirrors(bookings: any[]): OrphanActiveMirror[] {
  if (!Array.isArray(bookings) || bookings.length === 0) return [];
  const byId = new Map<string, any>();
  for (const b of bookings) {
    const idStr = String(b?.id ?? '').trim();
    if (idStr) byId.set(idStr, b);
  }

  const orphans: OrphanActiveMirror[] = [];
  const seenMirrorIds = new Set<string>();

  for (const b of bookings) {
    if (!b || !isMirrorReservation(b) || isBookingInactive(b)) continue;
    const mirrorId = String(b?.id ?? '').trim();
    if (!mirrorId || seenMirrorIds.has(mirrorId)) continue;

    const notes = String(b?.privateNotes || '');
    const refer = String(b?.refer || '');
    let origStructureId = '';
    let origId = '';

    const notesMatch = notes.match(/Orig:\s*(\d+)\s*#(\d+)/);
    if (notesMatch) {
      origStructureId = notesMatch[1];
      origId = notesMatch[2];
    } else {
      const refMatch = refer.match(/^MIRROR-(\d+)/i);
      if (refMatch) origId = refMatch[1];
    }
    if (!origId) continue;

    const orig = byId.get(origId);
    const reason: 'orig_cancelled' | 'orig_missing' | null = !orig
      ? 'orig_missing'
      : isBookingInactive(orig)
        ? 'orig_cancelled'
        : null;
    if (!reason) continue;

    seenMirrorIds.add(mirrorId);
    const bookerGuest = (b.guests || []).find((g: any) => g.type === 'BOOKER') || b.guests?.[0];
    const guestName = bookerGuest
      ? `${bookerGuest.givenName || ''} ${bookerGuest.familyName || ''}`.trim()
      : (`${b.firstName || ''} ${b.lastName || ''}`.trim() || b.guestName || 'Ospite Non Specificato');

    orphans.push({
      mirrorId,
      mirrorRefer: refer || `MIRROR-${origId}`,
      mirrorStructureId: String(b.accommodation?.id ?? b.structureId ?? ''),
      origStructureId: origStructureId || String(orig?.accommodation?.id ?? orig?.structureId ?? ''),
      origId,
      reason,
      guestName,
      checkin: toThailandDateStr(b.checkin || b.checkIn),
      checkout: toThailandDateStr(b.checkout || b.checkOut),
      roomName: String(b.roomName || b.accommodation_name || b.room_name || b.product || '')
    });
  }

  return orphans;
}

/**
 * Scansiona le prenotazioni attive per rilevare collisioni/overbooking su alloggi identici o collegati,
 * inviando una notifica istantanea su Telegram per ogni nuovo conflitto rilevato (con deduplicazione).
 */
export async function checkAndNotifyOverbookings(
  bookings: any[],
  supabaseAdmin: any,
  accommodationsMap?: Record<string, { motherId: number; name: string; ids: string[]; keywords: string[][]; linkedKeys?: string[] }>
): Promise<{ detected: number; notified: number }> {
  if (!bookings || !Array.isArray(bookings) || bookings.length === 0) {
    return { detected: 0, notified: 0 };
  }

  // 1. Filtra solo prenotazioni attive / confermate, escludendo le prenotazioni specchio [MIRROR_SYNC]
  const activeBookings = bookings.filter(b => {
    if (!b || isMirrorReservation(b)) return false;
    const st = String(b.status || '').toUpperCase().trim();
    return !INACTIVE_STATUSES.has(st) && !b.cancelled && !b.isCancelled;
  });

  // 2. Mappa ciascuna prenotazione al suo alloggio canonico (deduplicando per ID prenotazione)
  interface ResolvedBooking {
    raw: any;
    id: string;
    canonical: CanonicalAccommodation;
    checkin: string;
    checkout: string;
    created: string;
    guestName: string;
    channel: string;
    totalPrice: string;
  }

  const mappedList: ResolvedBooking[] = [];
  const seenIds = new Set<string>();
  for (const b of activeBookings) {
    const bId = String(b?.id ?? '').trim();
    if (!bId || seenIds.has(bId)) continue;
    seenIds.add(bId);

    const canonical = resolveCanonicalAccommodation(b, accommodationsMap);
    if (!canonical) continue;

    const cin = toThailandDateStr(b.checkin || b.checkIn);
    const cout = toThailandDateStr(b.checkout || b.checkOut);
    if (!cin || !cout) continue;

    const bookerGuest = (b.guests || []).find((g: any) => g.type === 'BOOKER') || b.guests?.[0];
    const guestName = bookerGuest
      ? `${bookerGuest.givenName || ''} ${bookerGuest.familyName || ''}`.trim()
      : (`${b.firstName || ''} ${b.lastName || ''}`.trim() || b.guestName || 'Ospite OTA');

    mappedList.push({
      raw: b,
      id: bId,
      canonical,
      checkin: cin,
      checkout: cout,
      created: b.createTime || b.created || b.creationDate || '',
      guestName: guestName || 'Ospite Non Specificato',
      channel: b.channelName || b.channel || b.ota || 'OTA',
      totalPrice: `${b.totalPaid || b.totalGross || b.totalPrice || 'N/A'} ${b.currency || 'THB'}`
    });
  }

  let detectedCount = 0;
  let notifiedCount = 0;

  // 3. Verifica sovrapposizioni tra tutte le coppie di prenotazioni
  for (let i = 0; i < mappedList.length; i++) {
    for (let j = i + 1; j < mappedList.length; j++) {
      const b1 = mappedList[i];
      const b2 = mappedList[j];

      // Guardia anti auto-collisione: stessa prenotazione non può mai collidere con se stessa
      if (b1.id === b2.id) continue;

      // Verifichiamo se competono per lo stesso alloggio fisico:
      // Caso A: Stesso alloggio (es. Penthouse vs Penthouse)
      // Caso B: Alloggi collegati (es. Jungle Villa intera vs Jungle Villa Left o Right)
      const isSameRoom = b1.canonical.key === b2.canonical.key;
      const isLinked = (b1.canonical.linkedKeys && b1.canonical.linkedKeys.includes(b2.canonical.key)) ||
        (b2.canonical.linkedKeys && b2.canonical.linkedKeys.includes(b1.canonical.key));

      if (!isSameRoom && !isLinked) continue;

      // Condizione canonica di overlap di date: b1.checkin < b2.checkout AND b2.checkin < b1.checkout
      if (b1.checkin < b2.checkout && b2.checkin < b1.checkout) {
        detectedCount++;

        // Ordina cronologicamente le due prenotazioni (chi è arrivato prima)
        const [firstBooking, secondBooking] = (b1.created && b2.created && b1.created <= b2.created)
          ? [b1, b2]
          : [b2, b1];

        // Chiave univoca di collisione per deduplicazione nel database
        const sortedIds = [b1.id, b2.id].sort();
        const collisionKey = `overbooking_${sortedIds[0]}_${sortedIds[1]}`;

        // 4. Verifica se abbiamo già inviato l'allarme per questa coppia
        if (supabaseAdmin) {
          try {
            const { data: existing } = await supabaseAdmin
              .from('telegram_config')
              .select('id')
              .eq('id', collisionKey)
              .maybeSingle();

            if (existing && existing.id) {
              // Già notificato in precedenza, non spammare la chat dello staff
              continue;
            }
          } catch (dbErr) {
            console.warn('[Overbooking Detector] Errore verifica notifica esistente:', dbErr);
          }
        }

        // 5. Costruzione messaggio di emergenza per lo Staff Village
        const deltaTime = formatDeltaTime(firstBooking.created, secondBooking.created);
        const roomTitle = isSameRoom
          ? firstBooking.canonical.name
          : `${firstBooking.canonical.name} ⚡ ${secondBooking.canonical.name} (Conflitto Unità Collegata)`;

        const firstIsDirect = isDirectBookingChannel(firstBooking.raw);
        const secondIsDirect = isDirectBookingChannel(secondBooking.raw);
        const isDirectVsOtaSameGuest =
          isSameGuestName(firstBooking.guestName, secondBooking.guestName) &&
          firstIsDirect !== secondIsDirect;

        let alertMessage: string;
        if (isDirectVsOtaSameGuest) {
          const directBooking = firstIsDirect ? firstBooking : secondBooking;
          const otaBooking = firstIsDirect ? secondBooking : firstBooking;
          const otaStruct = otaBooking.raw?.accommodation?.id ?? otaBooking.raw?.structureId ?? '';
          const otaStructLabel = otaStruct ? `Struttura <code>${otaStruct}</code> / ` : '';

          alertMessage =
            `⚠️ <b>CONVERSIONE DIRETTA CON VECCHIA OTA ANCORA APERTA!</b>
━━━━━━━━━━━━━━━━━━━━
🏨 <b>Alloggio:</b> <b>${roomTitle}</b>
📅 <b>Periodo:</b> ${formatDateDMY(directBooking.checkin)} ➔ ${formatDateDMY(directBooking.checkout)}
👤 <b>Ospite:</b> ${directBooking.guestName}

<b>✅ Nuova Prenotazione Diretta:</b>
• <b>Canale:</b> ${directBooking.channel} (ID <code>#${directBooking.id}</code>)
• <b>Data Creazione:</b> ${formatThaiDateTime(directBooking.created)}
• <b>Importo:</b> ${directBooking.totalPrice}

<b>⚠️ Vecchia Prenotazione OTA ancora CONFIRMED:</b>
• <b>Canale:</b> ${otaBooking.channel} (${otaStructLabel}ID <code>#${otaBooking.id}</code>)
• <b>Data Creazione:</b> ${formatThaiDateTime(otaBooking.created)}
• <b>Importo:</b> ${otaBooking.totalPrice}

━━━━━━━━━━━━━━━━━━━━
👉 <b>Azione Consigliata:</b>
Verificare se la cancellazione su Booking.com/OTA non è arrivata in Octorate e cancellare manualmente la vecchia scheda OTA per evitare doppi blocchi.`;
        } else {
          alertMessage =
            `🚨 <b>ALLERTA OVERBOOKING IMMEDIATA!</b>
━━━━━━━━━━━━━━━━━━━━
🏨 <b>Alloggio:</b> <b>${roomTitle}</b>
📅 <b>Periodo Conflitto:</b> ${formatDateDMY(firstBooking.checkin)} ➔ ${formatDateDMY(firstBooking.checkout)}

<b>1️⃣ Prima Prenotazione Ricevuta:</b>
• <b>Ospite:</b> ${firstBooking.guestName}
• <b>Canale:</b> ${firstBooking.channel} (ID <code>#${firstBooking.id}</code>)
• <b>Data Creazione:</b> ${formatThaiDateTime(firstBooking.created)}
• <b>Importo:</b> ${firstBooking.totalPrice}

<b>2️⃣ Seconda Prenotazione (Overbooking):</b>
• <b>Ospite:</b> ${secondBooking.guestName}
• <b>Canale:</b> ${secondBooking.channel} (ID <code>#${secondBooking.id}</code>)
• <b>Data Creazione:</b> ${formatThaiDateTime(secondBooking.created)}
• <b>Importo:</b> ${secondBooking.totalPrice}
• <b>Scarto Temporale:</b> ⏱️ <b>${deltaTime}</b>

━━━━━━━━━━━━━━━━━━━━
⚠️ <b>Azione Richiesta:</b>
Verificare tempestivamente l'alloggio per contattare i clienti o il supporto OTA per una riallocazione protetta.`;
        }

        console.log(`[Overbooking Detector] 🚨 Rilevato overbooking #${firstBooking.id} & #${secondBooking.id} su ${roomTitle}. Invio Telegram...`);

        try {
          const telegramRes = await sendDepartmentTelegramMessage('village', alertMessage, {
            topic: 'ALERTS_OVERBOOKING',
            isCritical: true
          });
          if (telegramRes.success) {
            notifiedCount++;
            console.log(`[Overbooking Detector] ✅ Alert Telegram inviato con successo per collisione ${collisionKey}.`);

            // Salva nel database per deduplicazione futura
            if (supabaseAdmin) {
              await supabaseAdmin.from('telegram_config').upsert({
                id: collisionKey,
                bot_token: 'notified',
                chat_id: `${firstBooking.id}:${secondBooking.id}`,
                updated_at: new Date().toISOString()
              });
            }
          } else {
            console.error(`[Overbooking Detector] ❌ Errore invio Telegram:`, telegramRes.error);
          }
        } catch (tgErr) {
          console.error(`[Overbooking Detector] ❌ Errore critico invio Telegram:`, tgErr);
        }
      }
    }
  }

  return { detected: detectedCount, notified: notifiedCount };
}
