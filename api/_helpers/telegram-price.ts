/**
 * 💰 Telegram /price — Gestione rapida Prezzi Base + Cascata Last-Minute & Scudo Manuali
 *
 * Consente allo staff dal Supergruppo Telegram del Villaggio di impostare al volo
 * il nuovo prezzo base per uno o più alloggi da una data a una data:
 * - Regola d'Oro Octorate: scrive sempre e solo su Tariffa Madre (Livello 0).
 * - Last-Minute a Cascata: dentro la finestra mobile di 9 giorni (oggi..oggi+8) applica
 *   subito lo sconto di stadio (-10% / -5% / -2.5%) sul nuovo prezzo base e aggiorna il ledger.
 * - Scudo Manuali: le date che hanno già un prezzo impostato a mano (`manualOverride: true`
 *   o modifica manuale live rilevata su Octorate) vengono SEMPRE saltate e protette.
 * - Specchio 4 Ville: aggiorna automaticamente sia la struttura attiva sia quella in standby,
 *   rispettando la regola Keep-Alive di Luglio su Jungle Villas (807324).
 */
import {
  addDaysToDate,
  CascadeLedger,
  CascadeLedgerEntry,
  computeDiscountedPrice,
  fetchLiveMotherPricesWindow,
  getStageDiscountPctForOffset,
  getThailandTodayStr,
  loadCascadeLedgerStrict,
  saveCascadeLedger
} from "./octorate-cascade-sync.js";
import {
  computeStandbyKeepAlivePrice,
  getActiveJungleSource,
  getJungleTwinPairByRateId,
  isLowSeasonKeepAliveDate,
  JungleSourceStructureId
} from "./octorate-jungle-mirror.js";
import { createOctClient } from "./octorate-move.js";
import { formatDateDMY } from "./date-formatter.js";
import { escapeHtml } from "./table-reservation-parser.js";

export interface PriceRoomOption {
  key: string;
  motherId: number;
  name: string;
  shortName: string;
  emoji: string;
  group: 'fpv' | 'villas' | 'hubitat' | 'test';
  aliases: string[];
  isFake?: boolean;
}

export const PRICE_ROOM_CATALOG: PriceRoomOption[] = [
  // 🌸 Flower Power Village (366879)
  { key: 'ph', motherId: 421511, name: 'Villa Penthouse', shortName: 'Penthouse', emoji: '🌸', group: 'fpv', aliases: ['ph', 'penthouse', 'villapenthouse'] },
  { key: 'yb', motherId: 293957, name: 'Yellow Bungalow', shortName: 'Yellow Bung.', emoji: '🌸', group: 'fpv', aliases: ['yb', 'yellow', 'yellowbungalow'] },
  { key: 'rb', motherId: 293954, name: 'Red Bungalow', shortName: 'Red Bung.', emoji: '🌸', group: 'fpv', aliases: ['rb', 'red', 'redbungalow'] },
  { key: 'gb', motherId: 293962, name: 'Green Bungalow', shortName: 'Green Bung.', emoji: '🌸', group: 'fpv', aliases: ['gb', 'green', 'greenbungalow'] },
  { key: 'ct', motherId: 293965, name: 'Camel Tent', shortName: 'Camel Tent', emoji: '🌸', group: 'fpv', aliases: ['ct', 'camel', 'cameltent'] },
  { key: 'lt', motherId: 293955, name: 'Lagoon Tent', shortName: 'Lagoon Tent', emoji: '🌸', group: 'fpv', aliases: ['lt', 'lagoon', 'lagoontent'] },
  { key: 'ir', motherId: 293942, name: 'Internal Room', shortName: 'Internal Room', emoji: '🌸', group: 'fpv', aliases: ['ir', 'internal', 'internalroom'] },

  // 🌴 Le 4 Ville (specchio automatico 807324 ⇄ 366879)
  { key: 'jv', motherId: 529773, name: 'Jungle Villa', shortName: 'Jungle Villa', emoji: '🌴', group: 'villas', aliases: ['jv', 'jungle', 'junglevilla', 'jv2'] },
  { key: 'jvl', motherId: 495795, name: 'Jungle Villa Left', shortName: 'Jungle Left', emoji: '🌴', group: 'villas', aliases: ['jvl', 'left', 'jungleleft', 'jvl2'] },
  { key: 'jvr', motherId: 495796, name: 'Jungle Villa Right', shortName: 'Jungle Right', emoji: '🌴', group: 'villas', aliases: ['jvr', 'right', 'jungleright', 'jvr2'] },
  { key: 'pl', motherId: 494840, name: 'Peace & Love Villa', shortName: 'Peace & Love', emoji: '🌴', group: 'villas', aliases: ['pl', 'peace', 'peacelove', 'pl2'] },

  // 🏠 Hubitat & Lodges (619403)
  { key: 'r1', motherId: 293963, name: 'Room 1', shortName: 'Room 1', emoji: '🏠', group: 'hubitat', aliases: ['r1', 'room1'] },
  { key: 'r2', motherId: 293959, name: 'Room 2', shortName: 'Room 2', emoji: '🏠', group: 'hubitat', aliases: ['r2', 'room2'] },
  { key: 'r3', motherId: 293948, name: 'Room 3', shortName: 'Room 3', emoji: '🏠', group: 'hubitat', aliases: ['r3', 'room3'] },
  { key: 'r4', motherId: 293945, name: 'Room 4', shortName: 'Room 4', emoji: '🏠', group: 'hubitat', aliases: ['r4', 'room4'] },
  { key: 'r5', motherId: 293943, name: 'Room 5', shortName: 'Room 5', emoji: '🏠', group: 'hubitat', aliases: ['r5', 'room5'] },
  { key: 'l1', motherId: 293951, name: 'Lodge 1', shortName: 'Lodge 1', emoji: '🏠', group: 'hubitat', aliases: ['l1', 'lodge1'] },
  { key: 'l2', motherId: 883795, name: 'Lodge 2', shortName: 'Lodge 2', emoji: '🏠', group: 'hubitat', aliases: ['l2', 'lodge2'] },

  // 🧪 Test sicuro
  { key: 'f1', motherId: 649669, name: 'Fake Bungalow 1', shortName: 'Fake 1', emoji: '🧪', group: 'test', aliases: ['f1', 'fake1', 'fakebungalow1'], isFake: true },
  { key: 'f2', motherId: 921799, name: 'Fake Bungalow 2', shortName: 'Fake 2', emoji: '🧪', group: 'test', aliases: ['f2', 'fake2', 'fakebungalow2'], isFake: true }
];

