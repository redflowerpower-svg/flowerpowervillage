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
  Search,
  Shuffle,
  Tag,
} from 'lucide-react';
import {
  AD_SCHEDULE_SUMMARY,
  ALLOWED_AD_CATEGORIES,
  CLEAN_AD_NEGATIVES,
  CLEAN_AD_PREVIEW_GROUPS,
  CURATED_PIZZA_PASTA_PHOTOS,
  MAX_AD_PHOTOS,
  evaluatePriceBalance,
  filterEligibleAdDishes,
  getDishPriceTier,
  pickRepresentativePriceStrip,
  rotateBalancedEightDishes,
  selectBalancedEightDishes,
  sortAlternatingCategories,
  type AllowedAdCategory,
  type CuratedAdPhoto,
} from '../data/cleanCampaignPreset';

interface GoogleAdPreviewCardProps {
  selectedPhotoIds: string[];
  soldOutDishIds?: string[];
  onChangeSelectedPhotoIds: (nextIds: string[]) => void;
}

const TIER_LABEL: Record<'entry' | 'mid' | 'premium', { text: string; cls: string }> = {
  entry: { text: 'Economico', cls: 'text-emerald-300 bg-emerald-950/60 border-emerald-700/50' },
  mid: { text: 'Medio', cls: 'text-sky-300 bg-sky-950/60 border-sky-700/50' },
  premium: { text: 'Premium', cls: 'text-amber-300 bg-amber-950/60 border-amber-700/50' },
};

