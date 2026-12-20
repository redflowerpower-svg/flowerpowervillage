/**
 * Modulo Octorate per la Dashboard Amministrativa (/admin)
 * Riservato ed isolato dal Booking Engine del sito pubblico per garantire zero regressioni.
 */

import { ACCOMMODATIONS } from '../../../booking/resort/config/accommodations';

// Mappatura immutabile 1:1 ID TARIFFA MADRE e Codici Derivati per Octorate (212 Prodotti)
export const MOCK_MOTHER_RATE_PLANS: Record<string, number> = {
  "Jungle Villa": 529773,
  "Jungle Villa Left": 495795,
  "Jungle Villa Right": 495796,
  "Peace & Love Villa": 494840,
  "Penthouse Villa": 421511,
  "Villa Penthouse": 421511,
  "Yellow Bungalow": 293957,
  "Red Bungalow": 293954,
  "Green Bungalow": 293962,
  "Camel Tent": 293965,
  "Camel Tent Bungalow": 293965,
  "Lagoon Tent": 293955,
  "Lagoon Tent Bungalow": 293955,
  "Internal Room": 293942,
  "Room 1": 293963,
  "Room 2": 293959,
  "Room 3": 293948,
  "Room 4": 293945,
  "Room 5": 293943,
  "Lodge 1": 293951,
  "Lodge 2": 883795,
  "Fake Bungalow 1": 649669,
  "Fake Bungalow 2": 921799
};

export const ALL_ACCOMMODATIONS_MAP: Record<string, { motherId: number; name: string; ids: string[]; keywords: string[][]; linkedKeys?: string[] }> = {
  'jungle villa': {
    motherId: 529773,
    name: 'Jungle Villa',
    ids: ['529773', '529784', '529778', '529792', '529788', '529780', '916816', '529781', '529801', '921868', '921869', '529783', '529813', '960389', '960403', '960404', '960405', '960406', '960407', '960408', '960409', '960410', '960411', '960412', '960413', '960414'],
    keywords: [["jungle", "jv"], ["villa", "ac", "be"]],
    linkedKeys: ['jungle villa left', 'jungle villa right']
  },
  'jungle villa left': {
    motherId: 495795,
    name: 'Jungle Villa Left',
    // Rimuoviamo eventuali ID non esistenti su Octorate (es. 495804)
    ids: ['495795', '495807', '495803', '496009', '496001', '495805', '496022', '495806', '496031', '921870', '921871', '495810', '496057', '960385', '960415', '960416', '960417', '960418', '960419', '960420', '960421', '960422', '960423', '960424', '960425', '960426'],
    keywords: [["jungle", "jv"], ["left", "jvl"]],
    linkedKeys: ['jungle villa']
  },
  'jungle villa right': {
    motherId: 495796,
    name: 'Jungle Villa Right',
    ids: ['495796', '495980', '495976', '496010', '496002', '495978', '496021', '495979', '496030', '921872', '921873', '495982', '496056', '960387', '960427', '960428', '960429', '960430', '960431', '960432', '960433', '960434', '960435', '960436', '960437', '960438'],
    keywords: [["jungle", "jv"], ["right", "jvr"]],
    linkedKeys: ['jungle villa']
  },
  'peace & love villa': {
    motherId: 494840,
    name: 'Peace & Love Villa',
    ids: ['494840', '495566', '495549', '495580', '495575', '495552', '495587', '495565', '495593', '921874', '921875', '495569', '495609', '960383', '960391', '960392', '960393', '960394', '960395', '960396', '960397', '960398', '960399', '960400', '960401', '960402'],
    keywords: [["peace", "love", "p&l"]]
  },
  'villa penthouse': {
    motherId: 421511,
    name: 'Villa Penthouse',
    ids: ['421511', '449348', '422445', '421516', '421520', '421522', '421525', '421527', '421530', '921876', '921877', '421532', '421533'],
    keywords: [["penthouse", "pent"]]
  },
  'yellow bungalow': {
    motherId: 293957,
    name: 'Yellow Bungalow',
    ids: ['293957', '449385', '422422', '332055', '332054', '331921', '332057', '331922', '332060', '921878', '921879', '297022', '340198'],
    keywords: [["yellow"]]
  },
  'red bungalow': {
    motherId: 293954,
    name: 'Red Bungalow',
    ids: ['293954', '449422', '422131', '332030', '332029', '330964', '332035', '330970', '332036', '921880', '921881', '297021', '340196'],
    keywords: [["red"]]
  },
  'green bungalow': {
    motherId: 293962,
    name: 'Green Bungalow',
    ids: ['293962', '449668', '422402', '332070', '332066', '331923', '332072', '331924', '332074', '921882', '921883', '297023', '340200'],
    keywords: [["green"]]
  },
  'camel tent bungalow': {
    motherId: 293965,
    name: 'Camel Tent',
    ids: ['293965', '449675', '422325', '332089', '332084', '297025'],
    keywords: [["camel"]]
  },
  'lagoon tent bungalow': {
    motherId: 293955,
    name: 'Lagoon Tent',
    ids: ['293955', '449674', '422351', '332081', '332077', '297024'],
    keywords: [["lagoon"]]
  },
  'internal room': {
    motherId: 293942,
    name: 'Internal Room',
    ids: ['293942', '449742', '872182', '332109', '332105', '340367', '916840', '421998', '916838', '921898', '921899', '297027', '422147'],
    keywords: [["internal", "inter"]]
  },
  'room 1': {
    motherId: 293963,
    name: 'Room 1',
    ids: ['293963', '449678', '422300', '332737', '332735', '331976', '916818', '331977', '916402', '921889', '921890', '297033', '421505', '971315', '971329', '971330', '971331', '971332', '971333', '971334', '971335', '971336', '971337', '971392', '971393', '971394'],
    keywords: [["room", "hub", "r1"], ["1", "one"]]
  },
  'room 2': {
    motherId: 293959,
    name: 'Room 2',
    ids: ['293959', '449684', '422296', '332741', '332739', '331966', '332119', '331967', '332134', '921891', '921900', '297032', '421506', '971317', '971338', '971339', '971340', '971341', '971342', '971343', '971344', '971345', '971346', '971395', '971396', '971397'],
    keywords: [["room", "hub", "r2"], ["2", "two"]]
  },
  'room 3': {
    motherId: 293948,
    name: 'Room 3',
    ids: ['293948', '449699', '422293', '332743', '332757', '331968', '332121', '331969', '332136', '921892', '921893', '297028', '421507', '971319', '971347', '971348', '971349', '971350', '971351', '971352', '971353', '971354', '971355', '971398', '971399', '971400'],
    keywords: [["room", "hub", "r3"], ["3", "three"]]
  },
  'room 4': {
    motherId: 293945,
    name: 'Room 4',
    ids: ['293945', '449724', '422265', '332759', '332746', '331970', '332123', '331971', '332138', '921894', '921895', '297029', '421508', '971321', '971356', '971357', '971358', '971359', '971360', '971361', '971362', '971363', '971364', '971401', '971402', '971403'],
    keywords: [["room", "hub", "r4"], ["4", "four"]]
  },
  'room 5': {
    motherId: 293943,
    name: 'Room 5',
    ids: ['293943', '449730', '422213', '332765', '332763', '331972', '332125', '331973', '332140', '921896', '921897', '297031', '421509', '971323', '971365', '971366', '971367', '971368', '971369', '971370', '971371', '971372', '971373', '971404', '971405', '971406'],
    keywords: [["room", "hub", "r5"], ["5", "five"]]
  },
  'lodge 1': {
    motherId: 293951,
    name: 'Lodge 1',
    ids: ['293951', '449736', '422149', '332769', '332767', '331974', '332129', '422157', '332142', '921884', '921885', '297030', '421510', '971325', '971374', '971375', '971376', '971377', '971378', '971379', '971380', '971381', '971382', '971407', '971408', '971409'],
    keywords: [["lodge"], ["1", "one"]]
  },
  'lodge 2': {
    motherId: 883795,
    name: 'Lodge 2',
    ids: ['883795', '923905', '916110', '916107', '916109', '916114', '916829', '916105', '916830', '921886', '921887', '916103', '916104', '971327', '971383', '971384', '971385', '971386', '971387', '971388', '971389', '971390', '971391', '971410', '971411', '971412'],
    keywords: [["lodge"], ["2", "two"]]
  },
  'fake bungalow 1': {
    motherId: 649669,
    name: 'Fake Bungalow 1',
    ids: ['649669', '932243', '932244', '932246', '932247', '932248', '932249', '932250', '932251', '932252', '932253', '932254', '932255'],
    keywords: [["fake"], ["1", "one"]]
  },
  'fake bungalow 2': {
    motherId: 921799,
    name: 'Fake Bungalow 2',
    ids: ['921799', '932256', '932257', '932259', '932260', '932261', '932262', '932263', '932264', '932265', '932266', '932267', '932268'],
    keywords: [["fake"], ["2", "two"]]
  }
};

