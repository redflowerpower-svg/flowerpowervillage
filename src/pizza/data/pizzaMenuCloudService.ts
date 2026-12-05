import { supabase } from '../../lib/supabase';

export interface PizzaMenuOverrides {
  availability: Record<string, boolean>; // id -> is_available (false = sold out)
  dailySpecials: Record<string, boolean>; // id -> is_daily_special
  prices: Record<string, number>; // id -> price override
  lastUpdated?: string;
}

const CLOUD_JSON_URL = 'https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/site-images/pizza_menu_overrides.json';

// Singleton 3-min TTL cache + in-flight deduplication to avoid hammering Supabase Storage
const MENU_OVERRIDES_TTL_MS = 180000;
let memoryOverridesCache: PizzaMenuOverrides | null = null;
let memoryOverridesFetchedAt = 0;
let inFlightOverridesPromise: Promise<PizzaMenuOverrides> | null = null;

/**
 * Carica gli overrides del menu (disponibilità, specialità del giorno, prezzi)
 * tramite API Vercel CDN-cached (0 log Supabase), con fallback su Storage e localStorage.
 */
export async function fetchCloudMenuOverrides(options?: { force?: boolean }): Promise<PizzaMenuOverrides> {
  const force = Boolean(options?.force);
  const now = Date.now();

  if (!force && memoryOverridesCache && now - memoryOverridesFetchedAt < MENU_OVERRIDES_TTL_MS) {
    return memoryOverridesCache;
  }

  if (!force && inFlightOverridesPromise) {
    return inFlightOverridesPromise;
  }

  const runFetch = async (): Promise<PizzaMenuOverrides> => {
    // 1. Primary: Vercel Edge CDN-cached API /api/pizza-menu-sync (zero Supabase Storage logs from browsers)
    try {
      const apiUrl = force ? '/api/pizza-menu-sync?force=1' : '/api/pizza-menu-sync';
      const apiRes = await fetch(apiUrl, {
        cache: force ? 'no-store' : 'default'
      });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData.success && apiData.overrides) {
          const overrides: PizzaMenuOverrides = {
            availability: apiData.overrides.availability || {},
            dailySpecials: apiData.overrides.dailySpecials || {},
            prices: apiData.overrides.prices || {},
            lastUpdated: apiData.overrides.lastUpdated
          };
          memoryOverridesCache = overrides;
          memoryOverridesFetchedAt = Date.now();
          try {
            localStorage.setItem('fp_pizza_availability_overrides', JSON.stringify(overrides.availability));
            localStorage.setItem('fp_pizza_daily_specials_overrides', JSON.stringify(overrides.dailySpecials));
            localStorage.setItem('fp_pizza_prices_overrides', JSON.stringify(overrides.prices));
          } catch (_) {}
          return overrides;
        }
      }
    } catch (_) {}

    // 2. Fallback: public Storage JSON con bucket 5 minuti
    try {
      const cacheKey = force ? `${Date.now()}` : `${Math.floor(Date.now() / 300000)}`;
      const res = await fetch(`${CLOUD_JSON_URL}?_v=${cacheKey}`, {
        cache: force ? 'no-store' : 'default'
      });

      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          const overrides: PizzaMenuOverrides = {
            availability: data.availability || {},
            dailySpecials: data.dailySpecials || {},
            prices: data.prices || {},
            lastUpdated: data.lastUpdated
          };

          memoryOverridesCache = overrides;
          memoryOverridesFetchedAt = Date.now();

          try {
            localStorage.setItem('fp_pizza_availability_overrides', JSON.stringify(overrides.availability));
            localStorage.setItem('fp_pizza_daily_specials_overrides', JSON.stringify(overrides.dailySpecials));
            localStorage.setItem('fp_pizza_prices_overrides', JSON.stringify(overrides.prices));
          } catch (_) {}

          return overrides;
        }
      }
    } catch (err) {
      console.warn('[PizzaMenuCloudService] Fetch public storage notice:', err);
    }

    // 3. Fallback locale da localStorage
    const fallbackAvailability = (() => {
      try { return JSON.parse(localStorage.getItem('fp_pizza_availability_overrides') || '{}'); } catch { return {}; }
    })();
    const fallbackDaily = (() => {
      try { return JSON.parse(localStorage.getItem('fp_pizza_daily_specials_overrides') || '{}'); } catch { return {}; }
    })();
    const fallbackPrices = (() => {
      try { return JSON.parse(localStorage.getItem('fp_pizza_prices_overrides') || '{}'); } catch { return {}; }
    })();

    return {
      availability: fallbackAvailability,
      dailySpecials: fallbackDaily,
      prices: fallbackPrices,
      lastUpdated: new Date().toISOString()
    };
  };

  inFlightOverridesPromise = runFetch().finally(() => {
    inFlightOverridesPromise = null;
  });

  return inFlightOverridesPromise;
}

/**
 * Salva un aggiornamento di disponibilità, specialità o prezzo
 * tramite backend API `/api/pizza-menu-sync` con service_role.
 */
export async function saveCloudMenuOverride(payload: {
  availability?: Record<string, boolean>;
  dailySpecials?: Record<string, boolean>;
  prices?: Record<string, number>;
  updatedItem?: any;
}): Promise<boolean> {
  // Invalida subito la cache in memoria locale
  memoryOverridesFetchedAt = 0;

  // 1. Aggiorna subito in localStorage e notifica BroadcastChannel per reattività a 0ms
  try {
    if (payload.availability) {
      const stored = JSON.parse(localStorage.getItem('fp_pizza_availability_overrides') || '{}');
      const merged = { ...stored, ...payload.availability };
      localStorage.setItem('fp_pizza_availability_overrides', JSON.stringify(merged));
    }
    if (payload.dailySpecials) {
      const stored = JSON.parse(localStorage.getItem('fp_pizza_daily_specials_overrides') || '{}');
      const merged = { ...stored, ...payload.dailySpecials };
      localStorage.setItem('fp_pizza_daily_specials_overrides', JSON.stringify(merged));
    }
    if (payload.prices) {
      const stored = JSON.parse(localStorage.getItem('fp_pizza_prices_overrides') || '{}');
      const merged = { ...stored, ...payload.prices };
      localStorage.setItem('fp_pizza_prices_overrides', JSON.stringify(merged));
    }

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      new BroadcastChannel('fp_pizza_menu_sync').postMessage({
        type: 'MENU_SYNC_UPDATE',
        availability: payload.availability,
        dailySpecials: payload.dailySpecials,
        prices: payload.prices
      });
    }

    // Broadcast Realtime via Supabase per raggiungere tutti i tablet fisici e smartphone in rete
    try {
      supabase.channel('fp_pizza_menu_sync').send({
        type: 'broadcast',
        event: 'MENU_SYNC_UPDATE',
        payload: {
          availability: payload.availability,
          dailySpecials: payload.dailySpecials,
          prices: payload.prices
        }
      });
    } catch (_) {}
  } catch (_) {}

  // 2. Persisti sul Cloud permanente
  try {
    const res = await fetch('/api/pizza-menu-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch (e) {
    console.error('[PizzaMenuCloudService] Errore salvataggio Cloud:', e);
    return false;
  }
}
