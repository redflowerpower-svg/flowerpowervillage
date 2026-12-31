import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import {
  disconnectTikTok,
  fetchTikTokCampaigns,
  fetchTikTokStatus,
  requestTikTokOAuthUrl,
  saveTikTokConfig,
  syncTikTokMetrics,
  updateTikTokCampaignStatus,
} from '../services/marketingApi';
import type { TikTokConnectionState, TikTokLiveCampaign } from '../types';

interface TikTokAdsPanelProps {
  dateFrom: string;
  dateTo: string;
  onToast: (ok: boolean, text: string) => void;
  onSynced: () => void;
}

export function TikTokAdsPanel({ dateFrom, dateTo, onToast, onSynced }: TikTokAdsPanelProps) {
  const [status, setStatus] = useState<TikTokConnectionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<TikTokLiveCampaign[]>([]);
  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedUtm, setCopiedUtm] = useState(false);

  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [advertiserId, setAdvertiserId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [redirectUri, setRedirectUri] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchTikTokStatus();
      setStatus(res.tiktok);
      setAdvertiserId(res.tiktok.advertiserId || '');
      setRedirectUri(res.tiktok.redirectUri || '');
    } catch (err: any) {
      onToast(false, err?.message || 'Impossibile leggere lo stato TikTok Ads.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSave = async () => {
    setBusy('save');
    try {
      const res = await saveTikTokConfig({
        appId: appId.trim() || undefined,
        appSecret: appSecret.trim() || undefined,
        advertiserId: advertiserId.trim() || undefined,
        accessToken: accessToken.trim() || undefined,
        redirectUri: redirectUri.trim() || undefined,
      });
      setStatus(res.tiktok);
      setAppSecret('');
      setAccessToken('');
      onToast(true, 'Configurazione TikTok Ads salvata in sicurezza.');
    } catch (err: any) {
      onToast(false, err?.message || 'Errore salvataggio configurazione TikTok.');
    } finally {
      setBusy(null);
    }
  };

  const handleOAuth = async () => {
    setBusy('oauth');
    try {
      const res = await requestTikTokOAuthUrl(redirectUri.trim() || undefined);
      window.location.href = res.authUrl;
    } catch (err: any) {
      onToast(false, err?.message || 'Impossibile avviare il collegamento OAuth TikTok.');
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Disconnettere il token TikTok Ads salvato?')) return;
    setBusy('disconnect');
    try {
      const res = await disconnectTikTok();
      setStatus(res.tiktok);
      setCampaigns([]);
      onToast(true, 'Token TikTok Ads rimosso.');
    } catch (err: any) {
      onToast(false, err?.message || 'Errore disconnessione TikTok.');
    } finally {
      setBusy(null);
    }
  };

  const handleLoadCampaigns = async () => {
    setBusy('campaigns');
    try {
      const res = await fetchTikTokCampaigns(advertiserId.trim() || undefined);
      setCampaigns(res.campaigns);
      onToast(true, `${res.campaigns.length} campagne TikTok caricate.`);
    } catch (err: any) {
      onToast(false, err?.message || 'Impossibile caricare le campagne TikTok.');
    } finally {
      setBusy(null);
    }
  };

  const handleSyncMetrics = async () => {
    setBusy('sync');
    try {
      const res = await syncTikTokMetrics({
        from: dateFrom,
        to: dateTo,
        advertiserId: advertiserId.trim() || undefined,
      });
      onToast(
        true,
        `Sincronizzate ${res.rowsSynced} righe giornaliere TikTok (${res.campaignsFound} campagne, ${res.from} → ${res.to}).`
      );
      onSynced();
    } catch (err: any) {
      onToast(false, err?.message || 'Errore sincronizzazione metriche TikTok.');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleStatus = async (camp: TikTokLiveCampaign) => {
    const isEnabled = camp.operation_status === 'ENABLE';
    const nextStatus: 'ENABLE' | 'DISABLE' = isEnabled ? 'DISABLE' : 'ENABLE';
    const msg =
      nextStatus === 'ENABLE'
        ? `Attivare la campagna "${camp.campaign_name}" su TikTok Ads? Questo può generare spesa reale.`
        : `Mettere in pausa la campagna "${camp.campaign_name}" su TikTok Ads?`;
    if (!window.confirm(msg)) return;

    setBusy(`toggle-${camp.campaign_id}`);
    try {
      await updateTikTokCampaignStatus({
        campaignId: camp.campaign_id,
        optStatus: nextStatus,
        advertiserId: advertiserId.trim() || undefined,
      });
      setCampaigns((prev) =>
        prev.map((c) =>
          c.campaign_id === camp.campaign_id ? { ...c, operation_status: nextStatus } : c
        )
      );
      onToast(
        true,
        `Campagna "${camp.campaign_name}" impostata su ${nextStatus === 'ENABLE' ? 'ATTIVA' : 'PAUSA'}.`
      );
    } catch (err: any) {
      onToast(false, err?.message || 'Errore aggiornamento stato campagna TikTok.');
    } finally {
      setBusy(null);
    }
  };

  const tiktokUtmSample =
    'https://www.flowerpowerpizza.com/?utm_source=tiktok&utm_medium=paid_social&utm_campaign=ranong_ads';

  const copyText = async (text: string, which: 'uri' | 'utm') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'uri') {
        setCopiedUri(true);
        setTimeout(() => setCopiedUri(false), 1800);
      } else {
        setCopiedUtm(true);
        setTimeout(() => setCopiedUtm(false), 1800);
      }
    } catch {
      onToast(false, 'Impossibile copiare negli appunti.');
    }
  };

  if (loading) {
    return (
      <div className="bg-stone-900 border border-stone-800 rounded-2xl p-8 flex items-center justify-center gap-2 text-stone-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
        <span>Caricamento stato TikTok Ads...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black text-white">TikTok Ads (Marketing API v1.3)</h2>
              <span
                id="tiktok-connection-badge"
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  status?.isConnected
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    status?.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {status?.isConnected ? 'Collegato' : 'Da collegare'}
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-1">
              App distinta dal reparto <code className="text-stone-300">/social</code>: serve un&apos;app{' '}
              <strong className="text-stone-200">Marketing API</strong> sul portale{' '}
              <strong className="text-stone-200">TikTok for Business Developers</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="tiktok-btn-oauth"
              type="button"
              disabled={busy !== null}
              onClick={() => void handleOAuth()}
              className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-3.5 py-2 rounded-xl disabled:opacity-50"
            >
              {busy === 'oauth' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              <span>{status?.isConnected ? 'Ricollega OAuth TikTok' : 'Collega OAuth TikTok'}</span>
            </button>

            <button
              id="tiktok-btn-sync"
              type="button"
              disabled={busy !== null || !status?.isConnected}
              onClick={() => void handleSyncMetrics()}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-white border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-40"
            >
              {busy === 'sync' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Sincronizza metriche ({dateFrom} → {dateTo})</span>
            </button>

            <button
              id="tiktok-btn-load-campaigns"
              type="button"
              disabled={busy !== null || !status?.isConnected}
              onClick={() => void handleLoadCampaigns()}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-40"
            >
              {busy === 'campaigns' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>Carica campagne live</span>
            </button>

            {status?.isConnected && (
              <button
                id="tiktok-btn-disconnect"
                type="button"
                disabled={busy !== null}
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-800/50 px-3 py-2 rounded-xl disabled:opacity-40"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnetti</span>
              </button>
            )}
          </div>
        </div>

        {/* Redirect URI Copy Box */}
        <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-stone-400">
              Redirect URI da incollare in TikTok for Business Developers:
            </p>
            <code className="text-xs text-amber-300 break-all">
              {redirectUri || status?.redirectUri}
            </code>
          </div>
          <button
            type="button"
            onClick={() => void copyText(redirectUri || status?.redirectUri || '', 'uri')}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-white px-2.5 py-1.5 rounded-lg"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedUri ? 'Copiato' : 'Copia'}</span>
          </button>
        </div>

        {/* Credentials Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-stone-300">
              App ID {status?.hasAppId ? `(${status.appIdPreview})` : ''}
            </span>
            <input
              id="tiktok-input-app-id"
              type="text"
              autoComplete="off"
              value={appId}
              onChange={(e) => setAppId(e.target.value)}
              placeholder={status?.hasAppId ? 'Già salvato — lascia vuoto per mantenere' : 'Es. 7123456789012345678'}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-stone-300">
              App Secret {status?.hasAppSecret ? '(salvato)' : ''}
            </span>
            <input
              id="tiktok-input-app-secret"
              type="password"
              autoComplete="new-password"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              placeholder={status?.hasAppSecret ? '•••••••• (lascia vuoto per mantenere)' : 'Incolla App Secret'}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-stone-300">Advertiser ID</span>
            <input
              id="tiktok-input-advertiser-id"
              type="text"
              autoComplete="off"
              value={advertiserId}
              onChange={(e) => setAdvertiserId(e.target.value)}
              placeholder="Es. 7123456789012345678"
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            {status && status.advertiserIds.length > 1 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {status.advertiserIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAdvertiserId(id)}
                    className="text-[10px] font-mono bg-stone-800 hover:bg-stone-700 text-amber-300 px-2 py-0.5 rounded"
                  >
                    {id}
                  </button>
                ))}
              </div>
            )}
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-stone-300">
              Access Token diretto (opzionale) {status?.hasAccessToken ? '(salvato)' : ''}
            </span>
            <input
              id="tiktok-input-access-token"
              type="password"
              autoComplete="new-password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder={
                status?.hasAccessToken
                  ? '•••••••• (lascia vuoto per mantenere)'
                  : 'Usa solo se già generato nel portale TikTok'
              }
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Credenziali salvate solo lato server su Supabase (mai esposte al browser).</span>
          </div>
          <button
            id="tiktok-btn-save"
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-stone-950 px-4 py-2 rounded-xl disabled:opacity-50"
          >
            {busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Salva configurazione</span>
          </button>
        </div>
      </section>

      {/* Live Campaigns Table */}
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white">
            Campagne TikTok Live ({campaigns.length})
          </h3>
          <span className="text-[11px] text-stone-400">
            Nessuna attivazione automatica: ogni cambio stato richiede conferma esplicita.
          </span>
        </div>

        {campaigns.length === 0 ? (
          <p className="text-xs text-stone-400 py-4 text-center">
            {status?.isConnected
              ? 'Premi "Carica campagne live" per leggere le campagne dal tuo account TikTok Ads.'
              : 'Collega prima il tuo account TikTok Marketing API v1.3 per vedere e gestire le campagne.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400">
                  <th className="py-2 pr-3">Campagna</th>
                  <th className="py-2 pr-3">Obiettivo</th>
                  <th className="py-2 pr-3">Budget</th>
                  <th className="py-2 pr-3">Stato</th>
                  <th className="py-2 text-right">Azione</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70">
                {campaigns.map((camp) => {
                  const isOn = camp.operation_status === 'ENABLE';
                  return (
                    <tr key={camp.campaign_id} className="hover:bg-stone-800/30">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-white">{camp.campaign_name}</div>
                        <div className="text-[10px] font-mono text-stone-500">
                          ID: {camp.campaign_id}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-stone-300">{camp.objective_type || '—'}</td>
                      <td className="py-2.5 pr-3 text-stone-300">
                        {camp.budget > 0 ? `${camp.budget.toLocaleString()} (${camp.budget_mode})` : camp.budget_mode || '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isOn
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-stone-800 text-stone-300 border-stone-700'
                          }`}
                        >
                          {isOn ? 'ATTIVA' : camp.operation_status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleToggleStatus(camp)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all disabled:opacity-40 ${
                            isOn
                              ? 'bg-amber-950/60 hover:bg-amber-900/70 text-amber-300 border-amber-700/60'
                              : 'bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border-emerald-700/60'
                          }`}
                        >
                          {busy === `toggle-${camp.campaign_id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isOn ? (
                            <Pause className="w-3 h-3" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>{isOn ? 'Metti in pausa' : 'Attiva'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* UTM Tracking Shortcut */}
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-white">Link UTM TikTok già attivo per l&apos;attribuzione ordini</p>
          <code className="text-[11px] text-amber-300 break-all">{tiktokUtmSample}</code>
        </div>
        <button
          type="button"
          onClick={() => void copyText(tiktokUtmSample, 'utm')}
          className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-3 py-1.5 rounded-lg"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>{copiedUtm ? 'Copiato' : 'Copia URL'}</span>
        </button>
      </section>
    </div>
  );
}