export function getMotherRatePlanId(accommodationName: string): number {
  if (!accommodationName) return 0;
  const canonical = getCanonicalAccommodation({ accommodation_name: accommodationName });
  if (canonical) return canonical.motherId;
  return 0;
}

export function getCanonicalAccommodation(booking: any): { key: string; name: string; motherId: number } | null {
  if (!booking) return null;
  const bProduct = String(booking.product || booking.pmsProduct || booking.accommodation_id || booking.roomId || '').trim();
  const bName = String(booking.roomName || booking.accommodation_name || booking.room_name || '').toLowerCase().trim();

  // 1. Direct match by Product ID in 212 rate plans map
  if (bProduct) {
    for (const [key, entry] of Object.entries(ALL_ACCOMMODATIONS_MAP)) {
      if (entry.ids.includes(bProduct)) {
        return { key, name: entry.name, motherId: entry.motherId };
      }
    }
  }

  // 2. Fuzzy match by OTA Name / Keywords
  if (bName) {
    // Specific check for Jungle Villa Right vs Left vs Master
    if (bName.includes('jvr') || bName.includes('right')) {
      return { key: 'jungle villa right', name: 'Jungle Villa Right', motherId: 495796 };
    }
    if (bName.includes('jvl') || bName.includes('left')) {
      return { key: 'jungle villa left', name: 'Jungle Villa Left', motherId: 495795 };
    }

    for (const [key, entry] of Object.entries(ALL_ACCOMMODATIONS_MAP)) {
      const matchAllGroups = entry.keywords.every(group => group.some(kw => bName.includes(kw)));
      if (matchAllGroups) {
        return { key, name: entry.name, motherId: entry.motherId };
      }
    }
  }

  return null;
}

/**
 * Restituisce il numero di unità di Aria Condizionata fisiche presenti in un alloggio:
 * - Jungle Villa (Madre Intera) ➔ 2 AC units
 * - Villa Penthouse ➔ 2 AC units
 * - Jungle Villa Left & Right, e tutti gli altri alloggi ➔ 1 AC unit
 */
export function getAcUnitsForRoom(roomName: string): number {
  const s = String(roomName || '').toLowerCase();
  if (s.includes('left') || s.includes('right')) {
    return 1;
  }
  if (s.includes('jungle villa') || s.includes('penthouse')) {
    return 2;
  }
  return 1;
}

/**
 * Helper per normalizzare qualsiasi input data (stringa ISO, Date object, timestamp)
 * alla stringa YYYY-MM-DD nel fuso orario 'Asia/Bangkok'.
 */
export function toThailandDateStr(raw: any): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const d = new Date(raw);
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

/**
 * Estrae anno, mese (1-12, NON 0-indexed) e giorno (1-31)
 * con preventiva normalizzazione nel fuso Asia/Bangkok.
 */
export function parseThailandDateParts(dateInput: any): { year: number; month: number; day: number } | null {
  const formatted = toThailandDateStr(dateInput);
  if (!formatted || !/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return null;

  const parts = formatted.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10); // 1 = Gennaio, 12 = Dicembre
  const day = parseInt(parts[2], 10);   // 1 - 31

  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return { year, month, day };
}

import { useRestrictionsStore, INITIAL_MIN_STAY_PERIODS } from '../store/useRestrictionsStore-v17';

/**
 * Determina il Soggiorno Minimo di Baseline per una data specifica.
 * 🎯 UNICA SORGENTE DI VERITÀ INDEROGABILE:
 * Legge dinamicamente la Timeline Min Stay da useRestrictionsStore (Gestione Tariffe Derivate).
 */
export function getBaselineMinStay(dateInput: any): number {
  const dStr = typeof dateInput === 'string' ? dateInput.slice(0, 10) : toThailandDateStr(dateInput);
  if (!dStr) return 2;

  // 🎯 SORGENTE DI VERITÀ UNICA E INDEROGABILE:
  // Legge dinamicamente la Timeline Min Stay configurata in Gestione Tariffe Derivate (useRestrictionsStore)
  try {
    const storePeriods = useRestrictionsStore.getState?.()?.plannedMinStayPeriods;
    const periods = (storePeriods && storePeriods.length > 0) ? storePeriods : INITIAL_MIN_STAY_PERIODS;

    const matched = periods.find(p => dStr >= p.dateFrom && dStr <= p.dateTo);
    if (matched && matched.minStay) {
      return matched.minStay;
    }
  } catch { }

  return 2;
}