export interface PriceRoomGroup {
  id: string;
  label: string;
  roomKeys: string[];
  aliases: string[];
}

export const PRICE_ROOM_GROUPS: PriceRoomGroup[] = [
  { id: 'bung', label: '📦 Bungalow (Y/R/G)', roomKeys: ['yb', 'rb', 'gb'], aliases: ['bung', 'bungalow', 'bungalows'] },
  { id: 'tents', label: '⛺ Tende (C+L)', roomKeys: ['ct', 'lt'], aliases: ['tende', 'tents', 'tent'] },
  { id: 'villas3', label: '🌴 3 Ville (JL/JR/PL)', roomKeys: ['jvl', 'jvr', 'pl'], aliases: ['ville3', 'villas3', 'v3'] },
  { id: 'r234', label: '🏠 Room 2-3-4', roomKeys: ['r2', 'r3', 'r4'], aliases: ['r234', 'room234'] },
  { id: 'lodges', label: '🪵 Lodge 1+2', roomKeys: ['l1', 'l2'], aliases: ['lodge', 'lodges'] }
];

const NON_ZERO_STAGE_PCTS = [2.5, 5, 10];
const MAX_RANGE_DAYS = 365;
const MIN_PRICE_THB = 100;
const MAX_PRICE_THB = 100000;

export interface TelegramPriceSessionState {
  step: 'selecting_rooms' | 'awaiting_dates_price' | 'awaiting_confirm';
  roomKeys: string[];
  dateFrom?: string;
  dateTo?: string;
  basePrice?: number;
  updatedAt: string;
}

export function getPriceStateKey(chatId: number | string, threadId?: number | string): string {
  return `price_editor_state_${chatId}_${threadId || '0'}`;
}

export async function loadPriceSessionState(
  supabase: any,
  chatId: number | string,
  threadId?: number | string
): Promise<TelegramPriceSessionState | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase
      .from('telegram_config')
      .select('bot_token, updated_at')
      .eq('id', getPriceStateKey(chatId, threadId))
      .maybeSingle();
    if (!data?.bot_token) return null;
    const parsed = JSON.parse(data.bot_token);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.roomKeys)) return null;
    // Scadenza automatica dopo 30 minuti di inattività
    const updatedMs = Date.parse(parsed.updatedAt || data.updated_at || '');
    if (Number.isFinite(updatedMs) && Date.now() - updatedMs > 30 * 60 * 1000) {
      await clearPriceSessionState(supabase, chatId, threadId);
      return null;
    }
    return parsed as TelegramPriceSessionState;
  } catch {
    return null;
  }
}

export async function savePriceSessionState(
  supabase: any,
  chatId: number | string,
  threadId: number | string | undefined,
  state: TelegramPriceSessionState
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('telegram_config').upsert({
      id: getPriceStateKey(chatId, threadId),
      bot_token: JSON.stringify({ ...state, updatedAt: new Date().toISOString() }),
      chat_id: String(chatId),
      updated_at: new Date().toISOString()
    });
  } catch (err) {
    console.warn('[telegram-price] Failed saving session state:', err);
  }
}

export async function clearPriceSessionState(
  supabase: any,
  chatId: number | string,
  threadId?: number | string
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('telegram_config')
      .delete()
      .eq('id', getPriceStateKey(chatId, threadId));
  } catch {
    // non-blocking
  }
}

