import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Images,
  Loader2,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  LiveGoogleAdsAd,
  LiveGoogleAdsAdGroup,
  LiveGoogleAdsCampaign,
  LiveGoogleAdsCriterion,
  LiveGoogleAdsImageAsset,
  LiveGoogleAdsKeyword,
  MarketingCampaign,
} from '../types';
import {
  CLEAN_AD_NEGATIVES,
  CURATED_PIZZA_PASTA_PHOTOS,
  convertImageUrlToSquareJpegBase64,
  selectBalancedEightDishes,
  sortAlternatingCategories,
} from '../data/cleanCampaignPreset';
import { GoogleAdPreviewCard } from './GoogleAdPreviewCard';

const STARTER_NEGATIVE_KEYWORDS = CLEAN_AD_NEGATIVES;

function formatThb(value: number): string {
  return `${Math.round(value).toLocaleString('it-IT')} ฿`;
}

const DAY_LABELS_IT: Record<string, string> = {
  MONDAY: 'Lun',
  TUESDAY: 'Mar',
  WEDNESDAY: 'Mer',
  THURSDAY: 'Gio',
  FRIDAY: 'Ven',
  SATURDAY: 'Sab',
  SUNDAY: 'Dom',
};

const MINUTE_MAP: Record<string, string> = {
  ZERO: '00',
  FIFTEEN: '15',
  THIRTY: '30',
  FORTY_FIVE: '45',
};

function getApprovalBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case 'APPROVED':
      return {
        label: 'Approvato',
        cls: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50',
      };
    case 'APPROVED_LIMITED':
      return {
        label: 'Approvato (limitato)',
        cls: 'bg-amber-950/60 text-amber-300 border-amber-700/50',
      };
    case 'DISAPPROVED':
      return {
        label: 'Non approvato',
        cls: 'bg-red-950/60 text-red-300 border-red-700/50',
      };
    case 'AREA_OF_INTEREST_ONLY':
      return {
        label: 'Revisione area',
        cls: 'bg-sky-950/60 text-sky-300 border-sky-700/50',
      };
    default:
      return {
        label: 'In revisione',
        cls: 'bg-amber-950/60 text-amber-300 border-amber-700/50',
      };
  }
}

interface LiveCampaignPreviewSectionProps {
  campaignId: string;
  ads: LiveGoogleAdsAd[];
  images: LiveGoogleAdsImageAsset[];
  keywords: LiveGoogleAdsKeyword[];
  criteria: LiveGoogleAdsCriterion[];
  defaultOpen: boolean;
}