/**
 * Restituisce la data di fine stagione del villaggio (31 Ottobre dell'anno successivo).
 * La stagione del resort parte il 1 Novembre e si estende sempre fino al 31 Ottobre dell'anno successivo.
 * Esempio: Se oggi è nel 2026 (es. Agosto o Novembre 2026), la fine stagione è 2027-10-31.
 */
export function getSeasonalEndDateStr(todayInput?: any): string {
  const formatted = toThailandDateStr(todayInput || new Date());
  if (!formatted) {
    const year = new Date().getFullYear();
    return `${year + 1}-10-31`;
  }
  const parts = formatted.split('-');
  const year = parseInt(parts[0], 10);

  // La data di fine stagione assoluta per qualsiasi data nell'anno Y è sempre il 31 Ottobre (Y + 1)
  const seasonEndYear = year + 1;
  return `${seasonEndYear}-10-31`;
}

export interface DynamicMinStayUpdate {
  roomTypeId: string;
  motherId?: number;
  accommodationName: string;
  dateFrom: string;
  dateTo: string;
  minStay: number;
  reason: string;
}

/**
 * Calcola l'algoritmo di Soggiorno Minimo Dinamico (Puro Gap-Filling Assoluto subordinato alla Baseline)
 * - Sganciato dai limiti della griglia visiva a schermo.
 * - Scansiona l'intero array delle prenotazioni stagionali (rawOctorateBookings).
 * - Per ogni camera, calcola la distanza in giorni basandosi sul VERO prev_checkout e il VERO next_checkin della prenotazione successiva.
 * - NUOVA REGOLA D'ORO OCTORATE: Le restrizioni (MinStay) colpiscono direttamente gli ID delle tariffe derivate slegate (7d/14d OTA).
 */
export interface PeakMinStayOverrideFrontend {
  enabled: boolean;
  todayStr: string;
  openDays: number;
  reducedMinStay?: number;
}

