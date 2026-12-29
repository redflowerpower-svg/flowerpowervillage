import { supabase } from '../../lib/supabase';
import type {
  GbpLiveLocationDetails,
  GoogleAdsChildAccount,
  GoogleLocationInfo,
  MarketingCampaign,
  MarketingConnectionState,
  MarketingDashboardPayload,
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
