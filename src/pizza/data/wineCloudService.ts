import { WineCardData, INITIAL_WINE_COLLECTION } from './wineData';

const CLOUD_JSON_URL = 'https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/site-images/wine_collection.json';

// Client 5-min TTL cache + in-flight deduplication (zero Date.now() cache-busting on Supabase Storage)
const WINE_CLIENT_TTL_MS = 5 * 60 * 1000;
let cachedWines: WineCardData[] | null = null;
let cachedWinesAt = 0;
let inFlightWinesPromise: Promise<WineCardData[]> | null = null;

/**
 * Carica la collezione di vini tramite API Vercel Edge-cached (/api/wine-collection),
 * con fallback trasparente su Storage (bucket 5 min), localStorage o INITIAL_WINE_COLLECTION.
 */
export async function fetchCloudWineCollection(options?: { force?: boolean }): Promise<WineCardData[]> {
  const force = Boolean(options?.force);
  if (!force && cachedWines && Date.now() - cachedWinesAt < WINE_CLIENT_TTL_MS) {
    return cachedWines;
  }
  if (!force && inFlightWinesPromise) {
    return inFlightWinesPromise;
  }

  const runFetch = async (): Promise<WineCardData[]> => {
    // 1. Primary: Vercel CDN-cached API route
    try {
      const apiRes = await fetch(force ? '/api/wine-collection?force=1' : '/api/wine-collection', {
        cache: force ? 'no-store' : 'default'
      });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData?.success && Array.isArray(apiData.collection) && apiData.collection.length > 0) {
          cachedWines = apiData.collection;
          cachedWinesAt = Date.now();
          try {
            localStorage.setItem('fp_wine_collection', JSON.stringify(apiData.collection));
          } catch (_) {}
          return apiData.collection;
        }
      }
    } catch (_) {}

    // 2. Fallback: public Storage JSON con bucket 5 minuti
    try {
      const bucket = force ? `${Date.now()}` : `${Math.floor(Date.now() / 300000)}`;
      const res = await fetch(`${CLOUD_JSON_URL}?_v=${bucket}`, {
        cache: force ? 'no-store' : 'default'
      });

      if (res.ok) {
        const cloudData = await res.json();
        if (Array.isArray(cloudData) && cloudData.length > 0) {
          cachedWines = cloudData;
          cachedWinesAt = Date.now();
          try {
            localStorage.setItem('fp_wine_collection', JSON.stringify(cloudData));
          } catch (_) {}
          return cloudData;
        }
      }
    } catch (err) {
      console.warn('[WineCloudService] Fetch cloud fallito, uso fallback locale:', err);
    }

    // Fallback 1: localStorage
    try {
      const saved = localStorage.getItem('fp_wine_collection');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (_) {}

    // Fallback 2: Codice sorgente master
    return INITIAL_WINE_COLLECTION;
  };

  inFlightWinesPromise = runFetch().finally(() => {
    inFlightWinesPromise = null;
  });
  return inFlightWinesPromise;
}

/**
 * Salva la collezione aggiornata e l'eventuale nuova immagine di bottiglia
 * tramite l'endpoint backend `/api/wine-collection` con chiave service_role.
 * Bypassa al 100% le regole RLS di Supabase e aggiorna il Cloud per tutti i dispositivi.
 */
export async function saveCloudWineCollection(
  updatedCollection: WineCardData[],
  imageUpload?: { fileName: string; dataBase64: string }
): Promise<{ success: boolean; imageUrl?: string; error?: string }> {
  try {
    cachedWines = updatedCollection;
    cachedWinesAt = Date.now();
    // 1. Salva subito in localStorage come cache istantanea
    try {
      localStorage.setItem('fp_wine_collection', JSON.stringify(updatedCollection));
    } catch (_) {}

    // 2. Invia al backend per persistenza permanente nel Cloud Supabase
    const response = await fetch('/api/wine-collection', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        collection: updatedCollection,
        uploadImage: imageUpload
      })
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    return {
      success: true,
      imageUrl: data.imageUrl
    };
  } catch (err: any) {
    console.error('[WineCloudService] Errore salvataggio Cloud:', err);
    return {
      success: false,
      error: err.message || 'Errore di connessione'
    };
  }
}
