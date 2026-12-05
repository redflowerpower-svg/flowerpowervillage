export interface VillageWineConfig {
  disabledWineIds: string[];
  priceOverrides?: Record<string, number>;
  updatedAt?: string;
}

const STORAGE_KEY = 'fp_village_wine_config';
const CLOUD_JSON_URL = 'https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/site-images/village_wine_config.json';

const DEFAULT_CONFIG: VillageWineConfig = {
  disabledWineIds: [],
  priceOverrides: {}
};

// Client 5-min TTL cache + in-flight deduplication (zero Date.now() cache-busting)
const VILLAGE_WINE_TTL_MS = 5 * 60 * 1000;
let cachedVillageWine: VillageWineConfig | null = null;
let cachedVillageWineAt = 0;
let inFlightVillageWine: Promise<VillageWineConfig> | null = null;

/**
 * Carica la configurazione della carta vini per il Villaggio a Koh Phayam
 * tramite API Vercel CDN-cached (/api/wine-collection?scope=village), con fallback su Storage e localStorage.
 */
export async function fetchVillageWineConfig(options?: { force?: boolean }): Promise<VillageWineConfig> {
  const force = Boolean(options?.force);
  if (!force && cachedVillageWine && Date.now() - cachedVillageWineAt < VILLAGE_WINE_TTL_MS) {
    return cachedVillageWine;
  }
  if (!force && inFlightVillageWine) {
    return inFlightVillageWine;
  }

  const runFetch = async (): Promise<VillageWineConfig> => {
    // Tentativo 1: API endpoint Vercel CDN-cached (senza _ts=Date.now())
    try {
      const apiUrl = force ? '/api/wine-collection?scope=village&force=1' : '/api/wine-collection?scope=village';
      const res = await fetch(apiUrl, {
        cache: force ? 'no-store' : 'default'
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.config) {
          const config: VillageWineConfig = {
            disabledWineIds: Array.isArray(data.config.disabledWineIds) ? data.config.disabledWineIds : [],
            priceOverrides: data.config.priceOverrides || {},
            updatedAt: data.config.updatedAt
          };
          cachedVillageWine = config;
          cachedVillageWineAt = Date.now();
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
          } catch (_) {}
          return config;
        }
      }
    } catch (_) {}

    // Tentativo 2: Fetch diretto da Supabase Storage pubblico con bucket 5 minuti
    try {
      const bucket = force ? `${Date.now()}` : `${Math.floor(Date.now() / 300000)}`;
      const directRes = await fetch(`${CLOUD_JSON_URL}?_v=${bucket}`, {
        cache: force ? 'no-store' : 'default'
      });
      if (directRes.ok) {
        const cloudData = await directRes.json();
        if (cloudData && typeof cloudData === 'object') {
          const config: VillageWineConfig = {
            disabledWineIds: Array.isArray(cloudData.disabledWineIds) ? cloudData.disabledWineIds : [],
            priceOverrides: cloudData.priceOverrides || {},
            updatedAt: cloudData.updatedAt
          };
          cachedVillageWine = config;
          cachedVillageWineAt = Date.now();
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
          } catch (_) {}
          return config;
        }
      }
    } catch (_) {}

    // Fallback 3: localStorage
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            disabledWineIds: Array.isArray(parsed.disabledWineIds) ? parsed.disabledWineIds : [],
            priceOverrides: parsed.priceOverrides || {},
            updatedAt: parsed.updatedAt
          };
        }
      }
    } catch (_) {}

    return DEFAULT_CONFIG;
  };

  inFlightVillageWine = runFetch().finally(() => {
    inFlightVillageWine = null;
  });
  return inFlightVillageWine;
}

/**
 * Salva la configurazione della carta vini per il Villaggio.
 * Persiste immediatamente in localStorage e sincronizza nel Cloud Supabase.
 */
export async function saveVillageWineConfig(config: VillageWineConfig): Promise<{ success: boolean; error?: string }> {
  const payload: VillageWineConfig = {
    disabledWineIds: Array.isArray(config.disabledWineIds) ? config.disabledWineIds : [],
    priceOverrides: config.priceOverrides || {},
    updatedAt: new Date().toISOString()
  };

  cachedVillageWine = payload;
  cachedVillageWineAt = Date.now();

  // 1. Cache immediata in localStorage
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {}

  // 2. Chiamata API backend per persistenza Supabase service_role
  try {
    const response = await fetch('/api/wine-collection', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        scope: 'village',
        config: payload
      })
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `HTTP ${response.status}`);
    }

    return { success: true };
  } catch (err: any) {
    console.warn('[VillageWineCloudService] Errore sync cloud (salvato solo localmente):', err);
    return {
      success: false,
      error: err.message || 'Errore di connessione'
    };
  }
}