export function calculateDynamicMinStay(
  bookingsInput?: Array<{ accommodation_name?: string; accommodation_id?: string; check_in: string; check_out: string; status?: string; product?: string; roomName?: string }>,
  dateRange?: { start?: string; end?: string; enabled?: boolean },
  calendarItems?: any[],
  peakMinStayOverride?: PeakMinStayOverrideFrontend
): DynamicMinStayUpdate[] {
  const updates: DynamicMinStayUpdate[] = [];

  // Se il calcolo dinamico non è abilitato esplicitamente (isDynamicCalculationEnabled = false), restituisci array vuoto (Baseline Gialla Pura)
  if (dateRange?.enabled === false) {
    return updates;
  }

  const activeBookings = (bookingsInput || []).filter(b => {
    const hay = [(b as any).privateNotes, (b as any).notes, (b as any).refer, (b as any).channelName, (b as any).guestName].filter(Boolean).join(' ');
    if (hay.includes('[MIRROR_SYNC]') || String((b as any).refer || '').startsWith('MIRROR-')) return false;
    const st = String(b.status || '').toUpperCase().trim();
    return st !== 'CANCELLED' && st !== 'CANCELED' && st !== 'DELETED' && st !== 'VOID' && st !== 'REJECTED' && !(b as any).cancelled && !(b as any).isCancelled;
  });

  // Mappatura prenotazioni per alloggio CANONICO (utilizzando l'Albero Octorate 212 Prodotti)
  const roomBookingsMap: Record<string, { motherId: number; name: string; list: Array<{ in: string; out: string }> }> = {};
  const roomUnavailableMap: Record<string, Array<{ in: string; out: string }>> = {};

  Object.entries(ALL_ACCOMMODATIONS_MAP).forEach(([key, canonical]) => {
    roomBookingsMap[key] = { motherId: canonical.motherId, name: canonical.name, list: [] };
    roomUnavailableMap[key] = [];
  });

  activeBookings.forEach(b => {
    const canonical = getCanonicalAccommodation(b);
    const key = canonical ? canonical.key : String(b.accommodation_name || b.accommodation_id || 'unknown').trim();
    const motherId = canonical ? canonical.motherId : (getMotherRatePlanId(key) || 0);
    const displayName = canonical ? canonical.name : key;

    if (!roomBookingsMap[key]) {
      roomBookingsMap[key] = { motherId, name: displayName, list: [] };
      roomUnavailableMap[key] = [];
    }

    const checkInStr = toThailandDateStr(b.check_in || (b as any).checkin || (b as any).checkIn || (b as any).startDate);
    const checkOutStr = toThailandDateStr(b.check_out || (b as any).checkout || (b as any).checkOut || (b as any).endDate);

    if (checkInStr && checkOutStr) {
      roomBookingsMap[key].list.push({ in: checkInStr, out: checkOutStr });
    }
  });

  function addDaysISO(isoStr: string, n: number): string {
    const parts = isoStr.split('-').map(Number);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + n));
    return d.toISOString().slice(0, 10);
  }

  const peakOverrideToday = peakMinStayOverride?.enabled
    ? String(peakMinStayOverride.todayStr || '').slice(0, 10)
    : '';
  const peakOverrideEnd = peakOverrideToday
    ? addDaysISO(peakOverrideToday, Math.max(1, Math.round(peakMinStayOverride?.openDays || 15)))
    : '';
  const peakReducedNights = Math.max(2, Math.min(5, Math.round(peakMinStayOverride?.reducedMinStay || 2)));

  function getEffectiveBaselineMinStay(dateStr: string): number {
    const base = getBaselineMinStay(dateStr);
    if (
      peakOverrideToday &&
      peakOverrideEnd &&
      base >= 5 &&
      dateStr >= peakOverrideToday &&
      dateStr <= peakOverrideEnd
    ) {
      return Math.min(base, peakReducedNights);
    }
    return base;
  }

  // 2b. Integrazione Giorni a Disponibilità 0 / Stop Sell dalla Griglia Octorate (Stato Inventario Reale)
  if (Array.isArray(calendarItems) && calendarItems.length > 0) {
    const TWIN_MOTHER_TO_KEY_AND_BE: Record<number, { roomKey: string; beId: number; companionMotherId: number; companionBeId: number }> = {
      529773: { roomKey: 'jungle villa', beId: 529784, companionMotherId: 960389, companionBeId: 960403 },
      495795: { roomKey: 'jungle villa left', beId: 495807, companionMotherId: 960385, companionBeId: 960415 },
      495796: { roomKey: 'jungle villa right', beId: 495980, companionMotherId: 960387, companionBeId: 960427 },
      494840: { roomKey: 'peace & love villa', beId: 495566, companionMotherId: 960383, companionBeId: 960391 },
      960389: { roomKey: 'jungle villa', beId: 960403, companionMotherId: 529773, companionBeId: 529784 },
      960385: { roomKey: 'jungle villa left', beId: 960415, companionMotherId: 495795, companionBeId: 495807 },
      960387: { roomKey: 'jungle villa right', beId: 960427, companionMotherId: 495796, companionBeId: 495980 },
      960383: { roomKey: 'peace & love villa', beId: 960391, companionMotherId: 494840, companionBeId: 495566 },
      293963: { roomKey: 'room 1', beId: 449678, companionMotherId: 971315, companionBeId: 971329 },
      293959: { roomKey: 'room 2', beId: 449684, companionMotherId: 971317, companionBeId: 971338 },
      293948: { roomKey: 'room 3', beId: 449699, companionMotherId: 971319, companionBeId: 971347 },
      293945: { roomKey: 'room 4', beId: 449724, companionMotherId: 971321, companionBeId: 971356 },
      293943: { roomKey: 'room 5', beId: 449730, companionMotherId: 971323, companionBeId: 971365 },
      293951: { roomKey: 'lodge 1', beId: 449736, companionMotherId: 971325, companionBeId: 971374 },
      883795: { roomKey: 'lodge 2', beId: 923905, companionMotherId: 971327, companionBeId: 971383 },
      971315: { roomKey: 'room 1', beId: 971329, companionMotherId: 293963, companionBeId: 449678 },
      971317: { roomKey: 'room 2', beId: 971338, companionMotherId: 293959, companionBeId: 449684 },
      971319: { roomKey: 'room 3', beId: 971347, companionMotherId: 293948, companionBeId: 449699 },
      971321: { roomKey: 'room 4', beId: 971356, companionMotherId: 293945, companionBeId: 449724 },
      971323: { roomKey: 'room 5', beId: 971365, companionMotherId: 293943, companionBeId: 449730 },
      971325: { roomKey: 'lodge 1', beId: 971374, companionMotherId: 293951, companionBeId: 449736 },
      971327: { roomKey: 'lodge 2', beId: 971383, companionMotherId: 883795, companionBeId: 923905 }
    };

    const calById = new Map<number, any>();
    calendarItems.forEach((ci: any) => {
      const idNum = Number(ci?.id);
      if (idNum && !calById.has(idNum)) {
        calById.set(idNum, ci);
      }
    });

    calendarItems.forEach((cItem: any) => {
      const cId = Number(cItem.id);
      const twinInfo = TWIN_MOTHER_TO_KEY_AND_BE[cId];
      let roomKey: string | undefined;
      let beId: number | undefined;

      if (twinInfo) {
        // Se entrambi i gemelli sono presenti nella griglia, ignora quello in standby con la BE tutta chiusa
        if (calById.has(twinInfo.companionMotherId)) {
          const ownBeDays = calById.get(twinInfo.beId)?.days || [];
          const cmpBeDays = calById.get(twinInfo.companionBeId)?.days || [];
          const ownHasOpen = ownBeDays.some((bd: any) => !bd.stopSells && !bd.closed);
          const cmpHasOpen = cmpBeDays.some((bd: any) => !bd.stopSells && !bd.closed);
          if (!ownHasOpen && cmpHasOpen) return;
        }
        roomKey = twinInfo.roomKey;
        beId = twinInfo.beId;
      } else {
        const motherMatch = Object.entries(ALL_ACCOMMODATIONS_MAP).find(([_, v]) => v.motherId === cId);
        if (!motherMatch) return;
        roomKey = motherMatch[0];
        if (motherMatch[1]?.ids?.[1]) {
          beId = Number(motherMatch[1].ids[1]);
        }
      }
      if (!roomKey) return;

      const beCalItem = beId ? calById.get(beId) : undefined;
      const beDaysByDate = new Map<string, any>();
      if (Array.isArray(beCalItem?.days)) {
        beCalItem.days.forEach((bd: any) => {
          const bStr = toThailandDateStr(bd.date || bd.day);
          if (bStr) beDaysByDate.set(bStr, bd);
        });
      }

      (cItem.days || []).forEach((d: any) => {
        const dStr = toThailandDateStr(d.date || d.day);
        if (!dStr) return;

        const avail = d.availability !== undefined ? Number(d.availability) : 1;
        let isUnavailable = avail <= 0;
        if (!isUnavailable && (d.stopSells === true || d.closed === true)) {
          const beDay = beDaysByDate.get(dStr);
          if (!beDay || beDay.stopSells === true || beDay.closed === true) {
            isUnavailable = true;
          }
        }

        if (isUnavailable) {
          roomUnavailableMap[roomKey!].push({ in: dStr, out: addDaysISO(dStr, 1) });
        }
      });
    });
  }

  const todayStr = toThailandDateStr(new Date());
  const rangeStartStr = dateRange?.start ? toThailandDateStr(dateRange.start) : todayStr;
  const rangeEndStr = dateRange?.end ? toThailandDateStr(dateRange.end) : getSeasonalEndDateStr(todayStr);
  const rangeEndExclusiveStr = addDaysISO(rangeEndStr, 1);

  // Calcolo Puro Gap-Fill Assoluto per ogni alloggio
  Object.entries(roomBookingsMap).forEach(([key, { motherId, name: roomName, list }]) => {
    const canonical = ALL_ACCOMMODATIONS_MAP[key] || Object.values(ALL_ACCOMMODATIONS_MAP).find(a => a.motherId === motherId);
    const linkedList = (canonical?.linkedKeys || []).flatMap(lKey => roomBookingsMap[lKey]?.list || []);
    const ownUnavail = roomUnavailableMap[key] || [];
    const combinedList = [...list, ...linkedList, ...ownUnavail];

    // Ordina TUTTE le prenotazioni della camera (e delle collegate) in sequenza temporale per l'intera stagione
    const sorted = combinedList.sort((a, b) => a.in.localeCompare(b.in));

    // Costruisce la sequenza di gap da analizzare:
    // 1. Dalla data di inizio range (oggi) alla prima prenotazione (se non inizia oggi)
    // 2. Tra tutte le prenotazioni consecutive
    const gaps: Array<{ start: string; end: string; boundedByOccupancy: boolean }> = [];

    // 2. Unione degli intervalli sovrapposti o adiacenti (Interval Merging canonico)
    const mergedOccupied: Array<{ in: string; out: string }> = [];
    for (const curr of sorted) {
      if (mergedOccupied.length === 0) {
        mergedOccupied.push({ ...curr });
      } else {
        const prev = mergedOccupied[mergedOccupied.length - 1];
        if (curr.in <= prev.out) {
          if (curr.out > prev.out) {
            prev.out = curr.out;
          }
        } else {
          mergedOccupied.push({ ...curr });
        }
      }
    }

    if (mergedOccupied.length === 0) {
      // Stanza completamente libera per tutta la stagione: ripristina la baseline su tutto il range
      gaps.push({ start: rangeStartStr, end: rangeEndExclusiveStr, boundedByOccupancy: false });
    } else {
      // 1. Gap iniziale: da rangeStartStr al checkin del primo blocco occupato
      if (mergedOccupied[0].in > rangeStartStr) {
        const firstGapEnd = mergedOccupied[0].in > rangeEndExclusiveStr ? rangeEndExclusiveStr : mergedOccupied[0].in;
        if (rangeStartStr < firstGapEnd) {
          gaps.push({
            start: rangeStartStr,
            end: firstGapEnd,
            boundedByOccupancy: mergedOccupied[0].in <= rangeEndExclusiveStr
          });
        }
      }

      // 2. Gap intermedi tra blocchi occupati consecutivi
      for (let i = 0; i < mergedOccupied.length - 1; i++) {
        const prevOut = mergedOccupied[i].out;
        const nextIn = mergedOccupied[i + 1].in;
        if (prevOut < nextIn && prevOut <= rangeEndStr && nextIn >= rangeStartStr) {
          const effectiveStart = prevOut < rangeStartStr ? rangeStartStr : prevOut;
          const effectiveEnd = nextIn > rangeEndExclusiveStr ? rangeEndExclusiveStr : nextIn;
          if (effectiveStart < effectiveEnd) {
            gaps.push({
              start: effectiveStart,
              end: effectiveEnd,
              boundedByOccupancy: nextIn <= rangeEndExclusiveStr
            });
          }
        }
      }

      // 3. Gap finale (Coda): dall'ultimo checkout fino al termine della stagione
      const lastOut = mergedOccupied[mergedOccupied.length - 1].out;
      if (lastOut <= rangeEndStr) {
        const effectiveStart = lastOut < rangeStartStr ? rangeStartStr : lastOut;
        if (effectiveStart < rangeEndExclusiveStr) {
          gaps.push({ start: effectiveStart, end: rangeEndExclusiveStr, boundedByOccupancy: false });
        }
      }
    }

    const targetIds = canonical?.ids && canonical.ids.length > 0
      ? canonical.ids
      : [String(motherId || getMotherRatePlanId(roomName) || roomName)];

    gaps.forEach(({ start: gapStart, end: gapEnd, boundedByOccupancy }) => {
      const pParts = parseThailandDateParts(gapStart);
      const nParts = parseThailandDateParts(gapEnd);

      if (pParts && nParts) {
        const prevOutTime = Date.UTC(pParts.year, pParts.month - 1, pParts.day);
        const nextInTime = Date.UTC(nParts.year, nParts.month - 1, nParts.day);
        const gapDays = Math.round((nextInTime - prevOutTime) / (1000 * 60 * 60 * 24));

        if (gapDays > 0) {
          const computeTargetAt = (dateStr: string) => {
            const baseline = getEffectiveBaselineMinStay(dateStr);
            if (!boundedByOccupancy) return baseline;
            const dParts = parseThailandDateParts(dateStr);
            if (!dParts) return baseline;
            const curTime = Date.UTC(dParts.year, dParts.month - 1, dParts.day);
            const remainingNights = Math.round((nextInTime - curTime) / (1000 * 60 * 60 * 24));
            return Math.min(remainingNights, baseline);
          };

          let cur = gapStart;
          let blockStart = cur;
          let blockMinStay = computeTargetAt(cur);

          while (cur < gapEnd) {
            const target = computeTargetAt(cur);

            if (target !== blockMinStay) {
              const curParts = parseThailandDateParts(cur);
              const prevDayTime = curParts ? Date.UTC(curParts.year, curParts.month - 1, curParts.day - 1) : 0;
              const blockEndInclusive = toThailandDateStr(new Date(prevDayTime));
              const blockBase = getEffectiveBaselineMinStay(blockStart);

              targetIds.forEach(targetId => {
                updates.push({
                  roomTypeId: targetId,
                  motherId: motherId,
                  accommodationName: roomName,
                  dateFrom: blockStart,
                  dateTo: blockEndInclusive,
                  minStay: blockMinStay,
                  reason: blockMinStay < blockBase
                    ? `Gap-Fill Dinamico (${blockMinStay}d): M=${blockMinStay}`
                    : `Minimo da Gestione Tariffe Derivate: M=${blockMinStay}`
                });
              });

              blockStart = cur;
              blockMinStay = target;
            }

            const cParts = parseThailandDateParts(cur);
            if (cParts) {
              const nextDayTime = Date.UTC(cParts.year, cParts.month - 1, cParts.day + 1);
              cur = toThailandDateStr(new Date(nextDayTime));
            } else {
              break;
            }
          }

          const lastDateInclusive = toThailandDateStr(new Date(nextInTime - 86400000));
          if (blockStart <= lastDateInclusive) {
            const blockBase = getEffectiveBaselineMinStay(blockStart);
            targetIds.forEach(targetId => {
              updates.push({
                roomTypeId: targetId,
                motherId: motherId,
                accommodationName: roomName,
                dateFrom: blockStart,
                dateTo: lastDateInclusive,
                minStay: blockMinStay,
                reason: blockMinStay < blockBase
                  ? `Gap-Fill Dinamico (${blockMinStay}d): M=${blockMinStay}`
                  : `Minimo da Gestione Tariffe Derivate: M=${blockMinStay}`
              });
            });
          }
        }
      }
    });

    // Ripristina al baseline stagionale anche tutti i giorni occupati o non disponibili
    mergedOccupied.forEach(({ in: occStart, out: occEnd }) => {
      const clampedStart = occStart < rangeStartStr ? rangeStartStr : occStart;
      const clampedEnd = occEnd > rangeEndExclusiveStr ? rangeEndExclusiveStr : occEnd;
      if (clampedStart >= clampedEnd) return;

      let cur = clampedStart;
      let blockStart = cur;
      let blockMinStay = getEffectiveBaselineMinStay(cur);

      while (cur < clampedEnd) {
        const target = getEffectiveBaselineMinStay(cur);
        if (target !== blockMinStay) {
          const blockEndInclusive = addDaysISO(cur, -1);
          targetIds.forEach(targetId => {
            updates.push({
              roomTypeId: targetId,
              motherId: motherId,
              accommodationName: roomName,
              dateFrom: blockStart,
              dateTo: blockEndInclusive,
              minStay: blockMinStay,
              reason: `Ripristino Baseline su Giorni Non Disponibili/Occupati: M=${blockMinStay}`
            });
          });
          blockStart = cur;
          blockMinStay = target;
        }
        cur = addDaysISO(cur, 1);
      }

      const lastOccDateInclusive = addDaysISO(clampedEnd, -1);
      if (blockStart <= lastOccDateInclusive) {
        targetIds.forEach(targetId => {
          updates.push({
            roomTypeId: targetId,
            motherId: motherId,
            accommodationName: roomName,
            dateFrom: blockStart,
            dateTo: lastOccDateInclusive,
            minStay: blockMinStay,
            reason: `Ripristino Baseline su Giorni Non Disponibili/Occupati: M=${blockMinStay}`
          });
        });
      }
    });
  });

  return updates;
}

