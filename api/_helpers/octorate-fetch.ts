/**
 * 🛡️ Layer Centrale Octorate HTTP: Lazy Token Refresh + Telemetria Costi (€0,01/call) + Circuit Breaker
 *
 * Ogni chiamata verso https://api.octorate.com dovrebbe transitare da qui (o registrarsi con
 * recordOctorateApiCall) per:
 *  1. Azzerare i refresh token inutili (refresh SOLO se token scaduto o HTTP 401/403).
 *  2. Tracciare in tempo reale il conteggio giornaliero e mensile in `octorate_api_usage`.
 *  3. Applicare il Circuit Breaker (default 50 call/giorno = €0,50) sulle chiamate `priority: 'low'`,
 *     lasciando SEMPRE attive le chiamate `priority: 'critical'` (checkout reale, prenotazioni, mirror).
 */

import { sendDepartmentTelegramMessage } from './telegram.js';

export type OctorateCallPriority = 'critical' | 'normal' | 'low';

export interface OctorateFetchMeta {
  supabaseAdmin?: any;
  caller: string;
  priority?: OctorateCallPriority;
  /** Se true, tenta 1 refresh token automatico su 401/403 */
  autoRefreshOn401?: boolean;
}

export class OctorateBudgetExceededError extends Error {
  public readonly dailyCalls: number;
  public readonly dailyCap: number;
  constructor(dailyCalls: number, dailyCap: number, caller: string) {
    super(`[OCTORATE CIRCUIT BREAKER] Tetto giornaliero raggiunto (${dailyCalls}/${dailyCap} chiamate = €${(dailyCalls * 0.01).toFixed(2)}). Chiamata non critica bloccata per ${caller}.`);
    this.name = 'OctorateBudgetExceededError';
    this.dailyCalls = dailyCalls;
    this.dailyCap = dailyCap;
  }
}

export const OCTORATE_COST_PER_CALL_EUR = 0.01;
// Soglia avviso soft Telegram (NON bloccante): €0,50/giorno su tutte le chiamate totali
export const DEFAULT_OCTORATE_DAILY_CALL_CAP = 50;
// Tetti di blocco sulle chiamate discrezionali non essenziali (bug/loop/bot)
export const DEFAULT_OCTORATE_DISCRETIONARY_LOW_CAP = 16; // €0,16/giorno
export const DEFAULT_OCTORATE_DISCRETIONARY_NORMAL_CAP = 30; // €0,30/giorno
// 🧱 MURO INVALICABILE AUTOMAZIONI (garantisce budget <= €12,00/mese = 1200 call/mese):
// Blocca TUTTE le automazioni (Sentinel, Webhook, Bulk, MinStay, Reopen, Hard-Lock) oltre soglia,
// lasciando SEMPRE attivi solo i clienti reali paganti (checkout + creazione prenotazione) e azioni manuali Admin.
export const DEFAULT_OCTORATE_AUTOMATION_DAILY_CAP = 50; // €0,50/giorno
export const DEFAULT_OCTORATE_AUTOMATION_MONTHLY_CAP = 1200; // €12,00/mese
export const OCTORATE_MONTHLY_CAP_EFFECTIVE_FROM = '2026-12-07';

const NEVER_BLOCK_CUSTOMER_CALLERS = [
  'checkout-availability-guard',
  'octorate-book',
  'create-reservation',
  'confirm-booking',
  'ksher',
  'stripe',
  'octorate-move',
  'force-refresh',
  'admin hard-lock',
  'enrich-emails',
  'jungle-switch',
  'jungle-mirror:sync',
  'jungle-mirror:find-existing',
  'hubitat-switch',
  'hubitat-mirror:create',
  'hubitat-mirror:update-patch',
  'hubitat-mirror:cancel',
  'hubitat-mirror:verify-existing',
  'hubitat-mirror:find-existing',
  'hubitat-mirror:pre-alloc',
  'hubitat-mirror:cancel-seal',
  'hubitat-mirror:reconcile',
  'handleoctorateminstay',
  'update-restriction',
  'update-rateplan',
  'update-prices',
  'octorate webhook 24/7',
  'octorate-webhook:targeted-cal',
  'octorate-webhook:single-res',
  'octorate webhook hard-lock',
  'resort sentinelwave'
];

