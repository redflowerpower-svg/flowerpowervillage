import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Unplug,
  Upload,
} from 'lucide-react';
import {
  disconnectTikTok,
  fetchTikTokCampaigns,
  fetchTikTokStatus,
  importTikTokCsvRows,
  requestTikTokOAuthUrl,
  saveTikTokConfig,
  syncTikTokMetrics,
  updateTikTokCampaignStatus,
  type TikTokCsvImportRow,
} from '../services/marketingApi';
import type { TikTokConnectionState, TikTokLiveCampaign } from '../types';

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseLocalizedNumber(raw: string): number {
  const cleaned = String(raw || '')
    .replace(/[^\d.,-]/g, '')
    .trim();
  if (!cleaned || cleaned === '-') return 0;
  // Handle European format like 1.234,56
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return Number(cleaned.replace(/,/g, '')) || 0;
  }
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    if (parts[1] && parts[1].length <= 2) {
      return Number(cleaned.replace(',', '.')) || 0;
    }
    return Number(cleaned.replace(/,/g, '')) || 0;
  }
  return Number(cleaned) || 0;
}

function parseCsvDate(raw: string): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const eu = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (eu) return `${eu[3]}-${eu[2]}-${eu[1]}`;
  return '';
}

function parseTikTokCsv(text: string): { rows: TikTokCsvImportRow[]; error?: string } {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { rows: [], error: 'Il file CSV non contiene abbastanza righe.' };
  }
  const headerLine = lines[0];
  const sep =
    headerLine.split('\t').length > headerLine.split(',').length
      ? '\t'
      : headerLine.split(';').length > headerLine.split(',').length
      ? ';'
      : ',';
  const headers = splitCsvLine(headerLine, sep).map((h) => h.toLowerCase().trim());

  const findIdx = (patterns: RegExp[]) => headers.findIndex((h) => patterns.some((p) => p.test(h)));
  const dateIdx = findIdx([/\bdate\b/, /by day/, /\bday\b/, /\bdata\b/, /giorno/, /stat_time_day/]);
  const campIdIdx = findIdx([/campaign.?id/, /id.?campagna/]);
  const campNameIdx = findIdx([/campaign.?name/, /nome.?campagna/, /^campaign$/, /^campagna$/]);
  const costIdx = findIdx([/\bcost\b/, /\bspend\b/, /costo/, /spesa/]);
  const impIdx = findIdx([/impression/, /visualizz/]);
  const clickIdx = findIdx([/\bclicks?\b/, /\bclic\b/]);
  const convIdx = findIdx([/conversion/, /risultat/]);

  if (dateIdx < 0) {
    return {
      rows: [],
      error:
        'Colonna Data non trovata. Esporta il report da TikTok Ads Manager con suddivisione "By Day" (Per giorno).',
    };
  }

  const parsed: TikTokCsvImportRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], sep);
    const metricDate = parseCsvDate(cols[dateIdx] || '');
    if (!metricDate) continue;
    const rawName = (campNameIdx >= 0 ? cols[campNameIdx] : '') || 'TikTok Campaign';
    if (/^total|^totale/i.test(rawName.trim())) continue;
    parsed.push({
      metric_date: metricDate,
      campaign_id: campIdIdx >= 0 ? (cols[campIdIdx] || '').trim() : '',
      campaign_name: rawName.trim(),
      cost_thb: costIdx >= 0 ? parseLocalizedNumber(cols[costIdx] || '') : 0,
      impressions: impIdx >= 0 ? Math.round(parseLocalizedNumber(cols[impIdx] || '')) : 0,
      clicks: clickIdx >= 0 ? Math.round(parseLocalizedNumber(cols[clickIdx] || '')) : 0,
      conversions: convIdx >= 0 ? parseLocalizedNumber(cols[convIdx] || '') : 0,
    });
  }

  if (parsed.length === 0) {
    return { rows: [], error: 'Nessuna riga giornaliera valida trovata nel CSV.' };
  }
  return { rows: parsed };
}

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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreviewRows, setCsvPreviewRows] = useState<TikTokCsvImportRow[]>([]);
  const [csvError, setCsvError] = useState<string | null>(null);

  const csvSummary = useMemo(() => {
    if (csvPreviewRows.length === 0) return null;
    const dates = csvPreviewRows.map((r) => r.metric_date).sort();
    return {
      count: csvPreviewRows.length,
      from: dates[0],
      to: dates[dates.length - 1],
      costThb: csvPreviewRows.reduce((s, r) => s + r.cost_thb, 0),
      impressions: csvPreviewRows.reduce((s, r) => s + r.impressions, 0),
      clicks: csvPreviewRows.reduce((s, r) => s + r.clicks, 0),
      conversions: csvPreviewRows.reduce((s, r) => s + r.conversions, 0),
    };
  }, [csvPreviewRows]);

  const handleCsvFileSelected = async (file: File | null) => {
    setCsvError(null);
    setCsvPreviewRows([]);
    setCsvFileName('');
    if (!file) return;
    try {
      const text = await file.text();
      const { rows, error } = parseTikTokCsv(text);
      if (error) {
        setCsvError(error);
        return;
      }
      setCsvFileName(file.name);
      setCsvPreviewRows(rows);
    } catch {
      setCsvError('Impossibile leggere il file CSV selezionato.');
    }
  };

  const handleImportCsv = async () => {
    if (csvPreviewRows.length === 0) return;
    setBusy('csv-import');
    try {
      const res = await importTikTokCsvRows(csvPreviewRows);
      onToast(
        true,
        `CSV importato: ${res.rowsImported} righe giornaliere (${res.campaignsFound} campagne TikTok).`
      );
      setCsvPreviewRows([]);
      setCsvFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onSynced();
    } catch (err: any) {
      onToast(false, err?.message || 'Errore importazione CSV TikTok.');
    } finally {
      setBusy(null);
    }
  };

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

      {/* CSV Importer (useful both before and after API approval) */}
      <section className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-black text-white">Importa CSV da TikTok Ads Manager</h3>
            </div>
            <p className="text-xs text-stone-400 mt-1">
              Utile subito (mentre aspetti l&apos;approvazione API) e anche dopo per storici e controlli incrociati.
              Esporta il report con suddivisione <strong className="text-stone-200">Per giorno (By Day)</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id="tiktok-csv-file-input"
              type="file"
              accept=".csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => void handleCsvFileSelected(e.target.files?.[0] || null)}
            />
            <button
              id="tiktok-btn-select-csv"
              type="button"
              disabled={busy !== null}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-white border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{csvFileName ? 'Cambia CSV' : 'Scegli file CSV'}</span>
            </button>
            {csvSummary && (
              <button
                id="tiktok-btn-import-csv"
                type="button"
                disabled={busy !== null}
                onClick={() => void handleImportCsv()}
                className="inline-flex items-center gap-1.5 text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-stone-950 px-3.5 py-2 rounded-xl disabled:opacity-50"
              >
                {busy === 'csv-import' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Importa {csvSummary.count} righe in /ads</span>
              </button>
            )}
          </div>
        </div>

        {csvError && (
          <div className="bg-red-950/50 border border-red-800/60 text-red-200 text-xs rounded-xl px-3 py-2">
            {csvError}
          </div>
        )}

        {csvSummary && (
          <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span className="text-stone-400">
              File: <strong className="text-white">{csvFileName}</strong>
            </span>
            <span className="text-stone-400">
              Periodo: <strong className="text-amber-300">{csvSummary.from} → {csvSummary.to}</strong>
            </span>
            <span className="text-stone-400">
              Spesa: <strong className="text-white">{csvSummary.costThb.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿</strong>
            </span>
            <span className="text-stone-400">
              Impressioni: <strong className="text-white">{csvSummary.impressions.toLocaleString('it-IT')}</strong>
            </span>
            <span className="text-stone-400">
              Click: <strong className="text-white">{csvSummary.clicks.toLocaleString('it-IT')}</strong>
            </span>
            <span className="text-stone-400">
              Conv.: <strong className="text-white">{csvSummary.conversions.toLocaleString('it-IT')}</strong>
            </span>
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
