import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  MousePointerClick,
  Navigation,
  Phone,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  TrendingUp,
  X,
} from 'lucide-react';
import { AdminAuth } from '../../admin/common/AdminAuth';
import { GoogleAdsRemotePanel } from '../components/GoogleAdsRemotePanel';
import { MarketingAnalystPanel } from '../components/MarketingAnalystPanel';
import { MarketingGeoMap } from '../components/MarketingGeoMap';
import { TikTokAdsPanel } from '../components/TikTokAdsPanel';
import { CLEAN_AD_PREVIEW_GROUPS } from '../data/cleanCampaignPreset';
import {
  addNegativeKeywordsToAds,
  addPositiveKeywordsToAds,
  attachImagesToLiveAds,
  createCleanGoogleAdsCampaign,
  deleteMarketingCampaign,
  discoverGoogleAccounts,
  fetchAdsDeepAnalytics,
  fetchGbpLiveLocation,
  fetchMarketingDashboard,
  inspectLiveGoogleAds,
  mutateLiveGoogleAdsCampaign,
  requestAiAnalystAdvice,
  requestGoogleOAuthUrl,
  saveMarketingConfig,
  seedStarterRanongCampaigns,
  sendMarketingTelegramTest,
  syncGeoZones,
  syncGoogleAdsMetrics,
  syncGoogleBusinessMetrics,
  updateGbpLiveLocation,
} from '../services/marketingApi';
import type {
  AiAnalystReport,
  GbpLiveLocationDetails,
  GeoZonePin,
  LiveGoogleAdsAd,
  LiveGoogleAdsAdGroup,
  LiveGoogleAdsCampaign,
  LiveGoogleAdsCriterion,
  LiveGoogleAdsImageAsset,
  LiveGoogleAdsKeyword,
  MarketingCampaign,
  MarketingDashboardPayload,
  MarketingTab,
} from '../types';
import '../marketingTheme.css';

const FORBIDDEN_PIZZA_TERMS_REGEX =
  /\b(napoletan[aoe]?|naples|wood[- ]?fired|wood[- ]?oven|forno a legna|holzofen)\b|เนเปิลส์|เตาฟืน/i;

const PROD_REDIRECT_URI = 'https://www.flowerpowerpizza.com/api/marketing-oauth-callback';
const LOCAL_REDIRECT_URI = 'http://localhost:3000/api/marketing-oauth-callback';
const MAPS_UTM_URL =
  'https://www.flowerpowerpizza.com/?utm_source=google_maps&utm_medium=organic';

const UTM_PRESETS = [
  {
    id: 'preset-google10-unified',
    title: 'Google Ads Unificata — Esclusivo GOOGLE10',
    badge: 'Ufficiale · -10% non cumulabile',
    description:
      'URL principale della campagna ranong_unified_search (Dine-in + Delivery insieme, gruppi EN e TH). Applica automaticamente GOOGLE10 (-10%) senza cumularsi col 10% generico del primo ordine.',
    url: 'https://www.flowerpowerpizza.com/?promo=GOOGLE10&utm_source=google_ads&utm_medium=cpc&utm_campaign=ranong_unified',
  },
  {
    id: 'preset-maps-organic',
    title: 'Google Maps — Scheda Organica',
    badge: 'Zero sconto extra · Margine 100%',
    description:
      'URL ideale per la scheda Google Business Profile di Flower Power Pizza. I nuovi clienti mantengono comunque il 10% di benvenuto sul 1° ordine delivery.',
    url: MAPS_UTM_URL,
  },
  {
    id: 'preset-ads-hotels',
    title: 'Google Ads — Ospiti Hotel Ranong',
    badge: 'Cena in camera · Variante dedicata',
    description:
      'Link tracciato specifico se un domani vorrai testare un gruppo annunci dedicato agli hotel della zona.',
    url: 'https://www.flowerpowerpizza.com/?promo=GOOGLE10&utm_source=google_ads&utm_medium=cpc&utm_campaign=hotel_delivery_ranong',
  },
  {
    id: 'preset-ads-dinein',
    title: 'Google Ads — Dine-in & Hot Springs',
    badge: 'Visite in sala · Rak Sawarin',
    description:
      'Variante tracciata per annunci dedicati alle visite al tavolo vicino alle Rak Sawarin Hot Spring (Bang Rin, Ranong).',
    url: 'https://www.flowerpowerpizza.com/?utm_source=google_ads&utm_medium=cpc&utm_campaign=dine_in_ranong',
  },
];