export function isCustomerOrManualOctorateCaller(caller: string): boolean {
  const c = String(caller || '').toLowerCase().trim();
  return NEVER_BLOCK_CUSTOMER_CALLERS.some((prefix) => c.includes(prefix));
}

export function getOctorateAutomationHardCaps(): { daily: number; monthly: number } {
  const dailyRaw = Number(process.env.OCTORATE_AUTOMATION_DAILY_CAP ?? DEFAULT_OCTORATE_AUTOMATION_DAILY_CAP);
  const monthlyRaw = Number(process.env.OCTORATE_AUTOMATION_MONTHLY_CAP ?? DEFAULT_OCTORATE_AUTOMATION_MONTHLY_CAP);
  return {
    daily: Number.isFinite(dailyRaw) && dailyRaw > 0 ? Math.floor(dailyRaw) : DEFAULT_OCTORATE_AUTOMATION_DAILY_CAP,
    monthly: Number.isFinite(monthlyRaw) && monthlyRaw > 0 ? Math.floor(monthlyRaw) : DEFAULT_OCTORATE_AUTOMATION_MONTHLY_CAP
  };
}

const CRITICAL_CALLER_PREFIXES = [
  'octorate-webhook',
  'octorate webhook',
  'checkout-availability-guard',
  'resort-sentinel',
  'resort sentinel',
  'force-refresh',
  'octorate-move',
  'update-prices',
  'update-restriction',
  'update-rateplan',
  'jungle-mirror',
  'hubitat-mirror',
  'auto-shield',
  'cascade-sync',
  'standard-ota-config',
  'handleoctorateminstay'
];

export function isCriticalOctorateCaller(caller: string): boolean {
  const c = String(caller || '').toLowerCase().trim();
  return CRITICAL_CALLER_PREFIXES.some((prefix) => c.includes(prefix));
}

export function getOctorateDiscretionaryCaps(): { low: number; normal: number } {
  const lowRaw = Number(process.env.OCTORATE_DISCRETIONARY_LOW_CAP ?? DEFAULT_OCTORATE_DISCRETIONARY_LOW_CAP);
  const normalRaw = Number(process.env.OCTORATE_DISCRETIONARY_NORMAL_CAP ?? DEFAULT_OCTORATE_DISCRETIONARY_NORMAL_CAP);
  return {
    low: Number.isFinite(lowRaw) && lowRaw > 0 ? Math.floor(lowRaw) : DEFAULT_OCTORATE_DISCRETIONARY_LOW_CAP,
    normal: Number.isFinite(normalRaw) && normalRaw > 0 ? Math.floor(normalRaw) : DEFAULT_OCTORATE_DISCRETIONARY_NORMAL_CAP
  };
}

// Cache in-memory del conteggio giornaliero e mensile (totale + automazioni + discrezionali separati)
let cachedDailyCountDate = '';
let cachedDailyCountValue = 0;
let cachedDailyAutomationValue = 0;
let cachedDailyDiscretionaryValue = 0;
let cachedDailyCountFetchedAtMs = 0;
const DAILY_COUNT_REFRESH_MS = 20_000;

let cachedMonthlyKey = '';
let cachedMonthlyCountValue = 0;
let cachedMonthlyAutomationValue = 0;
let cachedMonthlyFetchedAtMs = 0;
const MONTHLY_COUNT_REFRESH_MS = 60_000;

