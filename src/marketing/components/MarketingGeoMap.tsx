import { useEffect, useState } from 'react';
import { APIProvider, Map as GoogleMap, Marker, useMap } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Loader2,
  MapPin,
  Plane,
  Plus,
  RotateCcw,
  Save,
  Ship,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { RANONG_DELIVERY_POLYGON } from '../../pizza/utils/geofence';
import type { GeoZonePin, LiveGoogleAdsCampaign } from '../types';

const SURGICAL_RANONG_ZONES: GeoZonePin[] = [
  {
    id: 'zone-restaurant',
    label: 'Flower Power Pizza, Hot Springs & Centro/Bus',
    kind: 'restaurant',
    lat: 9.9579545,
    lng: 98.6477837,
    radiusKm: 5,
    enabled: true,
  },
  {
    id: 'zone-pier',
    label: 'Moli Koh Phayam (Tai Kak + Speedboat) & Immigration',
    kind: 'pier',
    lat: 9.942,
    lng: 98.5935,
    radiusKm: 2,
    enabled: true,
  },
  {
    id: 'zone-airport',
    label: 'Aeroporto di Ranong (UNN)',
    kind: 'airport',
    lat: 9.7776,
    lng: 98.5855,
    radiusKm: 1.5,
    enabled: true,
  },
];

const ZONE_COLORS: Record<GeoZonePin['kind'], string> = {
  restaurant: '#f59e0b',
  transit: '#38bdf8',
  pier: '#a78bfa',
  airport: '#fb7185',
  custom: '#e879f9',
};

function ZoneIcon({ kind }: { kind: GeoZonePin['kind'] }) {
  if (kind === 'transit') return <Bus className="w-4 h-4 text-sky-400" />;
  if (kind === 'pier') return <Ship className="w-4 h-4 text-violet-400" />;
  if (kind === 'airport') return <Plane className="w-4 h-4 text-rose-400" />;
  return <MapPin className="w-4 h-4 text-amber-400" />;
}

function DeliveryAndZoneOverlays({ zones }: { zones: GeoZonePin[] }) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const deliveryPolygon = new google.maps.Polygon({
      paths: RANONG_DELIVERY_POLYGON,
      strokeColor: '#10b981',
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: '#10b981',
      fillOpacity: 0.14,
      clickable: false,
      map,
    });

    const circles = zones
      .filter((z) => z.enabled)
      .map(
        (z) =>
          new google.maps.Circle({
            center: { lat: z.lat, lng: z.lng },
            radius: z.radiusKm * 1000,
            strokeColor: ZONE_COLORS[z.kind],
            strokeOpacity: 0.85,
            strokeWeight: 2,
            fillColor: ZONE_COLORS[z.kind],
            fillOpacity: 0.14,
            clickable: false,
            map,
          })
      );

    return () => {
      deliveryPolygon.setMap(null);
      circles.forEach((c) => c.setMap(null));
    };
  }, [map, zones]);

  return null;
}

interface MarketingGeoMapProps {
  initialZones: GeoZonePin[];
  liveCampaigns: LiveGoogleAdsCampaign[];
  busyAction: string | null;
  onSaveZones: (zones: GeoZonePin[], applyToGoogleAds: boolean, campaignResourceName?: string) => Promise<void>;
}

