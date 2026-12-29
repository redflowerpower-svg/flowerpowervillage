import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Images,
  MapPin,
  Phone,
  RefreshCw,
  Tag,
} from 'lucide-react';
import {
  CLEAN_AD_NEGATIVES,
  CLEAN_AD_PREVIEW_GROUPS,
  CURATED_PIZZA_PASTA_PHOTOS,
  type CuratedAdPhoto,
} from '../data/cleanCampaignPreset';

interface GoogleAdPreviewCardProps {
  selectedPhotoIds: string[];
  onChangeSelectedPhotoIds: (nextIds: string[]) => void;
}

export function GoogleAdPreviewCard({
  selectedPhotoIds,
  onChangeSelectedPhotoIds,
}: GoogleAdPreviewCardProps) {
  const [lang, setLang] = useState<'en' | 'th'>('en');
  const [comboIdx, setComboIdx] = useState<number>(0);
  const [activeThumbIdx, setActiveThumbIdx] = useState<number>(0);
  const [showGallery, setShowGallery] = useState<boolean>(false);

  const group = CLEAN_AD_PREVIEW_GROUPS[lang];
  const hCount = group.headlines.length;
  const dCount = group.descriptions.length;

  const h1 = group.headlines[comboIdx % hCount];
  const h2 = group.headlines[(comboIdx + 1) % hCount];
  const h3 = group.headlines[(comboIdx + 4) % hCount];
  const d1 = group.descriptions[comboIdx % dCount];
  const d2 = group.descriptions[(comboIdx + 1) % dCount];

  const selectedPhotos: CuratedAdPhoto[] = selectedPhotoIds
    .map((id) => CURATED_PIZZA_PASTA_PHOTOS.find((p) => p.id === id))
    .filter((p): p is CuratedAdPhoto => Boolean(p));

  const safeThumbIdx = selectedPhotos.length > 0 ? activeThumbIdx % selectedPhotos.length : 0;
  const activePhoto = selectedPhotos[safeThumbIdx] || null;

  const togglePhoto = (id: string) => {
    if (selectedPhotoIds.includes(id)) {
      const next = selectedPhotoIds.filter((x) => x !== id);
      onChangeSelectedPhotoIds(next);
      if (activeThumbIdx >= next.length) setActiveThumbIdx(0);
    } else if (selectedPhotoIds.length < 4) {
      onChangeSelectedPhotoIds([...selectedPhotoIds, id]);
    }
  };

  return (
    <div
      id="mkt-ad-preview-container"
      className="bg-stone-950/90 border border-stone-800 rounded-2xl p-4 space-y-4"
    >
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black text-white">
            Anteprima realistica su Google
          </span>
          <div className="inline-flex bg-stone-900 border border-stone-700 rounded-xl p-0.5">
            <button
              id="mkt-preview-lang-en"
              type="button"
              onClick={() => setLang('en')}
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                lang === 'en'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              🇬🇧 Inglese (EN)
            </button>
            <button
              id="mkt-preview-lang-th"
              type="button"
              onClick={() => setLang('th')}
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                lang === 'th'
                  ? 'bg-amber-500 text-stone-950'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              🇹🇭 Thailandese (TH)
            </button>
          </div>
        </div>

        <button
          id="mkt-preview-cycle-btn"
          type="button"
          onClick={() => setComboIdx((i) => i + 1)}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-stone-900 hover:bg-stone-800 text-sky-300 border border-stone-700 px-3 py-1.5 rounded-xl"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Cambia combinazione titoli</span>
        </button>
      </div>

      {/* Realistic Light-Mode Google Search Ad Card */}
      <article
        id="mkt-google-serp-preview"
        className="max-w-xl bg-white text-[#202124] rounded-2xl p-4 shadow-lg border border-stone-200 space-y-2"
      >
        <div className="text-[11px] font-bold text-[#202124]">{group.badgeLabel}</div>

        <div className="flex items-center gap-2.5">
          <img
            src="/flower-power-pizza-logo-160.png"
            alt="Flower Power Pizza"
            className="w-7 h-7 rounded-full border border-stone-200 object-cover flex-shrink-0"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-medium text-[#202124]">Flower Power Pizza</div>
            <div className="text-[11px] text-[#4d5156] truncate">
              https://www.flowerpowerpizza.com › {group.path1} › {group.path2}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-3 pt-0.5">
          <div className="flex-1 min-w-0 space-y-1">
            <h4 className="text-[17px] leading-snug font-normal text-[#1a0dab]">
              {h1} | {h2} | {h3}
            </h4>
            <p className="text-[13px] leading-relaxed text-[#4d5156]">
              {d1} {d2}
            </p>
          </div>

          {activePhoto && (
            <div className="relative flex-shrink-0 w-[92px] h-[92px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
              <img
                src={activePhoto.url}
                alt={activePhoto.label}
                className="w-full h-full object-cover"
              />
              {selectedPhotos.length > 1 && (
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1 py-0.5">
                  <button
                    type="button"
                    aria-label="Foto precedente"
                    onClick={() =>
                      setActiveThumbIdx(
                        (safeThumbIdx - 1 + selectedPhotos.length) % selectedPhotos.length
                      )
                    }
                    className="text-white hover:text-amber-300"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[9px] font-bold text-white">
                    {safeThumbIdx + 1}/{selectedPhotos.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Foto successiva"
                    onClick={() =>
                      setActiveThumbIdx((safeThumbIdx + 1) % selectedPhotos.length)
                    }
                    className="text-white hover:text-amber-300"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Price Strip (Google Price Extension Preview) */}
        {selectedPhotos.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200">
            {selectedPhotos.map((photo) => (
              <div
                key={`price-${photo.id}`}
                className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 leading-tight"
              >
                <div className="text-[11px] font-semibold text-[#1a0dab] truncate max-w-[140px]">
                  {lang === 'th' ? photo.labelTh : photo.label}
                </div>
                <div className="text-[11px] font-bold text-[#137333]">
                  {photo.priceThb} ฿
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Extensions Row */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-stone-200 text-[11.5px] font-medium text-[#1a0dab]">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#34a853]" />
            <span>{group.locationText}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Phone className="w-3.5 h-3.5 text-[#1a73e8]" />
            <span>094 980 0200</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#137333]">
            <Tag className="w-3.5 h-3.5" />
            <span>{group.promoText}</span>
          </span>
        </div>
      </article>

      {/* Selected Photos Strip + Toggleable 12-Photo Menu Picker */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
            <Images className="w-4 h-4 text-amber-400" />
            <span>
              Foto dell&apos;annuncio (selezionate:{' '}
              <strong className="text-amber-300">{selectedPhotos.length}/4</strong>)
            </span>
          </div>
          <button
            id="mkt-btn-toggle-photo-gallery"
            type="button"
            onClick={() => setShowGallery((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-1.5 rounded-xl"
          >
            <span>
              {showGallery
                ? 'Chiudi galleria'
                : `Cambia foto (${CURATED_PIZZA_PASTA_PHOTOS.length} piatti del menu)`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showGallery ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Active 4 thumbnails */}
        {selectedPhotos.length === 0 ? (
          <p className="text-[11px] text-amber-300/90 bg-amber-950/30 border border-amber-700/40 rounded-xl px-3 py-2">
            Nessuna foto selezionata: l&apos;annuncio verrà creato solo con testo (puoi sempre aggiungerle dopo).
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {selectedPhotos.map((photo, idx) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setActiveThumbIdx(idx)}
                className={`group relative rounded-xl overflow-hidden border text-left transition-all ${
                  idx === safeThumbIdx
                    ? 'border-amber-400 ring-2 ring-amber-400/40'
                    : 'border-stone-700 hover:border-stone-500'
                }`}
              >
                <img
                  src={photo.url}
                  alt={photo.label}
                  className="w-full aspect-square object-cover"
                />
                <span className="absolute top-1.5 left-1.5 bg-amber-500 text-stone-950 text-[10px] font-black px-1.5 py-0.5 rounded-md shadow">
                  #{idx + 1}
                </span>
                <span className="absolute top-1.5 right-1.5 bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-md shadow">
                  {photo.priceThb} ฿
                </span>
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-2 py-1.5 leading-tight">
                  <div className="text-[10.5px] font-bold text-amber-300 truncate">{photo.labelTh}</div>
                  <div className="text-[9.5px] font-semibold text-white truncate">{photo.label}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Full 12-photo swappable gallery */}
        {showGallery && (
          <div
            id="mkt-photo-picker-gallery"
            className="bg-stone-900 border border-stone-700 rounded-2xl p-3 space-y-2.5"
          >
            <p className="text-[11px] text-stone-400">
              Clicca un piatto per aggiungerlo o toglierlo (massimo <strong>4 foto</strong> — solo pizze e paste reali, zero bevande). Al clic su <strong>Crea Campagna Pulita</strong> vengono caricate su Google Ads in formato quadrato.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {CURATED_PIZZA_PASTA_PHOTOS.map((photo) => {
                const isSelected = selectedPhotoIds.includes(photo.id);
                const disabled = !isSelected && selectedPhotoIds.length >= 4;
                return (
                  <button
                    key={photo.id}
                    id={`mkt-photo-opt-${photo.id}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => togglePhoto(photo.id)}
                    className={`relative rounded-xl overflow-hidden border text-left transition-all ${
                      isSelected
                        ? 'border-emerald-400 ring-2 ring-emerald-400/40'
                        : disabled
                        ? 'border-stone-800 opacity-45 cursor-not-allowed'
                        : 'border-stone-700 hover:border-amber-400'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.label}
                      loading="lazy"
                      className="w-full aspect-square object-cover"
                    />
                    <span className="absolute top-1 left-1 bg-emerald-600 text-white text-[9.5px] font-black px-1.5 py-0.5 rounded-md shadow">
                      {photo.priceThb} ฿
                    </span>
                    {isSelected && (
                      <span className="absolute top-1 right-1 bg-emerald-500 text-stone-950 rounded-full p-0.5 shadow">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <div className="bg-stone-950/90 px-1.5 py-1 leading-tight">
                      <div className="text-[9.5px] font-bold text-amber-300 truncate">
                        {photo.labelTh}
                      </div>
                      <div className="text-[9px] font-semibold text-white truncate">
                        {photo.label}
                      </div>
                      <div className="text-[8.5px] text-stone-400">{photo.category}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Full Copy & Keywords Browser */}
      <details className="bg-stone-900/70 border border-stone-800 rounded-xl px-3 py-2 text-xs">
        <summary className="cursor-pointer font-bold text-stone-200 select-none">
          Sfoglia tutti i contenuti ({group.headlines.length} titoli · {group.descriptions.length} descrizioni · {group.keywords.length} parole chiave · {CLEAN_AD_NEGATIVES.length} negative)
        </summary>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
          <div className="space-y-1.5">
            <div className="font-bold text-amber-300">Titoli ({group.langLabel})</div>
            <ul className="space-y-0.5 text-stone-300 list-disc pl-4">
              {group.headlines.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-amber-300">Descrizioni ({group.langLabel})</div>
            <ul className="space-y-1 text-stone-300 list-disc pl-4">
              {group.descriptions.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-emerald-300">Parole cercate ({group.langLabel})</div>
            <div className="flex flex-wrap gap-1">
              {group.keywords.map((kw) => (
                <span
                  key={kw}
                  className="bg-emerald-950/50 border border-emerald-700/40 text-emerald-200 px-2 py-0.5 rounded-lg"
                >
                  {kw}
                </span>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-red-300">12 Parole Negative (bloccate)</div>
            <div className="flex flex-wrap gap-1">
              {CLEAN_AD_NEGATIVES.map((neg) => (
                <span
                  key={neg}
                  className="bg-red-950/50 border border-red-700/40 text-red-200 px-2 py-0.5 rounded-lg"
                >
                  − {neg}
                </span>
              ))}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
