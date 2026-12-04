import { formatAccommodationBeds } from '../booking/resort/config/accommodations';
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Check, Users, BedDouble, Bath, ArrowLeft, Home, Loader2, Globe, ChevronDown, Calendar as CalendarIcon } from 'lucide-react';
import { fetchAccommodationBySlug, getStaticAccommodationFallback, type Accommodation, typeLabels } from '../data/accommodationsData';
import { getAccommodationAcConfig } from '../booking/resort/config/accommodations';
import { Language } from '../booking/lib/translations';

const typeTagColor: Record<string, string> = {
  villa: 'bg-amber-600',
  bungalow: 'bg-emerald-700',
  room: 'bg-stone-600',
  lodge: 'bg-stone-700',
  tent: 'bg-teal-700',
};

const detailTranslations = {
  IT: {
    backToAccommodations: 'Tutti gli Alloggi',
    home: 'Home',
    roomNotFound: 'Alloggio non trovato',
    roomNotFoundDesc: "Questo alloggio non esiste o potrebbe essere stato rinominato. Esplora tutte le camere disponibili.",
    from: 'A partire da',
    perNight: 'per notte',
    photosComingSoon: 'Foto in arrivo',
    guestsLabel: 'Ospiti',
    guestsUpTo: 'Fino a',
    roomsLabel: 'Camere',
    bathroomsLabel: 'Bagni',
    bedConfig: 'Configurazione Letti',
    whatsIncluded: 'Cosa è Incluso',
    reserveRoom: 'Prenota questo alloggio',
    checkInLabel: 'Check-in',
    checkOutLabel: 'Check-out',
    checkInTime: '13:00 – 21:30',
    checkOutTime: 'Entro le 11:00',
    directBooking: 'Prenotazione diretta',
    directBookingDiscount: 'Sconto 10% garantito',
    bookNow: 'Prenota Ora',
    replyNote: 'Rispondiamo entro poche ore via WhatsApp o email.'
  },
  EN: {
    backToAccommodations: 'All Accommodations',
    home: 'Home',
    roomNotFound: 'Room not found',
    roomNotFoundDesc: "This accommodation does not exist or may have been renamed. Browse all available rooms below.",
    from: 'Starting from',
    perNight: 'per night',
    photosComingSoon: 'Photos coming soon',
    guestsLabel: 'Guests',
    guestsUpTo: 'Up to',
    roomsLabel: 'Rooms',
    bathroomsLabel: 'Bathrooms',
    bedConfig: 'Bed Configuration',
    whatsIncluded: 'What is Included',
    reserveRoom: 'Reserve this room',
    checkInLabel: 'Check-in',
    checkOutLabel: 'Check-out',
    checkInTime: '13:00 – 21:30',
    checkOutTime: 'By 11:00',
    directBooking: 'Direct booking',
    directBookingDiscount: '10% off guaranteed',
    bookNow: 'Book Now',
    replyNote: 'We reply within a few hours via WhatsApp or email.'
  },
  TH: {
    backToAccommodations: 'ที่พักทั้งหมด',
    home: 'หน้าหลัก',
    roomNotFound: 'ไม่พบห้องพักนี้',
    roomNotFoundDesc: 'ที่พักนี้อาจถูกเปลี่ยนชื่อหรือไม่มีให้บริการ โปรดเลือกดูห้องพักทั้งหมดของเรา',
    from: 'เริ่มต้นที่',
    perNight: 'ต่อคืน',
    photosComingSoon: 'รูปภาพเพิ่มเติมเร็วๆ นี้',
    guestsLabel: 'ผู้เข้าพัก',
    guestsUpTo: 'สูงสุด',
    roomsLabel: 'ห้องนอน',
    bathroomsLabel: 'ห้องน้ำ',
    bedConfig: 'รูปแบบเตียงนอน',
    whatsIncluded: 'สิ่งอำนวยความสะดวกที่รวมอยู่',
    reserveRoom: 'จองห้องพักนี้',
    checkInLabel: 'เช็คอิน',
    checkOutLabel: 'เช็คเอาท์',
    checkInTime: '13:00 – 21:30 น.',
    checkOutTime: 'ก่อน 11:00 น.',
    directBooking: 'จองตรงกับเรา',
    directBookingDiscount: 'รับส่วนลด 10% ทันที',
    bookNow: 'จองเลยตอนนี้',
    replyNote: 'เราจะตอบกลับภายในไม่กี่ชั่วโมงผ่าน WhatsApp หรืออีเมล'
  },
  DE: {
    backToAccommodations: 'Alle Unterkünfte',
    home: 'Startseite',
    roomNotFound: 'Zimmer nicht gefunden',
    roomNotFoundDesc: 'Diese Unterkunft existiert nicht oder wurde möglicherweise umbenannt. Durchsuchen Sie alle verfügbaren Zimmer.',
    from: 'Ab',
    perNight: 'pro Nacht',
    photosComingSoon: 'Fotos folgen in Kürze',
    guestsLabel: 'Gäste',
    guestsUpTo: 'Bis zu',
    roomsLabel: 'Zimmer',
    bathroomsLabel: 'Badezimmer',
    bedConfig: 'Bettkonfiguration',
    whatsIncluded: 'Was enthalten ist',
    reserveRoom: 'Dieses Zimmer reservieren',
    checkInLabel: 'Check-in',
    checkOutLabel: 'Check-out',
    checkInTime: '13:00 – 21:30 Uhr',
    checkOutTime: 'Bis 11:00 Uhr',
    directBooking: 'Direktbuchung',
    directBookingDiscount: '10% Rabatt garantiert',
    bookNow: 'Jetzt Buchen',
    replyNote: 'Wir antworten innerhalb weniger Stunden per WhatsApp oder E-Mail.'
  }
};