export function MarketingGeoMap({
  initialZones,
  liveCampaigns,
  busyAction,
  onSaveZones,
}: MarketingGeoMapProps) {
  const [zones, setZones] = useState<GeoZonePin[]>(initialZones);
  const [selectedCampaignRn, setSelectedCampaignRn] = useState<string>(
    liveCampaigns[0]?.resourceName || ''
  );
  const [newPinLabel, setNewPinLabel] = useState<string>('');
  const [showConfirmSync, setShowConfirmSync] = useState<boolean>(false);

  useEffect(() => {
    setZones(initialZones);
  }, [initialZones]);

  useEffect(() => {
    if (!selectedCampaignRn && liveCampaigns[0]?.resourceName) {
      setSelectedCampaignRn(liveCampaigns[0].resourceName);
    }
  }, [liveCampaigns, selectedCampaignRn]);

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const enabledCount = zones.filter((z) => z.enabled).length;

  const updateZone = (id: string, patch: Partial<GeoZonePin>) => {
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  };

  const removeZone = (id: string) => {
    setZones((prev) => prev.filter((z) => z.id !== id));
  };

  const handleAddCustomPinAt = (lat: number, lng: number) => {
    const label = newPinLabel.trim() || `Zona Custom #${zones.length + 1}`;
    const pin: GeoZonePin = {
      id: `custom-${Date.now()}`,
      label,
      kind: 'custom',
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      radiusKm: 2,
      enabled: true,
    };
    setZones((prev) => [...prev, pin]);
    setNewPinLabel('');
  };

  return (
    <div className="space-y-5">
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-emerald-400" />
              Mappa Zone Delivery &amp; Geo-Targeting GPS Google Ads
            </h2>
            <p className="text-xs text-stone-400 leading-relaxed max-w-2xl">
              Il poligono <strong className="text-emerald-400">verde</strong> mostra la tua vera zona di consegna di Ranong (dal sito). I cerchi colorati sono i raggi GPS esatti inviati a Google Ads (sempre con opzione <strong>Presenza fisica</strong>).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="mkt-geo-reset-surgical-btn"
              type="button"
              disabled={busyAction !== null}
              onClick={() => setZones(SURGICAL_RANONG_ZONES)}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-950 hover:bg-stone-800 text-sky-300 border border-sky-700/50 px-3 py-2 rounded-xl disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina 3 Zone Chirurgiche Ranong</span>
            </button>
            <button
              id="mkt-geo-save-local-btn"
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onSaveZones(zones, false)}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-stone-100 border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-50"
            >
              {busyAction === 'geo-save' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Salva Zone</span>
            </button>
            <button
              id="mkt-geo-sync-ads-btn"
              type="button"
              disabled={busyAction !== null || enabledCount === 0}
              onClick={() => setShowConfirmSync(true)}
              className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-3.5 py-2 rounded-xl disabled:opacity-50"
            >
              {busyAction === 'geo-sync-ads' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UploadCloud className="w-3.5 h-3.5" />
              )}
              <span>Applica su Google Ads ({enabledCount} pin)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-stone-950/70 border border-stone-800 rounded-xl px-3 py-2">
          <label htmlFor="mkt-geo-new-label" className="text-[11px] font-bold text-stone-400 whitespace-nowrap">
            Clicca la mappa per aggiungere pin:
          </label>
          <input
            id="mkt-geo-new-label"
            type="text"
            value={newPinLabel}
            onChange={(e) => setNewPinLabel(e.target.value)}
            placeholder="Es. Hotel Farm House, Centro Commerciale..."
            className="flex-1 min-w-[180px] bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1 text-xs text-white"
          />
          <button
            id="mkt-geo-add-center-btn"
            type="button"
            onClick={() => handleAddCustomPinAt(9.9579545, 98.6477837)}
            className="inline-flex items-center gap-1 text-[11px] font-bold bg-fuchsia-950/60 hover:bg-fuchsia-900/70 text-fuchsia-300 border border-fuchsia-700/50 px-2.5 py-1 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Aggiungi Pin</span>
          </button>
        </div>

        <div className="fp-mkt-split-grid">
          {/* Interactive Map */}
          <div className="rounded-2xl overflow-hidden border border-stone-800 bg-stone-950 min-h-[360px]">
            {mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey}>
                <GoogleMap
                  defaultCenter={{ lat: 9.948, lng: 98.63 }}
                  defaultZoom={12}
                  gestureHandling="greedy"
                  mapId="fp-marketing-geo-map"
                  style={{ width: '100%', height: '380px' }}
                  onClick={(ev) => {
                    const latLng = ev.detail?.latLng;
                    if (latLng) {
                      handleAddCustomPinAt(latLng.lat, latLng.lng);
                    }
                  }}
                >
                  <DeliveryAndZoneOverlays zones={zones} />
                  {zones.map((z) => (
                    <Marker
                      key={z.id}
                      position={{ lat: z.lat, lng: z.lng }}
                      title={`${z.label} (${z.radiusKm} km)`}
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="h-[380px] flex flex-col items-center justify-center p-6 text-center gap-2 text-stone-400">
                <MapPin className="w-8 h-8 text-amber-400" />
                <p className="text-xs font-bold text-stone-200">
                  Mappa interattiva non caricata (manca `VITE_GOOGLE_MAPS_API_KEY`)
                </p>
                <p className="text-[11px]">
                  Puoi comunque attivare, modificare i raggi in km e sincronizzare tutti i pin GPS nella lista qui accanto.
                </p>
              </div>
            )}
          </div>

          {/* Zone List & Radius Controls */}
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {zones.map((z) => (
              <div
                key={z.id}
                id={`mkt-geo-zone-${z.id}`}
                className={`border rounded-xl p-3 space-y-2 transition-colors ${
                  z.enabled
                    ? 'bg-stone-950/90 border-stone-700'
                    : 'bg-stone-950/40 border-stone-800 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={z.enabled}
                      onChange={(e) => updateZone(z.id, { enabled: e.target.checked })}
                      className="accent-amber-500 w-4 h-4 flex-shrink-0"
                    />
                    <ZoneIcon kind={z.kind} />
                    <span className="text-xs font-bold text-white truncate">{z.label}</span>
                  </label>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span
                      className="text-xs font-black px-2 py-0.5 rounded-full border border-stone-700"
                      style={{ color: ZONE_COLORS[z.kind] }}
                    >
                      {z.radiusKm} km
                    </span>
                    {z.kind === 'custom' && (
                      <button
                        type="button"
                        onClick={() => removeZone(z.id)}
                        aria-label={`Rimuovi ${z.label}`}
                        className="text-stone-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-stone-500">1 km</span>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={0.5}
                    value={z.radiusKm}
                    onChange={(e) => updateZone(z.id, { radiusKm: Number(e.target.value) })}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="text-[10px] text-stone-500">15 km</span>
                </div>
                <div className="text-[10px] text-stone-500">
                  GPS: {z.lat.toFixed(5)}, {z.lng.toFixed(5)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {showConfirmSync && (
        <div
          id="mkt-geo-confirm-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-stone-900 border border-amber-500/50 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-400 flex-shrink-0" />
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">
                  Conferma sincronizzazione Zone GPS
                </h3>
                <p className="text-xs text-stone-300 leading-relaxed">
                  Verranno sostituiti i cerchi GPS di prossimità della campagna selezionata con i{' '}
                  <strong>{enabledCount} pin attivi</strong> e verrà forzata l&apos;opzione{' '}
                  <strong>Solo Presenza Fisica</strong>. La campagna non verrà attivata.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mkt-geo-campaign-select" className="text-xs font-bold text-stone-300">
                Campagna Google Ads di destinazione
              </label>
              {liveCampaigns.length > 0 ? (
                <select
                  id="mkt-geo-campaign-select"
                  value={selectedCampaignRn}
                  onChange={(e) => setSelectedCampaignRn(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {liveCampaigns.map((c) => (
                    <option key={c.resourceName} value={c.resourceName}>
                      {c.name} ({c.status})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-700/40 rounded-xl p-2.5">
                  Apri prima la scheda <strong>Telecomando Ads</strong> e clicca{' '}
                  <strong>Carica Stato Live da Google Ads</strong> per rilevare la campagna.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmSync(false)}
                className="text-xs font-bold text-stone-300 bg-stone-800 hover:bg-stone-700 px-4 py-2 rounded-xl"
              >
                Annulla
              </button>
              <button
                id="mkt-geo-confirm-send"
                type="button"
                disabled={!selectedCampaignRn}
                onClick={() => {
                  setShowConfirmSync(false);
                  void onSaveZones(zones, true, selectedCampaignRn);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 rounded-xl disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Sincronizza Zone</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
