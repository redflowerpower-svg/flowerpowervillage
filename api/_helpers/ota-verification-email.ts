import nodemailer from 'nodemailer';
import { isDirectReservation } from './cancellation-email.js';
import {
  isMirrorReservation,
  JUNGLE_RATE_PAIRS,
  REAL_PRODUCTS_BY_PLAN,
  resolveAccommodationName,
  resolveGuestName
} from './octorate-catalog.js';
import { formatDateDMY, toThailandDateStr } from './date-formatter.js';
import { sendDepartmentTelegramMessage } from './telegram.js';
import { parseOctorateTimestampMs } from './octorate-client.js';
import {
  isEligibleForRoom4AcExperiment,
  loadRoom4ExperimentConfig,
  prependAcIncludedHeader
} from './room4-ac-experiment.js';

export type OtaGuestLang = 'EN' | 'IT' | 'DE' | 'FR' | 'TH';
export type AcMode = 'included' | 'pay_per_use' | 'not_available';

export interface OtaVerificationDetails {
  reservationId: string;
  guestName: string;
  guestEmail: string;
  channelName: string;
  roomName: string;
  roomDescription: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  infants: number;
  totalPeople: number;
  breakfastIncluded: boolean;
  acMode: AcMode;
  lang: OtaGuestLang;
}

const FAN_ONLY_ROOMS = new Set([
  'lagoon tent',
  'lagoon tent bungalow',
  'lagoon glamping tent',
  'camel tent',
  'camel tent bungalow',
  'camel glamping tent',
  'internal room',
  'camera interna'
]);

const ROOM_SHORT_DESCRIPTIONS: Record<string, string> = {
  'jungle villa': 'Entire 2-wing pool-view villa (2 King beds + 2 Queen sofa beds, 2 kitchens, 2 bathrooms)',
  'jungle villa left': '2-story pool-view villa wing (1 King bed + 1 Queen sofa bed, private kitchen & bathroom)',
  'jungle villa right': '2-story pool-view villa wing (1 King bed + 1 Queen sofa bed, private kitchen & bathroom)',
  'peace & love villa': 'Private pool-view villa (1 King bed + 1 Queen sofa bed, equipped kitchen & private bathroom)',
  'villa penthouse': 'Private 2-room villa with breezy deck & private garden (1 King bed + 1 King sofa bed, 2 bathrooms)',
  'yellow bungalow': 'Spacious wooden dome bungalow in tropical garden (1 King bed, private kitchen & bathroom)',
  'red bungalow': 'Wooden dome bungalow in tropical garden (1 King bed, open-air tropical bathroom)',
  'green bungalow': 'Wooden dome bungalow in tropical garden (1 King bed, open-air tropical bathroom)',
  'lagoon tent': 'Safari glamping tent on raised wooden platform (1 King bed, private bathroom, thatch roof)',
  'camel tent': 'Safari glamping tent on raised wooden platform (1 King bed, private bathroom, hammock patio)',
  'internal room': 'Budget masonry room (1 King bed, private bathroom, no hot water)',
  'room 1': 'Guesthouse room with spacious private terrace (1 King bed, private bathroom)',
  'room 2': 'Guesthouse room with small private terrace (1 King bed, private bathroom)',
  'room 3': 'Guesthouse room with spacious private terrace (1 King bed, private bathroom)',
  'room 4': 'Guesthouse room with spacious private terrace (1 King bed, private bathroom)',
  'room 5': 'Budget guesthouse room without balcony/terrace (1 King bed, private bathroom)',
  'room 6': 'Guesthouse room in tropical garden (1 King bed, private bathroom)'
};

const BREAKFAST_PLAN_IDS = new Set<number>([
  ...(REAL_PRODUCTS_BY_PLAN.main_bnb_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.main_bnb_14d || []),
  ...(REAL_PRODUCTS_BY_PLAN.ac_bnb_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.ac_bnb_14d || [])
]);

const AC_INCLUDED_PLAN_IDS = new Set<number>([
  ...(REAL_PRODUCTS_BY_PLAN.ac_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.ac_14d || []),
  ...(REAL_PRODUCTS_BY_PLAN.ac_bnb_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.ac_bnb_14d || []),
  ...(REAL_PRODUCTS_BY_PLAN.agd_ac_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.agd_ac_14d || []),
  ...(REAL_PRODUCTS_BY_PLAN.agoda_ac_7d || []),
  ...(REAL_PRODUCTS_BY_PLAN.agoda_ac_14d || []),
  ...(REAL_PRODUCTS_BY_PLAN.airbnb_ac || [])
]);

for (const pair of JUNGLE_RATE_PAIRS) {
  if (/\bbnb\b/i.test(pair.label)) {
    BREAKFAST_PLAN_IDS.add(pair.jungleId);
    BREAKFAST_PLAN_IDS.add(pair.fpvId);
  }
  if (pair.isClosedAc || /\bac\b/i.test(pair.label)) {
    AC_INCLUDED_PLAN_IDS.add(pair.jungleId);
    AC_INCLUDED_PLAN_IDS.add(pair.fpvId);
  }
}

/**
 * Determina se una prenotazione deve attivare lo Scudo di Verifica OTA:
 * - Esclude prenotazioni dirette (Sito Web, Reception, Octoevo)
 * - Esclude prenotazioni Mirror [MIRROR_SYNC]
 * - Esclude Airbnb (non effettua rivendite tramite Agoda)
 * - Include Booking.com, Expedia, Agoda, Trip.com e tutti gli altri OTA
 */
export function shouldTriggerOtaVerification(booking: any): { eligible: boolean; reason: string } {
  if (!booking) return { eligible: false, reason: 'missing_booking' };
  if (isMirrorReservation(booking)) return { eligible: false, reason: 'mirror' };
  if (isDirectReservation(booking)) return { eligible: false, reason: 'direct' };

  const channelRaw = String(booking.channelName || booking.channel || booking.ota || '').toLowerCase().trim();
  if (channelRaw.includes('airbnb')) {
    return { eligible: false, reason: 'airbnb_excluded' };
  }

  return { eligible: true, reason: 'ota_eligible' };
}

/**
 * Rileva la lingua del cliente dai campi Octorate (IT, DE, FR, TH, fallback EN).
 */
export function detectOtaGuestLang(booking: any): OtaGuestLang {
  const candidates = [
    booking?.language,
    booking?.lang,
    booking?.customerLanguage,
    booking?.guestLanguage,
    booking?.country,
    booking?.guestCountry,
    booking?.booker?.country,
    Array.isArray(booking?.guests) ? booking.guests[0]?.country : ''
  ]
    .filter(Boolean)
    .map((v: any) => String(v).toUpperCase().trim());

  for (const val of candidates) {
    if (val === 'IT' || val === 'ITA' || val.includes('ITAL')) return 'IT';
    if (val === 'DE' || val === 'DEU' || val === 'AT' || val === 'AUT' || val.includes('GERM')) return 'DE';
    if (val === 'FR' || val === 'FRA' || val.includes('FRAN')) return 'FR';
    if (val === 'TH' || val === 'THA' || val.includes('THAI')) return 'TH';
  }
  return 'EN';
}

