import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

function getSupabaseAdmin() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  return createClient(supabaseUrl, serviceRoleKey);
}

// In-memory runtime cache (10 min TTL) + Vercel Edge CDN caching to protect Supabase Log Ingestion
const WINE_CACHE_TTL_MS = 10 * 60 * 1000;
const wineMemCache = new Map<string, { payload: any; fetchedAt: number }>();

export async function handleWineCollection(req: VercelRequest, res: VercelResponse) {
  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const scope = req.query.scope === 'village' ? 'village' : 'default';
    const force = req.query.force === '1' || req.query.force === 'true';
    if (force) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    } else {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    }

    try {
      const cached = wineMemCache.get(scope);
      if (!force && cached && Date.now() - cached.fetchedAt < WINE_CACHE_TTL_MS) {
        if (scope === 'village') {
          return res.status(200).json({ success: true, config: cached.payload });
        }
        return res.status(200).json({ success: true, collection: cached.payload });
      }

      const fileName = scope === 'village' ? 'village_wine_config.json' : 'wine_collection.json';

      const { data, error } = await supabase.storage
        .from('site-images')
        .download(fileName);

      if (error || !data) {
        if (scope === 'village') {
          const emptyCfg = { disabledWineIds: [], priceOverrides: {} };
          wineMemCache.set(scope, { payload: emptyCfg, fetchedAt: Date.now() });
          return res.status(200).json({ success: true, config: emptyCfg });
        }
        return res.status(200).json({ success: false, message: 'No cloud collection found', collection: [] });
      }

      const text = await data.text();
      const parsed = JSON.parse(text);
      wineMemCache.set(scope, { payload: parsed, fetchedAt: Date.now() });

      if (scope === 'village') {
        return res.status(200).json({ success: true, config: parsed });
      }
      return res.status(200).json({ success: true, collection: parsed });
    } catch (err: any) {
      const cached = wineMemCache.get(scope);
      if (cached) {
        return scope === 'village'
          ? res.status(200).json({ success: true, config: cached.payload })
          : res.status(200).json({ success: true, collection: cached.payload });
      }
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    try {
      const { collection, uploadImage, scope, config } = req.body || {};

      // Gestione configurazione disponibilità vini specifica per il Villaggio a Koh Phayam
      if (scope === 'village') {
        const villagePayload = config || { disabledWineIds: [], priceOverrides: {}, updatedAt: new Date().toISOString() };
        const jsonBuffer = Buffer.from(JSON.stringify(villagePayload, null, 2), 'utf8');

        const { error: saveErr } = await supabase.storage
          .from('site-images')
          .upload('village_wine_config.json', jsonBuffer, {
            contentType: 'application/json',
            cacheControl: '0',
            upsert: true
          });

        if (saveErr) {
          console.error('[API wine-collection] Village config save error:', saveErr);
          return res.status(500).json({ success: false, error: `Village config save failed: ${saveErr.message}` });
        }

        wineMemCache.set('village', { payload: villagePayload, fetchedAt: Date.now() });

        return res.status(200).json({
          success: true,
          scope: 'village',
          disabledCount: villagePayload.disabledWineIds?.length || 0,
          updatedAt: villagePayload.updatedAt
        });
      }

      let uploadedImageUrl: string | undefined = undefined;

      // Se c'è un'immagine da caricare via backend con service_role (bypassa RLS 100%)
      if (uploadImage && uploadImage.dataBase64 && uploadImage.fileName) {
        const cleanName = uploadImage.fileName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '') || `bottle-${Date.now()}`;

        const storagePath = `14-Wines/${cleanName}.webp`;

        // Strip data:image/...;base64, prefix if present
        const base64Data = uploadImage.dataBase64.replace(/^data:image\/[a-z0-9]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');

        const { error: upErr } = await supabase.storage
          .from('delivery_food')
          .upload(storagePath, buffer, {
            contentType: 'image/webp',
            cacheControl: '31536000',
            upsert: true
          });

        if (upErr) {
          console.error('[API wine-collection] Image upload error:', upErr);
          return res.status(500).json({ success: false, error: `Image upload failed: ${upErr.message}` });
        }

        const { data: pubData } = supabase.storage
          .from('delivery_food')
          .getPublicUrl(storagePath);

        uploadedImageUrl = pubData.publicUrl;
      }

      // Se viene inviata la collezione aggiornata, salvala sul cloud in site-images/wine_collection.json
      if (Array.isArray(collection) && collection.length > 0) {
        const jsonBuffer = Buffer.from(JSON.stringify(collection, null, 2), 'utf8');
        const { error: saveErr } = await supabase.storage
          .from('site-images')
          .upload('wine_collection.json', jsonBuffer, {
            contentType: 'application/json',
            cacheControl: '0',
            upsert: true
          });

        if (saveErr) {
          console.error('[API wine-collection] JSON save error:', saveErr);
          return res.status(500).json({ success: false, error: `JSON save failed: ${saveErr.message}` });
        }
        wineMemCache.set('default', { payload: collection, fetchedAt: Date.now() });
      }

      return res.status(200).json({
        success: true,
        imageUrl: uploadedImageUrl,
        collectionCount: collection?.length || 0
      });
    } catch (err: any) {
      console.error('[API wine-collection] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