const languages: { code: Language; label: string; flag: string }[] = [
  { code: 'EN', label: 'English', flag: '🇬🇧' },
  { code: 'TH', label: 'ภาษาไทย', flag: '🇹🇭' },
  { code: 'IT', label: 'Italiano', flag: '🇮🇹' },
  { code: 'DE', label: 'Deutsch', flag: '🇩🇪' },
];

export default function AccommodationDetailPage({ slugOverride }: { slugOverride?: string } = {}) {
  const { slug: paramSlug } = useParams<{ slug: string }>();
  const slug = slugOverride || paramSlug;
  const [accommodation, setAccommodation] = useState<Accommodation | null | undefined>(() =>
    slug ? getStaticAccommodationFallback(slug) ?? undefined : null
  );
  const [lang, setLang] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      const saved = document.documentElement.getAttribute('data-lang') as Language;
      if (saved && ['IT', 'EN', 'TH', 'DE'].includes(saved)) return saved;
      const browserLang = navigator.language.slice(0, 2).toUpperCase();
      return ['IT', 'EN', 'TH', 'DE'].includes(browserLang) ? (browserLang as Language) : 'EN';
    }
    return 'EN';
  });
  const [langOpen, setLangOpen] = useState(false);

  const t = detailTranslations[lang] || detailTranslations['IT'];

  useEffect(() => {
    document.documentElement.setAttribute('data-lang', lang);
  }, [lang]);

  useEffect(() => {
    if (!slug) { setAccommodation(null); return; }
    const fallback = getStaticAccommodationFallback(slug);
    setAccommodation(fallback ?? undefined);
    fetchAccommodationBySlug(slug)
      .then((res) => {
        if (res) setAccommodation(res);
        else if (!fallback) setAccommodation(null);
      })
      .catch(() => {
        if (!fallback) setAccommodation(null);
      });
  }, [slug]);

  const localizedTitle = accommodation
    ? (lang === 'TH' ? accommodation.title_th : lang === 'DE' ? accommodation.title_de : lang === 'EN' ? accommodation.title_en : accommodation.title_it) || accommodation.name
    : '';

  const localizedDescription = accommodation
    ? (lang === 'TH' ? accommodation.description_th : lang === 'DE' ? accommodation.description_de : lang === 'EN' ? accommodation.description_en : accommodation.description_it) || accommodation.description
    : '';

  useEffect(() => {
    if (localizedTitle) {
      document.title = `${localizedTitle} · Flower Power Village Koh Phayam`;
    }
  }, [localizedTitle]);

  if (accommodation === undefined) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <Loader2 size={28} className="text-amber-500 animate-spin" />
      </div>
    );
  }

  if (accommodation === null) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center animate-fadeIn">
        <p
          className="text-stone-300 mb-4 select-none"
          style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: 'clamp(4rem, 12vw, 8rem)', fontWeight: 300 }}
        >
          404
        </p>
        <h1
          className="text-stone-800 mb-3"
          style={{ fontFamily: 'Cormorant Garamond, Georgia, serif', fontSize: 'clamp(1.5rem, 4vw, 2.5rem)', fontWeight: 300 }}
        >
          {t.roomNotFound}
        </h1>
        <p className="text-stone-500 text-sm mb-8 max-w-sm">
          {t.roomNotFoundDesc}
        </p>
        <Link
          to="/village"
          className="inline-flex items-center gap-2 px-6 py-3 bg-amber-600 text-white text-xs tracking-[0.15em] uppercase hover:bg-amber-700 transition-colors rounded-xl shadow"
          style={{ fontFamily: 'Inter, sans-serif' }}
        >
          {t.backToAccommodations}
        </Link>
      </div>
    );
  }

  const tagColor = typeTagColor[accommodation.type] ?? 'bg-stone-600';

  return (
    <div className="min-h-screen bg-white animate-fadeIn">
      {/* Top nav bar */}
      <nav className="sticky top-0 z-50 bg-[#3b3530] text-white border-b border-stone-700/60 px-6 py-3.5 flex items-center justify-between shadow-md">
        <Link
          to="/village"
          className="inline-flex items-center gap-2 text-stone-300 hover:text-white transition-colors text-xs uppercase font-bold tracking-wider"
          style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}
        >
          <ArrowLeft size={16} />
          {t.backToAccommodations}
        </Link>

        <div className="flex items-center gap-4">
          {/* Language Selector Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLangOpen(!langOpen)}
              className="flex items-center gap-1.5 bg-black/45 hover:bg-black/65 px-3 py-1.5 rounded-xl border border-white/20 shadow-sm text-stone-100 hover:text-white transition-all cursor-pointer font-black text-xs uppercase"
              title="Change language"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span>{lang}</span>
              <ChevronDown
                className="w-3.5 h-3.5 transition-transform duration-200 text-stone-300"
                style={{ transform: langOpen ? 'rotate(180deg)' : 'none' }}
              />
            </button>

            {langOpen && (
              <>
                <div className="fixed inset-0 z-[9990] bg-black/40 backdrop-blur-[2px] cursor-default" onClick={() => setLangOpen(false)} />
                <div
                  className="absolute right-0 mt-2.5 w-52 bg-stone-900 border-2 border-stone-600 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] z-[9999] overflow-hidden py-1.5 animate-fadeIn"
                  style={{ backgroundColor: '#1c1917' }}
                >
                  {languages.map((l) => {
                    const isSelected = lang === l.code;
                    return (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setLang(l.code);
                          setLangOpen(false);
                        }}
                        className={`w-full text-left px-4 py-3 text-sm transition-colors flex items-center justify-between cursor-pointer ${isSelected
                            ? 'bg-emerald-600 text-white font-black'
                            : 'text-stone-200 hover:bg-white/10 hover:text-white font-bold'
                          }`}
                      >
                        <span className="flex items-center gap-3">
                          <span className="text-xl leading-none">{l.flag}</span>
                          <span className="font-extrabold tracking-wide">{l.label}</span>
                        </span>
                        {isSelected ? (
                          <span className="text-white text-xs font-black px-2 py-0.5 bg-black/30 rounded-md">
                            ✓ {l.code}
                          </span>
                        ) : (
                          <span className="text-stone-400 text-xs font-semibold">
                            {l.code}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-stone-400 hover:text-white transition-colors text-xs tracking-widest uppercase font-semibold"
            style={{ fontFamily: 'Inter, sans-serif' }}
          >
            <Home size={14} />
            <span className="hidden sm:inline">{t.home}</span>
          </Link>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto px-6 py-12 md:py-16">
        {/* Header */}
        <div className="mb-10">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
            <div>
              <span
                className={`inline-block ${tagColor} text-white text-xs px-3 py-1 tracking-wide uppercase mb-3 rounded-md font-bold`}
                style={{ fontFamily: 'Inter, sans-serif' }}
              >
                {typeLabels[accommodation.type]}
              </span>
              <h1
                className="text-stone-850"
                style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif', fontSize: 'clamp(2rem, 5vw, 3.5rem)', fontWeight: 800, lineHeight: 1.1 }}
              >
                {localizedTitle}
              </h1>
            </div>
            {accommodation.price_per_night > 0 && (
              <div className="text-right">
                <p className="text-xs text-stone-400 uppercase tracking-wide mb-1" style={{ fontFamily: 'Inter, sans-serif' }}>
                  {t.from}
                </p>
                <p
                  className="text-emerald-850"
                  style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif', fontSize: '2.25rem', fontWeight: 900 }}
                >
                  ฿{accommodation.price_per_night.toLocaleString()}
                </p>
                <p className="text-xs text-stone-400 font-medium" style={{ fontFamily: 'Inter, sans-serif' }}>{t.perNight}</p>
              </div>
            )}
          </div>
          <div className="w-12 h-1 bg-emerald-600 rounded-full" />
        </div>

        {/* Image gallery */}
        {accommodation.images.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-12">
            {accommodation.images.map((src, i) => (
              <div
                key={i}
                className={`overflow-hidden rounded-2xl ${i === 0 ? 'md:col-span-2 aspect-[16/7]' : 'aspect-[4/3]'}`}
              >
                <img
                  src={src}
                  alt={`${accommodation.name} — photo ${i + 1}`}
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-500 rounded-2xl"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="aspect-[16/7] bg-stone-50 border border-stone-100 flex items-center justify-center mb-12 rounded-2xl">
            <p className="text-stone-400 text-sm font-medium" style={{ fontFamily: 'Inter, sans-serif' }}>
              {t.photosComingSoon}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {/* Left: description + features */}
          <div className="md:col-span-2 space-y-8">
            <p className="text-stone-600 leading-relaxed text-base" style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}>
              {localizedDescription}
            </p>
            {(() => {
              const acConfig = getAccommodationAcConfig(accommodation.name || accommodation.slug);
              if (!acConfig.isPortable) return null;
              return (
                <div className="mt-3 text-xs text-stone-700 bg-stone-100 border border-stone-300 rounded-xl p-3 flex items-start gap-2 shadow-xs">
                  <span className="text-sm">ℹ️</span>
                  <span className="leading-snug">
                    <strong className="text-stone-900">{lang === 'TH' ? 'แอร์:' : lang === 'DE' ? 'Klima:' : lang === 'EN' ? 'A/C:' : 'A/C:'}</strong>{' '}
                    {lang === 'TH'
                      ? 'เครื่องปรับอากาศแบบเคลื่อนย้ายเปิดใช้งานได้เสมอ คิดตามจริง 40 บาท/kWh (~20 บาท/ชม.)'
                      : lang === 'DE'
                        ? 'Mobiles Klimagerät jederzeit vor Ort nach Verbrauch nutzbar: 40 THB/kWh (~20 THB/Std.).'
                        : lang === 'EN'
                          ? 'Portable A/C always available pay-as-you-go at 40 THB/kWh (~20 THB/hour).'
                          : 'Climatizzatore portatile sempre disponibile a consumo a 40 THB/kWh (~20 THB/ora).'}
                  </span>
                </div>
              );
            })()}

            {/* Quick stats */}
            <div className="grid grid-cols-3 gap-4">
              {[
                { icon: <Users size={18} className="text-emerald-700" />, label: t.guestsLabel, value: `${t.guestsUpTo} ${accommodation.capacity}` },
                { icon: <BedDouble size={18} className="text-emerald-700" />, label: t.roomsLabel, value: accommodation.rooms },
                { icon: <Bath size={18} className="text-emerald-700" />, label: t.bathroomsLabel, value: accommodation.bathrooms },
              ].map(({ icon, label, value }) => (
                <div key={label} className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-center shadow-xs">
                  <div className="flex justify-center mb-2">{icon}</div>
                  <p className="text-stone-850 font-bold text-sm mb-0.5" style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}>{value}</p>
                  <p className="text-stone-500 text-xs uppercase font-semibold tracking-wide" style={{ fontFamily: 'Inter, sans-serif' }}>{label}</p>
                </div>
              ))}
            </div>

            {/* Bed configuration */}
            <div className="bg-stone-50 p-4 rounded-xl border border-stone-200">
              <p className="text-xs text-stone-500 uppercase tracking-[0.2em] font-bold mb-1" style={{ fontFamily: 'Inter, sans-serif' }}>
                {t.bedConfig}
              </p>
              <p className="text-stone-800 text-sm font-semibold" style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}>
                {formatAccommodationBeds(accommodation.beds, lang)}
              </p>
            </div>

            {/* Features */}
            {accommodation.features && accommodation.features.length > 0 && (
              <div>
                <p className="text-xs text-stone-500 uppercase tracking-[0.2em] font-bold mb-4" style={{ fontFamily: 'Inter, sans-serif' }}>
                  {t.whatsIncluded}
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {accommodation.features.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-sm text-stone-600 font-medium" style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}>
                      <Check size={14} className="text-emerald-600 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right: booking panel */}
          <div className="md:col-span-1">
            <div className="sticky top-24 p-6 border border-stone-300 bg-stone-50 rounded-2xl shadow-sm space-y-5">
              <div>
                <p
                  className="text-stone-850 mb-1 font-bold text-lg"
                  style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}
                >
                  {t.reserveRoom}
                </p>
                <div className="w-8 h-1 bg-emerald-600 rounded-full" />
              </div>

              <div className="space-y-2.5 text-xs text-stone-600" style={{ fontFamily: 'Inter, sans-serif' }}>
                <div className="flex justify-between py-2 border-b border-stone-200">
                  <span>{t.checkInLabel}</span><span className="text-stone-800 font-bold">{t.checkInTime}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-stone-200">
                  <span>{t.checkOutLabel}</span><span className="text-stone-800 font-bold">{t.checkOutTime}</span>
                </div>
                <div className="flex justify-between py-2 bg-emerald-500/10 p-2 rounded-lg text-emerald-900 border border-emerald-500/20">
                  <span className="font-semibold">{t.directBooking}</span><span className="font-black text-emerald-800">{t.directBookingDiscount}</span>
                </div>
              </div>

              <Link
                to="/village"
                className="block w-full py-3.5 bg-emerald-800 text-white text-xs tracking-[0.15em] uppercase text-center font-black rounded-xl hover:bg-emerald-700 transition-colors shadow-md cursor-pointer"
                style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}
              >
                {t.bookNow}
              </Link>

              <Link
                to={`/calendar?room=${accommodation.canonicalSlug || slug}`}
                className="block w-full py-3 bg-stone-900 text-amber-300 text-xs tracking-[0.1em] uppercase text-center font-black rounded-xl hover:bg-stone-850 border border-amber-400/40 transition-colors shadow-sm cursor-pointer flex items-center justify-center gap-2"
                style={{ fontFamily: 'Outfit, IBM Plex Sans Thai, sans-serif' }}
              >
                <CalendarIcon size={14} className="text-amber-400" />
                <span>{lang === 'TH' ? 'ปฏิทินห้องว่าง' : lang === 'DE' ? 'Verfügbarkeitskalender' : lang === 'EN' ? 'Availability Calendar' : 'Calendario Disponibilità'}</span>
              </Link>

              <p className="text-xs text-stone-500 text-center leading-relaxed" style={{ fontFamily: 'Inter, sans-serif' }}>
                {t.replyNote}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