/**
 * Estrae i dettagli reali (Camera, Descrizione, Ospiti, Colazione, Stato A/C)
 * direttamente dalla prenotazione e dal catalogo tariffe Octorate.
 */
export function resolveOtaRoomAndPlanDetails(booking: any): OtaVerificationDetails {
  const reservationId = String(booking.id || booking.reservationId || booking.refer || 'N/A').trim();
  const guestName = resolveGuestName(booking);
  const guestEmail = String(
    booking.guestMailAddress ||
    booking.email ||
    booking.guestEmail ||
    booking.customerEmail ||
    (Array.isArray(booking.guests) ? (booking.guests[0]?.email || booking.guests[0]?.mailAddress) : '') ||
    ''
  ).trim();

  const rawChannel = String(booking.channelName || booking.channel || booking.ota || 'Online Travel Agency').trim();
  const channelName = rawChannel || 'Online Travel Agency';
  const roomName = resolveAccommodationName(booking);
  const roomKey = roomName.toLowerCase().trim();
  const roomDescription = ROOM_SHORT_DESCRIPTIONS[roomKey] || 'Accommodation at Flower Power Village';

  const checkIn = toThailandDateStr(booking.checkin || booking.checkIn || booking.check_in || booking.startDate || booking.rooms?.[0]?.checkin || '');
  const checkOut = toThailandDateStr(booking.checkout || booking.checkOut || booking.check_out || booking.endDate || booking.rooms?.[0]?.checkout || '');

  let nights = 1;
  try {
    const dIn = new Date(`${checkIn}T00:00:00Z`);
    const dOut = new Date(`${checkOut}T00:00:00Z`);
    if (!isNaN(dIn.getTime()) && !isNaN(dOut.getTime())) {
      nights = Math.max(1, Math.round((dOut.getTime() - dIn.getTime()) / (1000 * 60 * 60 * 24)));
    }
  } catch { }

  const adults = Number(booking.adults || booking.rooms?.[0]?.adults || 0);
  const children = Number(booking.children || booking.rooms?.[0]?.children || 0);
  const infants = Math.max(0, Number(booking.totalInfants || booking.infants || booking.rooms?.[0]?.infants || 0));
  const totalGuest = Number(booking.totalGuest || booking.pax || booking.guestsCount || 0);
  const guests = totalGuest > 0 ? totalGuest : (adults + children > 0 ? adults + children : 2);
  const totalPeople = guests + infants;

  const productId = Number(
    booking.product ||
    booking.pmsProduct ||
    booking.accommodation_id ||
    booking.roomId ||
    booking.roomTypeId ||
    booking.rooms?.[0]?.product ||
    0
  );

  const planHintText = [
    booking.rateName,
    booking.ratePlanName,
    booking.board,
    booking.meal,
    booking.mealPlan,
    booking.roomName,
    booking.rooms?.[0]?.rateName,
    booking.rooms?.[0]?.board
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // 1. Colazione: priorità deterministica al catalogo ID Octorate, poi fallback testuale
  let breakfastIncluded = false;
  if (productId && BREAKFAST_PLAN_IDS.has(productId)) {
    breakfastIncluded = true;
  } else if (/\b(bnb|b&b|bb|breakfast|colazione|bed and breakfast)\b/i.test(planHintText) && !/\b(no breakfast|without breakfast|room only)\b/i.test(planHintText)) {
    breakfastIncluded = true;
  }

  // 2. Aria Condizionata: 3 casi esatti (not_available | included | pay_per_use)
  let acMode: AcMode = 'pay_per_use';
  if (FAN_ONLY_ROOMS.has(roomKey) || roomKey.includes('tent') || roomKey.includes('internal')) {
    acMode = 'not_available';
  } else if (productId && AC_INCLUDED_PLAN_IDS.has(productId)) {
    acMode = 'included';
  } else if (/\b(ac|a\/c|air con|air conditioning)\b/i.test(planHintText) && !/\b(no ac|without ac|no a\/c|fan only)\b/i.test(planHintText)) {
    acMode = 'included';
  } else {
    acMode = 'pay_per_use';
  }

  return {
    reservationId,
    guestName,
    guestEmail,
    channelName,
    roomName,
    roomDescription,
    checkIn,
    checkOut,
    nights,
    guests,
    infants,
    totalPeople,
    breakfastIncluded,
    acMode,
    lang: detectOtaGuestLang(booking)
  };
}

interface LangCopy {
  langLabel: string;
  greeting: (name: string) => string;
  intro: (channel: string) => string;
  includedHeader: string;
  notIncludedHeader: string;
  agencyLabel: string;
  roomLabel: string;
  datesLabel: string;
  nightsWord: string;
  guestsLabel: string;
  guestsValue: (guests: number, infants: number, totalPeople: number) => string;
  breakfastLabel: string;
  breakfastIncludedVal: (guests: number, infants?: number) => string;
  breakfastNotIncludedVal: string;
  acLabel: string;
  acIncludedVal: string;
  acPayPerUseVal: string;
  acNotAvailableVal: string;
  extraGuestsLabel: string;
  extraGuestsVal: (guests: number, infants?: number) => string;
  warningTitle: string;
  warningLead: string;
  bullet1: (channel: string, room: string) => string;
  bullet2: string;
  bullet3: string;
  closingOk: string;
  regards: string;
}

const LANG_COPIES: Record<OtaGuestLang, LangCopy> = {
  EN: {
    langLabel: 'ENGLISH',
    greeting: (name) => `Dear ${name},`,
    intro: (channel) =>
      `Thank you for choosing Flower Power Village on Koh Phayam! To avoid any misunderstanding upon arrival, please carefully verify the exact reservation details our resort received from ${channel}:`,
    includedHeader: 'WHAT WE RECEIVED & WHAT IS INCLUDED',
    notIncludedHeader: 'WHAT IS NOT INCLUDED IN YOUR BOOKING',
    agencyLabel: 'Booking Agency received by resort',
    roomLabel: 'Room / Accommodation',
    datesLabel: 'Check-in / Check-out',
    nightsWord: 'nights',
    guestsLabel: 'Confirmed Number of Guests',
    guestsValue: (g, inf, total) =>
      inf > 0
        ? `${total} (${g} paying guest${g === 1 ? '' : 's'} + ${inf} infant${inf === 1 ? '' : 's'} - infant${inf === 1 ? ' stays' : 's stay'} free)`
        : String(g),
    breakfastLabel: 'Breakfast',
    breakfastIncludedVal: (g, inf = 0) =>
      inf > 0
        ? `INCLUDED for ${g} paying guest${g === 1 ? '' : 's'} (free infant${inf === 1 ? '' : 's'} not included)`
        : `INCLUDED for ${g} guest${g === 1 ? '' : 's'}`,
    breakfastNotIncludedVal: 'NOT INCLUDED',
    acLabel: 'Air Conditioning',
    acIncludedVal: 'INCLUDED',
    acPayPerUseVal: 'NOT INCLUDED (available on-site on a pay-per-use basis)',
    acNotAvailableVal: 'NOT AVAILABLE (Fan ONLY)',
    extraGuestsLabel: 'Extra Guests',
    extraGuestsVal: (g, inf = 0) =>
      inf > 0
        ? `Any guest beyond ${g} paying guest${g === 1 ? '' : 's'} + ${inf} infant${inf === 1 ? '' : 's'} is NOT included`
        : `Any guest beyond ${g} is NOT included`,
    warningTitle: 'IMPORTANT NOTICE - PLEASE READ CAREFULLY (ESPECIALLY IF YOU BOOKED ON AGODA)',
    warningLead:
      'We do NOT work directly with Agoda. Unfortunately, third-party websites - especially Agoda - frequently resell rooms through Booking.com or Expedia and often transmit wrong room types, outdated photos of rooms that no longer exist, wrong guest counts, missing breakfast, or incorrect air conditioning details.',
    bullet1: (channel, room) =>
      `If you booked through Agoda (or any website other than ${channel}), please check every single detail above against your voucher right now. To view real, up-to-date photos of ${room}, simply search "Flower Power Village Koh Phayam" on Google and check our official website.`,
    bullet2:
      'Upon arrival at our resort, we can ONLY provide the exact room, number of guests, breakfast, and air conditioning listed above. We have no control over third-party agency mistakes and cannot offer different rooms, extra guests, or extra services unless paid separately at check-in.',
    bullet3:
      'If the details above do NOT match what you booked or are not acceptable to you, please contact your booking agency immediately or cancel your reservation before arrival, as there is nothing we can do to fix agency errors once you arrive.',
    closingOk: 'If everything above matches your reservation, no action is needed - we look forward to welcoming you to our tropical garden on Koh Phayam!',
    regards: 'Warm regards, Flower Power Village Team - Koh Phayam'
  },
  IT: {
    langLabel: 'ITALIANO',
    greeting: (name) => `Gentile ${name},`,
    intro: (channel) =>
      `Grazie per aver scelto Flower Power Village a Koh Phayam! Per evitare qualsiasi malinteso all'arrivo, verifica attentamente i dettagli esatti della prenotazione che il nostro resort ha ricevuto da ${channel}:`,
    includedHeader: 'COSA ABBIAMO RICEVUTO E COSA E INCLUSO',
    notIncludedHeader: 'COSA NON E INCLUSO NELLA TUA PRENOTAZIONE',
    agencyLabel: 'Agenzia ricevuta dal resort',
    roomLabel: 'Alloggio',
    datesLabel: 'Check-in / Check-out',
    nightsWord: 'notti',
    guestsLabel: 'Numero di ospiti confermati',
    guestsValue: (g, inf, total) =>
      inf > 0
        ? `${total} (${g} ospit${g === 1 ? 'e pagante' : 'i paganti'} + ${inf} neonat${inf === 1 ? 'o - neonato gratuito' : 'i - neonati gratuiti'})`
        : String(g),
    breakfastLabel: 'Colazione',
    breakfastIncludedVal: (g, inf = 0) =>
      inf > 0
        ? `INCLUSA per ${g} ospit${g === 1 ? 'e pagante' : 'i paganti'} (${inf === 1 ? 'neonato gratuito non incluso' : 'neonati gratuiti non inclusi'})`
        : `INCLUSA per ${g} ospit${g === 1 ? 'e' : 'i'}`,
    breakfastNotIncludedVal: 'NON INCLUSA',
    acLabel: 'Aria Condizionata',
    acIncludedVal: 'INCLUSA',
    acPayPerUseVal: 'NON INCLUSA (disponibile in loco a consumo)',
    acNotAvailableVal: 'NON PRESENTE (solo ventilatore)',
    extraGuestsLabel: 'Ospiti extra',
    extraGuestsVal: (g, inf = 0) =>
      inf > 0
        ? `Eventuali ospiti oltre a ${g} ospit${g === 1 ? 'e pagante' : 'i paganti'} + ${inf} neonat${inf === 1 ? 'o' : 'i'} NON sono inclusi`
        : `Eventuali ospiti oltre a ${g} NON sono inclusi`,
    warningTitle: 'AVVISO IMPORTANTE - LEGGI CON ATTENZIONE (SOPRATTUTTO SE HAI PRENOTATO SU AGODA)',
    warningLead:
      'Noi NON lavoriamo direttamente con Agoda. Purtroppo alcuni siti terzi - in particolare Agoda - rivendono spesso le camere tramite Booking.com o Expedia trasmettendo frequentemente tipologie di camera sbagliate, foto vecchie di camere che non esistono piu, numero di ospiti errato, colazioni mancanti o informazioni errate sull aria condizionata.',
    bullet1: (channel, room) =>
      `Se hai prenotato tramite Agoda (o qualsiasi sito diverso da ${channel}), controlla subito ogni singolo dettaglio qui sopra confrontandolo con il tuo voucher. Per vedere le foto reali e aggiornate di ${room}, cerca semplicemente "Flower Power Village Koh Phayam" su Google e controlla il nostro sito ufficiale.`,
    bullet2:
      'Al tuo arrivo al resort potremo fornire ESCLUSIVAMENTE la camera, il numero di ospiti, la colazione e l aria condizionata indicati qui sopra. Non abbiamo alcun controllo sugli errori delle agenzie terze e non possiamo offrire camere diverse, ospiti extra o servizi non inclusi se non pagando la differenza al check-in.',
    bullet3:
      'Se i dettagli qui sopra NON corrispondono a cio che hai prenotato o non ti vanno bene, ti preghiamo di contattare subito la tua agenzia o di cancellare la prenotazione prima dell arrivo, perche una volta arrivato non potremo fare nulla per rimediare agli errori dell agenzia.',
    closingOk: 'Se tutto cio che e indicato sopra corrisponde alla tua prenotazione, non devi fare nulla - non vediamo l ora di darti il benvenuto nel nostro giardino tropicale a Koh Phayam!',
    regards: 'Un caro saluto, Il Team di Flower Power Village - Koh Phayam'
  },
  DE: {
    langLabel: 'DEUTSCH',
    greeting: (name) => `Liebe(r) ${name},`,
    intro: (channel) =>
      `Vielen Dank fuer Ihre Buchung im Flower Power Village auf Koh Phayam! Um Missverstaendnisse bei der Ankunft zu vermeiden, ueberpruefen Sie bitte sorgfaeltig die genauen Buchungsdetails, die unser Resort von ${channel} erhalten hat:`,
    includedHeader: 'WAS WIR ERHALTEN HABEN & WAS INBEGRIFFEN IST',
    notIncludedHeader: 'WAS IN IHRER BUCHUNG NICHT INBEGRIFFEN IST',
    agencyLabel: 'Empfangene Buchungsagentur',
    roomLabel: 'Unterkunft',
    datesLabel: 'Check-in / Check-out',
    nightsWord: 'Naechte',
    guestsLabel: 'Bestaetigte Personenanzahl',
    guestsValue: (g, inf, total) =>
      inf > 0
        ? `${total} (${g} zahlende ${g === 1 ? 'Gast' : 'Gäste'} + ${inf} ${inf === 1 ? 'Kleinkind – Kleinkind übernachtet kostenfrei' : 'Kleinkinder – Kleinkinder übernachten kostenfrei'})`
        : String(g),
    breakfastLabel: 'Fruehstueck',
    breakfastIncludedVal: (g, inf = 0) =>
      inf > 0
        ? `INKLUSIVE für ${g} zahlende ${g === 1 ? 'Gast' : 'Gäste'} (kostenfreie Kleinkinder nicht inbegriffen)`
        : `INBEGRIFFEN fuer ${g} Personen`,
    breakfastNotIncludedVal: 'NICHT INBEGRIFFEN',
    acLabel: 'Klimaanlage',
    acIncludedVal: 'INBEGRIFFEN',
    acPayPerUseVal: 'NICHT INBEGRIFFEN (vor Ort nach Verbrauch verfuegbar)',
    acNotAvailableVal: 'NICHT VORHANDEN (nur Ventilator)',
    extraGuestsLabel: 'Zusaetzliche Gaeste',
    extraGuestsVal: (g, inf = 0) =>
      inf > 0
        ? `Jeder Gast über ${g} zahlende ${g === 1 ? 'Gast' : 'Gäste'} + ${inf} ${inf === 1 ? 'Kleinkind' : 'Kleinkinder'} hinaus ist NICHT inbegriffen`
        : `Personen ueber ${g} hinaus sind NICHT inbegriffen`,
    warningTitle: 'WICHTIGER HINWEIS - BITTE SORGFALTIG LESEN (BESONDERS BEI BUCHUNG UEBER AGODA)',
    warningLead:
      'Wir arbeiten NICHT direkt mit Agoda zusammen. Leider verkaufen Drittanbieter - insbesondere Agoda - Zimmer ueber Booking.com oder Expedia weiter und uebermitteln haeufig falsche Zimmertypen, veraltete Fotos nicht mehr existierender Zimmer, falsche Personenzahlen, fehlendes Fruehstueck oder falsche Angaben zur Klimaanlage.',
    bullet1: (channel, room) =>
      `Wenn Sie ueber Agoda (oder eine andere Website als ${channel}) gebucht haben, vergleichen Sie bitte sofort jedes Detail oben mit Ihrem Voucher. Um echte Fotos von ${room} zu sehen, suchen Sie einfach auf Google nach "Flower Power Village Koh Phayam" und besuchen Sie unsere offizielle Website.`,
    bullet2:
      'Bei Ihrer Ankunft koennen wir AUSSCHLIESSLICH das oben genannte Zimmer, die genannte Personenzahl, das Fruehstueck und die Klimaanlage bereitstellen. Wir haben keinen Einfluss auf Fehler von Drittanbietern und koennen keine abweichenden Leistungen ohne Aufpreis beim Check-in anbieten.',
    bullet3:
      'Falls die obigen Angaben NICHT mit Ihrer Buchung uebereinstimmen oder fuer Sie nicht akzeptabel sind, kontaktieren Sie bitte sofort Ihre Buchungsagentur oder stornieren Sie vor der Anreise, da wir vor Ort keine Agenturfehler korrigieren koennen.',
    closingOk: 'Wenn alle Angaben oben korrekt sind, muessen Sie nichts weiter tun - wir freuen uns darauf, Sie auf Koh Phayam begruessen zu duerfen!',
    regards: 'Herzliche Gruesse, Flower Power Village Team - Koh Phayam'
  },
  FR: {
    langLabel: 'FRANCAIS',
    greeting: (name) => `Bonjour ${name},`,
    intro: (channel) =>
      `Merci d avoir choisi Flower Power Village a Koh Phayam ! Afin d eviter tout malentendu a votre arrivee, veuillez verifier attentivement les details exacts de la reservation recus par notre resort de la part de ${channel} :`,
    includedHeader: 'CE QUE NOUS AVONS RECU ET CE QUI EST INCLUS',
    notIncludedHeader: 'CE QUI N EST PAS INCLUS DANS VOTRE RESERVATION',
    agencyLabel: 'Agence recue par le resort',
    roomLabel: 'Hebergement',
    datesLabel: 'Arrivee / Depart',
    nightsWord: 'nuits',
    guestsLabel: 'Nombre de personnes confirmees',
    guestsValue: (g, inf, total) =>
      inf > 0
        ? `${total} (${g} client${g === 1 ? '' : 's'} payant${g === 1 ? '' : 's'} + ${inf} bébé${inf === 1 ? ' - le bébé séjourne gratuitement' : 's - les bébés séjournent gratuitement'})`
        : String(g),
    breakfastLabel: 'Petit-dejeuner',
    breakfastIncludedVal: (g, inf = 0) =>
      inf > 0
        ? `INCLUS pour ${g} client${g === 1 ? '' : 's'} payant${g === 1 ? '' : 's'} (les bébés gratuits ne sont pas inclus)`
        : `INCLUS pour ${g} personne${g === 1 ? '' : 's'}`,
    breakfastNotIncludedVal: 'NON INCLUS',
    acLabel: 'Climatisation',
    acIncludedVal: 'INCLUSE',
    acPayPerUseVal: 'NON INCLUSE (disponible sur place selon consommation)',
    acNotAvailableVal: 'NON DISPONIBLE (Ventilateur uniquement)',
    extraGuestsLabel: 'Personnes supplementaires',
    extraGuestsVal: (g, inf = 0) =>
      inf > 0
        ? `Tout client au-delà de ${g} client${g === 1 ? '' : 's'} payant${g === 1 ? '' : 's'} + ${inf} bébé${inf === 1 ? '' : 's'} n'est PAS inclus`
        : `Toute personne au-dela de ${g} n est PAS incluse`,
    warningTitle: 'AVIS IMPORTANT - A LIRE ATTENTIVEMENT (SURTOUT SI VOUS AVEZ RESERVE SUR AGODA)',
    warningLead:
      'Nous ne travaillons PAS directement avec Agoda. Malheureusement, certains sites tiers - en particulier Agoda - revendent souvent des chambres via Booking.com ou Expedia en transmettant des types de chambres errones, des photos obsoletes de chambres inexistantes, un nombre d invites incorrect, un petit-dejeuner manquant ou des informations erronees sur la climatisation.',
    bullet1: (channel, room) =>
      `Si vous avez reserve via Agoda (ou tout autre site que ${channel}), verifiez immediatement chaque detail ci-dessus par rapport a votre bon de reservation. Pour voir les vraies photos a jour de ${room}, recherchez simplement "Flower Power Village Koh Phayam" sur Google et consultez notre site officiel.`,
    bullet2:
      'A votre arrivee au resort, nous pourrons fournir UNIQUEMENT la chambre, le nombre de personnes, le petit-dejeuner et la climatisation indiques ci-dessus. Nous n avons aucun controle sur les erreurs des agences tierces et ne pouvons offrir de prestations supplementaires sans paiement de la difference au check-in.',
    bullet3:
      'Si les details ci-dessus ne correspondent PAS a ce que vous avez reserve ou ne vous conviennent pas, veuillez contacter immediatement votre agence ou annuler votre reservation avant votre arrivee, car nous ne pourrons rien faire sur place.',
    closingOk: 'Si tous les details ci-dessus correspondent a votre reservation, aucune action n est necessaire - nous avons hate de vous accueillir a Koh Phayam !',
    regards: 'Cordialement, L equipe Flower Power Village - Koh Phayam'
  },
  TH: {
    langLabel: 'ภาษาไทย',
    greeting: (name) => `เรียนคุณ ${name},`,
    intro: (channel) =>
      `ขอบคุณที่เลือกเข้าพักกับ Flower Power Village เกาะพยาม เพื่อป้องกันความเข้าใจผิดเมื่อเดินทางมาถึง กรุณาตรวจสอบรายละเอียดการจองที่รีสอร์ทได้รับจาก ${channel} ดังต่อไปนี้:`,
    includedHeader: 'รายละเอียดที่รีสอร์ทได้รับและรวมอยู่ในราคาห้องพัก',
    notIncludedHeader: 'รายการที่ไม่รวมอยู่ในราคาห้องพัก',
    agencyLabel: 'เอเจนซี่ที่ส่งการจองมาที่รีสอร์ท',
    roomLabel: 'ประเภทห้องพัก',
    datesLabel: 'วันเช็คอิน / เช็คเอาท์',
    nightsWord: 'คืน',
    guestsLabel: 'จำนวนผู้เข้าพักที่ยืนยัน',
    guestsValue: (g, inf, total) =>
      inf > 0
        ? `${total} ท่าน (ผู้เข้าพักที่ชำระเงิน ${g} ท่าน + ทารก ${inf} ท่าน - ทารกเข้าพักฟรี)`
        : String(g),
    breakfastLabel: 'อาหารเช้า',
    breakfastIncludedVal: (g, inf = 0) =>
      inf > 0
        ? `รวมอาหารเช้าสำหรับผู้เข้าพักที่ชำระเงิน ${g} ท่าน (ไม่รวมทารกที่เข้าพักฟรี)`
        : `รวมอาหารเช้าสำหรับ ${g} ท่าน`,
    breakfastNotIncludedVal: 'ไม่รวมอาหารเช้า',
    acLabel: 'เครื่องปรับอากาศ (แอร์)',
    acIncludedVal: 'รวมอยู่ในราคาห้องพัก',
    acPayPerUseVal: 'ไม่รวมอยู่ในราคาห้องพัก (สามารถใช้งานได้โดยคิดค่าไฟตามการใช้งานจริง)',
    acNotAvailableVal: 'ไม่มีเครื่องปรับอากาศ (ห้องพัดลมเท่านั้น)',
    extraGuestsLabel: 'ผู้เข้าพักเพิ่มเติม',
    extraGuestsVal: (g, inf = 0) =>
      inf > 0
        ? `ผู้เข้าพักเกินกว่า ${g} ท่านที่ชำระเงิน + ทารก ${inf} ท่าน ไม่รวมอยู่ในแพ็กเกจ`
        : `ผู้เข้าพักเกินจาก ${g} ท่าน ไม่รวมอยู่ในราคา`,
    warningTitle: 'ประกาศสำคัญ - กรุณาอ่านอย่างละเอียด (โดยเฉพาะหากจองผ่าน AGODA)',
    warningLead:
      'ทางรีสอร์ทไม่ได้ร่วมงานโดยตรงกับ Agoda แต่บ่อยครั้งที่เว็บไซต์บุคคลที่สาม โดยเฉพาะ Agoda นำห้องพักจาก Booking.com หรือ Expedia ไปขายต่อพร้อมข้อมูลที่ผิดพลาด เช่น ประเภทห้องพักไม่ตรง รูปภาพเก่าของห้องที่ไม่มีอยู่จริง จำนวนผู้เข้าพักผิด ไม่มีอาหารเช้า หรือข้อมูลแอร์ไม่ถูกต้อง',
    bullet1: (channel, room) =>
      `หากคุณจองผ่าน Agoda (หรือเว็บไซต์อื่นที่ไม่ใช่ ${channel}) กรุณาตรวจสอบทุกรายละเอียดด้านบนเทียบกับใบจองทันที หากต้องการดูรูปภาพจริงของห้อง ${room} กรุณาค้นหาคำว่า "Flower Power Village Koh Phayam" บน Google เพื่อดูที่เว็บไซต์ทางการของเรา`,
    bullet2:
      'เมื่อเดินทางมาถึงรีสอร์ท เราสามารถให้บริการได้เฉพาะประเภทห้องพัก จำนวนผู้เข้าพัก อาหารเช้า และเครื่องปรับอากาศตามรายละเอียดด้านบนเท่านั้น หากต้องการเพิ่มเติมจะมีค่าใช้จ่ายแยกต่างหากเมื่อเช็คอิน',
    bullet3:
      'หากรายละเอียดด้านบนไม่ตรงกับสิ่งที่คุณต้องการจอง กรุณาติดต่อเอเจนซี่ของคุณทันทีหรือยกเลิกการจองก่อนเดินทางมาถึง เนื่องจากทางรีสอร์ทไม่สามารถแก้ไขความผิดพลาดของเอเจนซี่หน้างานได้',
    closingOk: 'หากข้อมูลด้านบนถูกต้องตรงตามการจองของคุณแล้ว ไม่จำเป็นต้องดำเนินการใดๆ แล้วพบกันที่เกาะพยามครับ!',
    regards: 'ด้วยความเคารพ, ทีมงาน Flower Power Village เกาะพยาม'
  }
};

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveWarningTexts(details: OtaVerificationDetails, copy: LangCopy): {
  title: string;
  lead: string;
  bullet1: string;
} {
  const isDirectAgoda = details.channelName.toLowerCase().includes('agoda');
  if (!isDirectAgoda) {
    return {
      title: copy.warningTitle,
      lead: copy.warningLead,
      bullet1: copy.bullet1(details.channelName, details.roomName)
    };
  }
  return {
    title: 'IMPORTANT NOTICE - PLEASE VERIFY YOUR AGODA VOUCHER CAREFULLY',
    lead:
      'Booking platforms frequently transmit wrong room types, outdated photos of rooms that no longer exist, wrong guest counts, missing breakfast, or incorrect air conditioning details.',
    bullet1:
      `Please check every single detail above against your Agoda voucher right now. To view real, up-to-date photos of ${details.roomName}, simply search "Flower Power Village Koh Phayam" on Google and check our official website.`
  };
}

function buildSectionPlainText(details: OtaVerificationDetails, copy: LangCopy): string {
  const warning = resolveWarningTexts(details, copy);
  const guestsDisplay = copy.guestsValue(details.guests, details.infants, details.totalPeople);
  const includedLines: string[] = [
    `- ${copy.agencyLabel}: ${details.channelName}`,
    `- ${copy.roomLabel}: ${details.roomName} (${details.roomDescription})`,
    `- ${copy.datesLabel}: ${formatDateDMY(details.checkIn)} -> ${formatDateDMY(details.checkOut)} (${details.nights} ${copy.nightsWord})`,
    `- ${copy.guestsLabel}: ${guestsDisplay}`
  ];
  if (details.breakfastIncluded) {
    includedLines.push(`- ${copy.breakfastLabel}: ${copy.breakfastIncludedVal(details.guests, details.infants)}`);
  }
  if (details.acMode === 'included') {
    includedLines.push(`- ${copy.acLabel}: ${copy.acIncludedVal}`);
  }

  const notIncludedLines: string[] = [];
  if (details.acMode === 'pay_per_use') {
    notIncludedLines.push(`- ${copy.acLabel}: ${copy.acPayPerUseVal}`);
  } else if (details.acMode === 'not_available') {
    notIncludedLines.push(`- ${copy.acLabel}: ${copy.acNotAvailableVal}`);
  }
  if (!details.breakfastIncluded) {
    notIncludedLines.push(`- ${copy.breakfastLabel}: ${copy.breakfastNotIncludedVal}`);
  }
  notIncludedLines.push(`- ${copy.extraGuestsLabel}: ${copy.extraGuestsVal(details.guests, details.infants)}`);

  return [
    copy.greeting(details.guestName),
    '',
    copy.intro(details.channelName),
    '',
    `[INCLUDED] ${copy.includedHeader}:`,
    ...includedLines,
    '',
    `[NOT INCLUDED] ${copy.notIncludedHeader}:`,
    ...notIncludedLines,
    '',
    `! ${warning.title}`,
    warning.lead,
    '',
    `- ${warning.bullet1}`,
    `- ${copy.bullet2}`,
    `- ${copy.bullet3}`,
    '',
    copy.closingOk,
    '',
    copy.regards
  ].join('\n');
}

function buildSectionHtml(details: OtaVerificationDetails, copy: LangCopy): string {
  const warning = resolveWarningTexts(details, copy);
  const guestsDisplay = copy.guestsValue(details.guests, details.infants, details.totalPeople);
  const includedItems: string[] = [
    `<li><strong>${escapeHtml(copy.agencyLabel)}:</strong> ${escapeHtml(details.channelName)}</li>`,
    `<li><strong>${escapeHtml(copy.roomLabel)}:</strong> <strong>${escapeHtml(details.roomName)}</strong> <span style="color:#57534e;">(${escapeHtml(details.roomDescription)})</span></li>`,
    `<li><strong>${escapeHtml(copy.datesLabel)}:</strong> ${escapeHtml(formatDateDMY(details.checkIn))} &rarr; ${escapeHtml(formatDateDMY(details.checkOut))} (${details.nights} ${escapeHtml(copy.nightsWord)})</li>`,
    `<li><strong>${escapeHtml(copy.guestsLabel)}:</strong> <strong>${escapeHtml(guestsDisplay)}</strong></li>`
  ];
  if (details.breakfastIncluded) {
    includedItems.push(`<li><strong>${escapeHtml(copy.breakfastLabel)}:</strong> <strong style="color:#047857;">${escapeHtml(copy.breakfastIncludedVal(details.guests, details.infants))}</strong></li>`);
  }
  if (details.acMode === 'included') {
    includedItems.push(`<li><strong>${escapeHtml(copy.acLabel)}:</strong> <strong style="color:#047857;">${escapeHtml(copy.acIncludedVal)}</strong></li>`);
  }

  const notIncludedItems: string[] = [];
  if (details.acMode === 'pay_per_use') {
    notIncludedItems.push(`<li><strong>${escapeHtml(copy.acLabel)}:</strong> <strong style="color:#b91c1c;">${escapeHtml(copy.acPayPerUseVal)}</strong></li>`);
  } else if (details.acMode === 'not_available') {
    notIncludedItems.push(`<li><strong>${escapeHtml(copy.acLabel)}:</strong> <strong style="color:#b91c1c;">${escapeHtml(copy.acNotAvailableVal)}</strong></li>`);
  }
  if (!details.breakfastIncluded) {
    notIncludedItems.push(`<li><strong>${escapeHtml(copy.breakfastLabel)}:</strong> <strong style="color:#b91c1c;">${escapeHtml(copy.breakfastNotIncludedVal)}</strong></li>`);
  }
  notIncludedItems.push(`<li><strong>${escapeHtml(copy.extraGuestsLabel)}:</strong> ${escapeHtml(copy.extraGuestsVal(details.guests, details.infants))}</li>`);

  return `
    <div style="margin-bottom: 24px;">
      <p style="font-size: 15px; margin: 0 0 12px; color: #1c1917;">${escapeHtml(copy.greeting(details.guestName))}</p>
      <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px; color: #292524;">${escapeHtml(copy.intro(details.channelName))}</p>

      <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px;">
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 800; color: #065f46; letter-spacing: 0.5px;">&#9989; ${escapeHtml(copy.includedHeader)}</p>
        <ul style="margin: 0; padding-left: 18px; font-size: 13.5px; line-height: 1.6; color: #1c1917;">
          ${includedItems.join('')}
        </ul>
      </div>

      <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 800; color: #991b1b; letter-spacing: 0.5px;">&#10060; ${escapeHtml(copy.notIncludedHeader)}</p>
        <ul style="margin: 0; padding-left: 18px; font-size: 13.5px; line-height: 1.6; color: #1c1917;">
          ${notIncludedItems.join('')}
        </ul>
      </div>

      <div style="background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #d97706; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
        <p style="margin: 0 0 8px; font-size: 13px; font-weight: 800; color: #92400e;">&#9888;&#65039; ${escapeHtml(warning.title)}</p>
        <p style="margin: 0 0 10px; font-size: 13px; line-height: 1.55; color: #451a03;">${escapeHtml(warning.lead)}</p>
        <ul style="margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.55; color: #451a03;">
          <li style="margin-bottom: 6px;">${escapeHtml(warning.bullet1)}</li>
          <li style="margin-bottom: 6px;">${escapeHtml(copy.bullet2)}</li>
          <li>${escapeHtml(copy.bullet3)}</li>
        </ul>
      </div>

      <p style="font-size: 13.5px; line-height: 1.55; margin: 0 0 10px; color: #292524;">${escapeHtml(copy.closingOk)}</p>
      <p style="font-size: 13.5px; font-weight: 700; margin: 0; color: #1c1917;">${escapeHtml(copy.regards)}</p>
    </div>
  `.trim();
}

/**
 * Costruisce oggetto, testo semplice e HTML 100% privi di link, telefoni o indirizzi email
 * (completamente sicuri contro i filtri Sensitive Content di Booking.com ed Expedia).
 */
export function buildOtaVerificationContent(details: OtaVerificationDetails): {
  subject: string;
  text: string;
  html: string;
} {
  const safeGuestForSubject = details.guestName.replace(/[\r\n]+/g, ' ').trim();
  const subject = `IMPORTANT: Verify Your Booking - ${safeGuestForSubject} - Flower Power Village (#${details.reservationId})`;

  const langsToRender: OtaGuestLang[] = details.lang === 'EN' ? ['EN'] : [details.lang, 'EN'];
  const textBlocks = langsToRender.map((l) => buildSectionPlainText(details, LANG_COPIES[l]));
  const text = textBlocks.join('\n\n----------------------------------------\n\n');

  const htmlBlocks = langsToRender.map((l, idx) => {
    const divider =
      idx > 0
        ? `<hr style="border: none; border-top: 2px solid #e7e5e4; margin: 24px 0;" /><p style="font-size: 11px; font-weight: 800; color: #78716c; letter-spacing: 1px; margin: 0 0 12px;">ENGLISH VERSION</p>`
        : '';
    return divider + buildSectionHtml(details, LANG_COPIES[l]);
  });

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin: 0; padding: 16px; background-color: #f5f5f4; font-family: Arial, Helvetica, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; width: 100%; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="background-color: #1c1917; padding: 18px 22px; text-align: center;">
              <p style="margin: 0; font-size: 18px; font-weight: 800; color: #ffffff; letter-spacing: 0.5px;">FLOWER POWER VILLAGE</p>
              <p style="margin: 4px 0 0; font-size: 12px; color: #fbbf24; font-weight: 700;">BOOKING VERIFICATION NOTICE (#${escapeHtml(details.reservationId)})</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 22px;">
              ${htmlBlocks.join('')}
            </td>
          </tr>
          <tr>
            <td style="background-color: #fafaf9; border-top: 1px solid #e7e5e4; padding: 12px 22px; text-align: center; font-size: 11px; color: #78716c;">
              Flower Power Village - Koh Phayam, Ranong, Thailand
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  return { subject, text, html };
}

/**
 * Formatta data e ora thailandese DD/MM/YYYY HH:MM per le Note Interne Octorate (Regola 28).
 */
export function formatThailandNowDMYHM(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

/**
 * Costruisce la riga di nota interna 100% Inglese conforme alla Regola 28
 * (flush left, zero pipe "|", zero asterischi "**").
 */
export function buildOctoratePrivateNoteLine(params: {
  emailSent: boolean;
  guestEmail?: string;
  channelName: string;
  timestampStr?: string;
}): string {
  const ts = params.timestampStr || formatThailandNowDMYHM();
  if (params.emailSent && params.guestEmail) {
    return `OTA Verification Email Sent : ${ts} (to ${params.guestEmail})`;
  }
  return `OTA Verification Pending : ${ts} (no guest email from ${params.channelName}, copy-paste text sent to Telegram)`;
}

/**
 * Aggiorna in modo sicuro privateNotes su Octorate via PATCH preservando le note esistenti.
 */
async function appendPrivateNoteOnOctorate(params: {
  structId: string;
  reservationId: string;
  existingNotes: string;
  noteLine: string;
  accessToken: string;
  clientId?: string;
}): Promise<boolean> {
  if (!params.structId || !params.reservationId || !params.accessToken) return false;
  if (params.existingNotes.includes('OTA Verification Email Sent :') || params.existingNotes.includes('OTA Verification Pending :')) {
    return true;
  }

  const updatedNotes = params.existingNotes.trim()
    ? `${params.existingNotes.trim()}\n${params.noteLine}`
    : params.noteLine;

  try {
    const res = await fetch(`https://api.octorate.com/connect/rest/v1/reservation/${params.structId}/${params.reservationId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        ...(params.clientId ? { 'Octorate-Api-Key': params.clientId } : {}),
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({ privateNotes: updatedNotes })
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[OTA Shield] PATCH privateNotes fallito per #${params.reservationId} (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[OTA Shield] Errore PATCH privateNotes per #${params.reservationId}:`, err);
    return false;
  }
}

/**
 * Entry point principale chiamato dal webhook Octorate per ogni nuova prenotazione OTA.
 * 1. Filtra Dirette, Mirror e Airbnb
 * 2. Deduplica tramite Supabase (ota_verify_sent_{reservationId})
 * 3. Arricchisce email alias da /reservation/{structId}/{id} se mancante
 * 4. Invia email SMTP Gmail (o fallback testo copia-incolla su Telegram)
 * 5. Registra nota interna 100% Inglese su Octorate (Regola 28)
 */
export async function sendOtaVerificationShield(
  booking: any,
  context: {
    accessToken?: string;
    clientId?: string;
    structId?: string;
    supabaseAdmin?: any;
    skipTelegram?: boolean;
  }
): Promise<{
  processed: boolean;
  emailSent: boolean;
  noteUpdated: boolean;
  telegramNotified: boolean;
  reason: string;
}> {
  const eligibility = shouldTriggerOtaVerification(booking);
  if (!eligibility.eligible) {
    return {
      processed: false,
      emailSent: false,
      noteUpdated: false,
      telegramNotified: false,
      reason: eligibility.reason
    };
  }

  const details = resolveOtaRoomAndPlanDetails(booking);
  const dedupeKey = `ota_verify_sent_${details.reservationId}`;

  if (context.supabaseAdmin && details.reservationId && details.reservationId !== 'N/A') {
    try {
      const { data: existing } = await context.supabaseAdmin
        .from('telegram_config')
        .select('id')
        .eq('id', dedupeKey)
        .maybeSingle();
      if (existing) {
        return {
          processed: false,
          emailSent: false,
          noteUpdated: false,
          telegramNotified: false,
          reason: 'already_sent_dedupe'
        };
      }
    } catch (dedupeErr) {
      console.warn(`[OTA Shield] Errore lettura deduplica Supabase per #${details.reservationId}:`, dedupeErr);
    }
  }

  // Se l'email manca nel payload webhook, prova 1 fetch singolo su Octorate per recuperare guestMailAddress
  let workingBooking = booking;
  if (!details.guestEmail && context.accessToken && context.structId && details.reservationId !== 'N/A') {
    try {
      const detailRes = await fetch(
        `https://api.octorate.com/connect/rest/v1/reservation/${context.structId}/${details.reservationId}`,
        {
          headers: {
            Authorization: `Bearer ${context.accessToken}`,
            ...(context.clientId ? { 'Octorate-Api-Key': context.clientId } : {}),
            Accept: 'application/json'
          }
        }
      );
      if (detailRes.ok) {
        const enriched = await detailRes.json();
        const enrichedEmail = String(
          enriched?.guestMailAddress ||
          enriched?.email ||
          enriched?.guestEmail ||
          (Array.isArray(enriched?.guests) ? (enriched.guests[0]?.email || enriched.guests[0]?.mailAddress) : '') ||
          ''
        ).trim();
        if (enrichedEmail) {
          details.guestEmail = enrichedEmail;
          workingBooking = { ...booking, ...enriched };
        }
      }
    } catch (enrichErr) {
      console.warn(`[OTA Shield] Enrich email fallito per #${details.reservationId}:`, enrichErr);
    }
  }

  const room4ExpConfig = await loadRoom4ExperimentConfig(context.supabaseAdmin);
  const room4ExpCheck = isEligibleForRoom4AcExperiment({
    booking: workingBooking,
    config: room4ExpConfig,
    createTimeMs: parseOctorateTimestampMs(workingBooking?.createTime)
  });
  if (room4ExpCheck.eligible) {
    details.acMode = 'included';
    if (room4ExpCheck.channel === 'booking' && room4ExpConfig.bookingBreakfastIncluded) {
      details.breakfastIncluded = true;
    }
  }

  const content = buildOtaVerificationContent(details);
  let emailSent = false;

  if (details.guestEmail && details.guestEmail.includes('@')) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '465', 10),
        secure: true,
        auth: {
          user: process.env.SMTP_USER || 'flowerpowerphayam@gmail.com',
          pass: (process.env.SMTP_PASS || '').replace(/\s+/g, '')
        }
      });

      await transporter.sendMail({
        from: `"Flower Power Village" <${process.env.SMTP_USER || 'flowerpowerphayam@gmail.com'}>`,
        to: details.guestEmail,
        replyTo: 'flowerpowerphayam@gmail.com',
        subject: content.subject,
        text: content.text,
        html: content.html
      });

      emailSent = true;
      console.log(`[OTA Shield] Email verifica OTA inviata a ${details.guestEmail} (${details.channelName}, lingua ${details.lang}) per #${details.reservationId}.`);
    } catch (mailErr) {
      console.error(`[OTA Shield] Errore invio SMTP per #${details.reservationId}:`, mailErr);
    }
  }

  // Nota interna automatica su Octorate (Regola 28: 100% Inglese, zero |, zero **)
  const noteLine = buildOctoratePrivateNoteLine({
    emailSent,
    guestEmail: details.guestEmail,
    channelName: details.channelName
  });
  const existingNotesForAppend = room4ExpCheck.eligible
    ? prependAcIncludedHeader(String(workingBooking?.privateNotes || '')).notes
    : String(workingBooking?.privateNotes || '');
  const noteUpdated = await appendPrivateNoteOnOctorate({
    structId: context.structId || '',
    reservationId: details.reservationId,
    existingNotes: existingNotesForAppend,
    noteLine,
    accessToken: context.accessToken || '',
    clientId: context.clientId
  });

  // Notifica Telegram di conferma o fallback copia-incolla per Expedia senza email
  let telegramNotified = false;
  if (!context.skipTelegram) {
    try {
      const acSummary =
        details.acMode === 'included'
          ? 'A/C Inclusa'
          : details.acMode === 'pay_per_use'
            ? 'A/C NON inclusa (a consumo)'
            : 'Solo Ventilatore (NO A/C)';
      const bkfSummary = details.breakfastIncluded
        ? (details.infants > 0 ? `Colazione Inclusa (${details.guests} paganti)` : `Colazione Inclusa (${details.guests})`)
        : 'Colazione NON inclusa';
      const tgGuestSummary = details.infants > 0
        ? `${details.totalPeople} ospiti (${details.guests} paganti + ${details.infants} neonat${details.infants === 1 ? 'o' : 'i'})`
        : `${details.guests} ospiti`;

      const tgMsg = emailSent
        ? `🛡️ <b>[SCUDO VERIFICA OTA INVIATO]</b>\n` +
        `👤 <b>Ospite:</b> ${escapeHtml(details.guestName)} (<code>#${escapeHtml(details.reservationId)}</code>)\n` +
        `🌐 <b>Canale:</b> ${escapeHtml(details.channelName)} | 🗣️ <b>Lingua:</b> ${details.lang}\n` +
        `🏨 <b>Alloggio:</b> ${escapeHtml(details.roomName)} | 👥 <b>${escapeHtml(tgGuestSummary)}</b>\n` +
        `❄️ <b>${acSummary}</b> | ☕ <b>${bkfSummary}</b>\n` +
        `📧 <b>Inviata a:</b> <code>${escapeHtml(details.guestEmail)}</code>\n` +
        `📝 <b>Nota Octorate:</b> ${noteUpdated ? '✅ Registrata' : '⚠️ Non aggiornata'}`
        : `⚠️ <b>[SCUDO OTA: NESSUNA EMAIL DA ${escapeHtml(details.channelName.toUpperCase())}]</b>\n` +
        `👤 <b>Ospite:</b> ${escapeHtml(details.guestName)} (<code>#${escapeHtml(details.reservationId)}</code>)\n` +
        `🏨 <b>Alloggio:</b> ${escapeHtml(details.roomName)} | 👥 <b>${escapeHtml(tgGuestSummary)}</b>\n` +
        `❄️ <b>${acSummary}</b> | ☕ <b>${bkfSummary}</b>\n` +
        `📋 <i>Copia e incolla questo testo nella chat di ${escapeHtml(details.channelName)}:</i>\n\n` +
        `<code>${escapeHtml(content.text.slice(0, 3200))}</code>`;

      const tgRes = await sendDepartmentTelegramMessage('village', tgMsg, { topic: 'NEW_BOOKINGS' });
      telegramNotified = Boolean(tgRes?.success);
    } catch (tgErr) {
      console.warn(`[OTA Shield] Errore notifica Telegram per #${details.reservationId}:`, tgErr);
    }
  }

  // Salva chiave deduplica su Supabase
  if (context.supabaseAdmin && details.reservationId && details.reservationId !== 'N/A') {
    try {
      await context.supabaseAdmin.from('telegram_config').upsert({
        id: dedupeKey,
        bot_token: emailSent ? `sent:${details.guestEmail}` : 'pending_no_email',
        chat_id: details.reservationId,
        updated_at: new Date().toISOString()
      });
    } catch (saveErr) {
      console.warn(`[OTA Shield] Errore salvataggio deduplica Supabase per #${details.reservationId}:`, saveErr);
    }
  }

  return {
    processed: true,
    emailSent,
    noteUpdated,
    telegramNotified,
    reason: emailSent ? 'email_sent' : 'fallback_telegram_no_email'
  };
}
