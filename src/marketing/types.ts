export type MarketingTab = 'overview' | 'campaigns' | 'maps' | 'utm' | 'settings';

export type MarketingPlatform = 'google_ads' | 'google_maps' | 'tiktok' | 'meta';
export type MarketingChannel = 'dine_in' | 'delivery' | 'hotel' | 'general';
export type MarketingCampaignStatus = 'draft' | 'active' | 'paused' | 'ended';

export interface MarketingCampaign {
  id: string;
  brand: 'pizza' | 'village';
  platform: MarketingPlatform;
  channel: MarketingChannel;
  name: string;
  status: MarketingCampaignStatus;
  promo_code: string | null;
  landing_url: string | null;
  budget_thb: number;
  external_account_id: string | null;
  external_campaign_id: string | null;
  notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface MarketingDailyMetric {
  id: number;
  metric_date: string;
  brand: 'pizza' | 'village';
  source: 'google_ads' | 'google_business' | string;
  external_campaign_id: string;
  campaign_name: string;
  impressions: number;
  clicks: number;
  cost_thb: number;
  conversions: number;
  direction_requests: number;
  call_clicks: number;
  website_clicks: number;
  raw_payload?: Record<string, unknown>;
  synced_at?: string;
}

export interface PromoAttributionEvent {
  id: number;
  brand: 'pizza' | 'village';
  promo_code: string;
  source_channel: string;
  order_ref: string | null;
  order_type: string;
  subtotal_thb: number;
  discount_thb: number;
  net_total_thb: number;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  created_at: string;
}

export interface MarketingKpiSummary {
  impressions: number;
  clicks: number;
  costThb: number;
  cpcThb: number;
  ctrPct: number;
  conversions: number;
  directionRequests: number;
  callClicks: number;
  websiteClicks: number;
  attributedOrders: number;
  attributedSubtotalThb: number;
  attributedDiscountThb: number;
  attributedNetThb: number;
  roas: number | null;
}

export interface ChannelBreakdownRow {
  channel: string;
  orders: number;
  subtotalThb: number;
  discountThb: number;
  netThb: number;
}

export interface GoogleLocationInfo {
  account: string;
  name: string;
  title: string;
  websiteUri?: string;
  phoneNumbers?: { primaryPhone?: string };
  storefrontAddress?: {
    addressLines?: string[];
    locality?: string;
    administrativeArea?: string;
    postalCode?: string;
  };
  profile?: { description?: string };
}

export interface GoogleAdsChildAccount {
  id: string;
  descriptiveName: string;
  manager: boolean;
  currencyCode: string;
  status: string;
}

export interface MarketingConnectionState {
  gcpProjectId: string;
  mccId: string;
  customerId: string;
  gbpAccountName: string;
  gbpLocationName: string;
  gbpLocationTitle: string;
  googleAdsApiVersion: string;
  redirectUri: string;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasDeveloperToken: boolean;
  isConnected: boolean;
  hasRefreshToken: boolean;
  tokenSource: 'marketing' | 'legacy_social' | null;
  connectedEmail: string | null;
  scope: string | null;
  expiresAt: number | null;
  locations: GoogleLocationInfo[];
  accessibleCustomers: string[];
  childAccounts: GoogleAdsChildAccount[];
  updatedAt: string | null;
}

export interface MarketingDashboardPayload {
  ok: boolean;
  range: { from: string; to: string };
  brand: 'pizza' | 'village';
  summary: MarketingKpiSummary;
  channelBreakdown: ChannelBreakdownRow[];
  campaigns: MarketingCampaign[];
  metrics: MarketingDailyMetric[];
  events: PromoAttributionEvent[];
  connection: MarketingConnectionState;
}

export interface GbpLiveLocationDetails {
  name: string;
  title?: string;
  websiteUri?: string;
  phoneNumbers?: { primaryPhone?: string };
  storefrontAddress?: {
    addressLines?: string[];
    locality?: string;
    administrativeArea?: string;
    postalCode?: string;
  };
  profile?: { description?: string };
  metadata?: {
    mapsUri?: string;
    newReviewUri?: string;
  };
}