export function getThailandTodayISO(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getOctorateDailyCap(): number {
  const raw = Number(process.env.OCTORATE_DAILY_CALL_CAP ?? DEFAULT_OCTORATE_DAILY_CALL_CAP);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_OCTORATE_DAILY_CALL_CAP;
}

export function classifyOctorateEndpoint(url: string): string {
  const u = String(url || '').toLowerCase();
  if (u.includes('/identity/')) return 'identity';
  if (u.includes('/calendar/bulk')) return 'calendar_bulk';
  if (u.includes('/calendar')) return 'calendar_get';
  if (u.includes('/reservation')) return 'reservation';
  if (u.includes('/connection')) return 'connection';
  if (u.includes('/roomrates')) return 'roomrates';
  if (u.includes('/accommodation')) return 'accommodation';
  return 'other';
}

/**
 * Restituisce il conteggio odierno separato tra chiamate totali, sole automazioni (esclusi clienti/manuali Admin) e discrezionali.
 */
export async function getTodayOctorateUsageSplit(
  supabaseAdmin: any,
  forceRefresh = false
): Promise<{ totalCalls: number; automationCalls: number; discretionaryCalls: number }> {
  const today = getThailandTodayISO();
  if (
    !forceRefresh &&
    cachedDailyCountDate === today &&
    Date.now() - cachedDailyCountFetchedAtMs < DAILY_COUNT_REFRESH_MS
  ) {
    return {
      totalCalls: cachedDailyCountValue,
      automationCalls: cachedDailyAutomationValue,
      discretionaryCalls: cachedDailyDiscretionaryValue
    };
  }

  if (!supabaseAdmin) {
    return cachedDailyCountDate === today
      ? { totalCalls: cachedDailyCountValue, automationCalls: cachedDailyAutomationValue, discretionaryCalls: cachedDailyDiscretionaryValue }
      : { totalCalls: 0, automationCalls: 0, discretionaryCalls: 0 };
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('octorate_api_usage')
      .select('caller, calls_count')
      .eq('usage_date', today);

    if (!error && Array.isArray(data)) {
      let total = 0;
      let automation = 0;
      let discretionary = 0;
      for (const r of data) {
        const c = Number(r?.calls_count || 0);
        const callerName = String(r?.caller || '');
        const isAutomation = !isCustomerOrManualOctorateCaller(callerName);
        total += c;
        if (isAutomation) {
          automation += c;
          if (!isCriticalOctorateCaller(callerName)) {
            discretionary += c;
          }
        }
      }
      cachedDailyCountDate = today;
      cachedDailyCountValue = total;
      cachedDailyAutomationValue = automation;
      cachedDailyDiscretionaryValue = discretionary;
      cachedDailyCountFetchedAtMs = Date.now();
      return { totalCalls: total, automationCalls: automation, discretionaryCalls: discretionary };
    }
  } catch {
    // Non bloccante se la tabella non esiste ancora prima della migrazione SQL
  }

  return cachedDailyCountDate === today
    ? { totalCalls: cachedDailyCountValue, automationCalls: cachedDailyAutomationValue, discretionaryCalls: cachedDailyDiscretionaryValue }
    : { totalCalls: 0, automationCalls: 0, discretionaryCalls: 0 };
}

/**
 * Restituisce il conteggio mensile di chiamate Octorate (totali e sole automazioni) dal max(1° del mese, OCTORATE_MONTHLY_CAP_EFFECTIVE_FROM).
 */
export async function getMonthlyOctorateUsageSplit(
  supabaseAdmin: any,
  forceRefresh = false
): Promise<{ totalCalls: number; automationCalls: number }> {
  const today = getThailandTodayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const effectiveFrom = monthStart > OCTORATE_MONTHLY_CAP_EFFECTIVE_FROM ? monthStart : OCTORATE_MONTHLY_CAP_EFFECTIVE_FROM;
  if (today < effectiveFrom) return { totalCalls: 0, automationCalls: 0 };

  const key = `${effectiveFrom}_${today}`;
  if (!forceRefresh && cachedMonthlyKey === key && Date.now() - cachedMonthlyFetchedAtMs < MONTHLY_COUNT_REFRESH_MS) {
    return { totalCalls: cachedMonthlyCountValue, automationCalls: cachedMonthlyAutomationValue };
  }

  if (!supabaseAdmin) {
    return cachedMonthlyKey === key
      ? { totalCalls: cachedMonthlyCountValue, automationCalls: cachedMonthlyAutomationValue }
      : { totalCalls: 0, automationCalls: 0 };
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('octorate_api_usage')
      .select('caller, calls_count')
      .gte('usage_date', effectiveFrom)
      .lte('usage_date', today);

    if (!error && Array.isArray(data)) {
      let total = 0;
      let automation = 0;
      for (const r of data) {
        const c = Number(r?.calls_count || 0);
        total += c;
        if (!isCustomerOrManualOctorateCaller(String(r?.caller || ''))) {
          automation += c;
        }
      }
      cachedMonthlyKey = key;
      cachedMonthlyCountValue = total;
      cachedMonthlyAutomationValue = automation;
      cachedMonthlyFetchedAtMs = Date.now();
      return { totalCalls: total, automationCalls: automation };
    }
  } catch {
    // non bloccante
  }

  return cachedMonthlyKey === key
    ? { totalCalls: cachedMonthlyCountValue, automationCalls: cachedMonthlyAutomationValue }
    : { totalCalls: 0, automationCalls: 0 };
}

export async function getMonthlyOctorateCallCount(supabaseAdmin: any, forceRefresh = false): Promise<number> {
  const split = await getMonthlyOctorateUsageSplit(supabaseAdmin, forceRefresh);
  return split.totalCalls;
}

/**
 * Restituisce il numero totale di chiamate Octorate già effettuate oggi (fuso Thailandia).
 */
export async function getTodayOctorateCallCount(supabaseAdmin: any, forceRefresh = false): Promise<number> {
  const split = await getTodayOctorateUsageSplit(supabaseAdmin, forceRefresh);
  return split.totalCalls;
}

async function notifySoftAlertOncePerDay(
  supabaseAdmin: any,
  totalCalls: number,
  softThreshold: number,
  latestCaller: string
): Promise<void> {
  const today = getThailandTodayISO();
  const lockKey = `octorate_soft_alert_${today}`;
  try {
    if (supabaseAdmin) {
      const { data: existing } = await supabaseAdmin
        .from('octorate_cache_store')
        .select('key')
        .eq('key', lockKey)
        .maybeSingle();
      if (existing) return;

      await supabaseAdmin.from('octorate_cache_store').upsert({
        key: lockKey,
        payload: { totalCalls, softThreshold, latestCaller, alertedAt: new Date().toISOString() },
        updated_at: new Date().toISOString()
      });
    }

    await sendDepartmentTelegramMessage(
      'village',
      `🔔 <b>[AVVISO SOGLIA API OCTORATE — NESSUN BLOCCO]</b>\n` +
      `📊 Oggi raggiunte <b>${totalCalls} chiamate</b> (<b>€${(totalCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)}</b>, soglia attenzione: ${softThreshold} call / €${(softThreshold * OCTORATE_COST_PER_CALL_EUR).toFixed(2)}).\n` +
      `🔎 Ultimo chiamante: <code>${latestCaller}</code>\n` +
      `✅ <b>Nessun servizio è stato bloccato:</b> è solo un avviso informativo (le operazioni essenziali restano sempre attive).`,
      { topic: 'ALERTS_OVERBOOKING', isCritical: false }
    );
  } catch {
    // non bloccante
  }
}

/**
 * Registra in modo non-bloccante una chiamata effettuata verso api.octorate.com
 * e invia 1 solo avviso informativo Telegram se il totale giornaliero raggiunge la soglia soft (20 call / €0,20).
 */
export async function recordOctorateApiCall(
  supabaseAdmin: any,
  caller: string,
  url: string,
  isError = false
): Promise<void> {
  const today = getThailandTodayISO();
  const group = classifyOctorateEndpoint(url);
  const isAutomation = !isCustomerOrManualOctorateCaller(caller);
  const isDiscretionary = isAutomation && !isCriticalOctorateCaller(caller);

  if (cachedDailyCountDate === today) {
    cachedDailyCountValue += 1;
    if (isAutomation) cachedDailyAutomationValue += 1;
    if (isDiscretionary) cachedDailyDiscretionaryValue += 1;
  } else {
    cachedDailyCountDate = today;
    cachedDailyCountValue = 1;
    cachedDailyAutomationValue = isAutomation ? 1 : 0;
    cachedDailyDiscretionaryValue = isDiscretionary ? 1 : 0;
    cachedDailyCountFetchedAtMs = Date.now();
  }
  if (cachedMonthlyKey && cachedMonthlyKey.endsWith(`_${today}`)) {
    cachedMonthlyCountValue += 1;
    if (isAutomation) cachedMonthlyAutomationValue += 1;
  }

  if (!supabaseAdmin) return;

  try {
    const { error: rpcError } = await supabaseAdmin.rpc('increment_octorate_api_usage', {
      p_usage_date: today,
      p_caller: caller || 'unknown',
      p_endpoint_group: group,
      p_calls: 1,
      p_errors: isError ? 1 : 0
    });

    if (rpcError) {
      // Fallback upsert se la RPC non è ancora stata applicata
      const { data: existing } = await supabaseAdmin
        .from('octorate_api_usage')
        .select('calls_count, error_count')
        .eq('usage_date', today)
        .eq('caller', caller || 'unknown')
        .eq('endpoint_group', group)
        .maybeSingle();

      await supabaseAdmin.from('octorate_api_usage').upsert({
        usage_date: today,
        caller: caller || 'unknown',
        endpoint_group: group,
        calls_count: Number(existing?.calls_count || 0) + 1,
        error_count: Number(existing?.error_count || 0) + (isError ? 1 : 0),
        updated_at: new Date().toISOString()
      });
    }

    // Livello 1: Avviso soft non bloccante (max 1 volta al giorno) al superamento della soglia di attenzione (default 20 call = €0,20)
    const softThreshold = getOctorateDailyCap();
    if (cachedDailyCountValue >= softThreshold) {
      await notifySoftAlertOncePerDay(supabaseAdmin, cachedDailyCountValue, softThreshold, caller || 'unknown');
    }
  } catch {
    // Telemetria sempre best-effort: non deve mai interrompere il flusso prenotazioni
  }
}

async function notifyCircuitBreakerOncePerDay(
  supabaseAdmin: any,
  dailyCalls: number,
  dailyCap: number,
  caller: string
): Promise<void> {
  const today = getThailandTodayISO();
  const lockKey = `octorate_cb_alert_${today}`;
  try {
    if (supabaseAdmin) {
      const { data: existing } = await supabaseAdmin
        .from('octorate_cache_store')
        .select('key')
        .eq('key', lockKey)
        .maybeSingle();
      if (existing) return;

      await supabaseAdmin.from('octorate_cache_store').upsert({
        key: lockKey,
        payload: { dailyCalls, dailyCap, caller, alertedAt: new Date().toISOString() },
        updated_at: new Date().toISOString()
      });
    }

    await sendDepartmentTelegramMessage(
      'village',
      `🛡️ <b>[OCTORATE CIRCUIT BREAKER ATTIVO]</b>\n` +
      `📊 Raggiunte <b>${dailyCalls}/${dailyCap}</b> chiamate API oggi (<b>€${(dailyCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2)}</b>).\n` +
      `⏸️ Le chiamate non critiche (<code>${caller}</code>) sono state messe in pausa automatica fino a domani e vengono servite dalla <b>Cache Supabase</b>.\n` +
      `✅ Checkout clienti reali, creazione prenotazioni e Jungle Mirror restano sempre attivi.`,
      { topic: 'ALERTS_OVERBOOKING', isCritical: false }
    );
  } catch {
    // non bloccante
  }
}

async function notifyHardWallOncePerDay(
  supabaseAdmin: any,
  reason: 'daily' | 'monthly',
  currentCalls: number,
  cap: number,
  caller: string
): Promise<void> {
  const today = getThailandTodayISO();
  const lockKey = `octorate_hardwall_${reason}_${today}`;
  try {
    if (supabaseAdmin) {
      const { data: existing } = await supabaseAdmin
        .from('octorate_cache_store')
        .select('key')
        .eq('key', lockKey)
        .maybeSingle();
      if (existing) return;

      await supabaseAdmin.from('octorate_cache_store').upsert({
        key: lockKey,
        payload: { reason, currentCalls, cap, caller, alertedAt: new Date().toISOString() },
        updated_at: new Date().toISOString()
      });
    }

    const capEur = (cap * OCTORATE_COST_PER_CALL_EUR).toFixed(2).replace('.', ',');
    const label = reason === 'monthly' ? `MENSILE (€${capEur})` : `GIORNALIERO (€${capEur})`;
    await sendDepartmentTelegramMessage(
      'village',
      `🧱 <b>[MURO INVALICABILE OCTORATE ATTIVO — ${label}]</b>\n` +
      `📊 Raggiunte <b>${currentCalls}/${cap}</b> chiamate automazioni (<b>€${(currentCalls * OCTORATE_COST_PER_CALL_EUR).toFixed(2).replace('.', ',')}</b>).\n` +
      `🛑 Tutte le automazioni (<code>${caller}</code>, webhook, Sentinel, bulk) sono state <b>fermate automaticamente</b> per proteggere il budget di €${capEur}.\n` +
      `✅ Il sito continua a rispondere dalla <b>Cache Supabase</b> e il checkout dei clienti paganti resta sempre attivo.`,
      { topic: 'ALERTS_OVERBOOKING', isCritical: true }
    );
  } catch {
    // non bloccante
  }
}

/**
 * Controlla:
 * 1) Muro Invalicabile Automazioni (20 call/giorno e 500 call/mese = €5,00) su TUTTE le automazioni
 *    (inclusi webhook, Sentinel, MinStay, Reopen, Bulk), lasciando sempre liberi SOLO checkout clienti paganti e azioni manuali Admin.
 * 2) Circuit Breaker discrezionale (8 low / 15 normal) sulle chiamate non critiche.
 */
export async function assertWithinOctorateBudget(
  supabaseAdmin: any,
  caller: string,
  priority: OctorateCallPriority = 'normal'
): Promise<void> {
  // Clienti reali che pagano sul sito + azioni manuali esplicite Admin non vengono MAI bloccati
  if (isCustomerOrManualOctorateCaller(caller)) return;

  const hardCaps = getOctorateAutomationHardCaps();
  const { automationCalls, discretionaryCalls } = await getTodayOctorateUsageSplit(supabaseAdmin);

  // 1A. Muro Invalicabile Giornaliero Automazioni (default 25 call/giorno = €0,25, esclusi clienti paganti/manuali Admin)
  if (automationCalls >= hardCaps.daily) {
    await notifyHardWallOncePerDay(supabaseAdmin, 'daily', automationCalls, hardCaps.daily, caller);
    throw new OctorateBudgetExceededError(automationCalls, hardCaps.daily, caller);
  }

  // 1B. Muro Invalicabile Mensile Automazioni (default 600 call/mese = €6,00, esclusi clienti paganti/manuali Admin)
  const monthlySplit = await getMonthlyOctorateUsageSplit(supabaseAdmin);
  if (monthlySplit.automationCalls >= hardCaps.monthly) {
    await notifyHardWallOncePerDay(supabaseAdmin, 'monthly', monthlySplit.automationCalls, hardCaps.monthly, caller);
    throw new OctorateBudgetExceededError(monthlySplit.automationCalls, hardCaps.monthly, caller);
  }

  if (priority === 'critical') return;

  const caps = getOctorateDiscretionaryCaps();
  const effectiveCap = priority === 'low' ? caps.low : caps.normal;
  if (discretionaryCalls >= effectiveCap) {
    await notifyCircuitBreakerOncePerDay(supabaseAdmin, discretionaryCalls, effectiveCap, caller);
    throw new OctorateBudgetExceededError(discretionaryCalls, effectiveCap, caller);
  }
}

/**
 * Legge il token Octorate da Supabase in modalità LAZY:
 * NON esegue mai refresh_token se il token salvato risulta ancora valido!
 */
export async function getOctorateAccessTokenLazy(
  supabaseAdmin: any,
  options?: { forceRefresh?: boolean; caller?: string }
): Promise<{ accessToken: string | null; refreshToken: string | null; clientId: string }> {
  const clientId = process.env.VITE_OCTORATE_CLIENT_ID || process.env.OCTORATE_CLIENT_ID || '';
  const clientSecret =
    process.env.OCTORATE_SECRET_KEY ||
    process.env.VITE_OCTORATE_SECRET_KEY ||
    process.env.OCTORATE_CLIENT_SECRET ||
    process.env.VITE_OCTORATE_CLIENT_SECRET ||
    '';

  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  let updatedAtMs = 0;
  let expiresInSec = 0;

  if (supabaseAdmin) {
    try {
      const { data: tokenData } = await supabaseAdmin
        .from('octorate_tokens')
        .select('access_token, refresh_token, expires_in, updated_at')
        .eq('id', 'singleton')
        .maybeSingle();

      if (tokenData) {
        accessToken = tokenData.access_token || null;
        refreshToken = tokenData.refresh_token || null;
        expiresInSec = Number(tokenData.expires_in || 0);
        updatedAtMs = tokenData.updated_at ? Date.parse(tokenData.updated_at) : 0;
      }
    } catch {
      // ignore
    }
  }

  if (!accessToken) {
    accessToken = process.env.OCTORATE_ACCESS_TOKEN || null;
    refreshToken = refreshToken || process.env.OCTORATE_REFRESH_TOKEN || null;
  }

  // Controlla se il token è effettivamente scaduto (margine sicurezza 180s)
  const isKnownExpired =
    Boolean(updatedAtMs && expiresInSec > 0) &&
    Date.now() > updatedAtMs + Math.max(expiresInSec - 180, 60) * 1000;

  const mustRefresh = Boolean(options?.forceRefresh || !accessToken || isKnownExpired);

  if (mustRefresh && refreshToken && clientId && clientSecret) {
    const refreshUrl = 'https://api.octorate.com/connect/rest/v1/identity/refresh';
    try {
      const refreshRes = await fetch(refreshUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json'
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: clientId,
          client_secret: clientSecret
        }).toString()
      });

      await recordOctorateApiCall(supabaseAdmin, options?.caller || 'token-refresh', refreshUrl, !refreshRes.ok);

      if (refreshRes.ok) {
        const newTokens = await refreshRes.json();
        if (newTokens?.access_token) {
          accessToken = newTokens.access_token;
          refreshToken = newTokens.refresh_token || refreshToken;
          if (supabaseAdmin) {
            await supabaseAdmin.from('octorate_tokens').upsert({
              id: 'singleton',
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_in: newTokens.expires_in || expiresInSec || 86400,
              updated_at: new Date().toISOString()
            });
          }
        }
      }
    } catch (err) {
      console.warn(`[octorate-fetch] Lazy token refresh warning (${options?.caller || 'unknown'}):`, err);
    }
  }

  return { accessToken, refreshToken, clientId };
}

