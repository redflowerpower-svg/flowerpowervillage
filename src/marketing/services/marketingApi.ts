import { supabase } from '../../lib/supabase';
import type {
  AdsDeepSnapshot,
  AiAnalystReport,
  GbpLiveLocationDetails,
  GeoZonePin,
  GoogleAdsChildAccount,
  GoogleLocationInfo,
  LiveGoogleAdsAd,
  LiveGoogleAdsAdGroup,
  LiveGoogleAdsCampaign,
  LiveGoogleAdsCriterion,
  LiveGoogleAdsImageAsset,
  LiveGoogleAdsKeyword,
  MarketingCampaign,
  MarketingConnectionState,
  MarketingDashboardPayload,
  TikTokConnectionState,
  TikTokLiveCampaign,
  TikTokSyncResult,
} from '../types';

async function authFetch<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Sessione staff scaduta. Effettua nuovamente il login.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.ok === false) {
    throw new Error(payload?.error || `Errore richiesta (${res.status})`);
  }
  return payload as T;
}

export function fetchMarketingDashboard(from: string, to: string, brand: 'pizza' | 'village' = 'pizza') {
  const qs = new URLSearchParams({ action: 'dashboard', from, to, brand });
  return authFetch<MarketingDashboardPayload>(`/api/marketing-api?${qs.toString()}`);
}

export function saveMarketingConfig(payload: {
  gcpProjectId?: string;
  mccId?: string;
  customerId?: string;
  gbpAccountName?: string;
  gbpLocationName?: string;
  gbpLocationTitle?: string;
  googleAdsApiVersion?: string;
  redirectUri?: string;
  clientId?: string;
  clientSecret?: string;
  developerToken?: string;
}) {
  return authFetch<{ ok: true; connection: MarketingConnectionState }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'save-config', ...payload }),
  });
}

export function requestGoogleOAuthUrl(redirectUri?: string) {
  return authFetch<{ ok: true; authUrl: string; redirectUri: string }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'oauth-url', redirectUri }),
  });
}

export function discoverGoogleAccounts() {
  return authFetch<{
    ok: true;
    email: string | null;
    locations: GoogleLocationInfo[];
    accessibleCustomers: string[];
    childAccounts: GoogleAdsChildAccount[];
    warnings: string[];
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'discover-accounts' }),
  });
}

export function fetchGbpLiveLocation() {
  return authFetch<{ ok: true; location: GbpLiveLocationDetails }>(
    '/api/marketing-api?action=gbp-location'
  );
}

export function updateGbpLiveLocation(payload: { websiteUri?: string; description?: string }) {
  return authFetch<{ ok: true; location: GbpLiveLocationDetails }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'gbp-update-location', ...payload }),
  });
}

export function syncGoogleBusinessMetrics(from: string, to: string) {
  return authFetch<{ ok: true; syncedDays: number }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'sync-google-business', from, to }),
  });
}

export function syncGoogleAdsMetrics(from: string, to: string) {
  return authFetch<{
    ok: true;
    noAdAccountYet?: boolean;
    message?: string;
    apiVersion?: string;
    syncedRows?: number;
    syncedCampaigns?: number;
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'sync-google-ads', from, to }),
  });
}

export function upsertMarketingCampaign(campaign: Partial<MarketingCampaign> & { name: string }) {
  return authFetch<{ ok: true; campaign: MarketingCampaign }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'upsert-campaign', campaign }),
  });
}

export function deleteMarketingCampaign(id: string) {
  return authFetch<{ ok: true; id: string }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'delete-campaign', id }),
  });
}

export function seedStarterRanongCampaigns() {
  return authFetch<{ ok: true; campaigns: MarketingCampaign[] }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'seed-starter-campaigns' }),
  });
}

export function inspectLiveGoogleAds() {
  return authFetch<{
    ok: true;
    apiVersion: string;
    campaigns: LiveGoogleAdsCampaign[];
    adGroups: LiveGoogleAdsAdGroup[];
    criteria: LiveGoogleAdsCriterion[];
    ads?: LiveGoogleAdsAd[];
    images?: LiveGoogleAdsImageAsset[];
    keywords?: LiveGoogleAdsKeyword[];
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-inspect-campaigns' }),
  });
}

export function fetchAdsDeepAnalytics(from: string, to: string) {
  return authFetch<{ ok: true; snapshot: AdsDeepSnapshot }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-deep-analytics', from, to }),
  });
}

export function mutateLiveGoogleAdsCampaign(payload: {
  campaignResourceName: string;
  budgetResourceName?: string;
  rename?: string;
  status?: 'PAUSED' | 'ENABLED';
  dailyBudgetThb?: number;
  maxCpcThb?: number;
  hardenSettings?: boolean;
  remove?: boolean;
}) {
  return authFetch<{ ok: true; applied: string[]; telegramNotified?: boolean }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-mutate-campaign', ...payload }),
  });
}