export type DiscountExecutionMode = 'simulation' | 'test_bungalows' | 'production';

export interface CascadeDiscountUpdate {
  motherRateId: number;
  accommodationName: string;
  dateStr: string;
  offsetDays: number;
  stage: 1 | 2 | 3;
  basePrice: number;
  discountPercentage: number;
  discountedPrice: number;
  minimumSellingPrice: number;
  finalPrice: number;
  reason: string;
}

export interface CascadeDiscountOptions {
  stage1Days?: number;        // default 3 (offset 0, 1, 2)
  stage1Discount?: number;    // default 10%
  stage2Days?: number;        // default 2 (offset 3, 4)
  stage2Discount?: number;    // default 5%
  stage3Days?: number;        // default 2 (offset 5, 6)
  stage3Discount?: number;    // default 2.5%
  executionMode?: DiscountExecutionMode; // 'simulation' | 'test_bungalows' | 'production'
  isTestEnvironment?: boolean; // legacy fallback
  rawGridItems?: any[];
}

export const FALLBACK_BASELINE_PRICES: Record<string, number> = {
  'jungle villa': 2290,
  'jungle villa left': 1290,
  'jungle villa right': 1290,
  'peace & love villa': 1298,
  'villa penthouse': 1298,
  'penthouse villa': 1298,
  'yellow bungalow': 990,
  'red bungalow': 790,
  'green bungalow': 798,
  'camel tent': 430,
  'camel tent bungalow': 430,
  'lagoon tent': 430,
  'lagoon tent bungalow': 430,
  'internal room': 430,
  'room 1': 10000,
  'room 2': 10000,
  'room 3': 10000,
  'room 4': 10000,
  'room 5': 10000,
  'lodge 1': 10000,
  'lodge 2': 10000,
  'fake bungalow 1': 1000,
  'fake bungalow 2': 1000
};