export function GoogleAdPreviewCard({
  selectedPhotoIds,
  soldOutDishIds = [],
  onChangeSelectedPhotoIds,
}: GoogleAdPreviewCardProps) {
  const [lang, setLang] = useState<'en' | 'th'>('en');
  const [comboIdx, setComboIdx] = useState<number>(0);
  const [activeThumbIdx, setActiveThumbIdx] = useState<number>(0);
  const [swapSlotIdx, setSwapSlotIdx] = useState<number | null>(null);
  const [swapFeedback, setSwapFeedback] = useState<string | null>(null);
  const [showGallery, setShowGallery] = useState<boolean>(false);
  const [activeCategory, setActiveCategory] = useState<'ALL' | AllowedAdCategory>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const group = CLEAN_AD_PREVIEW_GROUPS[lang];
  const hCount = group.headlines.length;
  const dCount = group.descriptions.length;

  const h1 = group.headlines[comboIdx % hCount];
  const h2 = group.headlines[(comboIdx + 1) % hCount];
  const h3 = group.headlines[(comboIdx + 4) % hCount];
  const d1 = group.descriptions[comboIdx % dCount];
  const d2 = group.descriptions[(comboIdx + 1) % dCount];

  const eligibleDishes = filterEligibleAdDishes(CURATED_PIZZA_PASTA_PHOTOS, soldOutDishIds);
  const countsByCategory = ALLOWED_AD_CATEGORIES.reduce((acc, cat) => {
    acc[cat] = eligibleDishes.filter((d) => d.category === cat).length;
    return acc;
  }, {} as Record<AllowedAdCategory, number>);

  const q = searchTerm.trim().toLowerCase();
  const filteredGallery = eligibleDishes.filter((d) => {
    if (activeCategory !== 'ALL' && d.category !== activeCategory) return false;
    if (q) {
      return (
        d.label.toLowerCase().includes(q) ||
        d.labelTh.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedPhotos: CuratedAdPhoto[] = sortAlternatingCategories(
    selectedPhotoIds
      .map((id) => eligibleDishes.find((p) => p.id === id))
      .filter((p): p is CuratedAdPhoto => Boolean(p))
  );

  const balance = evaluatePriceBalance(selectedPhotos, MAX_AD_PHOTOS);
  const priceStripPhotos = pickRepresentativePriceStrip(selectedPhotos);

  const safeThumbIdx = selectedPhotos.length > 0 ? activeThumbIdx % selectedPhotos.length : 0;
  const activePhoto = selectedPhotos[safeThumbIdx] || null;

  const handleAutoBalance = () => {
    const balanced = selectBalancedEightDishes(CURATED_PIZZA_PASTA_PHOTOS, soldOutDishIds);
    onChangeSelectedPhotoIds(balanced.map((d) => d.id));
    setActiveThumbIdx(0);
    setSwapSlotIdx(null);
    setSwapFeedback(null);
  };

  const handleRotateMix = () => {
    const rotated = rotateBalancedEightDishes(
      CURATED_PIZZA_PASTA_PHOTOS,
      soldOutDishIds,
      selectedPhotoIds
    );
    onChangeSelectedPhotoIds(rotated.map((d) => d.id));
    setActiveThumbIdx(0);
    setSwapSlotIdx(null);
    setSwapFeedback(null);
  };

  const handleSlotClick = (idx: number) => {
    setActiveThumbIdx(idx);
    setSwapFeedback(null);
    if (swapSlotIdx === idx) {
      setSwapSlotIdx(null);
    } else {
      setSwapSlotIdx(idx);
      setShowGallery(true);
    }
  };

  const handleCatalogPhotoClick = (photo: CuratedAdPhoto) => {
    const isAlreadyUsed = selectedPhotoIds.includes(photo.id);

    // 2-click direct replacement flow
    if (swapSlotIdx !== null && swapSlotIdx < selectedPhotos.length) {
      if (isAlreadyUsed) return;
      const nextIds = selectedPhotos.map((p, i) => (i === swapSlotIdx ? photo.id : p.id));
      const replacedSlotNum = swapSlotIdx + 1;
      onChangeSelectedPhotoIds(nextIds);
      setSwapSlotIdx(null);
      setSwapFeedback(`Slot #${replacedSlotNum} sostituito con "${photo.label}" (bozza locale, non ancora inviato a Google).`);
      window.setTimeout(() => {
        setSwapFeedback((prev) =>
          prev && prev.startsWith(`Slot #${replacedSlotNum} `) ? null : prev
        );
      }, 4500);
      return;
    }

    // Standard add/remove when no slot is armed for replacement
    if (isAlreadyUsed) {
      const next = selectedPhotoIds.filter((x) => x !== photo.id);
      onChangeSelectedPhotoIds(next);
      if (activeThumbIdx >= next.length) setActiveThumbIdx(0);
      setSwapFeedback(null);
    } else if (selectedPhotoIds.length < MAX_AD_PHOTOS) {
      onChangeSelectedPhotoIds([...selectedPhotoIds, photo.id]);
      setSwapFeedback(null);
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

        {/* Price Strip (Google Price Extension Preview — always 4 balanced representative dishes) */}
        {priceStripPhotos.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200">
            {priceStripPhotos.map((photo) => (
              <div
                key={`price-${photo.id}`}
                className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 leading-tight"
              >
                <div className="text-[11px] font-semibold text-[#1a0dab] truncate max-w-[125px]">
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
            <span>0949 800 200</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#137333]">
            <Tag className="w-3.5 h-3.5" />
            <span>{group.promoText}</span>
          </span>
        </div>
      </article>

      {/* Selected Photos Strip + Toggleable 5-Category Menu Picker */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-stone-200">
            <Images className="w-4 h-4 text-amber-400" />
            <span>
              Foto dell&apos;annuncio (selezionate:{' '}
              <strong className="text-amber-300">
                {selectedPhotos.length}/{MAX_AD_PHOTOS}
              </strong>
              )
            </span>
            <span
              id="mkt-price-balance-badge"
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                balance.isBalanced
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                  : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
              }`}
            >
              {balance.isBalanced ? '✓' : '⚠️'} {balance.entryCount} econ. · {balance.midCount} medi · {balance.premiumCount} prem.
            </span>
            <span
              id="mkt-category-variety-badge"
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                balance.hasCategoryVariety
                  ? 'bg-sky-950/60 text-sky-300 border-sky-700/50'
                  : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
              }`}
            >
              {balance.hasCategoryVariety ? '✓' : '⚠️'} {balance.distinctCategories}/5 categorie
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="mkt-btn-rotate-mix"
              type="button"
              onClick={handleRotateMix}
              className="inline-flex items-center gap-1 text-[11px] font-bold bg-sky-950/70 hover:bg-sky-900/80 text-sky-300 border border-sky-700/50 px-2.5 py-1.5 rounded-xl"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Ruota mix 8 piatti (5 cat.)</span>
            </button>
            {!balance.isBalanced && (
              <button
                id="mkt-btn-autobalance-prices"
                type="button"
                onClick={handleAutoBalance}
                className="text-[11px] font-bold bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/50 px-2.5 py-1.5 rounded-xl"
              >
                Bilancia 8
              </button>
            )}
            <button
              id="mkt-btn-toggle-photo-gallery"
              type="button"
              onClick={() => setShowGallery((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-1.5 rounded-xl"
            >
              <span>
                {showGallery
                  ? 'Chiudi galleria'
                  : `Cambia foto (${eligibleDishes.length} piatti · 5 categorie)`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showGallery ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>
        {!balance.isBalanced && (
          <p className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-700/40 rounded-xl px-3 py-1.5">
            {balance.message}
          </p>
        )}

        {/* Guide line & active swap feedback */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-stone-900/70 border border-stone-800 rounded-xl px-3 py-1.5">
          <span className="text-stone-300">
            <strong className="text-amber-300">1.</strong> Clicca una foto della campagna •{' '}
            <strong className="text-sky-300">2.</strong> Clicca una foto del catalogo per sostituirla
          </span>
          {swapSlotIdx !== null && (
            <button
              id="mkt-btn-cancel-slot-swap"
              type="button"
              onClick={() => setSwapSlotIdx(null)}
              className="text-[10.5px] font-bold text-stone-300 hover:text-white bg-stone-800 border border-stone-600 px-2 py-0.5 rounded-lg"
            >
              Annulla sostituzione
            </button>
          )}
        </div>

        {swapSlotIdx !== null && selectedPhotos[swapSlotIdx] && (
          <div
            id="mkt-slot-swap-banner"
            className="text-xs font-bold text-sky-200 bg-sky-950/60 border border-sky-400/60 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              Slot selezionato: <strong className="text-white">#{swapSlotIdx + 1}</strong> (
              {selectedPhotos[swapSlotIdx].label}) — clicca una foto del catalogo per sostituirla
            </span>
          </div>
        )}

        {swapFeedback && (
          <div
            id="mkt-slot-swap-feedback"
            className="text-xs font-bold text-emerald-200 bg-emerald-950/60 border border-emerald-500/60 rounded-xl px-3 py-2 flex items-center gap-1.5"
          >
            <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{swapFeedback}</span>
          </div>
        )}

        {/* Active 8 thumbnails */}
        {selectedPhotos.length === 0 ? (
          <p className="text-[11px] text-amber-300/90 bg-amber-950/30 border border-amber-700/40 rounded-xl px-3 py-2">
            Nessuna foto selezionata: l&apos;annuncio verrà creato solo con testo (puoi sempre aggiungerle dopo).
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {selectedPhotos.map((photo, idx) => {
              const isSwapTarget = swapSlotIdx === idx;
              const isPreviewActive = idx === safeThumbIdx;
              return (
                <button
                  key={photo.id}
                  id={`mkt-active-slot-${idx + 1}`}
                  type="button"
                  onClick={() => handleSlotClick(idx)}
                  className={`group relative rounded-xl overflow-hidden border-2 text-left transition-all ${
                    isSwapTarget
                      ? 'border-sky-400 ring-2 ring-sky-400/70 scale-[1.01]'
                      : isPreviewActive
                      ? 'border-amber-400 ring-2 ring-amber-400/40'
                      : 'border-stone-700 hover:border-sky-400/60'
                  }`}
                >
                  <img
                    src={photo.url}
                    alt={photo.label}
                    className="w-full aspect-square object-cover"
                  />
                  <span
                    className={`absolute top-1.5 left-1.5 text-xs font-black px-2 py-0.5 rounded-md shadow ${
                      isSwapTarget
                        ? 'bg-sky-400 text-stone-950'
                        : 'bg-amber-500 text-stone-950'
                    }`}
                  >
                    {isSwapTarget ? `#${idx + 1} · SOSTITUISCI` : `#${idx + 1}`}
                  </span>
                  <span className="absolute top-1.5 right-1.5 bg-emerald-600 text-white text-sm sm:text-base font-black px-2.5 py-0.5 rounded-md shadow">
                    {photo.priceThb} ฿
                  </span>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/80 to-transparent px-2.5 py-2 leading-snug">
                    <div className="text-sm sm:text-base font-black text-amber-300 leading-snug">
                      🇹🇭 {photo.labelTh}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white leading-snug">
                      🇮🇹 {photo.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* 5-Category Swappable Gallery (zero beverages, zero desserts, zero sold-out) */}
        {showGallery && (
          <div
            id="mkt-photo-picker-gallery"
            className="bg-stone-900 border border-stone-700 rounded-2xl p-3 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-stone-400">
                {swapSlotIdx !== null ? (
                  <>
                    Modalità sostituzione attiva per <strong className="text-sky-300">Slot #{swapSlotIdx + 1}</strong>: clicca un piatto non ancora usato. Le modifiche restano in bozza finché non confermi l&apos;invio.
                  </>
                ) : (
                  <>
                    Solo le <strong>5 categorie ammesse</strong> (niente bevande, dessert o piatti sold out). Clicca uno degli 8 slot sopra per sostituirlo al volo, oppure togli/aggiungi foto (max <strong>8</strong>).
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={handleAutoBalance}
                className="text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-stone-700 px-2.5 py-1 rounded-lg"
              >
                Auto-selezione equilibrata (8)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  id="mkt-photo-search-input"
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cerca piatto (es. focaccia, lasagna, margherita, burger...)"
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['ALL', ...ALLOWED_AD_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    id={`mkt-cat-filter-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                      activeCategory === cat
                        ? 'bg-amber-500 text-stone-950 border-amber-400'
                        : 'bg-stone-950 text-stone-300 border-stone-700 hover:border-stone-500'
                    }`}
                  >
                    {cat === 'ALL'
                      ? `Tutte (${eligibleDishes.length})`
                      : `${cat} (${countsByCategory[cat]})`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[520px] overflow-y-auto pr-1">
              {filteredGallery.map((photo) => {
                const usedSlotIdx = selectedPhotos.findIndex((p) => p.id === photo.id);
                const isSelected = usedSlotIdx !== -1 || selectedPhotoIds.includes(photo.id);
                const inSwapMode = swapSlotIdx !== null;
                const disabled = inSwapMode
                  ? isSelected
                  : !isSelected && selectedPhotoIds.length >= MAX_AD_PHOTOS;
                const tier = TIER_LABEL[getDishPriceTier(photo.priceThb)];
                return (
                  <button
                    key={photo.id}
                    id={`mkt-photo-opt-${photo.id}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleCatalogPhotoClick(photo)}
                    className={`relative rounded-xl overflow-hidden border text-left transition-all ${
                      isSelected
                        ? inSwapMode
                          ? 'border-stone-700 opacity-50 cursor-not-allowed'
                          : 'border-emerald-400 ring-2 ring-emerald-400/40'
                        : disabled
                        ? 'border-stone-800 opacity-45 cursor-not-allowed'
                        : inSwapMode
                        ? 'border-sky-700/70 hover:border-sky-400 hover:ring-2 hover:ring-sky-400/40'
                        : 'border-stone-700 hover:border-amber-400'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.label}
                      loading="lazy"
                      className="w-full aspect-square object-cover"
                    />
                    <span className="absolute top-1.5 left-1.5 bg-emerald-600 text-white text-sm font-black px-2 py-0.5 rounded-md shadow">
                      {photo.priceThb} ฿
                    </span>
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 bg-emerald-500 text-stone-950 text-[10px] font-black rounded-full px-2 py-0.5 shadow">
                        <Check className="w-3 h-3" />
                        <span>{usedSlotIdx !== -1 ? `Già in uso #${usedSlotIdx + 1}` : 'Già in uso'}</span>
                      </span>
                    )}
                    <div className="bg-stone-950/95 px-2.5 py-2 space-y-1">
                      <div className="text-sm font-bold text-amber-300 leading-snug">
                        🇹🇭 {photo.labelTh}
                      </div>
                      <div className="text-xs font-semibold text-white leading-snug">
                        🇮🇹 {photo.label}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                        <span className="text-[10.5px] text-stone-400">{photo.category}</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${tier.cls}`}>
                          {tier.text}
                        </span>
                      </div>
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
            <div className="font-bold text-emerald-300">
              Parole cercate ({group.langLabel} · solo EXACT &amp; PHRASE)
            </div>
            <div className="flex flex-wrap gap-1">
              {group.keywords.map((kw) => (
                <span
                  key={`${kw.matchType}-${kw.text}`}
                  className={`px-2 py-0.5 rounded-lg border ${
                    kw.matchType === 'EXACT'
                      ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200 font-semibold'
                      : 'bg-sky-950/50 border-sky-700/40 text-sky-200'
                  }`}
                >
                  {kw.matchType === 'EXACT' ? `[${kw.text}]` : `"${kw.text}"`}
                </span>
              ))}
            </div>
            <div className="text-[10.5px] text-stone-400 pt-1">
              Orari attivi: <strong className="text-stone-200">{AD_SCHEDULE_SUMMARY.activeStart}–{AD_SCHEDULE_SUMMARY.activeEnd}</strong> ({AD_SCHEDULE_SUMMARY.daysLabel})
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-red-300">{CLEAN_AD_NEGATIVES.length} Parole Negative EN + TH (bloccate)</div>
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