export function createCleanGoogleAdsCampaign(
  payload: {
    name?: string;
    dailyBudgetThb?: number;
    maxCpcThb?: number;
    useDefaultSurgicalZones?: boolean;
    selectedImages?: Array<{ name: string; base64Jpeg: string }>;
  } = {}
) {
  return authFetch<{
    ok: true;
    campaignResourceName: string;
    campaignName: string;
    status: 'PAUSED';
    dailyBudgetThb: number;
    maxCpcThb: number;
    adGroupsCreated: number;
    keywordsCreated: number;
    adsCreated: number;
    geoZonesSynced: number;
    imagesAttached?: number;
    warnings: string[];
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-create-clean-campaign', ...payload }),
  });
}

export function syncGeoZones(payload: {
  geoZones: GeoZonePin[];
  applyToGoogleAds?: boolean;
  campaignResourceName?: string;
}) {
  return authFetch<{
    ok: true;
    geoZones: GeoZonePin[];
    appliedToGoogleAds: boolean;
    syncedPins?: number;
    removedPins?: number;
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-sync-geo-zones', ...payload }),
  });
}

export function addNegativeKeywordsToAds(payload: {
  campaignResourceName: string;
  keywords: string[];
}) {
  return authFetch<{ ok: true; addedCount: number; keywords: string[] }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-add-negative-keywords', ...payload }),
  });
}

export function addPositiveKeywordsToAds(payload: {
  campaignResourceName: string;
  keywords: Array<{ text: string; matchType?: 'EXACT' | 'PHRASE' }>;
}) {
  return authFetch<{
    ok: true;
    addedCount: number;
    skippedCount?: number;
    partialWarning?: string;
    keywords: Array<{ text: string; matchType: 'EXACT' | 'PHRASE' }>;
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-add-positive-keywords', ...payload }),
  });
}

export function attachImagesToLiveAds(payload: {
  campaignResourceName: string;
  selectedImages: Array<{ name: string; base64Jpeg: string }>;
}) {
  return authFetch<{
    ok: true;
    methodUsed: 'campaignAssets:mutate' | 'adGroupAssets:mutate';
    imagesAttached: number;
    adGroupsCount?: number;
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ads-attach-images', ...payload }),
  });
}

export function requestAiAnalystAdvice(context: Record<string, unknown>) {
  return authFetch<{ ok: true; generatedAt: string; report: AiAnalystReport }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'ai-analyst-advice', context }),
  });
}

export function sendMarketingTelegramTest() {
  return authFetch<{
    ok: true;
    chatId: string;
    threadId: number;
    messageId?: number;
  }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'telegram-test' }),
  });
}

export function fetchTikTokStatus() {
  return authFetch<{ ok: true; tiktok: TikTokConnectionState }>('/api/marketing-api?action=tiktok-status');
}

export function saveTikTokConfig(payload: {
  appId?: string;
  appSecret?: string;
  advertiserId?: string;
  accessToken?: string;
  redirectUri?: string;
}) {
  return authFetch<{ ok: true; tiktok: TikTokConnectionState }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'tiktok-save-config', ...payload }),
  });
}

export function requestTikTokOAuthUrl(redirectUri?: string) {
  return authFetch<{ ok: true; authUrl: string; redirectUri: string }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'tiktok-oauth-url', redirectUri }),
  });
}

export function disconnectTikTok() {
  return authFetch<{ ok: true; tiktok: TikTokConnectionState }>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'tiktok-disconnect' }),
  });
}

export function fetchTikTokCampaigns(advertiserId?: string) {
  return authFetch<{ ok: true; advertiserId: string; campaigns: TikTokLiveCampaign[] }>(
    '/api/marketing-api',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'tiktok-campaigns', advertiserId }),
    }
  );
}

export function updateTikTokCampaignStatus(payload: {
  campaignId: string;
  optStatus: 'ENABLE' | 'DISABLE';
  advertiserId?: string;
}) {
  return authFetch<{ ok: true; campaignId: string; optStatus: 'ENABLE' | 'DISABLE' }>(
    '/api/marketing-api',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'tiktok-campaign-status', ...payload }),
    }
  );
}

export function syncTikTokMetrics(payload: { from: string; to: string; advertiserId?: string }) {
  return authFetch<TikTokSyncResult>('/api/marketing-api', {
    method: 'POST',
    body: JSON.stringify({ action: 'tiktok-sync-metrics', ...payload }),
  });
}

export interface TikTokCsvImportRow {
  metric_date: string;
  campaign_id?: string;
  campaign_name: string;
  impressions: number;
  clicks: number;
  cost_thb: number;
  conversions: number;
}

export function importTikTokCsvRows(rows: TikTokCsvImportRow[]) {
  return authFetch<{ ok: true; rowsImported: number; campaignsFound: number }>(
    '/api/marketing-api',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'tiktok-import-csv', rows }),
    }
  );
}