export function getTargetAccommodationsForMode(mode: DiscountExecutionMode) {
  const targetAccommodations: Array<{ motherId: number; name: string; basePrice: number; minSellingPrice: number }> = [];

  if (mode === 'production' || mode === 'simulation') {
    // Simulazione Dry-Run oppure Produzione: TUTTE le Tariffe Madri reali (Livello 0) di tutti gli alloggi del villaggio
    Object.values(ALL_ACCOMMODATIONS_MAP).forEach((canonical) => {
      const canonicalKey = canonical.name.toLowerCase();
      const fallbackPrice = FALLBACK_BASELINE_PRICES[canonicalKey] || (ACCOMMODATIONS.find(a => a.name.toLowerCase() === canonicalKey)?.pricePerNight) || 1800;

      targetAccommodations.push({
        motherId: canonical.motherId,
        name: canonical.name,
        basePrice: fallbackPrice,
        minSellingPrice: 0
      });
    });
    // Includiamo anche i Fake Bungalows di Test
    targetAccommodations.push(
      { motherId: 649669, name: 'Fake Bungalow 1', basePrice: 1000, minSellingPrice: 0 },
      { motherId: 921799, name: 'Fake Bungalow 2', basePrice: 1000, minSellingPrice: 0 }
    );
  } else {
    // Modalità 'test_bungalows' (Invio API in Ambiente di Test): SOLO Fake Bungalow 1 (649669) e Fake Bungalow 2 (921799)
    targetAccommodations.push(
      { motherId: 649669, name: 'Fake Bungalow 1', basePrice: 1000, minSellingPrice: 0 },
      { motherId: 921799, name: 'Fake Bungalow 2', basePrice: 1000, minSellingPrice: 0 }
    );
  }

  return targetAccommodations;
}

/**
 * Calcola l'algoritmo di Sconto a Cascata su 3 Stadi Sequenziali per la data libera imminente.
 * - Direttiva Tassativa Octorate: Colpisce SEMPRE E SOLO l'ID della Tariffa Madre (Livello 0).
 * - Bivio a 3 Livelli (executionMode):
 *   - 'simulation': Calcolo Dry-run senza invio API.
 *   - 'test_bungalows': Invia sconti SOLO a Fake Bungalow 1 (649669) e Fake Bungalow 2 (921799).
 *   - 'production': Invia sconti a tutte le Tariffe Madri reali del resort.
 */
export function calculateCascadeDiscountUpdates(options?: CascadeDiscountOptions): CascadeDiscountUpdate[] {
  const updates: CascadeDiscountUpdate[] = [];

  const s1Days = Math.max(1, options?.stage1Days ?? 3);
  const s1Discount = Math.max(0, Math.min(80, options?.stage1Discount ?? 10));
  const s2Days = Math.max(1, options?.stage2Days ?? 3);
  const s2Discount = Math.max(0, Math.min(80, options?.stage2Discount ?? 5));
  const s3Days = Math.max(1, options?.stage3Days ?? 3);
  const s3Discount = Math.max(0, Math.min(80, options?.stage3Discount ?? 2.5));

  const mode: DiscountExecutionMode = options?.executionMode || (options?.isTestEnvironment === false ? 'production' : 'test_bungalows');
  const totalDays = s1Days + s2Days + s3Days;

  const targetAccommodations = getTargetAccommodationsForMode(mode);

  const todayStr = toThailandDateStr(new Date());
  const todayParts = parseThailandDateParts(todayStr);
  if (!todayParts) return updates;

  const todayTime = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);

  targetAccommodations.forEach((room) => {
    for (let offset = 0; offset < totalDays; offset++) {
      const targetTime = todayTime + offset * 24 * 60 * 60 * 1000;
      const targetDate = new Date(targetTime);
      const dateStr = toThailandDateStr(targetDate);

      let stage: 1 | 2 | 3 = 1;
      let discountPct = s1Discount;

      if (offset < s1Days) {
        stage = 1;
        discountPct = s1Discount;
      } else if (offset < s1Days + s2Days) {
        stage = 2;
        discountPct = s2Discount;
      } else {
        stage = 3;
        discountPct = s3Discount;
      }

      // Il prezzo base di riferimento per il calcolo dello sconto a cascata DEVE SEMPRE essere
      // il 100% del prezzo base originale della Tariffa Madre (es. Jungle Villa 2290฿, Yellow 990฿),
      // MAI il prezzo temporaneo scontato presente sulla cella di Octorate per evitare sconti ricorsivi.
      const dynamicCellBasePrice = room.basePrice;

      const discountAmount = (dynamicCellBasePrice * discountPct) / 100;
      const rawDiscounted = Math.round(dynamicCellBasePrice - discountAmount);
      const finalPrice = rawDiscounted;

      updates.push({
        motherRateId: room.motherId, // DIRETTIVA OCTORATE: RIGOROSAMENTE LIVELLO 0
        accommodationName: room.name,
        dateStr,
        offsetDays: offset,
        stage,
        basePrice: dynamicCellBasePrice,
        discountPercentage: discountPct,
        discountedPrice: rawDiscounted,
        minimumSellingPrice: 0,
        finalPrice,
        reason: `Stadio ${stage} (-${discountPct}%): offset ${offset}d da oggi ${todayStr} (Prezzo Reale Cella: ${dynamicCellBasePrice}฿ ➔ Scontato: ${finalPrice}฿)`
      });
    }
  });

  return updates;
}