export function getPriceRoomByKey(key: string): PriceRoomOption | undefined {
  return PRICE_ROOM_CATALOG.find(r => r.key === key);
}

/**
 * Risolve una stringa di sigle/nomi separati da virgola (es. "rb,gb" o "bungalow" o "penthouse")
 * in un array deduplicato di chiavi `PriceRoomOption.key`.
 */
export function resolveRoomTokens(rawRoomsToken: string): { roomKeys: string[]; unknown: string[] } {
  const parts = rawRoomsToken
    .split(/[,+]+/)
    .map(p => p.trim().toLowerCase().replace(/[\s._-]+/g, ''))
    .filter(Boolean);

  const found = new Set<string>();
  const unknown: string[] = [];

  for (const token of parts) {
    const groupMatch = PRICE_ROOM_GROUPS.find(g => g.id === token || g.aliases.includes(token));
    if (groupMatch) {
      for (const rk of groupMatch.roomKeys) found.add(rk);
      continue;
    }

    const exactRoom = PRICE_ROOM_CATALOG.find(
      r => r.key === token || r.aliases.includes(token)
    );
    if (exactRoom) {
      found.add(exactRoom.key);
      continue;
    }

    unknown.push(token);
  }

  return { roomKeys: Array.from(found), unknown };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function diffDaysISO(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

function parseSingleDateToken(
  raw: string,
  todayStr: string,
  referenceStartIso?: string
): string | null {
  const s = raw.trim();
  const [todayY] = todayStr.split('-').map(Number);

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (!isValidCalendarDate(y, mo, d)) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (!isValidCalendarDate(y, mo, d)) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // DD/MM or DD.MM (senza anno)
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})$/);
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]);
    let targetYear = todayY;

    if (referenceStartIso) {
      const [startY] = referenceStartIso.split('-').map(Number);
      targetYear = startY;
      if (!isValidCalendarDate(targetYear, mo, d)) return null;
      const cand = `${targetYear}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (cand < referenceStartIso) {
        targetYear = startY + 1;
      }
    } else {
      if (!isValidCalendarDate(targetYear, mo, d)) return null;
      const cand = `${targetYear}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      // Se la data senza anno è oltre 30 giorni nel passato (es. siamo a Dicembre e si scrive 05/01), passa all'anno successivo
      if (diffDaysISO(cand, todayStr) > 30) {
        targetYear = todayY + 1;
      }
    }

    if (!isValidCalendarDate(targetYear, mo, d)) return null;
    return `${targetYear}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return null;
}

function parsePriceToken(raw: string): number | null {
  const cleaned = raw.trim().replace(/(?:thb|฿|baht)$/i, '').replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < MIN_PRICE_THB || num > MAX_PRICE_THB) return null;
  return Math.round(num);
}

export interface ParsedDatesAndPrice {
  ok: true;
  dateFrom: string;
  dateTo: string;
  basePrice: number;
  nights: number;
}

export interface ParseErrorResult {
  ok: false;
  error: string;
}

/**
 * Parsa una stringa contenente date + prezzo:
 * - "01/12 10/12 1490"
 * - "01/12-10/12 1490"
 * - "01/12 -> 10/12 1490"
 * - "05/12 1290" (singolo giorno)
 */
export function parseDatesAndPriceInput(
  rawText: string,
  todayStr: string = getThailandTodayStr()
): ParsedDatesAndPrice | ParseErrorResult {
  const normalized = rawText
    .trim()
    .replace(/\s*(?:->|→|–|—|al|to)\s*/gi, ' ')
    // Separa range attaccati tipo "01/12-10/12" o "01/12/2026-10/12/2026"
    .replace(/(\d{1,2}\/\d{1,2}(?:\/\d{4})?)-(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/g, '$1 $2')
    .replace(/\s+/g, ' ');

  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length < 2 || tokens.length > 3) {
    return {
      ok: false,
      error: 'Formato non riconosciuto. Scrivi <code>GG/MM GG/MM PREZZO</code> (es. <code>01/12 10/12 1490</code>) oppure <code>GG/MM PREZZO</code> per una sola data.'
    };
  }

  const priceToken = tokens[tokens.length - 1];
  const basePrice = parsePriceToken(priceToken);
  if (basePrice === null) {
    return {
      ok: false,
      error: `Prezzo non valido ("${escapeHtml(priceToken)}"). Inserisci un importo in THB tra ${MIN_PRICE_THB} e ${MAX_PRICE_THB} (es. <code>1490</code>).`
    };
  }

  const dateFrom = parseSingleDateToken(tokens[0], todayStr);
  if (!dateFrom) {
    return {
      ok: false,
      error: `Data di inizio non valida ("${escapeHtml(tokens[0])}"). Usa il formato <code>GG/MM</code> o <code>GG/MM/AAAA</code>.`
    };
  }

  const dateTo = tokens.length === 3
    ? parseSingleDateToken(tokens[1], todayStr, dateFrom)
    : dateFrom;

  if (!dateTo) {
    return {
      ok: false,
      error: `Data di fine non valida ("${escapeHtml(tokens[1])}"). Usa il formato <code>GG/MM</code> o <code>GG/MM/AAAA</code>.`
    };
  }

  if (dateTo < dateFrom) {
    return {
      ok: false,
      error: `La data di fine (<b>${formatDateDMY(dateTo)}</b>) è precedente alla data di inizio (<b>${formatDateDMY(dateFrom)}</b>).`
    };
  }

  const nights = diffDaysISO(dateFrom, dateTo) + 1;
  if (nights > MAX_RANGE_DAYS) {
    return {
      ok: false,
      error: `Intervallo troppo lungo (${nights} giorni). Il limite massimo per singola operazione è ${MAX_RANGE_DAYS} giorni.`
    };
  }

  return { ok: true, dateFrom, dateTo, basePrice, nights };
}

export interface ParsedOneLinerCommand {
  ok: true;
  roomKeys: string[];
  dateFrom: string;
  dateTo: string;
  basePrice: number;
  nights: number;
}

/**
 * Parsa un comando completo su una riga:
 * es. "/price rb 01/12 10/12 1490" o "/price rb,gb 01/12-10/12 1490"
 */
export function parsePriceOneLiner(
  argsText: string,
  todayStr: string = getThailandTodayStr()
): ParsedOneLinerCommand | ParseErrorResult {
  const trimmed = argsText.trim();
  const firstSpace = trimmed.search(/\s+/);
  if (firstSpace < 0) {
    return {
      ok: false,
      error: 'Usa <code>/price</code> (guidato con pulsanti) oppure <code>/price sigla GG/MM GG/MM PREZZO</code> (es. <code>/price rb 01/12 10/12 1490</code>).'
    };
  }

  const roomsPart = trimmed.slice(0, firstSpace);
  const restPart = trimmed.slice(firstSpace + 1).trim();

  const { roomKeys, unknown } = resolveRoomTokens(roomsPart);
  if (unknown.length > 0 || roomKeys.length === 0) {
    return {
      ok: false,
      error:
        `Alloggio non riconosciuto: <code>${escapeHtml(unknown.join(', ') || roomsPart)}</code>.\n` +
        `Sigle valide: <code>ph, yb, rb, gb, ct, lt, ir, jv, jvl, jvr, pl, r1..r5, l1, l2, f1, f2</code> oppure gruppi <code>bung, tende, ville3, r234, lodges</code>.\n` +
        `Oppure scrivi solo <code>/price</code> per scegliere con i pulsanti.`
    };
  }

  const parsedDP = parseDatesAndPriceInput(restPart, todayStr);
  if (!parsedDP.ok) return parsedDP;

  return {
    ok: true,
    roomKeys,
    dateFrom: parsedDP.dateFrom,
    dateTo: parsedDP.dateTo,
    basePrice: parsedDP.basePrice,
    nights: parsedDP.nights
  };
}

/**
 * Costruisce la tastiera inline multi-selezione degli alloggi per /price.
 */
export function buildPriceSelectionKeyboard(selectedKeys: string[]): { inline_keyboard: any[][] } {
  const selected = new Set(selectedKeys);
  const btn = (room: PriceRoomOption) => {
    const isSelected = selected.has(room.key);
    return {
      text: isSelected
        ? `🟢✓ ${room.shortName.toUpperCase()}`
        : `▫️ ${room.shortName}`,
      callback_data: `pr:t:${room.key}`
    };
  };

  const groupBtn = (group: PriceRoomGroup) => {
    const isAllSelected = group.roomKeys.every(k => selected.has(k));
    const cleanLabel = group.label.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    return {
      text: isAllSelected
        ? `🟢✓ ${cleanLabel.toUpperCase()}`
        : group.label,
      callback_data: `pr:g:${group.id}`
    };
  };

  const fpvRooms = PRICE_ROOM_CATALOG.filter(r => r.group === 'fpv');
  const villaRooms = PRICE_ROOM_CATALOG.filter(r => r.group === 'villas');
  const hubitatRooms = PRICE_ROOM_CATALOG.filter(r => r.group === 'hubitat');
  const testRooms = PRICE_ROOM_CATALOG.filter(r => r.group === 'test');

  const rows: any[][] = [];

  // Gruppi rapidi (si illuminano in verde 🟢✓ quando tutte le camere del gruppo sono selezionate)
  rows.push([
    groupBtn(PRICE_ROOM_GROUPS[0]),
    groupBtn(PRICE_ROOM_GROUPS[1])
  ]);
  rows.push([
    groupBtn(PRICE_ROOM_GROUPS[2]),
    groupBtn(PRICE_ROOM_GROUPS[3])
  ]);
  rows.push([
    groupBtn(PRICE_ROOM_GROUPS[4])
  ]);

  // FPV (2 per riga)
  for (let i = 0; i < fpvRooms.length; i += 2) {
    rows.push(fpvRooms.slice(i, i + 2).map(btn));
  }

  // 4 Ville (2 per riga)
  for (let i = 0; i < villaRooms.length; i += 2) {
    rows.push(villaRooms.slice(i, i + 2).map(btn));
  }

  // Hubitat & Lodges (2 per riga)
  for (let i = 0; i < hubitatRooms.length; i += 2) {
    rows.push(hubitatRooms.slice(i, i + 2).map(btn));
  }

  // Test sicuro (Fake 1 & Fake 2)
  rows.push(testRooms.map(btn));

  // Azioni di fondo
  if (selected.size > 0) {
    rows.push([
      { text: `🚀 IMPOSTA DATE E PREZZO (${selected.size})`, callback_data: 'pr:next' }
    ]);
  }
  rows.push([
    { text: '🧹 Azzera', callback_data: 'pr:clear' },
    { text: '❌ Annulla', callback_data: 'pr:cancel' }
  ]);

  return { inline_keyboard: rows };
}

export function buildPriceSelectionText(selectedKeys: string[]): string {
  const names = selectedKeys
    .map(k => getPriceRoomByKey(k))
    .filter((r): r is PriceRoomOption => Boolean(r))
    .map(r => `🟢 <b>${escapeHtml(r.name.toUpperCase())}</b>`);

  const selectedBlock = names.length > 0
    ? `\n\n━━━━━━━━━━━━━━━━━━━━━━\n` +
      `✅ <b>ALLOGGI SELEZIONATI (${names.length}):</b>\n` +
      names.join('\n') +
      `\n━━━━━━━━━━━━━━━━━━━━━━`
    : `\n\n👇 <i>Tocca uno o più alloggi (o un gruppo rapido): quelli attivi diventano <b>🟢✓ IN MAIUSCOLO</b>.</i>`;

  return (
    `💰 <b>Modifica Prezzo Base (/price)</b>\n` +
    `Gli sconti <b>Last-Minute a cascata</b> (-10% / -5% / -2,5%) partono in automatico e le date manuali restano <b>protette</b>.` +
    selectedBlock +
    `\n\n⚡ <i>Scorciatoia su una riga:</i> <code>/price rb 01/12 10/12 1490</code>`
  );
}

function matchesDiscountOfBase(candidateBase: number, livePrice: number): boolean {
  for (const pct of NON_ZERO_STAGE_PCTS) {
    const step1 = computeDiscountedPrice(candidateBase, pct);
    if (step1 === livePrice) return true;
    for (const pct2 of NON_ZERO_STAGE_PCTS) {
      if (computeDiscountedPrice(step1, pct2) === livePrice) return true;
    }
  }
  return false;
}

function isKnownCascadeOrBasePrice(existing: CascadeLedgerEntry, livePrice: number): boolean {
  if (livePrice === existing.basePrice) return true;
  if (livePrice === existing.discountedPrice) return true;
  if (existing.previousDiscountedPrice !== undefined && livePrice === existing.previousDiscountedPrice) {
    return true;
  }
  if (matchesDiscountOfBase(existing.basePrice, livePrice)) {
    return true;
  }
  for (const pct2 of NON_ZERO_STAGE_PCTS) {
    if (computeDiscountedPrice(existing.discountedPrice, pct2) === livePrice) {
      return true;
    }
  }
  return false;
}

export interface SkippedManualDate {
  roomKey: string;
  roomName: string;
  date: string;
  protectedPrice: number;
  reason: 'ledger_manual' | 'live_manual_detected';
}

export interface CascadeStageSummary {
  discountPct: number;
  effectivePrice: number;
  dates: string[];
}

export interface TelegramPricePlanInput {
  roomKeys: string[];
  dateFrom: string;
  dateTo: string;
  newBasePrice: number;
  todayStr: string;
  ledger: CascadeLedger;
  livePriceMap?: Map<string, number>;
  activeJungleSource: JungleSourceStructureId;
  nowIso?: string;
}

export interface TelegramPricePlanOutput {
  bulkPayload: Array<{ room: number; dateFrom: string; dateTo: string; values: { price: number } }>;
  nextLedger: CascadeLedger;
  ledgerChanged: boolean;
  updatedRoomNights: number;
  skippedManual: SkippedManualDate[];
  stageBreakdown: CascadeStageSummary[];
}

interface DayWrite {
  room: number;
  date: string;
  price: number;
}

function compactDayWrites(writes: DayWrite[]): Array<{ room: number; dateFrom: string; dateTo: string; values: { price: number } }> {
  const byRoom = new Map<number, Array<{ date: string; price: number }>>();
  for (const w of writes) {
    const list = byRoom.get(w.room) || [];
    list.push({ date: w.date, price: w.price });
    byRoom.set(w.room, list);
  }

  const blocks: Array<{ room: number; dateFrom: string; dateTo: string; values: { price: number } }> = [];
  for (const [room, list] of byRoom.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    let curFrom = '';
    let curTo = '';
    let curPrice = -1;

    for (const item of list) {
      if (!curFrom) {
        curFrom = item.date;
        curTo = item.date;
        curPrice = item.price;
      } else if (item.price === curPrice && addDaysToDate(curTo, 1) === item.date) {
        curTo = item.date;
      } else {
        blocks.push({ room, dateFrom: curFrom, dateTo: curTo, values: { price: curPrice } });
        curFrom = item.date;
        curTo = item.date;
        curPrice = item.price;
      }
    }
    if (curFrom) {
      blocks.push({ room, dateFrom: curFrom, dateTo: curTo, values: { price: curPrice } });
    }
  }

  return blocks;
}

/**
 * Funzione pura e deterministica che calcola il piano completo di aggiornamento prezzi base:
 * - Protegge al 100% ogni data con `manualOverride: true` (o modifica manuale rilevata live su Octorate).
 * - Applica la cascata Last-Minute (-10% / -5% / -2.5%) sui giorni liberi dentro oggi..oggi+8.
 * - Applica il prezzo base pieno sui giorni liberi oltre oggi+8.
 * - Specchia automaticamente le 4 Jungle Villas tra struttura attiva e standby (con Keep-Alive di Luglio).
 */
export function planTelegramBasePriceUpdate(input: TelegramPricePlanInput): TelegramPricePlanOutput {
  const {
    roomKeys,
    dateFrom,
    dateTo,
    newBasePrice,
    todayStr,
    ledger,
    livePriceMap,
    activeJungleSource
  } = input;
  const nowIso = input.nowIso || new Date().toISOString();
  const nextLedger: CascadeLedger = { ...ledger };
  let ledgerChanged = false;
  let updatedRoomNights = 0;

  const writes: DayWrite[] = [];
  const skippedManual: SkippedManualDate[] = [];
  const stageDateSets = new Map<number, Set<string>>();

  const windowEndStr = addDaysToDate(todayStr, 8);

  for (const key of roomKeys) {
    const roomCfg = getPriceRoomByKey(key);
    if (!roomCfg) continue;

    const twinPair = getJungleTwinPairByRateId(roomCfg.motherId);
    const activeMotherId = twinPair
      ? (activeJungleSource === '366879' ? twinPair.fpvId : twinPair.jungleId)
      : roomCfg.motherId;
    const standbyMotherId = twinPair
      ? (activeJungleSource === '366879' ? twinPair.jungleId : twinPair.fpvId)
      : null;

    let cur = dateFrom;
    while (cur <= dateTo) {
      const activeKey = `${activeMotherId}_${cur}`;
      const standbyKey = standbyMotherId ? `${standbyMotherId}_${cur}` : null;
      const existing = nextLedger[activeKey] || (standbyKey ? nextLedger[standbyKey] : undefined);
      const isInCascadeWindow = cur >= todayStr && cur <= windowEndStr;
      const offset = diffDaysISO(todayStr, cur);
      const discountPct = isInCascadeWindow ? getStageDiscountPctForOffset(offset) : 0;

      // 1. Verifica SCUDO MANUALI (ledger esistente o modifica manuale live su Octorate nella finestra 0..8gg)
      if (existing?.manualOverride) {
        skippedManual.push({
          roomKey: roomCfg.key,
          roomName: roomCfg.shortName,
          date: cur,
          protectedPrice: existing.discountedPrice,
          reason: 'ledger_manual'
        });
        cur = addDaysToDate(cur, 1);
        continue;
      }

      if (isInCascadeWindow && existing && livePriceMap) {
        const livePrice = livePriceMap.get(activeKey);
        if (livePrice && livePrice > 0 && !isKnownCascadeOrBasePrice(existing, livePrice)) {
          // Modifica manuale fatta di recente sul portale Octorate non ancora sincronizzata nel ledger: proteggila!
          nextLedger[activeKey] = {
            basePrice: existing.basePrice,
            discountPct,
            discountedPrice: livePrice,
            previousDiscountedPrice: existing.discountedPrice,
            manualOverride: true,
            updatedAt: nowIso
          };
          if (standbyKey) {
            nextLedger[standbyKey] = { ...nextLedger[activeKey] };
          }
          ledgerChanged = true;
          skippedManual.push({
            roomKey: roomCfg.key,
            roomName: roomCfg.shortName,
            date: cur,
            protectedPrice: livePrice,
            reason: 'live_manual_detected'
          });
          cur = addDaysToDate(cur, 1);
          continue;
        }
      }

      // 2. Data libera: calcola prezzo effettivo (cascata se 0..8gg, base pieno se >= 9gg)
      const effectivePrice = discountPct > 0
        ? computeDiscountedPrice(newBasePrice, discountPct)
        : Math.round(newBasePrice);

      writes.push({ room: activeMotherId, date: cur, price: effectivePrice });
      updatedRoomNights++;

      const dateSet = stageDateSets.get(discountPct) || new Set<string>();
      dateSet.add(cur);
      stageDateSets.set(discountPct, dateSet);

      if (twinPair && standbyMotherId) {
        const standbyPrice =
          standbyMotherId === twinPair.jungleId && isLowSeasonKeepAliveDate(cur)
            ? computeStandbyKeepAlivePrice(effectivePrice, twinPair.key)
            : effectivePrice;
        writes.push({ room: standbyMotherId, date: cur, price: standbyPrice });
      }

      // 3. Aggiorna ledger coerentemente con il nuovo prezzo base
      if (discountPct > 0) {
        const newEntry: CascadeLedgerEntry = {
          basePrice: Math.round(newBasePrice),
          discountPct,
          discountedPrice: effectivePrice,
          previousDiscountedPrice: existing?.discountedPrice,
          updatedAt: nowIso
        };
        nextLedger[activeKey] = newEntry;
        if (standbyKey) {
          nextLedger[standbyKey] = { ...newEntry };
        }
        ledgerChanged = true;
      } else {
        if (nextLedger[activeKey]) {
          delete nextLedger[activeKey];
          ledgerChanged = true;
        }
        if (standbyKey && nextLedger[standbyKey]) {
          delete nextLedger[standbyKey];
          ledgerChanged = true;
        }
      }

      cur = addDaysToDate(cur, 1);
    }
  }

  const stageOrder = [10, 5, 2.5, 0];
  const stageBreakdown: CascadeStageSummary[] = [];
  for (const pct of stageOrder) {
    const dates = Array.from(stageDateSets.get(pct) || []).sort();
    if (dates.length > 0) {
      stageBreakdown.push({
        discountPct: pct,
        effectivePrice: pct > 0 ? computeDiscountedPrice(newBasePrice, pct) : Math.round(newBasePrice),
        dates
      });
    }
  }

  return {
    bulkPayload: compactDayWrites(writes),
    nextLedger,
    ledgerChanged,
    updatedRoomNights,
    skippedManual,
    stageBreakdown
  };
}

function formatCompactDatesList(dates: string[]): string {
  if (dates.length === 0) return '';
  if (dates.length === 1) return formatDateDMY(dates[0]).slice(0, 5);
  const first = formatDateDMY(dates[0]).slice(0, 5);
  const last = formatDateDMY(dates[dates.length - 1]).slice(0, 5);
  // Controlla se sono contigue
  let contiguous = true;
  for (let i = 1; i < dates.length; i++) {
    if (addDaysToDate(dates[i - 1], 1) !== dates[i]) {
      contiguous = false;
      break;
    }
  }
  if (contiguous) return `${first}→${last}`;
  if (dates.length <= 5) return dates.map(d => formatDateDMY(d).slice(0, 5)).join(', ');
  return `${dates.slice(0, 4).map(d => formatDateDMY(d).slice(0, 5)).join(', ')} (+${dates.length - 4})`;
}

export function buildPriceConfirmMessage(
  roomKeys: string[],
  dateFrom: string,
  dateTo: string,
  newBasePrice: number,
  plan: TelegramPricePlanOutput
): { text: string; replyMarkup: any } {
  const roomsLabel = roomKeys
    .map(k => getPriceRoomByKey(k))
    .filter((r): r is PriceRoomOption => Boolean(r))
    .map(r => `${r.emoji} <b>${escapeHtml(r.shortName)}</b>`)
    .join(', ');

  const nights = diffDaysISO(dateFrom, dateTo) + 1;
  const lines: string[] = [
    `💰 <b>ANTEPRIMA AGGIORNAMENTO PREZZO BASE</b>`,
    `━━━━━━━━━━━━━━━━━━━━━━`,
    `🏨 <b>Alloggi (${roomKeys.length}):</b> ${roomsLabel}`,
    `📅 <b>Periodo:</b> <b>${formatDateDMY(dateFrom)}</b> → <b>${formatDateDMY(dateTo)}</b> (${nights} ${nights === 1 ? 'notte' : 'notti'})`,
    `🏷️ <b>Nuovo Prezzo Base:</b> <b>${Math.round(newBasePrice).toLocaleString('it-IT')} ฿</b>`
  ];

  if (plan.stageBreakdown.length > 0) {
    lines.push('', '⚡ <b>Prezzi che verranno applicati (con Cascata):</b>');
    for (const st of plan.stageBreakdown) {
      const label = st.discountPct > 0 ? `Last-Minute -${st.discountPct}%` : 'Prezzo Base pieno';
      lines.push(
        `▫️ ${formatCompactDatesList(st.dates)} (<i>${label}</i>): <b>${st.effectivePrice.toLocaleString('it-IT')} ฿</b>`
      );
    }
  }

  if (plan.skippedManual.length > 0) {
    lines.push('', `🛡️ <b>Date protette con prezzo manuale (NON sovrascritte — ${plan.skippedManual.length}):</b>`);
    const sample = plan.skippedManual.slice(0, 8);
    for (const sk of sample) {
      lines.push(
        `▫️ ${escapeHtml(sk.roomName)} · <b>${formatDateDMY(sk.date).slice(0, 5)}</b> (resta manuale: <b>${sk.protectedPrice.toLocaleString('it-IT')} ฿</b>)`
      );
    }
    if (plan.skippedManual.length > sample.length) {
      lines.push(`▫️ <i>...e altre ${plan.skippedManual.length - sample.length} date protette</i>`);
    }
  }

  if (plan.bulkPayload.length === 0) {
    lines.push(
      '',
      '⚠️ <b>Nessuna data da aggiornare:</b> tutte le date selezionate risultano già protette da un prezzo manuale.'
    );
    return {
      text: lines.join('\n'),
      replyMarkup: {
        inline_keyboard: [[{ text: '🔙 Chiudi', callback_data: 'pr:cancel' }]]
      }
    };
  }

  lines.push('', '❓ <b>Confermi l\'aggiornamento live su Octorate?</b>');

  return {
    text: lines.join('\n'),
    replyMarkup: {
      inline_keyboard: [
        [{ text: '✅ CONFERMA E AGGIORNA OCTORATE', callback_data: 'pr:confirm' }],
        [{ text: '❌ Annulla', callback_data: 'pr:cancel' }]
      ]
    }
  };
}

/**
 * Prepara il piano live (leggendo ledger + Octorate live nella finestra 0..8gg se sovrapposta).
 */
export async function prepareTelegramPricePlan(
  supabase: any,
  roomKeys: string[],
  dateFrom: string,
  dateTo: string,
  newBasePrice: number
): Promise<
  | {
      ok: true;
      plan: TelegramPricePlanOutput;
      octFetch: (url: string, init?: RequestInit) => Promise<Response>;
    }
  | { ok: false; error: string }
> {
  const todayStr = getThailandTodayStr();
  const windowEndStr = addDaysToDate(todayStr, 8);

  const ledgerLoad = await loadCascadeLedgerStrict(supabase);
  if (!ledgerLoad.ok) {
    return { ok: false, error: `Impossibile leggere il ledger prezzi (${ledgerLoad.error}). Operazione bloccata per sicurezza.` };
  }

  const { octFetch, getAccessToken } = await createOctClient(supabase);
  const accessToken = getAccessToken();
  if (!accessToken) {
    return { ok: false, error: 'Token Octorate non disponibile nel database.' };
  }

  const activeJungleSource = await getActiveJungleSource(supabase);

  let livePriceMap: Map<string, number> | undefined;
  if (dateTo >= todayStr && dateFrom <= windowEndStr) {
    const fetchFrom = dateFrom < todayStr ? todayStr : dateFrom;
    const fetchTo = dateTo > windowEndStr ? windowEndStr : dateTo;
    try {
      livePriceMap = await fetchLiveMotherPricesWindow(accessToken, fetchFrom, fetchTo);
    } catch (err) {
      console.warn('[telegram-price] Live window fetch warning (falling back to ledger):', err);
    }
  }

  const plan = planTelegramBasePriceUpdate({
    roomKeys,
    dateFrom,
    dateTo,
    newBasePrice,
    todayStr,
    ledger: ledgerLoad.ledger,
    livePriceMap,
    activeJungleSource
  });

  return { ok: true, plan, octFetch };
}

/**
 * Esegue il push reale su Octorate /calendar/bulk, salva il ledger aggiornato e restituisce l'esito.
 */
export async function executeTelegramBasePriceUpdate(
  supabase: any,
  roomKeys: string[],
  dateFrom: string,
  dateTo: string,
  newBasePrice: number,
  onAfterWrite?: () => void
): Promise<{ ok: true; plan: TelegramPricePlanOutput } | { ok: false; error: string }> {
  const prepared = await prepareTelegramPricePlan(supabase, roomKeys, dateFrom, dateTo, newBasePrice);
  if (!prepared.ok) return prepared;

  const { plan, octFetch } = prepared;
  if (plan.bulkPayload.length === 0) {
    return { ok: true, plan };
  }

  const clientId = process.env.VITE_OCTORATE_CLIENT_ID || process.env.OCTORATE_CLIENT_ID || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
  if (clientId) {
    headers['Octorate-Api-Key'] = clientId;
  }

  const bulkRes = await octFetch('https://api.octorate.com/connect/rest/v1/calendar/bulk', {
    method: 'POST',
    headers,
    body: JSON.stringify(plan.bulkPayload)
  });

  if (!bulkRes.ok) {
    const errText = await bulkRes.text().catch(() => '');
    return {
      ok: false,
      error: `Errore Octorate API Bulk (${bulkRes.status}): ${errText.slice(0, 300)}`
    };
  }

  if (plan.ledgerChanged) {
    await saveCascadeLedger(supabase, plan.nextLedger, getThailandTodayStr(), { allowEmpty: true });
  }

  if (onAfterWrite) {
    try { onAfterWrite(); } catch { /* non-blocking */ }
  }

  return { ok: true, plan };
}