function bangkokDateISO(offsetDays = 0): string {
  const ms = Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

function bangkokMonthStartISO(): string {
  const today = bangkokDateISO(0);
  return `${today.slice(0, 7)}-01`;
}

function formatThb(value: number): string {
  return `${Math.round(value).toLocaleString('it-IT')} ฿`;
}

function formatChannelLabel(channel: string): string {
  const map: Record<string, string> = {
    google_maps: 'Google Maps',
    google_ads: 'Google Ads',
    hotel: 'Hotel Ranong',
    dine_in: 'Dine-in',
    delivery: 'Delivery',
    tiktok: 'TikTok',
    meta: 'Meta (FB/IG)',
    direct: 'Diretto',
    general: 'Generale',
  };
  return map[channel] || channel;
}

function extractLangBadge(utmMedium: string | null): string | null {
  if (!utmMedium) return null;
  const m = utmMedium.match(/\|lang:([A-Z]{2})/i);
  return m ? m[1].toUpperCase() : null;
}

function MarketingDashboardInner({
  userEmail,
  onLogout,
}: {
  userEmail?: string;
  onLogout: () => Promise<void>;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialTab: MarketingTab =
    initialTabParam === 'remote' ||
    initialTabParam === 'tiktok' ||
    initialTabParam === 'geo' ||
    initialTabParam === 'maps' ||
    initialTabParam === 'utm' ||
    initialTabParam === 'settings'
      ? initialTabParam
      : 'overview';

  const [activeTab, setActiveTab] = useState<MarketingTab>(initialTab);
  const [rangePreset, setRangePreset] = useState<'7d' | '30d' | 'month' | 'custom'>('30d');
  const [dateFrom, setDateFrom] = useState<string>(() => bangkokDateISO(-29));
  const [dateTo, setDateTo] = useState<string>(() => bangkokDateISO(0));

  const [data, setData] = useState<MarketingDashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live Google Ads remote state (fetched only on explicit click or ?tab=remote&inspect=1)
  const autoInspectDoneRef = useRef<boolean>(false);
  const [liveCampaigns, setLiveCampaigns] = useState<LiveGoogleAdsCampaign[]>([]);
  const [liveAdGroups, setLiveAdGroups] = useState<LiveGoogleAdsAdGroup[]>([]);
  const [liveCriteria, setLiveCriteria] = useState<LiveGoogleAdsCriterion[]>([]);
  const [liveAds, setLiveAds] = useState<LiveGoogleAdsAd[]>([]);
  const [liveImages, setLiveImages] = useState<LiveGoogleAdsImageAsset[]>([]);
  const [liveKeywords, setLiveKeywords] = useState<LiveGoogleAdsKeyword[]>([]);

  // GBP Live Editor state
  const [gbpLive, setGbpLive] = useState<GbpLiveLocationDetails | null>(null);
  const [gbpWebsiteUri, setGbpWebsiteUri] = useState<string>('');
  const [gbpDescription, setGbpDescription] = useState<string>('');
  const [showGbpConfirmModal, setShowGbpConfirmModal] = useState<boolean>(false);

  // Custom UTM builder state
  const [utmSource, setUtmSource] = useState<string>('google_ads');
  const [utmMedium, setUtmMedium] = useState<string>('cpc');
  const [utmCampaign, setUtmCampaign] = useState<string>('ranong_unified');
  const [utmPromo, setUtmPromo] = useState<string>('GOOGLE10');

  // Settings form state (secret override inputs hidden by default to prevent Chrome autofill)
  const [cfgProjectId, setCfgProjectId] = useState<string>('flower-power-social-studio');
  const [cfgMccId, setCfgMccId] = useState<string>('702-239-9693');
  const [cfgCustomerId, setCfgCustomerId] = useState<string>('');
  const [cfgLocationName, setCfgLocationName] = useState<string>('');
  const [cfgLocationTitle, setCfgLocationTitle] = useState<string>('');
  const [cfgRedirectUri, setCfgRedirectUri] = useState<string>(PROD_REDIRECT_URI);
  const [cfgAdsVersion, setCfgAdsVersion] = useState<string>('v26');
  const [showSecretOverride, setShowSecretOverride] = useState<boolean>(false);
  const [cfgClientId, setCfgClientId] = useState<string>('');
  const [cfgClientSecret, setCfgClientSecret] = useState<string>('');
  const [cfgDevToken, setCfgDevToken] = useState<string>('');

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(
      () => {
        setToast((prev) => (prev?.text === text ? null : prev));
      },
      ok ? 12000 : 25000
    );
  }, []);

  const loadDashboard = useCallback(
    async (from = dateFrom, to = dateTo) => {
      setLoading(true);
      try {
        const res = await fetchMarketingDashboard(from, to, 'pizza');
        setData(res);
        setCfgProjectId(res.connection.gcpProjectId || 'flower-power-social-studio');
        setCfgMccId(res.connection.mccId || '702-239-9693');
        setCfgCustomerId(res.connection.customerId || '');
        setCfgLocationName(res.connection.gbpLocationName || '');
        setCfgLocationTitle(res.connection.gbpLocationTitle || '');
        setCfgRedirectUri(res.connection.redirectUri || PROD_REDIRECT_URI);
        setCfgAdsVersion(res.connection.googleAdsApiVersion || 'v26');
      } catch (err: any) {
        showToast(false, err?.message || 'Impossibile caricare i dati marketing.');
      } finally {
        setLoading(false);
      }
    },
    [dateFrom, dateTo, showToast]
  );

  useEffect(() => {
    void loadDashboard(dateFrom, dateTo);
  }, [dateFrom, dateTo, loadDashboard]);

  // One-shot auto-load when opening the deep link from Telegram activation alert
  useEffect(() => {
    if (autoInspectDoneRef.current) return;
    if (searchParams.get('tab') === 'remote' && searchParams.get('inspect') === '1') {
      autoInspectDoneRef.current = true;
      setActiveTab('remote');
      void (async () => {
        setBusyAction('inspect-ads');
        try {
          const res = await inspectLiveGoogleAds();
          setLiveCampaigns(res.campaigns);
          setLiveAdGroups(res.adGroups);
          setLiveCriteria(res.criteria);
          setLiveAds(res.ads || []);
          setLiveImages(res.images || []);
          setLiveKeywords(res.keywords || []);
          showToast(
            true,
            `Anteprima live caricata (${res.apiVersion}): ${res.campaigns.length} campagne, ${(res.ads || []).length} annunci, ${(res.images || []).length} foto.`
          );
        } catch (err: any) {
          showToast(false, err?.message || 'Errore lettura campagne Google Ads.');
        } finally {
          setBusyAction(null);
        }
      })();
    }
  }, [searchParams, showToast]);

  // Surface OAuth callback status once when redirected back from Google
  useEffect(() => {
    const oauthStatus = searchParams.get('oauth');
    if (!oauthStatus) return;
    if (oauthStatus === 'connected') {
      const locs = searchParams.get('locations') || '0';
      const ads = searchParams.get('ads') || '0';
      showToast(
        true,
        `Account Google collegato! Sedi Maps trovate: ${locs} · Account Ads rilevati: ${ads}.`
      );
      setActiveTab('settings');
    } else if (oauthStatus === 'error') {
      const msg = searchParams.get('message') || 'Autorizzazione Google non completata.';
      showToast(false, msg);
      setActiveTab('settings');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('oauth');
    next.delete('message');
    next.delete('locations');
    next.delete('ads');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast]);

  // Surface OAuth callback status once when redirected back from TikTok Ads
  useEffect(() => {
    const ttStatus = searchParams.get('tiktok_oauth');
    if (!ttStatus) return;
    if (ttStatus === 'ok') {
      showToast(true, 'Account TikTok Ads collegato con successo!');
      setActiveTab('tiktok');
    } else if (ttStatus === 'error') {
      const msg = searchParams.get('message') || 'Autorizzazione TikTok Ads non completata.';
      showToast(false, msg);
      setActiveTab('tiktok');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('tiktok_oauth');
    next.delete('message');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast]);

  const handleSelectTab = (tab: MarketingTab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const applyRangePreset = (preset: '7d' | '30d' | 'month' | 'custom') => {
    setRangePreset(preset);
    if (preset === '7d') {
      setDateFrom(bangkokDateISO(-6));
      setDateTo(bangkokDateISO(0));
    } else if (preset === '30d') {
      setDateFrom(bangkokDateISO(-29));
      setDateTo(bangkokDateISO(0));
    } else if (preset === 'month') {
      setDateFrom(bangkokMonthStartISO());
      setDateTo(bangkokDateISO(0));
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast(true, 'Link copiato negli appunti.');
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      showToast(false, 'Impossibile copiare automaticamente. Seleziona e copia il testo.');
    }
  };

  const handleSyncMaps = async () => {
    setBusyAction('sync-maps');
    try {
      const res = await syncGoogleBusinessMetrics(dateFrom, dateTo);
      showToast(true, `Sincronizzazione Google Maps completata (${res.syncedDays} giorni aggiornati).`);
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore sincronizzazione Google Maps.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncAds = async () => {
    setBusyAction('sync-ads');
    try {
      const res = await syncGoogleAdsMetrics(dateFrom, dateTo);
      if (res.noAdAccountYet) {
        showToast(true, res.message || 'Nessun account pubblicitario cliente collegato.');
      } else {
        showToast(
          true,
          `Google Ads sincronizzato (${res.apiVersion}): ${res.syncedCampaigns || 0} campagne, ${res.syncedRows || 0} righe giornaliere.`
        );
      }
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore sincronizzazione Google Ads.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestTelegram = async () => {
    setBusyAction('tg-test');
    try {
      const res = await sendMarketingTelegramTest();
      showToast(
        true,
        `Messaggio di test inviato su Telegram (FPP Dashboard → topic Google Ads #${res.threadId}).`
      );
    } catch (err: any) {
      showToast(false, err?.message || 'Errore invio messaggio di test su Telegram.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectLiveAds = async () => {
    setBusyAction('inspect-ads');
    try {
      const res = await inspectLiveGoogleAds();
      setLiveCampaigns(res.campaigns);
      setLiveAdGroups(res.adGroups);
      setLiveCriteria(res.criteria);
      setLiveAds(res.ads || []);
      setLiveImages(res.images || []);
      setLiveKeywords(res.keywords || []);
      showToast(
        true,
        `Stato live Google Ads (${res.apiVersion}): ${res.campaigns.length} campagne, ${res.adGroups.length} gruppi annunci, ${(res.ads || []).length} annunci, ${(res.images || []).length} foto.`
      );
    } catch (err: any) {
      showToast(false, err?.message || 'Errore lettura campagne Google Ads.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateCleanCampaign = async (payload: {
    name: string;
    dailyBudgetThb: number;
    maxCpcThb: number;
    useDefaultSurgicalZones: boolean;
    selectedImages?: Array<{ name: string; base64Jpeg: string }>;
  }) => {
    setBusyAction('create-clean');
    try {
      const res = await createCleanGoogleAdsCampaign(payload);
      const warnText =
        res.warnings.length > 0 ? ` · Avvisi: ${res.warnings.join(' | ')}` : '';
      showToast(
        res.warnings.length === 0,
        `Campagna "${res.campaignName}" creata IN PAUSA (0 ฿): ${res.adGroupsCreated} gruppi EN/TH, ${res.keywordsCreated} parole chiave, ${res.adsCreated} annunci, ${res.geoZonesSynced} cerchi GPS, ${res.imagesAttached || 0} foto.${warnText}`
      );
      await handleInspectLiveAds();
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore creazione campagna pulita su Google Ads.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMutateLiveAds = async (payload: {
    campaignResourceName: string;
    budgetResourceName?: string;
    rename?: string;
    status?: 'PAUSED' | 'ENABLED';
    dailyBudgetThb?: number;
    maxCpcThb?: number;
    hardenSettings?: boolean;
    remove?: boolean;
  }) => {
    setBusyAction('mutate-ads');
    try {
      const res = await mutateLiveGoogleAdsCampaign(payload);
      showToast(
        true,
        payload.remove
          ? 'Campagna Google Ads rimossa definitivamente.'
          : payload.status === 'ENABLED'
          ? res.telegramNotified
            ? 'Campagna Google Ads ATTIVATA! Notifica e anteprima inviate su Telegram (topic #457).'
            : 'Campagna Google Ads ATTIVATA!'
          : `Campagna Google Ads aggiornata (${res.applied.length} campi salvati).`
      );
      if (payload.remove) {
        setLiveCampaigns((prev) =>
          prev.filter((c) => c.resourceName !== payload.campaignResourceName)
        );
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      await handleInspectLiveAds();
    } catch (err: any) {
      showToast(false, err?.message || 'Errore modifica campagna Google Ads.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddNegatives = async (campaignResourceName: string, keywords: string[]) => {
    setBusyAction('add-negatives');
    try {
      const res = await addNegativeKeywordsToAds({ campaignResourceName, keywords });
      showToast(true, `Aggiunte ${res.addedCount} parole chiave negative anti-spreco.`);
      await handleInspectLiveAds();
    } catch (err: any) {
      showToast(false, err?.message || 'Errore aggiunta parole negative.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAttachImagesToLive = async (
    campaignResourceName: string,
    selectedImages: Array<{ name: string; base64Jpeg: string }>
  ): Promise<{ ok: boolean; text: string }> => {
    if (selectedImages.length === 0) {
      const msg = 'Nessuna foto convertita con successo (possibile blocco CORS o immagine non valida).';
      showToast(false, msg);
      return { ok: false, text: msg };
    }
    setBusyAction('attach-images');
    try {
      const res = await attachImagesToLiveAds({ campaignResourceName, selectedImages });
      const msg = `SUCCESSO! ${res.imagesAttached} foto collegate tramite ${res.methodUsed}!`;
      showToast(true, msg);
      await handleInspectLiveAds();
      return { ok: true, text: msg };
    } catch (err: any) {
      const msg = err?.message || 'Errore collegamento foto (adGroupAssets:mutate).';
      showToast(false, msg);
      return { ok: false, text: msg };
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeedPositiveKeywords = async (campaignResourceName: string) => {
    setBusyAction('seed-pos-kw');
    try {
      const keywords = [
        ...CLEAN_AD_PREVIEW_GROUPS.en.keywords,
        ...CLEAN_AD_PREVIEW_GROUPS.th.keywords,
      ].map((k) => ({ text: k.text, matchType: k.matchType }));
      const res = await addPositiveKeywordsToAds({ campaignResourceName, keywords });
      const warn = res.partialWarning ? ` · ${res.partialWarning}` : '';
      showToast(
        res.addedCount > 0,
        `Caricate ${res.addedCount}/${keywords.length} parole chiave EN+TH.${warn}`
      );
      await handleInspectLiveAds();
    } catch (err: any) {
      showToast(false, err?.message || 'Errore caricamento parole chiave EN+TH.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunDeepAnalytics = async () => {
    setBusyAction('deep-ads');
    try {
      const res = await fetchAdsDeepAnalytics(dateFrom, dateTo);
      showToast(
        true,
        `Analisi profonda aggiornata: ${res.snapshot.searchTerms.length} ricerche, ${res.snapshot.hourly.length} fasce orarie.`
      );
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore analisi profonda Google Ads.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBlockSearchTerm = async (term: string, campaignId: string) => {
    const match = liveCampaigns.find((c) => c.id === campaignId) || liveCampaigns[0];
    if (!match) {
      showToast(false, 'Carica prima la campagna nella scheda "Telecomando Ads" per bloccare il termine.');
      return;
    }
    if (!window.confirm(`Bloccare "${term}" come parola chiave negativa su "${match.name}"?`)) {
      return;
    }
    await handleAddNegatives(match.resourceName, [term]);
  };

  const handlePromoteSearchTerm = async (term: string, campaignId: string) => {
    const match = liveCampaigns.find((c) => c.id === campaignId) || liveCampaigns[0];
    if (!match) {
      showToast(false, 'Carica prima la campagna nella scheda "Telecomando Ads" per aggiungere la parola chiave.');
      return;
    }
    if (
      !window.confirm(
        `Aggiungere "${term}" come parola chiave a frase ("${term}") su "${match.name}"?`
      )
    ) {
      return;
    }
    setBusyAction('add-positives');
    try {
      const res = await addPositiveKeywordsToAds({
        campaignResourceName: match.resourceName,
        keywords: [{ text: term, matchType: 'PHRASE' }],
      });
      showToast(true, `Aggiunta ${res.addedCount} parola chiave a frase ("${term}").`);
      await handleInspectLiveAds();
    } catch (err: any) {
      showToast(false, err?.message || 'Errore aggiunta parola chiave.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestAiAdvice = async (): Promise<AiAnalystReport | null> => {
    setBusyAction('ai-advice');
    try {
      const res = await requestAiAnalystAdvice({
        range: { from: dateFrom, to: dateTo },
        summary: data?.summary,
        baselineComparison: data?.baselineComparison,
        pizzaRevenueOverlay: data?.pizzaRevenueOverlay,
        nationalityBreakdown: data?.nationalityBreakdown,
        marketShare: data?.marketShare,
        deepSnapshot: data?.deepSnapshot,
        geoZones: data?.geoZones,
      });
      showToast(true, 'Analisi strategica AI completata.');
      return { ...res.report, generatedAt: res.generatedAt };
    } catch (err: any) {
      showToast(false, err?.message || 'Impossibile generare analisi AI.');
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveGeoZones = async (
    zones: GeoZonePin[],
    applyToGoogleAds: boolean,
    campaignResourceName?: string
  ) => {
    setBusyAction(applyToGoogleAds ? 'geo-sync-ads' : 'geo-save');
    try {
      const res = await syncGeoZones({ geoZones: zones, applyToGoogleAds, campaignResourceName });
      showToast(
        true,
        res.appliedToGoogleAds
          ? `Zone GPS sincronizzate su Google Ads (${res.syncedPins} pin attivi, Solo Presenza Fisica).`
          : 'Zone GPS salvate in locale su Supabase.'
      );
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore salvataggio zone GPS.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeedStarters = async () => {
    setBusyAction('seed-starters');
    try {
      await seedStarterRanongCampaigns();
      showToast(true, 'Create le 3 bozze starter da 2.000 THB.');
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore creazione bozze starter.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteLocalCampaign = async (camp: MarketingCampaign) => {
    if (!window.confirm(`Eliminare la bozza locale "${camp.name}"?`)) return;
    setBusyAction(`del-${camp.id}`);
    try {
      await deleteMarketingCampaign(camp.id);
      showToast(true, 'Bozza locale rimossa.');
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore eliminazione bozza.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadGbpLive = async () => {
    setBusyAction('load-gbp');
    try {
      const res = await fetchGbpLiveLocation();
      setGbpLive(res.location);
      setGbpWebsiteUri(res.location.websiteUri || '');
      setGbpDescription(res.location.profile?.description || '');
      showToast(true, 'Dati reali della scheda Google Maps caricati.');
    } catch (err: any) {
      showToast(false, err?.message || 'Impossibile leggere la scheda Google Maps.');
    } finally {
      setBusyAction(null);
    }
  };

  const gbpForbiddenMatch = useMemo(
    () => FORBIDDEN_PIZZA_TERMS_REGEX.test(gbpDescription),
    [gbpDescription]
  );

  const handleOpenGbpConfirm = () => {
    if (!gbpWebsiteUri.startsWith('https://')) {
      showToast(false, 'Il sito web deve iniziare obbligatoriamente con https://');
      return;
    }
    if (gbpDescription.length > 750) {
      showToast(false, `Descrizione troppo lunga (${gbpDescription.length}/750 caratteri).`);
      return;
    }
    if (gbpForbiddenMatch) {
      showToast(
        false,
        "Blocco brand attivo: rimuovi riferimenti a 'napoletana/Naples' o 'forno a legna/wood-fired'."
      );
      return;
    }
    setShowGbpConfirmModal(true);
  };

  const handleConfirmGbpPatch = async () => {
    setShowGbpConfirmModal(false);
    setBusyAction('patch-gbp');
    try {
      const res = await updateGbpLiveLocation({
        websiteUri: gbpWebsiteUri.trim(),
        description: gbpDescription.trim(),
      });
      setGbpLive(res.location);
      showToast(true, 'Scheda Google Maps aggiornata e inviata a Google!');
    } catch (err: any) {
      showToast(false, err?.message || 'Errore aggiornamento scheda Google Maps.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save-config');
    try {
      await saveMarketingConfig({
        gcpProjectId: cfgProjectId,
        mccId: cfgMccId,
        customerId: cfgCustomerId,
        gbpLocationName: cfgLocationName,
        gbpLocationTitle: cfgLocationTitle,
        redirectUri: cfgRedirectUri,
        googleAdsApiVersion: cfgAdsVersion,
        clientId: showSecretOverride && cfgClientId.trim() ? cfgClientId.trim() : undefined,
        clientSecret: showSecretOverride && cfgClientSecret.trim() ? cfgClientSecret.trim() : undefined,
        developerToken: showSecretOverride && cfgDevToken.trim() ? cfgDevToken.trim() : undefined,
      });
      setCfgClientId('');
      setCfgClientSecret('');
      setCfgDevToken('');
      setShowSecretOverride(false);
      showToast(true, 'Configurazione Google salvata in sicurezza.');
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore salvataggio configurazione.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectOAuth = async () => {
    setBusyAction('oauth-start');
    try {
      const res = await requestGoogleOAuthUrl(cfgRedirectUri);
      window.location.href = res.authUrl;
    } catch (err: any) {
      showToast(false, err?.message || 'Impossibile avviare il collegamento OAuth.');
      setBusyAction(null);
    }
  };

  const handleDiscoverAccounts = async () => {
    setBusyAction('discover');
    try {
      const res = await discoverGoogleAccounts();
      const warningMsg = res.warnings.length > 0 ? ` (${res.warnings.length} avvisi API)` : '';
      showToast(
        true,
        `Scansione completata: ${res.locations.length} sedi Maps, ${res.accessibleCustomers.length} account Ads${warningMsg}.`
      );
      await loadDashboard(dateFrom, dateTo);
    } catch (err: any) {
      showToast(false, err?.message || 'Errore durante la scansione degli account Google.');
    } finally {
      setBusyAction(null);
    }
  };

  // Aggregate daily chart rows
  const dailyChart = useMemo(() => {
    const map = new Map<string, { date: string; impressions: number; actions: number; costThb: number }>();
    for (const m of data?.metrics || []) {
      const cur = map.get(m.metric_date) || {
        date: m.metric_date,
        impressions: 0,
        actions: 0,
        costThb: 0,
      };
      cur.impressions += Number(m.impressions || 0);
      cur.actions +=
        Number(m.clicks || 0) +
        Number(m.direction_requests || 0) +
        Number(m.call_clicks || 0);
      cur.costThb += Number(m.cost_thb || 0);
      map.set(m.metric_date, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [data?.metrics]);

  const maxChartImpressions = useMemo(
    () => Math.max(1, ...dailyChart.map((d) => d.impressions)),
    [dailyChart]
  );

  const customUtmUrl = useMemo(() => {
    const url = new URL('https://www.flowerpowerpizza.com/');
    if (utmPromo.trim()) url.searchParams.set('promo', utmPromo.trim().toUpperCase());
    if (utmSource.trim()) url.searchParams.set('utm_source', utmSource.trim().toLowerCase());
    if (utmMedium.trim()) url.searchParams.set('utm_medium', utmMedium.trim().toLowerCase());
    if (utmCampaign.trim()) url.searchParams.set('utm_campaign', utmCampaign.trim().toLowerCase());
    return url.toString();
  }, [utmSource, utmMedium, utmCampaign, utmPromo]);

  const summary = data?.summary;
  const conn = data?.connection;

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 fp-mkt-container">
      {/* Header */}
      <header
        id="mkt-header"
        className="sticky top-0 z-30 bg-stone-900/95 backdrop-blur-md border-b border-stone-800 px-3 sm:px-6 py-3"
      >
        <div className="max-w-7xl mx-auto flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/flower-power-pizza-logo-256.png"
                alt="Flower Power Pizza"
                className="w-10 h-10 rounded-xl border border-amber-500/40 object-cover flex-shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black text-white tracking-tight truncate">
                    Ads &amp; Maps
                  </h1>
                  <span
                    id="mkt-connection-badge"
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      conn?.isConnected
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        conn?.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    {conn?.isConnected ? 'Google Collegato' : 'Da Collegare'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-400 truncate">
                  Flower Power Pizza Ranong · Cliente {conn?.customerId || '734-924-9864'} · MCC{' '}
                  {conn?.mccId || '702-239-9693'} · Explorer
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                id="mkt-back-admin-link"
                to="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 border border-stone-700 px-3 py-1.5 rounded-xl transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Admin FP</span>
              </Link>

              {userEmail && (
                <span className="hidden lg:inline text-xs text-stone-400 px-1">{userEmail}</span>
              )}

              <button
                id="mkt-logout-btn"
                type="button"
                onClick={() => void onLogout()}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-300 hover:text-red-300 bg-stone-800 hover:bg-red-950/50 border border-stone-700 hover:border-red-800/60 px-3 py-1.5 rounded-xl transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Esci</span>
              </button>
            </div>
          </div>

          {/* Navigation + Date Range + Sync Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <nav
              id="mkt-tabs-nav"
              aria-label="Sezioni Ads"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'overview', label: 'Panoramica & Analista', icon: BarChart3 },
                  { id: 'remote', label: 'Telecomando Ads', icon: SlidersHorizontal },
                  { id: 'tiktok', label: 'TikTok Ads', icon: TrendingUp },
                  { id: 'geo', label: 'Mappa & Zone GPS', icon: MapIcon },
                  { id: 'maps', label: 'Scheda Maps Live', icon: MapPin },
                  { id: 'utm', label: 'Link UTM', icon: Link2 },
                  { id: 'settings', label: 'Connessione Google', icon: Settings2 },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  id={`mkt-tab-${id}`}
                  type="button"
                  onClick={() => handleSelectTab(id)}
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-xl border whitespace-nowrap transition-all ${
                    activeTab === id
                      ? 'bg-amber-500 text-stone-950 border-amber-400 shadow'
                      : 'bg-stone-950/70 text-stone-300 border-stone-800 hover:text-white hover:border-stone-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-stone-950 border border-stone-800 rounded-xl p-0.5">
                {(['7d', '30d', 'month', 'custom'] as const).map((preset) => (
                  <button
                    key={preset}
                    id={`mkt-range-${preset}`}
                    type="button"
                    onClick={() => applyRangePreset(preset)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                      rangePreset === preset
                        ? 'bg-stone-800 text-amber-400'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {preset === '7d'
                      ? '7g'
                      : preset === '30d'
                      ? '30g'
                      : preset === 'month'
                      ? 'Mese'
                      : 'Date'}
                  </button>
                ))}
              </div>

              {rangePreset === 'custom' && (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    id="mkt-date-from"
                    type="date"
                    aria-label="Data iniziale"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="bg-stone-950 border border-stone-700 text-stone-200 text-xs rounded-lg px-2 py-1"
                  />
                  <span className="text-stone-500 text-xs">–</span>
                  <input
                    id="mkt-date-to"
                    type="date"
                    aria-label="Data finale"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="bg-stone-950 border border-stone-700 text-stone-200 text-xs rounded-lg px-2 py-1"
                  />
                </div>
              )}

              <button
                id="mkt-btn-sync-maps"
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSyncMaps()}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-sky-950/60 hover:bg-sky-900/70 text-sky-300 border border-sky-700/50 px-3 py-1.5 rounded-xl disabled:opacity-50 transition-colors"
              >
                {busyAction === 'sync-maps' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Sync Maps</span>
              </button>

              <button
                id="mkt-btn-sync-ads"
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSyncAds()}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-700/50 px-3 py-1.5 rounded-xl disabled:opacity-50 transition-colors"
              >
                {busyAction === 'sync-ads' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Sync Ads</span>
              </button>

              <button
                id="mkt-btn-telegram-test-header"
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleTestTelegram()}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-indigo-950/60 hover:bg-indigo-900/70 text-indigo-200 border border-indigo-700/50 px-3 py-1.5 rounded-xl disabled:opacity-50 transition-colors"
                title="Invia messaggio di prova nel topic Google Ads (#457) su Telegram"
              >
                {busyAction === 'tg-test' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Test Telegram</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="mkt-main" className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-5">
        {toast && (
          <div
            role="status"
            id="mkt-toast"
            className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-2xl z-50 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs sm:text-sm font-semibold ${
              toast.ok
                ? 'bg-emerald-950/95 text-emerald-100 border-emerald-500/70'
                : 'bg-red-950/95 text-red-100 border-red-500/70'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.ok ? (
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-400" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Chiudi notifica"
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-stone-400">
            <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Caricamento dati da Supabase...
            </span>
          </div>
        ) : null}

        {/* ================================================================ */}
        {/* TAB 1: PANORAMICA & ANALISTA AI                                  */}
        {/* ================================================================ */}
        {activeTab === 'overview' && data && (
          <div className="space-y-5">
            {!conn?.isConnected && (
              <section
                id="mkt-onboarding-banner"
                className="bg-amber-950/30 border border-amber-600/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <h2 className="text-sm font-black text-amber-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    Pronto per il collegamento Google OAuth
                  </h2>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    Completa il login OAuth una sola volta in <strong>Connessione Google</strong>.
                  </p>
                </div>
                <button
                  id="mkt-onboarding-goto-settings"
                  type="button"
                  onClick={() => handleSelectTab('settings')}
                  className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs px-4 py-2 rounded-xl whitespace-nowrap transition-colors"
                >
                  Apri Connessione Google
                </button>
              </section>
            )}

            {/* KPI Grid */}
            <section id="mkt-kpi-section" aria-label="Indicatori chiave" className="fp-mkt-kpi-grid">
              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-400 font-semibold">
                  <span>Spesa Ads &amp; CPC</span>
                  <TrendingUp className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {formatThb(summary?.costThb || 0)}
                </div>
                <div className="text-[11px] text-stone-400">
                  CPC medio: <strong className="text-stone-200">{(summary?.cpcThb || 0).toFixed(2)} ฿</strong> · Tetto: 2.000 ฿/mese
                </div>
              </div>

              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-400 font-semibold">
                  <span>Visibilità &amp; Click</span>
                  <MousePointerClick className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {(summary?.clicks || 0).toLocaleString('it-IT')}
                </div>
                <div className="text-[11px] text-stone-400">
                  Visualizzazioni: <strong className="text-stone-200">{(summary?.impressions || 0).toLocaleString('it-IT')}</strong> · CTR {(summary?.ctrPct || 0).toFixed(2)}%
                </div>
              </div>

              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-400 font-semibold">
                  <span>Azioni Google Maps</span>
                  <Navigation className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {(
                    (summary?.directionRequests || 0) +
                    (summary?.callClicks || 0) +
                    (summary?.websiteClicks || 0)
                  ).toLocaleString('it-IT')}
                </div>
                <div className="text-[11px] text-stone-400 flex flex-wrap gap-x-2">
                  <span>Indicazioni: <strong className="text-stone-200">{summary?.directionRequests || 0}</strong></span>
                  <span>Chiamate: <strong className="text-stone-200">{summary?.callClicks || 0}</strong></span>
                  <span>Sito: <strong className="text-stone-200">{summary?.websiteClicks || 0}</strong></span>
                </div>
              </div>

              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-400 font-semibold">
                  <span>Ordini &amp; Incasso Netto</span>
                  <Store className="w-4 h-4 text-fuchsia-400" />
                </div>
                <div className="text-2xl font-black text-emerald-400">
                  {formatThb(summary?.attributedNetThb || 0)}
                </div>
                <div className="text-[11px] text-stone-400">
                  Ordini: <strong className="text-stone-200">{summary?.attributedOrders || 0}</strong> · ROAS:{' '}
                  <strong className="text-stone-200">
                    {summary?.roas !== null && summary?.roas !== undefined ? `${summary.roas}x` : 'N/D'}
                  </strong>
                </div>
              </div>
            </section>

            {/* AI Analyst, Traffic Light, PRIMA vs DOPO, Nationality & Deep Ads */}
            <MarketingAnalystPanel
              healthVerdict={data.healthVerdict}
              baselineComparison={data.baselineComparison}
              pizzaRevenueOverlay={data.pizzaRevenueOverlay}
              nationalityBreakdown={data.nationalityBreakdown}
              marketShare={data.marketShare}
              deepSnapshot={data.deepSnapshot}
              busyAction={busyAction}
              onRunDeepAnalytics={handleRunDeepAnalytics}
              onBlockSearchTerm={handleBlockSearchTerm}
              onPromoteSearchTerm={handlePromoteSearchTerm}
              onRequestAiAdvice={handleRequestAiAdvice}
            />

            {/* Daily Trend Chart & Channel Breakdown */}
            <div className="fp-mkt-split-grid">
              <section
                id="mkt-daily-chart-section"
                className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-white">Andamento Giornaliero (Visualizzazioni)</h2>
                  <span className="text-[11px] text-stone-400">
                    {dateFrom} → {dateTo}
                  </span>
                </div>
                {dailyChart.length === 0 ? (
                  <p className="text-xs text-stone-400 py-8 text-center">
                    Nessuna metrica salvata in questo periodo. Usa <strong>Sync Maps</strong> o <strong>Sync Ads</strong>.
                  </p>
                ) : (
                  <div className="h-44 flex items-end gap-1 pt-4 overflow-x-auto">
                    {dailyChart.map((d) => {
                      const barPx =
                        d.impressions > 0
                          ? Math.max(6, Math.round((d.impressions / maxChartImpressions) * 128))
                          : 2;
                      return (
                        <div
                          key={d.date}
                          className="flex-1 min-w-[10px] h-full flex flex-col justify-end items-center gap-1 group"
                          title={`${d.date}: ${d.impressions} visualizzazioni · ${d.actions} azioni · ${formatThb(d.costThb)}`}
                        >
                          <div
                            className={`w-full rounded-t transition-colors ${
                              d.impressions > 0
                                ? 'bg-amber-500/85 group-hover:bg-amber-400'
                                : 'bg-stone-800'
                            }`}
                            style={{ height: `${barPx}px` }}
                          />
                          <span className="text-[9px] text-stone-500 hidden sm:block leading-none">
                            {d.date.slice(8)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section
                id="mkt-channel-breakdown-section"
                className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
              >
                <h2 className="text-sm font-black text-white">Ripartizione Ordini per Canale (UTM)</h2>
                {data.channelBreakdown.length === 0 ? (
                  <p className="text-xs text-stone-400 py-8 text-center">
                    Nessun ordine tracciato nel periodo selezionato. Quando i clienti arrivano da <strong>GOOGLE10</strong> o UTM li vedrai comparire qui.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.channelBreakdown.map((row) => (
                      <div
                        key={row.channel}
                        className="flex items-center justify-between gap-3 bg-stone-950/70 border border-stone-800 rounded-xl px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {formatChannelLabel(row.channel)}
                          </div>
                          <div className="text-[11px] text-stone-400">
                            {row.orders} ordini · Sconti: {formatThb(row.discountThb)}
                          </div>
                        </div>
                        <div className="text-right font-black text-sm text-emerald-400 whitespace-nowrap">
                          {formatThb(row.netThb)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Recent Attributed Orders Table */}
            <section
              id="mkt-recent-events-section"
              className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-white">Ultime Conversioni Tracciate</h2>
                <span className="text-[11px] text-stone-400">
                  {data.events.length} eventi nel periodo
                </span>
              </div>
              {data.events.length === 0 ? (
                <p className="text-xs text-stone-400 py-6 text-center">
                  Ancora nessuna conversione UTM/GOOGLE10 registrata.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-800 text-stone-400 uppercase text-[10px]">
                        <th className="py-2 pr-3">Data</th>
                        <th className="py-2 pr-3">Canale</th>
                        <th className="py-2 pr-3">Lingua</th>
                        <th className="py-2 pr-3">Tipo</th>
                        <th className="py-2 pr-3">Codice</th>
                        <th className="py-2 pr-3 text-right">Sconto</th>
                        <th className="py-2 text-right">Netto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-800/70">
                      {data.events.slice(0, 25).map((ev) => {
                        const langBadge = extractLangBadge(ev.utm_medium);
                        return (
                          <tr key={ev.id} className="text-stone-200">
                            <td className="py-2 pr-3 whitespace-nowrap text-stone-400">
                              {new Date(ev.created_at).toLocaleDateString('it-IT')}
                            </td>
                            <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                              {formatChannelLabel(ev.source_channel)}
                            </td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              {langBadge ? (
                                <span className="bg-sky-950/60 border border-sky-700/50 text-sky-300 px-1.5 py-0.5 rounded text-[10px] font-bold">
                                  {langBadge}
                                </span>
                              ) : (
                                <span className="text-stone-500">—</span>
                              )}
                            </td>
                            <td className="py-2 pr-3 capitalize whitespace-nowrap">{ev.order_type}</td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <span className="bg-stone-800 border border-stone-700 px-2 py-0.5 rounded text-[10px] font-bold">
                                {ev.promo_code}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-right text-amber-300 whitespace-nowrap">
                              {ev.discount_thb > 0 ? `-${formatThb(ev.discount_thb)}` : '0 ฿'}
                            </td>
                            <td className="py-2 text-right font-bold text-emerald-400 whitespace-nowrap">
                              {formatThb(ev.net_total_thb)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: TELECOMANDO GOOGLE ADS                                    */}
        {/* ================================================================ */}
        {activeTab === 'remote' && data && (
          <GoogleAdsRemotePanel
            liveCampaigns={liveCampaigns}
            liveAdGroups={liveAdGroups}
            liveCriteria={liveCriteria}
            liveAds={liveAds}
            liveImages={liveImages}
            liveKeywords={liveKeywords}
            localCampaigns={data.campaigns}
            soldOutDishIds={data.soldOutDishIds || []}
            busyAction={busyAction}
            onInspectLive={handleInspectLiveAds}
            onCreateCleanCampaign={handleCreateCleanCampaign}
            onMutateLive={handleMutateLiveAds}
            onAddNegatives={handleAddNegatives}
            onSeedPositiveKeywords={handleSeedPositiveKeywords}
            onAttachImages={handleAttachImagesToLive}
            onSeedLocalStarters={handleSeedStarters}
            onDeleteLocalCampaign={handleDeleteLocalCampaign}
          />
        )}

        {/* ================================================================ */}
        {/* TAB 3: MAPPA INTERATTIVA & ZONE GPS                              */}
        {/* ================================================================ */}
        {activeTab === 'geo' && data && (
          <MarketingGeoMap
            initialZones={data.geoZones || []}
            liveCampaigns={liveCampaigns}
            busyAction={busyAction}
            onSaveZones={handleSaveGeoZones}
          />
        )}

        {/* ================================================================ */}
        {/* TAB 4: SCHEDA GOOGLE MAPS LIVE                                   */}
        {/* ================================================================ */}
        {activeTab === 'maps' && (
          <section
            id="mkt-maps-editor-section"
            className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-emerald-400" />
                  Gestione Diretta Scheda Google Maps
                </h2>
                <p className="text-xs text-stone-400">
                  Sede configurata:{' '}
                  <strong className="text-stone-200">
                    {conn?.gbpLocationTitle || conn?.gbpLocationName || 'Non ancora selezionata'}
                  </strong>
                  . Le chiamate partono solo su tuo clic esplicito.
                </p>
              </div>
              <button
                id="mkt-btn-load-gbp"
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleLoadGbpLive()}
                className="inline-flex items-center gap-2 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl disabled:opacity-50 transition-colors"
              >
                {busyAction === 'load-gbp' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Carica Dati Attuali da Google Maps</span>
              </button>
            </div>

            {gbpLive && (
              <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-white">{gbpLive.title || gbpLive.name}</div>
                  {gbpLive.phoneNumbers?.primaryPhone && (
                    <div className="text-stone-400 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-400" />
                      {gbpLive.phoneNumbers.primaryPhone}
                    </div>
                  )}
                </div>
                {gbpLive.metadata?.mapsUri && (
                  <a
                    href={gbpLive.metadata.mapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-bold"
                  >
                    <span>Apri su Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mkt-gbp-website"
                  className="block text-xs font-bold text-stone-300"
                >
                  URL Sito Web (solo HTTPS)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="mkt-gbp-website"
                    type="url"
                    value={gbpWebsiteUri}
                    onChange={(e) => setGbpWebsiteUri(e.target.value)}
                    placeholder={MAPS_UTM_URL}
                    className="flex-1 bg-stone-950 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                  <button
                    id="mkt-btn-fill-maps-utm"
                    type="button"
                    onClick={() => setGbpWebsiteUri(MAPS_UTM_URL)}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-2 rounded-xl whitespace-nowrap"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Imposta URL con UTM Maps</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="mkt-gbp-description"
                    className="block text-xs font-bold text-stone-300"
                  >
                    Descrizione Bilingue (Thai + Inglese)
                  </label>
                  <span
                    className={`text-xs font-bold ${
                      gbpDescription.length > 750 ? 'text-red-400' : 'text-stone-400'
                    }`}
                  >
                    {gbpDescription.length} / 750
                  </span>
                </div>
                <textarea
                  id="mkt-gbp-description"
                  rows={5}
                  value={gbpDescription}
                  onChange={(e) => setGbpDescription(e.target.value)}
                  placeholder="Carica prima la descrizione attuale oppure scrivi qui la nuova descrizione..."
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 leading-relaxed"
                />
                {gbpForbiddenMatch && (
                  <p className="text-xs font-bold text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    Termine vietato rilevato: rimuovi riferimenti a &quot;napoletana/Naples&quot; o &quot;forno a legna/wood-fired&quot;.
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  id="mkt-btn-save-gbp"
                  type="button"
                  disabled={busyAction !== null || gbpForbiddenMatch || gbpDescription.length > 750}
                  onClick={handleOpenGbpConfirm}
                  className="inline-flex items-center gap-2 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-5 py-2.5 rounded-xl disabled:opacity-50 transition-colors"
                >
                  {busyAction === 'patch-gbp' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Invia Aggiornamento a Google Maps</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================ */}
        {/* TAB 5: LINK UTM TRACCIATI                                        */}
        {/* ================================================================ */}
        {activeTab === 'utm' && (
          <div className="space-y-5">
            <section className="bg-emerald-950/30 border border-emerald-700/40 rounded-2xl p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <h2 className="font-black text-emerald-300 text-sm">
                  Esclusività percepita a costo extra zero (`GOOGLE10`)
                </h2>
                <p className="text-stone-300 leading-relaxed">
                  Il codice <strong>GOOGLE10 (-10%)</strong> è già attivo su Supabase e <strong>non si cumula</strong> col 10% del primo ordine delivery (zero rischio 20%).
                </p>
              </div>
            </section>

            <div className="fp-mkt-split-grid">
              {UTM_PRESETS.map((preset) => (
                <article
                  key={preset.id}
                  id={preset.id}
                  className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-white">{preset.title}</h3>
                    <span className="text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                      {preset.badge}
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 leading-relaxed">{preset.description}</p>
                  <div className="flex items-center gap-2 bg-stone-950 border border-stone-800 rounded-xl px-3 py-2">
                    <code className="text-[11px] text-emerald-300 break-all flex-1">
                      {preset.url}
                    </code>
                    <button
                      id={`copy-${preset.id}`}
                      type="button"
                      onClick={() => void copyText(preset.id, preset.url)}
                      className="inline-flex items-center gap-1 text-xs font-bold bg-stone-800 hover:bg-amber-500 hover:text-stone-950 text-stone-200 px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedId === preset.id ? 'Copiato' : 'Copia'}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Custom UTM Builder */}
            <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <h2 className="text-sm font-black text-white">Generatore Rapido Link Personalizzato</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label htmlFor="mkt-utm-source" className="text-[11px] font-bold text-stone-400">
                    Sorgente (`utm_source`)
                  </label>
                  <input
                    id="mkt-utm-source"
                    type="text"
                    value={utmSource}
                    onChange={(e) => setUtmSource(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="mkt-utm-medium" className="text-[11px] font-bold text-stone-400">
                    Mezzo (`utm_medium`)
                  </label>
                  <input
                    id="mkt-utm-medium"
                    type="text"
                    value={utmMedium}
                    onChange={(e) => setUtmMedium(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="mkt-utm-campaign"
                    className="text-[11px] font-bold text-stone-400"
                  >
                    Campagna (`utm_campaign`)
                  </label>
                  <input
                    id="mkt-utm-campaign"
                    type="text"
                    value={utmCampaign}
                    onChange={(e) => setUtmCampaign(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="mkt-utm-promo" className="text-[11px] font-bold text-stone-400">
                    Codice Promo (opzionale)
                  </label>
                  <input
                    id="mkt-utm-promo"
                    type="text"
                    value={utmPromo}
                    onChange={(e) => setUtmPromo(e.target.value)}
                    placeholder="GOOGLE10"
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 bg-stone-950 border border-stone-800 rounded-xl px-3 py-2.5">
                <code className="text-xs text-amber-300 break-all flex-1">{customUtmUrl}</code>
                <button
                  id="mkt-btn-copy-custom-utm"
                  type="button"
                  onClick={() => void copyText('custom-utm', customUtmUrl)}
                  className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-3 py-1.5 rounded-lg"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedId === 'custom-utm' ? 'Copiato' : 'Copia URL'}</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB: TIKTOK ADS (MARKETING API v1.3)                             */}
        {/* ================================================================ */}
        {activeTab === 'tiktok' && (
          <TikTokAdsPanel
            dateFrom={dateFrom}
            dateTo={dateTo}
            onToast={showToast}
            onSynced={() => void loadDashboard(dateFrom, dateTo)}
          />
        )}

        {/* ================================================================ */}
        {/* TAB 6: CONNESSIONE GOOGLE (AUTOFILL-PROOF)                       */}
        {/* ================================================================ */}
        {activeTab === 'settings' && (
          <div className="space-y-5">
            <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-white">
                    Stato Collegamento Google Cloud &amp; Ads
                  </h2>
                  <p className="text-xs text-stone-400">
                    Progetto <strong className="text-stone-200">{cfgProjectId}</strong> (129023399780) · Livello Google Ads API:{' '}
                    <strong className="text-emerald-400">Explorer (2.880 op/giorno produzione)</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    id="mkt-btn-connect-oauth"
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleConnectOAuth()}
                    className="inline-flex items-center gap-2 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 rounded-xl disabled:opacity-50"
                  >
                    {busyAction === 'oauth-start' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ExternalLink className="w-4 h-4" />
                    )}
                    <span>
                      {conn?.isConnected
                        ? 'Ricollega Account Google (OAuth)'
                        : 'Collega Account Google (OAuth)'}
                    </span>
                  </button>
                  <button
                    id="mkt-btn-discover"
                    type="button"
                    disabled={busyAction !== null || !conn?.isConnected}
                    onClick={() => void handleDiscoverAccounts()}
                    className="inline-flex items-center gap-2 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-50"
                  >
                    {busyAction === 'discover' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>Scansiona Sedi Maps &amp; Account Ads</span>
                  </button>
                  <button
                    id="mkt-btn-telegram-test"
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleTestTelegram()}
                    className="inline-flex items-center gap-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-xl disabled:opacity-50"
                  >
                    {busyAction === 'tg-test' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Invia test su Telegram (Google Ads)</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3">
                  <div className="text-stone-400 text-[10px] uppercase font-bold">
                    Account Google
                  </div>
                  <div className="font-bold text-white mt-1 truncate">
                    {conn?.connectedEmail || (conn?.isConnected ? 'Collegato' : 'Non collegato')}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    Refresh token: {conn?.hasRefreshToken ? 'Attivo (In produzione)' : 'Assente'}
                  </div>
                </div>
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3">
                  <div className="text-stone-400 text-[10px] uppercase font-bold">
                    Credenziali OAuth
                  </div>
                  <div className="font-bold text-white mt-1">
                    Client ID: {conn?.hasClientId ? 'OK' : 'Mancante'} · Secret:{' '}
                    {conn?.hasClientSecret ? 'OK' : 'Mancante'}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    Lette in sicurezza dalle variabili Vercel
                  </div>
                </div>
                <div className="bg-stone-950 border border-stone-800 rounded-xl p-3">
                  <div className="text-stone-400 text-[10px] uppercase font-bold">
                    Account Pubblicitario Cliente
                  </div>
                  <div className="font-bold text-emerald-400 mt-1">
                    {cfgCustomerId || 'Non collegato'}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    Tag sito: GTM-WGKSXSVS (solo flowerpowerpizza.com)
                  </div>
                </div>
              </div>

              <div className="bg-stone-950 border border-stone-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-bold text-amber-300">
                  Redirect URI configurati in Google Cloud → Flower Power Google Business Studio
                </div>
                {[PROD_REDIRECT_URI, LOCAL_REDIRECT_URI].map((uri) => (
                  <div key={uri} className="flex items-center justify-between gap-2">
                    <code className="text-[11px] text-stone-300 break-all">{uri}</code>
                    <button
                      type="button"
                      onClick={() => void copyText(uri, uri)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-stone-200 px-2 py-1 rounded-lg whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedId === uri ? 'Copiato' : 'Copia'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Config Form (protected against Chrome password autofill!) */}
            <form
              id="mkt-settings-form"
              autoComplete="off"
              onSubmit={(e) => void handleSaveSettings(e)}
              className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-sm font-black text-white">Configurazione ID &amp; Sede</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="mkt-cfg-project" className="text-[11px] font-bold text-stone-400">
                    ID Progetto Google Cloud
                  </label>
                  <input
                    id="mkt-cfg-project"
                    name="gcp_project_ref"
                    type="text"
                    autoComplete="off"
                    value={cfgProjectId}
                    onChange={(e) => setCfgProjectId(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="mkt-cfg-mcc" className="text-[11px] font-bold text-stone-400">
                    ID Account Manager (MCC)
                  </label>
                  <input
                    id="mkt-cfg-mcc"
                    name="mcc_account_ref"
                    type="text"
                    autoComplete="off"
                    value={cfgMccId}
                    onChange={(e) => setCfgMccId(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="mkt-cfg-customer"
                    className="text-[11px] font-bold text-stone-400"
                  >
                    ID Account Pubblicitario Cliente
                  </label>
                  <input
                    id="mkt-cfg-customer"
                    name="ads_customer_ref"
                    type="text"
                    autoComplete="off"
                    value={cfgCustomerId}
                    onChange={(e) => setCfgCustomerId(e.target.value)}
                    placeholder="734-924-9864"
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="mkt-cfg-redirect"
                    className="text-[11px] font-bold text-stone-400"
                  >
                    Redirect URI Attivo
                  </label>
                  <input
                    id="mkt-cfg-redirect"
                    name="oauth_redirect_ref"
                    type="text"
                    autoComplete="off"
                    value={cfgRedirectUri}
                    onChange={(e) => setCfgRedirectUri(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="mkt-cfg-version" className="text-[11px] font-bold text-stone-400">
                    Versione Google Ads API
                  </label>
                  <input
                    id="mkt-cfg-version"
                    name="ads_api_version_ref"
                    type="text"
                    autoComplete="off"
                    value={cfgAdsVersion}
                    onChange={(e) => setCfgAdsVersion(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="mkt-cfg-location-select"
                    className="text-[11px] font-bold text-stone-400"
                  >
                    Sede Google Maps Selezionata
                  </label>
                  {conn && conn.locations.length > 0 ? (
                    <select
                      id="mkt-cfg-location-select"
                      value={cfgLocationName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCfgLocationName(val);
                        const found = conn.locations.find((l) => l.name === val);
                        if (found) setCfgLocationTitle(found.title);
                      }}
                      className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="">-- Seleziona una sede --</option>
                      {conn.locations.map((loc) => (
                        <option key={loc.name} value={loc.name}>
                          {loc.title} ({loc.name})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="mkt-cfg-location-select"
                      name="gbp_location_ref"
                      type="text"
                      autoComplete="off"
                      value={cfgLocationName}
                      onChange={(e) => setCfgLocationName(e.target.value)}
                      placeholder="locations/..."
                      className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  )}
                </div>
              </div>

              {/* Manual Secret Override (HIDDEN by default -> zero Chrome autofill!) */}
              <div className="pt-2 border-t border-stone-800 space-y-3">
                <button
                  id="mkt-toggle-secret-override"
                  type="button"
                  onClick={() => setShowSecretOverride((v) => !v)}
                  className="text-xs font-bold text-stone-400 hover:text-amber-300 transition-colors"
                >
                  {showSecretOverride
                    ? '▾ Nascondi sovrascrittura manuale Client ID / Secret'
                    : '▸ Sovrascrivi manualmente Client ID / Secret (opzionale)'}
                </button>

                {showSecretOverride && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="mkt-cfg-client-id"
                        className="text-[11px] font-bold text-stone-400"
                      >
                        Nuovo Client ID OAuth
                      </label>
                      <input
                        id="mkt-cfg-client-id"
                        name="fp_oauth_cid_manual"
                        type="text"
                        autoComplete="new-password"
                        value={cfgClientId}
                        onChange={(e) => setCfgClientId(e.target.value)}
                        placeholder="Lascia vuoto per mantenere Vercel"
                        className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="mkt-cfg-client-secret"
                        className="text-[11px] font-bold text-stone-400"
                      >
                        Nuovo Client Secret OAuth
                      </label>
                      <input
                        id="mkt-cfg-client-secret"
                        name="fp_oauth_sec_manual"
                        type="password"
                        autoComplete="new-password"
                        value={cfgClientSecret}
                        onChange={(e) => setCfgClientSecret(e.target.value)}
                        placeholder="Lascia vuoto per mantenere Vercel"
                        className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="mkt-cfg-dev-token"
                        className="text-[11px] font-bold text-stone-400"
                      >
                        Developer Token (legacy)
                      </label>
                      <input
                        id="mkt-cfg-dev-token"
                        name="fp_ads_dev_manual"
                        type="password"
                        autoComplete="new-password"
                        value={cfgDevToken}
                        onChange={(e) => setCfgDevToken(e.target.value)}
                        placeholder="Non obbligatorio con Explorer"
                        className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  id="mkt-btn-save-settings"
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl disabled:opacity-50"
                >
                  {busyAction === 'save-config' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salva Impostazioni</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* Explicit Confirmation Modal Before Updating Live Google Business Profile */}
      {showGbpConfirmModal && (
        <div
          id="mkt-gbp-confirm-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-stone-900 border border-amber-500/50 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-400 flex-shrink-0" />
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">
                  Conferma modifica live su Google Maps
                </h3>
                <p className="text-xs text-stone-300 leading-relaxed">
                  Stai per aggiornare pubblicamente la scheda Google Business Profile di{' '}
                  <strong>{conn?.gbpLocationTitle || conn?.gbpLocationName}</strong>.
                </p>
              </div>
            </div>
            <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-2 text-xs">
              <div>
                <span className="text-stone-400 font-bold">Nuovo sito: </span>
                <span className="text-emerald-300 break-all">{gbpWebsiteUri}</span>
              </div>
              <div>
                <span className="text-stone-400 font-bold">Descrizione: </span>
                <span className="text-stone-200">{gbpDescription.length} / 750 caratteri</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                id="mkt-gbp-confirm-cancel"
                type="button"
                onClick={() => setShowGbpConfirmModal(false)}
                className="text-xs font-bold text-stone-300 bg-stone-800 hover:bg-stone-700 px-4 py-2 rounded-xl"
              >
                Annulla
              </button>
              <button
                id="mkt-gbp-confirm-send"
                type="button"
                onClick={() => void handleConfirmGbpPatch()}
                className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 rounded-xl"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Conferma e Aggiorna</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MarketingDashboardPage() {
  return (
    <AdminAuth>
      {(session, handleLogout) => (
        <MarketingDashboardInner userEmail={session.user.email} onLogout={handleLogout} />
      )}
    </AdminAuth>
  );
}