export interface PriceSnapshotItem {
  motherId: number;
  name: string;
  dateStr: string;
  price: number;
}

export const STORAGE_KEY_PRICE_SNAPSHOT = 'fpv_last_minute_price_snapshot';

/**
 * Salva una fotocopia istantanea (Snapshot) dei prezzi reali di ogni camera prima di applicare gli sconti.
 */
export function capturePriceSnapshot(
  targetAccommodations: Array<{ motherId: number; name: string; basePrice: number }>,
  totalDays: number,
  rawGridItems?: any[]
): PriceSnapshotItem[] {
  const snapshot: PriceSnapshotItem[] = [];
  const todayStr = toThailandDateStr(new Date());
  const todayParts = parseThailandDateParts(todayStr);
  if (!todayParts) return snapshot;

  const todayTime = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);

  targetAccommodations.forEach((room) => {
    const canonicalKey = room.name.toLowerCase();
    const canonical = ALL_ACCOMMODATIONS_MAP[canonicalKey];
    const canonicalIds = canonical?.ids || [];

    let gridMatch: any = null;
    if (rawGridItems && Array.isArray(rawGridItems)) {
      gridMatch = rawGridItems.find((g: any) => {
        const gId = String(g.id || g.motherRateId || g.ratePlanId || g.rate_id || '');
        const gName = String(g.accommodationName || g.name || '').toLowerCase();
        return (
          gId === String(room.motherId) ||
          canonicalIds.includes(gId) ||
          gName === canonicalKey ||
          gName.includes(canonicalKey) ||
          canonicalKey.includes(gName)
        );
      });
    }

    for (let offset = 0; offset < totalDays; offset++) {
      const targetTime = todayTime + offset * 24 * 60 * 60 * 1000;
      const targetDate = new Date(targetTime);
      const dateStr = toThailandDateStr(targetDate);

      let realPrice = room.basePrice;
      if (gridMatch) {
        let cellDayPrice = 0;
        if (Array.isArray(gridMatch.days)) {
          const dayObj = gridMatch.days.find((d: any) => (d.date || d.dateStr) === dateStr);
          if (dayObj) {
            cellDayPrice = Number(dayObj.price || dayObj.value || dayObj.amount || 0);
          }
        }
        if (cellDayPrice <= 0) {
          cellDayPrice = Number(gridMatch.price || gridMatch.value || gridMatch.amount || gridMatch.basePrice || 0);
        }
        if (cellDayPrice > 0) {
          realPrice = cellDayPrice;
        }
      }

      snapshot.push({
        motherId: room.motherId,
        name: room.name,
        dateStr,
        price: realPrice
      });
    }
  });

  if (typeof window !== 'undefined' && snapshot.length > 0) {
    try {
      localStorage.setItem(STORAGE_KEY_PRICE_SNAPSHOT, JSON.stringify(snapshot));
    } catch (e) {
      console.warn('[capturePriceSnapshot] Failed to save snapshot to localStorage:', e);
    }
  }

  return snapshot;
}

export function loadSavedPriceSnapshot(): PriceSnapshotItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRICE_SNAPSHOT);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('[loadSavedPriceSnapshot] Failed to load snapshot:', e);
  }
  return [];
}

/**
 * Calcola il Reset dei prezzi ripristinando la fotocopia originaria (Snapshot) o la tariffa base 100%.
 * - Direttiva Tassativa Octorate: Colpisce SEMPRE E SOLO l'ID della Tariffa Madre (Livello 0).
 */
export function calculateOriginalPriceResetUpdates(options?: CascadeDiscountOptions & { savedSnapshot?: PriceSnapshotItem[] }): CascadeDiscountUpdate[] {
  const updates: CascadeDiscountUpdate[] = [];

  const s1Days = Math.max(1, options?.stage1Days ?? 3);
  const s2Days = Math.max(1, options?.stage2Days ?? 3);
  const s3Days = Math.max(1, options?.stage3Days ?? 3);
  const totalDays = s1Days + s2Days + s3Days;

  const mode: DiscountExecutionMode = options?.executionMode || (options?.isTestEnvironment === false ? 'production' : 'test_bungalows');
  const targetAccommodations = getTargetAccommodationsForMode(mode);

  const todayStr = toThailandDateStr(new Date());
  const todayParts = parseThailandDateParts(todayStr);
  if (!todayParts) return updates;

  const todayTime = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
  const snapshot = options?.savedSnapshot && options.savedSnapshot.length > 0 ? options.savedSnapshot : loadSavedPriceSnapshot();

  targetAccommodations.forEach((room) => {
    for (let offset = 0; offset < totalDays; offset++) {
      const targetTime = todayTime + offset * 24 * 60 * 60 * 1000;
      const targetDate = new Date(targetTime);
      const dateStr = toThailandDateStr(targetDate);

      // Cerca se esiste un valore esatto catturato nello snapshot pre-sconto
      const snapItem = snapshot.find(s => s.motherId === room.motherId && s.dateStr === dateStr);
      const resetPrice = snapItem && snapItem.price > 0 ? snapItem.price : room.basePrice;

      updates.push({
        motherRateId: room.motherId, // DIRETTIVA OCTORATE: RIGOROSAMENTE LIVELLO 0
        accommodationName: room.name,
        dateStr,
        offsetDays: offset,
        stage: 1,
        basePrice: resetPrice,
        discountPercentage: 0, // RESET A ZERO SCONTO (100% PREZZO BASE)
        discountedPrice: resetPrice,
        minimumSellingPrice: 0,
        finalPrice: resetPrice,
        reason: snapItem
          ? `ROLLBACK SNAPSHOT: Ripristinato prezzo pre-sconto (${resetPrice}฿) per ${dateStr}`
          : `RESET RIPRISTINO: Prezzo base originale 100% (${resetPrice}฿) per offset ${offset}d`
      });
    }
  });

  return updates;
}

// =============================================================================
// 🔒 TARIFFE STANDARD OTA - HIGH SEASON (TARIFFA STANDARD 7D OTA)
// =============================================================================

