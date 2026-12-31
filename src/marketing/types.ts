export type MarketingTab = 'overview' | 'remote' | 'tiktok' | 'geo' | 'maps' | 'utm' | 'settings';

export type MarketingPlatform = 'google_ads' | 'google_maps' | 'tiktok' | 'meta';
export type MarketingChannel = 'dine_in' | 'delivery' | 'hotel' | 'general';
export type MarketingCampaignStatus = 'draft' | 'active' | 'paused' | 'ended';

export interface GeoZonePin {
  id: string;
  label: string;
  kind: 'restaurant' | 'transit' | 'pier' | 'airport' | 'custom';
  lat: number;
  lng: number;
  radiusKm: number;
  enabled: boolean;
}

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

export interface BaselineComparison {
  currentRange: { from: string; to: string };
  previousRange: { from: string; to: string };
  organicMaps: { impressions: number; actions: number; websiteClicks: number };
  paidAds: { impressions: number; clicks: number; costThb: number };
  previous: {
    impressions: number;
    actions: number;
    websiteClicks: number;
    orders: number;
    netThb: number;
  };
  deltas: {
    impressionsPct: number | null;
    actionsPct: number | null;
    websiteClicksPct: number | null;
    ordersPct: number | null;
    netThbPct: number | null;
  };
}

export interface PizzaRevenueOverlay {
  websiteOrdersCount: number;
  websiteRevenueThb: number;
  diningTabletOrdersCount?: number;
  diningTabletRevenueThb?: number;
  accountingTotalThb: number;
  accountingBreakdown: {
    hotSpringThb: number;
    linemanNetThb: number;
    shopeeNetThb: number;
  };
}

export interface NationalityBreakdown {
  thaiOrders: number;
  thaiNetThb: number;
  foreignOrders: number;
  foreignNetThb: number;
  byLang: Array<{ lang: string; orders: number; netThb: number }>;
}

export interface MarketShareSummary {
  impressionSharePct: number | null;
  topImpressionSharePct: number | null;
  budgetLostPct: number | null;
  rankLostPct: number | null;
  sampleDays: number;
}

export interface HealthVerdict {
  level: 'green' | 'amber' | 'red';
  headline: string;
  summary: string;
  alerts: string[];
}

export interface LiveGoogleAdsCampaign {
  id: string;
  name: string;
  status: string;
  resourceName: string;
  channelType: string;
  targetSearchNetwork: boolean;
  targetContentNetwork: boolean;
  positiveGeoTargetType: string;
  budgetResourceName: string;
  dailyBudgetThb: number;
}

export interface LiveGoogleAdsAdGroup {
  id: string;
  name: string;
  status: string;
  resourceName?: string;
  cpcBidThb?: number;
  campaignId: string;
  campaignName: string;
}

export interface LiveGoogleAdsCriterion {
  resourceName: string;
  type: string;
  negative: boolean;
  campaignId: string;
  keywordText: string | null;
  keywordMatchType: string | null;
  radiusKm: number | null;
  lat: number | null;
  lng: number | null;
  schedule?: {
    dayOfWeek: string;
    startHour: number;
    startMinute: string;
    endHour: number;
    endMinute: string;
  } | null;
}

export interface LiveGoogleAdsAd {
  campaignId: string;
  adGroupId: string;
  adGroupName: string;
  status: string;
  approvalStatus: string;
  finalUrls: string[];
  path1: string;
  path2: string;
  headlines: string[];
  descriptions: string[];
}

export interface LiveGoogleAdsImageAsset {
  campaignId: string;
  status: string;
  resourceName: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

export interface LiveGoogleAdsKeyword {
  campaignId: string;
  adGroupId: string;
  adGroupName: string;
  status: string;
  text: string;
  matchType: string;
}

export interface AdsDeepSnapshot {
  syncedAt: string;
  range: { from: string; to: string };
  apiVersion?: string;
  searchTerms: Array<{
    term: string;
    campaignId: string;
    impressions: number;
    clicks: number;
    costThb: number;
    conversions: number;
  }>;
  hourly: Array<{
    hour: number;
    impressions: number;
    clicks: number;
    costThb: number;
    conversions: number;
  }>;
  adGroups: Array<{
    id: string;
    name: string;
    status: string;
    impressions: number;
    clicks: number;
    costThb: number;
    conversions: number;
  }>;
  geoBreakdown: Array<{
    locationType: string;
    countryCriterionId: string;
    impressions: number;
    clicks: number;
    costThb: number;
    conversions: number;
  }>;
}

export interface AiAnalystReport {
  verdict: string;
  topActions: Array<{ title: string; why: string; impact: string }>;
  warnings: string[];
  generatedAt?: string;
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
  baselineComparison?: BaselineComparison;
  pizzaRevenueOverlay?: PizzaRevenueOverlay;
  nationalityBreakdown?: NationalityBreakdown;
  marketShare?: MarketShareSummary;
  healthVerdict?: HealthVerdict;
  deepSnapshot?: AdsDeepSnapshot | null;
  soldOutDishIds?: string[];
  geoZones?: GeoZonePin[];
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

export interface TikTokConnectionState {
  isConnected: boolean;
  hasAppId: boolean;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  appIdPreview: string;
  advertiserId: string;
  advertiserIds: string[];
  redirectUri: string;
  updatedAt: string | null;
}

export interface TikTokLiveCampaign {
  campaign_id: string;
  campaign_name: string;
  objective_type: string;
  operation_status: string;
  secondary_status: string;
  budget: number;
  budget_mode: string;
  modify_time: string;
}

export interface TikTokSyncResult {
  ok: true;
  advertiserId: string;
  from: string;
  to: string;
  rowsSynced: number;
  campaignsFound: number;
}