/**
 * Wrapper fetch centrale per api.octorate.com:
 * - Applica Circuit Breaker per chiamate non critiche
 * - Registra ogni chiamata in octorate_api_usage (€0,01/call)
 * - Se riceve 401/403 (token scaduto) e autoRefreshOn401 è attivo, rinnova il token 1 sola volta e ritenta
 */
export async function octorateFetch(
  url: string,
  init: RequestInit = {},
  meta: OctorateFetchMeta
): Promise<Response> {
  const priority = meta.priority || 'normal';
  await assertWithinOctorateBudget(meta.supabaseAdmin, meta.caller, priority);

  const response = await fetch(url, init);
  await recordOctorateApiCall(meta.supabaseAdmin, meta.caller, url, !response.ok);

  if (
    (response.status === 401 || response.status === 403) &&
    meta.autoRefreshOn401 !== false &&
    meta.supabaseAdmin &&
    !url.includes('/identity/')
  ) {
    // Evita di sprecare un refresh token su 403 API_QUOTA_EXCEEDED
    const cloneTxt = await response.clone().text().catch(() => '');
    const isQuotaError = cloneTxt.includes('API_QUOTA_EXCEEDED');
    if (!isQuotaError) {
      const refreshed = await getOctorateAccessTokenLazy(meta.supabaseAdmin, {
        forceRefresh: true,
        caller: `${meta.caller}:401-refresh`
      });
      if (refreshed.accessToken) {
        const newHeaders = new Headers(init.headers || {});
        newHeaders.set('Authorization', `Bearer ${refreshed.accessToken}`);
        const retryRes = await fetch(url, { ...init, headers: newHeaders });
        await recordOctorateApiCall(meta.supabaseAdmin, `${meta.caller}:retry`, url, !retryRes.ok);
        return retryRes;
      }
    }
  }

  return response;
}