function LiveCampaignPreviewSection({
  campaignId,
  ads,
  images,
  keywords,
  criteria,
  defaultOpen,
}: LiveCampaignPreviewSectionProps) {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  const [selectedAdIdx, setSelectedAdIdx] = useState<number>(0);
  const [comboIdx, setComboIdx] = useState<number>(0);
  const [activeImgIdx, setActiveImgIdx] = useState<number>(0);

  const safeAdIdx = ads.length > 0 ? selectedAdIdx % ads.length : 0;
  const activeAd = ads[safeAdIdx] || null;
  const safeImgIdx = images.length > 0 ? activeImgIdx % images.length : 0;
  const activeImg = images[safeImgIdx] || null;

  const proxCircles = criteria.filter((c) => c.type === 'PROXIMITY' && c.radiusKm);
  const scheduleEntries = criteria.filter((c) => c.type === 'AD_SCHEDULE' && c.schedule);
  const groupKeywords = activeAd
    ? keywords.filter((k) => k.adGroupId === activeAd.adGroupId)
    : keywords;

  const approval = getApprovalBadge(activeAd?.approvalStatus || 'UNKNOWN');
  const displayUrl = (() => {
    const base = activeAd?.finalUrls?.[0] || 'https://www.flowerpowerpizza.com';
    const cleanBase = base.split('?')[0].replace(/\/$/, '');
    const parts = [cleanBase];
    if (activeAd?.path1) parts.push(activeAd.path1);
    if (activeAd?.path2) parts.push(activeAd.path2);
    return parts.join(' › ');
  })();

  const hCount = activeAd?.headlines.length || 0;
  const dCount = activeAd?.descriptions.length || 0;
  const h1 = hCount > 0 ? activeAd!.headlines[comboIdx % hCount] : '';
  const h2 = hCount > 1 ? activeAd!.headlines[(comboIdx + 1) % hCount] : '';
  const h3 = hCount > 2 ? activeAd!.headlines[(comboIdx + 2) % hCount] : '';
  const d1 = dCount > 0 ? activeAd!.descriptions[comboIdx % dCount] : '';
  const d2 = dCount > 1 ? activeAd!.descriptions[(comboIdx + 1) % dCount] : '';

  return (
    <div
      id={`mkt-live-preview-${campaignId}`}
      className="pt-3 border-t border-stone-800 space-y-3"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex flex-wrap items-center justify-between gap-2 text-left"
      >
        <span className="inline-flex items-center gap-2 text-xs font-black text-amber-300">
          <Eye className="w-4 h-4" />
          <span>Anteprima Live Online</span>
          <span className="text-[10.5px] font-semibold text-stone-400">
            ({ads.length} annunci · {images.length} foto · {keywords.length} parole chiave)
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="space-y-4">
          {ads.length === 0 && images.length === 0 ? (
            <p className="text-xs text-stone-400 bg-stone-900/70 border border-stone-800 rounded-xl px-3 py-2">
              Nessun annuncio RSA o immagine restituiti per questa campagna. Premi{' '}
              <strong>Carica Stato Live da Google Ads</strong> per aggiornare.
            </p>
          ) : (
            <>
              {ads.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ads.map((ad, idx) => (
                        <button
                          key={`${ad.adGroupId}-${idx}`}
                          type="button"
                          onClick={() => {
                            setSelectedAdIdx(idx);
                            setComboIdx(0);
                          }}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                            idx === safeAdIdx
                              ? 'bg-amber-500 text-stone-950 border-amber-400'
                              : 'bg-stone-900 text-stone-300 border-stone-700 hover:border-stone-500'
                          }`}
                        >
                          {ad.adGroupName || `Gruppo ${idx + 1}`}
                        </button>
                      ))}
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${approval.cls}`}
                      >
                        {approval.label}
                      </span>
                    </div>
                    {hCount > 3 && (
                      <button
                        type="button"
                        onClick={() => setComboIdx((i) => i + 1)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold bg-stone-900 hover:bg-stone-800 text-sky-300 border border-stone-700 px-2.5 py-1 rounded-lg"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Cambia combinazione</span>
                      </button>
                    )}
                  </div>

                  {/* Realistic light-mode Google SERP card built strictly from live Google Ads data */}
                  {activeAd && (
                    <div className="max-w-xl bg-white text-[#202124] rounded-2xl p-4 shadow-lg border border-stone-200 space-y-2">
                      <div className="text-[11px] font-bold text-[#202124]">Sponsorizzato</div>
                      <div className="flex items-center gap-2.5">
                        <img
                          src="/flower-power-pizza-logo-160.png"
                          alt="Flower Power Pizza"
                          className="w-7 h-7 rounded-full border border-stone-200 object-cover flex-shrink-0"
                        />
                        <div className="min-w-0 leading-tight">
                          <div className="text-[13px] font-medium text-[#202124]">
                            Flower Power Pizza
                          </div>
                          <div className="text-[11px] text-[#4d5156] truncate">{displayUrl}</div>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 pt-0.5">
                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 className="text-[16.5px] leading-snug font-normal text-[#1a0dab]">
                            {[h1, h2, h3].filter(Boolean).join(' | ')}
                          </h4>
                          <p className="text-[12.5px] leading-relaxed text-[#4d5156]">
                            {[d1, d2].filter(Boolean).join(' ')}
                          </p>
                        </div>
                        {activeImg && (
                          <div className="relative flex-shrink-0 w-[88px] h-[88px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                            <img
                              src={activeImg.url}
                              alt={activeImg.name}
                              className="w-full h-full object-cover"
                            />
                            {images.length > 1 && (
                              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1 py-0.5">
                                <button
                                  type="button"
                                  aria-label="Foto live precedente"
                                  onClick={() =>
                                    setActiveImgIdx(
                                      (safeImgIdx - 1 + images.length) % images.length
                                    )
                                  }
                                  className="text-white hover:text-amber-300"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-[9px] font-bold text-white">
                                  {safeImgIdx + 1}/{images.length}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Foto live successiva"
                                  onClick={() => setActiveImgIdx((safeImgIdx + 1) % images.length)}
                                  className="text-white hover:text-amber-300"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live AD_IMAGE grid */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
                  <Images className="w-4 h-4 text-amber-400" />
                  <span>Foto Live su Google Ads ({images.length})</span>
                </div>
                {images.length === 0 ? (
                  <p className="text-[11px] text-amber-300/90 bg-amber-950/30 border border-amber-700/40 rounded-xl px-3 py-2">
                    Nessuna foto (AD_IMAGE) risulta collegata a questa campagna su Google Ads.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {images.map((img, idx) => (
                      <button
                        key={`${img.resourceName}-${idx}`}
                        type="button"
                        onClick={() => setActiveImgIdx(idx)}
                        className={`relative rounded-xl overflow-hidden border text-left transition-all bg-stone-900 ${
                          idx === safeImgIdx
                            ? 'border-amber-400 ring-2 ring-amber-400/40'
                            : 'border-stone-700 hover:border-stone-500'
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          loading="lazy"
                          className="w-full aspect-square object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2 py-1.5 leading-tight">
                          <div className="text-[10.5px] font-bold text-white truncate">
                            {img.name || `Foto #${idx + 1}`}
                          </div>
                          {img.width > 0 && img.height > 0 && (
                            <div className="text-[9.5px] text-stone-300">
                              {img.width}×{img.height}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Collapsible full live details */}
              <details className="bg-stone-900/70 border border-stone-800 rounded-xl px-3 py-2 text-xs">
                <summary className="cursor-pointer font-bold text-stone-200 select-none">
                  Dettagli completi live su Google ({activeAd?.headlines.length || 0} titoli ·{' '}
                  {activeAd?.descriptions.length || 0} descrizioni · {groupKeywords.length} parole chiave ·{' '}
                  {proxCircles.length} zone GPS · {scheduleEntries.length} fasce orarie)
                </summary>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  {activeAd && (
                    <>
                      <div className="space-y-1">
                        <div className="font-bold text-amber-300">
                          Titoli live ({activeAd.adGroupName})
                        </div>
                        <ul className="space-y-0.5 text-stone-300 list-disc pl-4">
                          {activeAd.headlines.map((h, i) => (
                            <li key={`${i}-${h}`}>{h}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-1">
                        <div className="font-bold text-amber-300">
                          Descrizioni live ({activeAd.adGroupName})
                        </div>
                        <ul className="space-y-1 text-stone-300 list-disc pl-4">
                          {activeAd.descriptions.map((d, i) => (
                            <li key={`${i}-${d}`}>{d}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                  <div className="space-y-1">
                    <div className="font-bold text-emerald-300">
                      Parole chiave attive ({groupKeywords.length})
                    </div>
                    {groupKeywords.length === 0 ? (
                      <p className="text-stone-400">Nessuna parola chiave positiva.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {groupKeywords.map((kw, i) => (
                          <span
                            key={`${kw.adGroupId}-${kw.text}-${i}`}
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
                    )}
                  </div>
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="font-bold text-violet-300 inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Zone GPS live ({proxCircles.length})</span>
                      </div>
                      {proxCircles.length === 0 ? (
                        <p className="text-stone-400">Nessun cerchio GPS.</p>
                      ) : (
                        <ul className="space-y-0.5 text-stone-300">
                          {proxCircles.map((p, i) => (
                            <li key={`${p.resourceName}-${i}`}>
                              • Raggio <strong>{p.radiusKm} km</strong>{' '}
                              {p.lat && p.lng ? `(${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold text-sky-300 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Orari attivi live ({scheduleEntries.length})</span>
                      </div>
                      {scheduleEntries.length === 0 ? (
                        <p className="text-stone-400">Nessuna fascia oraria (attiva 24h).</p>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {scheduleEntries.map((s, i) => {
                            const sc = s.schedule!;
                            const day = DAY_LABELS_IT[sc.dayOfWeek] || sc.dayOfWeek;
                            const start = `${String(sc.startHour).padStart(2, '0')}:${MINUTE_MAP[sc.startMinute] || '00'}`;
                            const end = `${String(sc.endHour).padStart(2, '0')}:${MINUTE_MAP[sc.endMinute] || '00'}`;
                            return (
                              <span
                                key={`${s.resourceName}-${i}`}
                                className="px-2 py-0.5 rounded-lg border border-sky-700/40 bg-sky-950/40 text-sky-200"
                              >
                                {day} {start}–{end}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </details>
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface GoogleAdsRemotePanelProps {
  liveCampaigns: LiveGoogleAdsCampaign[];
  liveAdGroups: LiveGoogleAdsAdGroup[];
  liveCriteria: LiveGoogleAdsCriterion[];
  liveAds?: LiveGoogleAdsAd[];
  liveImages?: LiveGoogleAdsImageAsset[];
  liveKeywords?: LiveGoogleAdsKeyword[];
  localCampaigns: MarketingCampaign[];
  soldOutDishIds?: string[];
  busyAction: string | null;
  onInspectLive: () => Promise<void>;
  onCreateCleanCampaign: (payload: {
    name: string;
    dailyBudgetThb: number;
    maxCpcThb: number;
    useDefaultSurgicalZones: boolean;
    selectedImages?: Array<{ name: string; base64Jpeg: string }>;
  }) => Promise<void>;
  onMutateLive: (payload: {
    campaignResourceName: string;
    budgetResourceName?: string;
    rename?: string;
    status?: 'PAUSED' | 'ENABLED';
    dailyBudgetThb?: number;
    maxCpcThb?: number;
    hardenSettings?: boolean;
    remove?: boolean;
  }) => Promise<void>;
  onAddNegatives: (campaignResourceName: string, keywords: string[]) => Promise<void>;
  onSeedPositiveKeywords?: (campaignResourceName: string) => Promise<void>;
  onAttachImages?: (
    campaignResourceName: string,
    selectedImages: Array<{ name: string; base64Jpeg: string }>
  ) => Promise<{ ok: boolean; text: string }>;
  onSeedLocalStarters: () => Promise<void>;
  onDeleteLocalCampaign: (camp: MarketingCampaign) => Promise<void>;
}

export function GoogleAdsRemotePanel({
  liveCampaigns,
  liveAdGroups,
  liveCriteria,
  liveAds = [],
  liveImages = [],
  liveKeywords = [],
  localCampaigns,
  soldOutDishIds = [],
  busyAction,
  onInspectLive,
  onCreateCleanCampaign,
  onMutateLive,
  onAddNegatives,
  onSeedPositiveKeywords,
  onAttachImages,
  onSeedLocalStarters,
  onDeleteLocalCampaign,
}: GoogleAdsRemotePanelProps) {
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [cpcDrafts, setCpcDrafts] = useState<Record<string, string>>({});
  const [customNegative, setCustomNegative] = useState<string>('');
  const [cleanName, setCleanName] = useState<string>('ranong_unified_search');
  const [cleanBudget, setCleanBudget] = useState<string>('66');
  const [cleanMaxCpc, setCleanMaxCpc] = useState<string>('5');
  const [useSurgicalZones, setUseSurgicalZones] = useState<boolean>(true);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>(() =>
    selectBalancedEightDishes(CURATED_PIZZA_PASTA_PHOTOS, soldOutDishIds).map((p) => p.id)
  );
  const [preparingImages, setPreparingImages] = useState<boolean>(false);
  const [attachResult, setAttachResult] = useState<{ campaignId: string; ok: boolean; text: string } | null>(null);

  const primaryCampaign = liveCampaigns[0];
  const existingNegatives = liveCriteria.filter(
    (c) =>
      c.type === 'KEYWORD' &&
      c.negative &&
      c.keywordText &&
      (!primaryCampaign || c.campaignId === primaryCampaign.id)
  );

  return (
    <div className="space-y-5">
      {/* Clean Campaign Builder (always creates PAUSED) */}
      <section
        id="mkt-clean-campaign-builder"
        className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <Rocket className="w-5 h-5 text-amber-400" />
              Crea Campagna Pulita{' '}
              <span className="text-amber-300">{cleanName || 'ranong_unified_search'}</span>{' '}
              <span className="text-[10px] font-black bg-amber-500/15 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">
                IN PAUSA · 0 ฿
              </span>
            </h2>
            <p className="text-xs text-stone-400 max-w-2xl">
              Costruisce da zero su Google Ads (<strong>734-924-9864</strong>) una campagna Ricerca pulita, bilingue (EN + TH), blindata e già pronta con link <strong>GOOGLE10</strong>. Resta <strong>ferma in pausa</strong> finché non decidi tu di accenderla.
            </p>
          </div>
          <button
            id="mkt-btn-create-clean-campaign"
            type="button"
            disabled={busyAction !== null || preparingImages || !cleanName.trim()}
            onClick={() => {
              const name = cleanName.trim() || 'ranong_unified_search';
              const dailyBudgetThb = Math.max(10, Number(cleanBudget) || 66);
              const maxCpcThb = Math.max(1, Number(cleanMaxCpc) || 5);
              const photoCount = selectedPhotoIds.length;
              setConfirmAction({
                title: 'Creare Nuova Campagna Pulita (IN PAUSA)?',
                message: `Verrà creata "${name}" su Google Ads (734-924-9864) con tetto ${dailyBudgetThb} ฿/giorno (max ${maxCpcThb} ฿/clic), 2 gruppi annunci EN + TH (12 EN + 10 TH in EXACT/PHRASE), ${photoCount} foto reali, orari 10:30-21:00, 3 cerchi GPS chirurgici, ${STARTER_NEGATIVE_KEYWORDS.length} parole negative (EN+TH) e link GOOGLE10. Stato iniziale: IN PAUSA (spesa 0 ฿).`,
                onConfirm: async () => {
                  let selectedImages: Array<{ name: string; base64Jpeg: string }> = [];
                  if (photoCount > 0) {
                    setPreparingImages(true);
                    try {
                      const chosen = sortAlternatingCategories(
                        selectedPhotoIds
                          .map((id) => CURATED_PIZZA_PASTA_PHOTOS.find((p) => p.id === id))
                          .filter((p): p is NonNullable<typeof p> => Boolean(p))
                      );
                      const converted = await Promise.all(
                        chosen.map(async (p) => {
                          const base64Jpeg = await convertImageUrlToSquareJpegBase64(p.url, 800, 0.85);
                          return base64Jpeg ? { name: `FP_${p.id}`, base64Jpeg } : null;
                        })
                      );
                      selectedImages = converted.filter(
                        (item): item is { name: string; base64Jpeg: string } => Boolean(item)
                      );
                    } finally {
                      setPreparingImages(false);
                    }
                  }
                  await onCreateCleanCampaign({
                    name,
                    dailyBudgetThb,
                    maxCpcThb,
                    useDefaultSurgicalZones: useSurgicalZones,
                    selectedImages,
                  });
                },
              });
            }}
            className="inline-flex items-center gap-2 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2.5 rounded-xl disabled:opacity-50"
          >
            {busyAction === 'create-clean' || preparingImages ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Rocket className="w-4 h-4" />
            )}
            <span>
              {preparingImages ? 'Preparo foto...' : 'Crea Campagna Pulita (IN PAUSA)'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-stone-400">Nome campagna</span>
            <input
              id="mkt-clean-name-input"
              type="text"
              value={cleanName}
              onChange={(e) => setCleanName(e.target.value)}
              className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-stone-400">
              Budget giornaliero (฿) · ≈ {formatThb((Number(cleanBudget) || 0) * 30)}/mese
            </span>
            <input
              id="mkt-clean-budget-input"
              type="number"
              min={10}
              step={1}
              value={cleanBudget}
              onChange={(e) => setCleanBudget(e.target.value)}
              className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-stone-400">Offerta Max CPC (฿/clic)</span>
            <input
              id="mkt-clean-cpc-input"
              type="number"
              min={1}
              step={1}
              value={cleanMaxCpc}
              onChange={(e) => setCleanMaxCpc(e.target.value)}
              className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs font-bold text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded border border-emerald-700/50 bg-emerald-950/50 text-emerald-300 font-semibold">
            Solo Ricerca (Display OFF)
          </span>
          <span className="px-2 py-0.5 rounded border border-emerald-700/50 bg-emerald-950/50 text-emerald-300 font-semibold">
            Solo Presenza Fisica
          </span>
          <span className="px-2 py-0.5 rounded border border-sky-700/50 bg-sky-950/50 text-sky-300 font-semibold">
            Orari 10:30–21:00
          </span>
          <span className="px-2 py-0.5 rounded border border-violet-700/50 bg-violet-950/50 text-violet-300 font-semibold">
            3 Cerchi GPS (5km · 2km · 1.5km)
          </span>
          <span className="px-2 py-0.5 rounded border border-amber-700/50 bg-amber-950/50 text-amber-300 font-semibold">
            2 Gruppi EN + TH
          </span>
          <span className="px-2 py-0.5 rounded border border-red-700/50 bg-red-950/50 text-red-300 font-semibold">
            {STARTER_NEGATIVE_KEYWORDS.length} Negative EN+TH
          </span>
          <span className="px-2 py-0.5 rounded border border-fuchsia-700/50 bg-fuchsia-950/50 text-fuchsia-300 font-semibold">
            Link GOOGLE10 (-10%)
          </span>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
          <input
            type="checkbox"
            checked={useSurgicalZones}
            onChange={(e) => setUseSurgicalZones(e.target.checked)}
            className="accent-amber-500 w-4 h-4"
          />
          <span>
            Usa i <strong>3 cerchi chirurgici definitivi di Ranong</strong> (Ristorante/Hot Springs/Bus 5 km · Moli Tai Kak/Speedboat/Immigration 2 km · Aeroporto UNN 1.5 km)
          </span>
        </label>

        {/* Realistic Google Search Ad Preview & Interactive Balanced Dish Picker */}
        <GoogleAdPreviewCard
          selectedPhotoIds={selectedPhotoIds}
          soldOutDishIds={soldOutDishIds}
          onChangeSelectedPhotoIds={setSelectedPhotoIds}
        />
      </section>

      {/* Live Google Ads Remote Control */}
      <section
        id="mkt-remote-live-section"
        className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Telecomando Live Google Ads (734-924-9864)
            </h2>
            <p className="text-xs text-stone-400">
              Nessuna campagna viene mai attivata da sola: ogni modifica richiede la tua conferma esplicita.
            </p>
          </div>
          <button
            id="mkt-btn-inspect-live-ads"
            type="button"
            disabled={busyAction !== null}
            onClick={() => void onInspectLive()}
            className="inline-flex items-center gap-2 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl disabled:opacity-50"
          >
            {busyAction === 'inspect-ads' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>Carica Stato Live da Google Ads</span>
          </button>
        </div>

        {liveCampaigns.length === 0 ? (
          <div className="bg-stone-950/70 border border-stone-800 rounded-xl p-6 text-center text-xs text-stone-400">
            Nessuna campagna attiva o in pausa rilevata. Clicca{' '}
            <strong>Carica Stato Live da Google Ads</strong> per aggiornare, oppure usa il riquadro sopra per creare{' '}
            <strong>ranong_unified_search (IN PAUSA)</strong>.
          </div>
        ) : (
          <div className="space-y-4">
            {liveCampaigns.map((camp) => {
              const isEnabled = camp.status === 'ENABLED';
              const isHardened =
                !camp.targetContentNetwork &&
                !camp.targetSearchNetwork &&
                camp.positiveGeoTargetType === 'PRESENCE';
              const draftBudget = budgetDrafts[camp.id] ?? String(camp.dailyBudgetThb || 66);
              const campAdGroups = liveAdGroups.filter((ag) => ag.campaignId === camp.id);
              const campKeywords = liveKeywords.filter((k) => k.campaignId === camp.id);
              const campImages = liveImages.filter((img) => img.campaignId === camp.id);
              const groupCount = campAdGroups.length;
              const liveMaxCpc = campAdGroups.reduce((max, ag) => Math.max(max, ag.cpcBidThb || 0), 0);
              const draftCpc = cpcDrafts[camp.id] ?? String(liveMaxCpc > 0 ? liveMaxCpc : 5);

              return (
                <article
                  key={camp.id}
                  id={`mkt-live-camp-${camp.id}`}
                  className="bg-stone-950 border border-stone-700 rounded-2xl p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-black text-white">{camp.name}</h3>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                            isEnabled
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {isEnabled ? 'ATTIVA' : 'IN PAUSA (0 ฿)'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] pt-1">
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            !camp.targetContentNetwork
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                              : 'bg-red-950/60 text-red-300 border-red-700/50'
                          }`}
                        >
                          Display: {camp.targetContentNetwork ? 'ON (rischio spreco)' : 'OFF'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            !camp.targetSearchNetwork
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                              : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
                          }`}
                        >
                          Partner Ricerca: {camp.targetSearchNetwork ? 'ON' : 'OFF'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            camp.positiveGeoTargetType === 'PRESENCE'
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                              : 'bg-red-950/60 text-red-300 border-red-700/50'
                          }`}
                        >
                          Località: {camp.positiveGeoTargetType === 'PRESENCE' ? 'Solo Presenza' : 'Presenza + Interesse'}
                        </span>
                        <span className="px-2 py-0.5 rounded border border-stone-700 bg-stone-900 text-stone-300">
                          Gruppi annunci: {groupCount}
                        </span>
                        {liveMaxCpc > 0 && (
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${
                              liveMaxCpc <= 6
                                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                                : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
                            }`}
                          >
                            Max CPC: {liveMaxCpc} ฿
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {campImages.length === 0 && groupCount > 0 && onAttachImages && selectedPhotoIds.length > 0 && (
                        <button
                          id={`mkt-btn-attach-images-${camp.id}`}
                          type="button"
                          disabled={busyAction !== null || preparingImages}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Collegare le Foto (Test adGroupAssets:mutate)?',
                              message: `Carica le ${selectedPhotoIds.length} foto selezionate (800×800) e prova a collegarle a "${camp.name}" prima via campaignAssets:mutate e poi via adGroupAssets:mutate sui ${groupCount} gruppi annunci.`,
                              onConfirm: async () => {
                                setPreparingImages(true);
                                let selectedImages: Array<{ name: string; base64Jpeg: string }> = [];
                                try {
                                  const chosen = sortAlternatingCategories(
                                    selectedPhotoIds
                                      .map((id) => CURATED_PIZZA_PASTA_PHOTOS.find((p) => p.id === id))
                                      .filter((p): p is NonNullable<typeof p> => Boolean(p))
                                  );
                                  const converted = await Promise.all(
                                    chosen.map(async (p) => {
                                      const base64Jpeg = await convertImageUrlToSquareJpegBase64(p.url, 800, 0.85);
                                      return base64Jpeg ? { name: `FP_${p.id}`, base64Jpeg } : null;
                                    })
                                  );
                                  selectedImages = converted.filter(
                                    (item): item is { name: string; base64Jpeg: string } => Boolean(item)
                                  );
                                } finally {
                                  setPreparingImages(false);
                                }
                                const res = await onAttachImages(camp.resourceName, selectedImages);
                                setAttachResult({ campaignId: camp.id, ok: res.ok, text: res.text });
                              },
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-black bg-violet-600 hover:bg-violet-500 text-white px-3.5 py-2 rounded-xl disabled:opacity-50"
                        >
                          {preparingImages || busyAction === 'attach-images' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Images className="w-3.5 h-3.5" />
                          )}
                          <span>Collega {selectedPhotoIds.length} Foto (adGroupAssets)</span>
                        </button>
                      )}
                      {campKeywords.length === 0 && groupCount > 0 && onSeedPositiveKeywords && (
                        <button
                          id={`mkt-btn-seed-pos-kw-${camp.id}`}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Caricare le 22 Parole Chiave EN + TH?',
                              message: `Verranno aggiunte a "${camp.name}" le 12 parole chiave EN e 10 TH (solo EXACT e PHRASE, zero broad match). Se Google blocca 1-2 termini per policy, le altre verranno salvate lo stesso.`,
                              onConfirm: () => onSeedPositiveKeywords(camp.resourceName),
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-3.5 py-2 rounded-xl disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Carica Parole Chiave EN+TH (22)</span>
                        </button>
                      )}
                      {!isHardened && (
                        <button
                          id={`mkt-btn-harden-${camp.id}`}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Blinda Impostazioni Campagna',
                              message:
                                'Rinomina in "ranong_unified_search", disattiva Rete Display e Partner di ricerca, imposta "Solo Presenza Fisica" e fissa budget a 66 ฿/giorno (campagna ancora IN PAUSA).',
                              onConfirm: () =>
                                onMutateLive({
                                  campaignResourceName: camp.resourceName,
                                  budgetResourceName: camp.budgetResourceName,
                                  rename: 'ranong_unified_search',
                                  dailyBudgetThb: 66,
                                  hardenSettings: true,
                                }),
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-black bg-sky-600 hover:bg-sky-500 text-white px-3.5 py-2 rounded-xl"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Blinda in 1 Clic</span>
                        </button>
                      )}

                      <button
                        id={`mkt-btn-toggle-live-${camp.id}`}
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setConfirmAction({
                            title: isEnabled
                              ? 'Mettere in Pausa la Campagna?'
                              : 'ATTENZIONE: Attivare la Spesa Reale?',
                            message: isEnabled
                              ? `La campagna "${camp.name}" verrà fermata immediatamente (0 ฿ ulteriori).`
                              : `La campagna "${camp.name}" inizierà a mostrare annunci reali con tetto ${draftBudget} ฿/giorno sulla carta collegata.`,
                            onConfirm: () =>
                              onMutateLive({
                                campaignResourceName: camp.resourceName,
                                status: isEnabled ? 'PAUSED' : 'ENABLED',
                              }),
                          })
                        }
                        className={`inline-flex items-center gap-1.5 text-xs font-black px-3.5 py-2 rounded-xl ${
                          isEnabled
                            ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {isEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{isEnabled ? 'Metti in Pausa' : 'Attiva Campagna'}</span>
                      </button>

                      <button
                        id={`mkt-btn-remove-live-${camp.id}`}
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setConfirmAction({
                            title: 'Rimuovere Definitivamente la Campagna?',
                            message: `La campagna "${camp.name}" verrà rimossa definitivamente su Google Ads (azione irreversibile, spesa futura 0 ฿).`,
                            onConfirm: () =>
                              onMutateLive({
                                campaignResourceName: camp.resourceName,
                                remove: true,
                              }),
                          })
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-900 hover:bg-red-950/70 text-stone-400 hover:text-red-300 border border-stone-700 hover:border-red-700/50 px-3 py-2 rounded-xl"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Rimuovi</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline persistent result for adGroupAssets:mutate test */}
                  {attachResult && attachResult.campaignId === camp.id && (
                    <div
                      id={`mkt-attach-result-${camp.id}`}
                      className={`text-xs font-semibold rounded-xl px-3 py-2 border leading-relaxed break-words ${
                        attachResult.ok
                          ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                          : 'bg-red-950/60 border-red-500/60 text-red-200'
                      }`}
                    >
                      {attachResult.text}
                    </div>
                  )}

                  {/* Daily Budget Editor */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-stone-800">
                    <label
                      htmlFor={`mkt-live-budget-${camp.id}`}
                      className="text-xs font-bold text-stone-400"
                    >
                      Budget giornaliero (฿):
                    </label>
                    <input
                      id={`mkt-live-budget-${camp.id}`}
                      type="number"
                      min={10}
                      step={1}
                      value={draftBudget}
                      onChange={(e) =>
                        setBudgetDrafts((prev) => ({ ...prev, [camp.id]: e.target.value }))
                      }
                      className="w-24 bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1 text-xs font-bold text-white"
                    />
                    <span className="text-[11px] text-stone-500">
                      ≈ {formatThb((Number(draftBudget) || 0) * 30)} / mese
                    </span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setConfirmAction({
                          title: 'Aggiornare Budget Giornaliero?',
                          message: `Nuovo tetto giornaliero per "${camp.name}": ${draftBudget} ฿/giorno.`,
                          onConfirm: () =>
                            onMutateLive({
                              campaignResourceName: camp.resourceName,
                              budgetResourceName: camp.budgetResourceName,
                              dailyBudgetThb: Number(draftBudget) || 66,
                            }),
                        })
                      }
                      className="text-xs font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-1 rounded-lg"
                    >
                      Aggiorna Budget
                    </button>

                    <span className="hidden sm:inline text-stone-700 mx-1">|</span>

                    <label
                      htmlFor={`mkt-live-cpc-${camp.id}`}
                      className="text-xs font-bold text-stone-400"
                    >
                      Max CPC (฿/clic):
                    </label>
                    <input
                      id={`mkt-live-cpc-${camp.id}`}
                      type="number"
                      min={1}
                      step={0.5}
                      value={draftCpc}
                      onChange={(e) =>
                        setCpcDrafts((prev) => ({ ...prev, [camp.id]: e.target.value }))
                      }
                      className="w-20 bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1 text-xs font-bold text-white"
                    />
                    <button
                      id={`mkt-btn-update-cpc-${camp.id}`}
                      type="button"
                      disabled={busyAction !== null || groupCount === 0}
                      onClick={() => {
                        const targetCpc = Math.max(1, Number(draftCpc) || 5);
                        setConfirmAction({
                          title: 'Aggiornare Max CPC su tutti i Gruppi Annunci?',
                          message: `Il tetto massimo per clic di tutti i gruppi annunci di "${camp.name}" verrà impostato a ${targetCpc} ฿ (${Math.round(targetCpc * 1_000_000).toLocaleString('it-IT')} micros). La campagna resta nello stato attuale.`,
                          onConfirm: () =>
                            onMutateLive({
                              campaignResourceName: camp.resourceName,
                              maxCpcThb: targetCpc,
                            }),
                        });
                      }}
                      className="text-xs font-bold bg-stone-800 hover:bg-stone-700 text-sky-300 border border-stone-700 px-3 py-1 rounded-lg disabled:opacity-50"
                    >
                      Aggiorna Max CPC
                    </button>
                  </div>

                  {/* Live Campaign Preview (pulled strictly from Google Ads API) */}
                  <LiveCampaignPreviewSection
                    campaignId={camp.id}
                    ads={liveAds.filter((a) => a.campaignId === camp.id)}
                    images={liveImages.filter((img) => img.campaignId === camp.id)}
                    keywords={liveKeywords.filter((kw) => kw.campaignId === camp.id)}
                    criteria={liveCriteria.filter((c) => c.campaignId === camp.id)}
                    defaultOpen={camp.id === primaryCampaign?.id}
                  />
                </article>
              );
            })}

            {/* Negative Keywords Manager */}
            {primaryCampaign && (
              <div className="bg-stone-950/70 border border-stone-800 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <Ban className="w-4 h-4 text-red-400" />
                      Parole Chiave Negative Anti-Spreco ({existingNegatives.length})
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      Bloccano click inutili (ricette, lavori, altre città) prima ancora che ti vengano addebitati.
                    </p>
                  </div>
                  <button
                    id="mkt-btn-add-starter-negatives"
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      setConfirmAction({
                        title: `Aggiungere ${STARTER_NEGATIVE_KEYWORDS.length} Parole Negative (EN+TH)?`,
                        message: `Verranno aggiunte a "${primaryCampaign.name}": ${STARTER_NEGATIVE_KEYWORDS.join(', ')}.`,
                        onConfirm: () =>
                          onAddNegatives(primaryCampaign.resourceName, STARTER_NEGATIVE_KEYWORDS),
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-bold bg-red-950/70 hover:bg-red-900/80 text-red-200 border border-red-700/50 px-3 py-1.5 rounded-xl"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Carica {STARTER_NEGATIVE_KEYWORDS.length} Negative EN+TH</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    id="mkt-custom-negative-input"
                    type="text"
                    value={customNegative}
                    onChange={(e) => setCustomNegative(e.target.value)}
                    placeholder="Es. gratis, lavoro, bangkok..."
                    className="flex-1 min-w-[180px] bg-stone-900 border border-stone-700 rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    id="mkt-btn-add-custom-negative"
                    type="button"
                    disabled={busyAction !== null || !customNegative.trim()}
                    onClick={() => {
                      const kw = customNegative.trim();
                      setCustomNegative('');
                      void onAddNegatives(primaryCampaign.resourceName, [kw]);
                    }}
                    className="text-xs font-bold bg-stone-800 hover:bg-stone-700 text-stone-100 px-3.5 py-1.5 rounded-xl disabled:opacity-50"
                  >
                    Blocca Parola
                  </button>
                </div>

                {existingNegatives.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {existingNegatives.map((n) => (
                      <span
                        key={n.resourceName}
                        className="text-[11px] bg-red-950/40 text-red-200 border border-red-800/40 px-2 py-0.5 rounded-lg"
                      >
                        − {n.keywordText}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Local Strategy Drafts */}
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white">Bozze Strategiche Locali (Supabase)</h3>
          {localCampaigns.length === 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onSeedLocalStarters()}
              className="text-xs font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-1.5 rounded-xl"
            >
              Carica 3 Bozze Starter (2.000 ฿)
            </button>
          )}
        </div>
        {localCampaigns.length === 0 ? (
          <p className="text-xs text-stone-400">Nessuna bozza locale salvata.</p>
        ) : (
          <div className="fp-mkt-cards-grid">
            {localCampaigns.map((c) => (
              <div
                key={c.id}
                className="bg-stone-950 border border-stone-800 rounded-xl p-3 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white">{c.name}</div>
                  <div className="text-[11px] text-amber-400 font-bold">
                    {formatThb(c.budget_thb)} · {c.channel}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void onDeleteLocalCampaign(c)}
                    className="text-stone-500 hover:text-red-400"
                    aria-label={`Elimina ${c.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {confirmAction && (
        <div
          id="mkt-remote-confirm-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-stone-900 border border-amber-500/50 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-400 flex-shrink-0" />
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">{confirmAction.title}</h3>
                <p className="text-xs text-stone-300 leading-relaxed">{confirmAction.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="text-xs font-bold text-stone-300 bg-stone-800 hover:bg-stone-700 px-4 py-2 rounded-xl"
              >
                Annulla
              </button>
              <button
                id="mkt-remote-confirm-btn"
                type="button"
                onClick={() => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  void fn();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 rounded-xl"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Conferma</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