export interface StandardProtectionConfig {
  seasonStartDate: string;   // e.g. '2026-12-15'
  seasonEndDate: string;     // e.g. '2027-03-31'
  daysTriggerLimit: number;  // default 15 (Trigger Apertura: quanti giorni prima aprire la tariffa)
  daysOpenDuration: number;  // default 10 (Durata Apertura: quanti giorni consecutivi aprire)
  executionMode: DiscountExecutionMode; // 'simulation' | 'test_bungalows' | 'production'
}

export interface StandardProtectionUpdate {
  rateId: string;
  motherId: number;
  accommodationName: string;
  dateStr: string;
  leadTimeDays: number;
  isInsideSeason: boolean;
  stopSell: boolean;
  closedToArrival: boolean;
  statusLabel: 'waiting' | 'open' | 'outside_season';
  reason: string;
}

// Mappatura 1:1 ID Tariffa Madre -> ID Tariffa Standard 7d OTA (Booking.com, Expedia, Agoda)
export const STANDARD_7D_RATE_IDS: Record<string, string> = {
  '529773': '916110', // Jungle Villa -> 7d
  '495795': '495976', // Jungle Villa Left -> 7d
  '495796': '872182', // Jungle Villa Right -> 7d
  '494840': '529778', // Peace & Love -> 7d
  '960389': '960404', // Jungle Villa (FPV 366879) -> JV 7d
  '960385': '960416', // Jungle Villa Left (FPV 366879) -> JVL 7d
  '960387': '960428', // Jungle Villa Right (FPV 366879) -> JVR 7d
  '960383': '960392', // Peace & Love Villa (FPV 366879) -> P&L 7d
  '421511': '422300', // Penthouse -> 7d
  '293957': '422296', // Yellow -> 7d
  '293954': '422293', // Red -> 7d
  '293962': '422422', // Green -> 7d
  '293965': '422445', // Camel Tent -> 7d
  '293955': '495803', // Lagoon Tent -> 7d
  '293942': '422325', // Internal Room -> 7d
  '293963': '495549', // Room 1 -> 7d
  '293959': '422213', // Room 2 -> 7d
  '293948': '422351', // Room 3 -> 7d
  '293945': '422131', // Room 4 -> 7d
  '293943': '422265', // Room 5 -> 7d
  '293951': '422402', // Lodge 1 -> 7d
  '883795': '422149', // Lodge 2 -> 7d
  // Test Fake Bungalows
  '649669': '932244', // Fake Bungalow 1 -> 7d
  '921799': '932257'  // Fake Bungalow 2 -> 7d
};

// Target Derived Rate Plan IDs for Fake Bungalows (Standard 7d/14d OTA plans)
export const FAKE_BUNGALOW_STANDARD_OTA_DERIVED_IDS: Record<string, string[]> = {
  '649669': ['932244', '932246', '932247', '932248', '932249', '932250', '932251', '932254', '932255'],
  '921799': ['932257', '932259', '932260', '932261', '932262', '932263', '932264', '932267', '932268']
};

/**
 * Calcola l'algoritmo di Apertura Tariffe Standard 7d OTA durante High Season:
 * - Fuori High Season: Stop-Sell = false (Aperto senza restrizioni)
 * - In High Season:
 *   - Se dateStr <= openWindowEndDate: Stop-Sell = false (Aperto per finestra Last-Minute)
 *   - Se dateStr > openWindowEndDate: Stop-Sell = true (Stadio d'Attesa, chiuso fino al raggiungimento del trigger)
 */
export function calculateStandardProtectionUpdates(config: StandardProtectionConfig): StandardProtectionUpdate[] {
  const updates: StandardProtectionUpdate[] = [];

  const triggerLimit = Math.max(1, config.daysTriggerLimit ?? 15);
  const openDuration = Math.max(1, config.daysOpenDuration ?? 10);

  const startDateStr = config.seasonStartDate || '2026-12-15';
  const endDateStr = config.seasonEndDate || '2027-03-31';
  const mode = config.executionMode || 'test_bungalows';

  const todayStr = toThailandDateStr(new Date());
  const todayParts = parseThailandDateParts(todayStr);
  if (!todayParts) return updates;

  const todayTime = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
  const totalHorizonDays = 365;

  // Calcolo finestra rolling di apertura: Trigger + Durata
  const openWindowStartTime = todayTime + triggerLimit * 24 * 60 * 60 * 1000;
  const openWindowEndTime = openWindowStartTime + (openDuration - 1) * 24 * 60 * 60 * 1000;
  const openWindowEndDateStr = toThailandDateStr(new Date(openWindowEndTime));

  const targetAccommodations = getTargetAccommodationsForMode(mode);

  targetAccommodations.forEach((room) => {
    let targetDerivedIds: string[] = [];

    if (mode === 'test_bungalows') {
      const test7d = STANDARD_7D_RATE_IDS[String(room.motherId)] || (room.motherId === 649669 ? '932244' : '932257');
      targetDerivedIds = [test7d];
    } else {
      const real7d = STANDARD_7D_RATE_IDS[String(room.motherId)];
      if (real7d) {
        targetDerivedIds = [real7d];
      } else {
        targetDerivedIds = FAKE_BUNGALOW_STANDARD_OTA_DERIVED_IDS[String(room.motherId)] || [];
      }
    }

    if (targetDerivedIds.length === 0) return;

    for (let offset = 0; offset < totalHorizonDays; offset++) {
      const targetTime = todayTime + offset * 24 * 60 * 60 * 1000;
      const targetDate = new Date(targetTime);
      const dateStr = toThailandDateStr(targetDate);

      const isInsideSeason = dateStr >= startDateStr && dateStr <= endDateStr;
      const leadTimeN = offset;

      let stopSell = false;
      const closedToArrival = false;
      let statusLabel: 'waiting' | 'open' | 'outside_season' = 'outside_season';
      let reason = '';

      if (!isInsideSeason) {
        stopSell = false;
        statusLabel = 'outside_season';
        reason = `Fuori High Season (${dateStr}): Tariffa standard 7d aperta.`;
      } else {
        if (dateStr <= openWindowEndDateStr) {
          stopSell = false;
          statusLabel = 'open';
          reason = `Finestra Last-Minute 7d OTA aperta (${dateStr}): Sbloccata da Trigger ${triggerLimit}gg con durata ${openDuration}gg.`;
        } else {
          stopSell = true;
          statusLabel = 'waiting';
          reason = `Stadio d'Attesa High Season (${dateStr}): In Stop-Sell fino a ${triggerLimit}gg prima del check-in.`;
        }
      }

      targetDerivedIds.forEach(derivedId => {
        updates.push({
          rateId: derivedId,
          motherId: room.motherId,
          accommodationName: room.name,
          dateStr,
          leadTimeDays: leadTimeN,
          isInsideSeason,
          stopSell,
          closedToArrival,
          statusLabel,
          reason
        });
      });
    }
  });

  return updates;
}


