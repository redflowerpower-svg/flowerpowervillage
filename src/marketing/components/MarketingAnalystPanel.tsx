import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BrainCircuit,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  AdsDeepSnapshot,
  AiAnalystReport,
  BaselineComparison,
  HealthVerdict,
  MarketShareSummary,
  NationalityBreakdown,
  PizzaRevenueOverlay,
} from '../types';
import { analyzeSearchTerms } from '../data/cleanCampaignPreset';

const AI_REPORT_STORAGE_KEY = 'fp_mkt_ai_analyst_v1';

function formatThb(value: number): string {
  return `${Math.round(value).toLocaleString('it-IT')} ฿`;
}

function formatDelta(pct: number | null): string {
  if (pct === null) return 'N/D';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct}%`;
}

interface MarketingAnalystPanelProps {
  healthVerdict?: HealthVerdict;
  baselineComparison?: BaselineComparison;
  pizzaRevenueOverlay?: PizzaRevenueOverlay;
  nationalityBreakdown?: NationalityBreakdown;
  marketShare?: MarketShareSummary;
  deepSnapshot?: AdsDeepSnapshot | null;
  busyAction: string | null;
  onRunDeepAnalytics: () => Promise<void>;
  onBlockSearchTerm: (term: string, campaignId: string) => Promise<void>;
  onPromoteSearchTerm?: (term: string, campaignId: string) => Promise<void>;
  onRequestAiAdvice: () => Promise<AiAnalystReport | null>;
}

export function MarketingAnalystPanel({
  healthVerdict,
  baselineComparison,
  pizzaRevenueOverlay,
  nationalityBreakdown,
  marketShare,
  deepSnapshot,
  busyAction,
  onRunDeepAnalytics,
  onBlockSearchTerm,
  onPromoteSearchTerm,
  onRequestAiAdvice,
}: MarketingAnalystPanelProps) {
  const [aiReport, setAiReport] = useState<AiAnalystReport | null>(() => {
    try {
      const raw = localStorage.getItem(AI_REPORT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AiAnalystReport) : null;
    } catch {
      return null;
    }
  });

  const handleAskAi = async () => {
    const report = await onRequestAiAdvice();
    if (report) {
      setAiReport(report);
      try {
        localStorage.setItem(AI_REPORT_STORAGE_KEY, JSON.stringify(report));
      } catch {
        // ignore storage errors
      }
    }
  };

  const level = healthVerdict?.level || 'green';
  const verdictStyles =
    level === 'red'
      ? 'bg-red-950/50 border-red-600/50 text-red-200'
      : level === 'amber'
      ? 'bg-amber-950/40 border-amber-600/50 text-amber-200'
      : 'bg-emerald-950/40 border-emerald-600/50 text-emerald-200';

  const thaiCount = nationalityBreakdown?.thaiOrders || 0;
  const foreignCount = nationalityBreakdown?.foreignOrders || 0;
  const langTotal = thaiCount + foreignCount;
  const thaiPct = langTotal > 0 ? Math.round((thaiCount / langTotal) * 100) : 0;
  const foreignPct = langTotal > 0 ? 100 - thaiPct : 0;

  const maxHourClicks = Math.max(
    1,
    ...(deepSnapshot?.hourly || []).map((h) => h.clicks || h.impressions)
  );

  return (
    <div className="space-y-5">
      {/* 1. Traffic Light Health Verdict */}
      {healthVerdict && (
        <section
          id="mkt-health-verdict"
          className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${verdictStyles}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-center gap-2">
                {level === 'red' ? (
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                ) : level === 'amber' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                )}
                <h2 className="text-sm sm:text-base font-black text-white">
                  {healthVerdict.headline}
                </h2>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed text-stone-200">
                {healthVerdict.summary}
              </p>
            </div>
            <button
              id="mkt-btn-ask-ai"
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleAskAi()}
              className="inline-flex items-center gap-2 text-xs font-black bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 rounded-xl disabled:opacity-50 whitespace-nowrap shadow"
            >
              {busyAction === 'ai-advice' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BrainCircuit className="w-4 h-4" />
              )}
              <span>Chiedi Analisi Strategica AI</span>
            </button>
          </div>

          {healthVerdict.alerts.length > 0 && (
            <ul className="space-y-1 text-xs text-amber-200/95 pt-1">
              {healthVerdict.alerts.map((alert) => (
                <li key={alert} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-amber-400" />
                  <span>{alert}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 2. Cached AI Analyst Advice (explicit click only) */}
      {aiReport && (
        <section
          id="mkt-ai-report-section"
          className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-amber-300 flex items-center gap-2">
              <BrainCircuit className="w-4 h-4" />
              Consiglio del tuo Analista Marketing AI
            </h3>
            {aiReport.generatedAt && (
              <span className="text-[10px] text-stone-400">
                Aggiornato: {new Date(aiReport.generatedAt).toLocaleString('it-IT')}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-stone-200 leading-relaxed">{aiReport.verdict}</p>
          {aiReport.topActions.length > 0 && (
            <div className="fp-mkt-cards-grid">
              {aiReport.topActions.map((act, idx) => (
                <div
                  key={`${act.title}-${idx}`}
                  className="bg-stone-950/80 border border-stone-800 rounded-xl p-3 space-y-1"
                >
                  <div className="text-xs font-black text-white">
                    {idx + 1}. {act.title}
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">{act.why}</p>
                  <div className="text-[10px] font-bold text-emerald-400 pt-0.5">{act.impact}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. PRIMA (0 THB) vs DOPO (Ads) + Incassi Reali & Stranieri vs Thai */}
      <div className="fp-mkt-split-grid">
        <section
          id="mkt-baseline-section"
          className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              PRIMA (Organico 0 ฿) vs Incassi Reali
            </h3>
            <span className="text-[10px] text-stone-400">
              vs {baselineComparison?.previousRange.from} → {baselineComparison?.previousRange.to}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase font-bold text-stone-400">Maps Organico (0 ฿)</div>
              <div className="text-base font-black text-white">
                {baselineComparison?.organicMaps.impressions || 0} vis.
              </div>
              <div className="text-[11px] text-stone-400">
                Azioni: <strong className="text-stone-200">{baselineComparison?.organicMaps.actions || 0}</strong> ({formatDelta(baselineComparison?.deltas.actionsPct ?? null)})
              </div>
            </div>
            <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase font-bold text-stone-400">Google Ads (Pagato)</div>
              <div className="text-base font-black text-amber-300">
                {formatThb(baselineComparison?.paidAds.costThb || 0)}
              </div>
              <div className="text-[11px] text-stone-400">
                Click: <strong className="text-stone-200">{baselineComparison?.paidAds.clicks || 0}</strong> · {baselineComparison?.paidAds.impressions || 0} vis.
              </div>
            </div>
            <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase font-bold text-stone-400">
                Delivery/Asporto Sito
              </div>
              <div className="text-base font-black text-emerald-400">
                {formatThb(pizzaRevenueOverlay?.websiteRevenueThb || 0)}
              </div>
              <div className="text-[11px] text-stone-400">
                {pizzaRevenueOverlay?.websiteOrdersCount || 0} ordini web nel periodo
              </div>
              {(pizzaRevenueOverlay?.diningTabletOrdersCount || 0) > 0 && (
                <div className="text-[10px] text-stone-500">
                  Tablet Sala: {formatThb(pizzaRevenueOverlay?.diningTabletRevenueThb || 0)} (
                  {pizzaRevenueOverlay?.diningTabletOrdersCount} ordini)
                </div>
              )}
            </div>
            <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase font-bold text-stone-400">Contabilità Pizzeria</div>
              <div className="text-base font-black text-sky-300">
                {formatThb(pizzaRevenueOverlay?.accountingTotalThb || 0)}
              </div>
              <div className="text-[10px] text-stone-400">
                Sala {formatThb(pizzaRevenueOverlay?.accountingBreakdown.hotSpringThb || 0)} · LM {formatThb(pizzaRevenueOverlay?.accountingBreakdown.linemanNetThb || 0)}
              </div>
            </div>
          </div>
        </section>

        <section
          id="mkt-nationality-section"
          className="bg-stone-900 border border-stone-800 rounded-2xl p-4 space-y-3"
        >
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-sky-400" />
            Stranieri vs Thailandesi (Lingua Sito Ordini)
          </h3>
          {langTotal === 0 ? (
            <p className="text-xs text-stone-400 py-6 text-center leading-relaxed">
              Appena arrivano i primi ordini da link UTM o <strong>GOOGLE10</strong>, vedrai qui la percentuale reale tra clienti <strong>Thailandesi (TH)</strong> e <strong>Stranieri (EN, IT, DE, RU, ZH...)</strong>.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-amber-300">Stranieri: {foreignPct}% ({foreignCount})</span>
                  <span className="text-emerald-300">Thailandesi: {thaiPct}% ({thaiCount})</span>
                </div>
                <div className="w-full h-3 rounded-full bg-stone-800 overflow-hidden flex">
                  <div className="bg-amber-500 h-full" style={{ width: `${foreignPct}%` }} />
                  <div className="bg-emerald-500 h-full" style={{ width: `${thaiPct}%` }} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {(nationalityBreakdown?.byLang || []).map((row) => (
                  <span
                    key={row.lang}
                    className="text-[11px] font-bold bg-stone-950 border border-stone-700 px-2.5 py-1 rounded-lg text-stone-200"
                  >
                    {row.lang}: {row.orders} ({formatThb(row.netThb)})
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 4. Concorrenza & Quota di Mercato Ranong */}
      <section
        id="mkt-market-share-section"
        className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-amber-400" />
              Concorrenza &amp; Quota di Mercato Ranong
            </h3>
            <p className="text-[11px] text-stone-400">
              {marketShare && marketShare.sampleDays > 0
                ? `Media calcolata su ${marketShare.sampleDays} giorni sincronizzati da Google Ads v26.`
                : 'Nessun dato di quota impression ancora disponibile: si popolerà automaticamente appena la campagna attiva genera le prime impression su Google Ricerca.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              id="mkt-btn-auction-insights"
              href="https://ads.google.com/aw/insights/auctioninsights"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Apri Informazioni sulle aste (Google Ads 734-924-9864)</span>
            </a>
            <a
              id="mkt-btn-ads-transparency"
              href="https://adstransparency.google.com/?region=TH"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-stone-800 hover:bg-stone-700 text-sky-300 border border-stone-700 px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Apri Centro Trasparenza Annunci Google (Thailandia)</span>
            </a>
          </div>
        </div>

        <div className="fp-mkt-kpi-grid">
          <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
            <div className="text-[10px] uppercase font-bold text-stone-400">Quota coperta</div>
            <div className="text-xl font-black text-emerald-400">
              {marketShare?.impressionSharePct !== null && marketShare?.impressionSharePct !== undefined
                ? `${marketShare.impressionSharePct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] text-stone-400">Impression Share</div>
          </div>

          <div className="bg-stone-950 border border-stone-800 rounded-xl p-3 space-y-1">
            <div className="text-[10px] uppercase font-bold text-stone-400">In cima ai risultati</div>
            <div className="text-xl font-black text-sky-300">
              {marketShare?.topImpressionSharePct !== null &&
              marketShare?.topImpressionSharePct !== undefined
                ? `${marketShare.topImpressionSharePct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] text-stone-400">Top Impression Share</div>
          </div>

          <div
            className={`border rounded-xl p-3 space-y-1 ${
              marketShare?.budgetLostPct !== null &&
              marketShare?.budgetLostPct !== undefined &&
              marketShare.budgetLostPct > 15
                ? 'bg-amber-950/40 border-amber-500/50'
                : 'bg-stone-950 border-stone-800'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-stone-400">Persa per Budget</div>
            <div
              className={`text-xl font-black ${
                marketShare?.budgetLostPct !== null &&
                marketShare?.budgetLostPct !== undefined &&
                marketShare.budgetLostPct > 15
                  ? 'text-amber-300'
                  : 'text-white'
              }`}
            >
              {marketShare?.budgetLostPct !== null && marketShare?.budgetLostPct !== undefined
                ? `${marketShare.budgetLostPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] text-stone-400">budget finito presto</div>
          </div>

          <div
            className={`border rounded-xl p-3 space-y-1 ${
              marketShare?.rankLostPct !== null &&
              marketShare?.rankLostPct !== undefined &&
              marketShare.rankLostPct > 15
                ? 'bg-red-950/40 border-red-500/50'
                : 'bg-stone-950 border-stone-800'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-stone-400">
              Persa per Posizionamento
            </div>
            <div
              className={`text-xl font-black ${
                marketShare?.rankLostPct !== null &&
                marketShare?.rankLostPct !== undefined &&
                marketShare.rankLostPct > 15
                  ? 'text-red-300'
                  : 'text-white'
              }`}
            >
              {marketShare?.rankLostPct !== null && marketShare?.rankLostPct !== undefined
                ? `${marketShare.rankLostPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] text-stone-400">
              competitor più forti o offerta/annuncio da rafforzare
            </div>
          </div>
        </div>
      </section>

      {/* 5. Deep Google Ads Analytics (Hourly, EN vs TH, Search Terms w/ 1-click Negative) */}
      <section
        id="mkt-deep-analytics-section"
        className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              Analisi Profonda Google Ads (Ricerche · Orari · EN vs TH)
            </h3>
            <p className="text-[11px] text-stone-400">
              {deepSnapshot?.syncedAt
                ? `Ultimo scarico: ${new Date(deepSnapshot.syncedAt).toLocaleString('it-IT')}`
                : 'Nessun dato approfondito ancora scaricato (normale finché la campagna è in pausa).'}
            </p>
          </div>
          <button
            id="mkt-btn-deep-analytics"
            type="button"
            disabled={busyAction !== null}
            onClick={() => void onRunDeepAnalytics()}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 px-3.5 py-2 rounded-xl disabled:opacity-50"
          >
            {busyAction === 'deep-ads' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Aggiorna Analisi Profonda</span>
          </button>
        </div>

        {deepSnapshot && (
          <div className="space-y-4">
            {/* Hourly */}
            {deepSnapshot.hourly.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-stone-300">Orari d&apos;Oro (Click / Visualizzazioni)</h4>
                <div className="h-28 flex items-end gap-1 overflow-x-auto bg-stone-950/70 border border-stone-800 rounded-xl p-3">
                  {deepSnapshot.hourly.map((h) => {
                    const metric = h.clicks > 0 ? h.clicks : h.impressions;
                    const px = metric > 0 ? Math.max(6, Math.round((metric / maxHourClicks) * 76)) : 2;
                    return (
                      <div
                        key={h.hour}
                        className="flex-1 min-w-[16px] h-full flex flex-col justify-end items-center gap-1"
                        title={`Ore ${h.hour}:00 → ${h.impressions} vis. · ${h.clicks} click · ${formatThb(h.costThb)}`}
                      >
                        <div
                          className="w-full rounded-t bg-sky-500/80"
                          style={{ height: `${px}px` }}
                        />
                        <span className="text-[9px] text-stone-500">{h.hour}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Deterministic Search Terms Suggestions (0 AI tokens) */}
            {(() => {
              const { promoteSuggestions, negativeSuggestions } = analyzeSearchTerms(
                deepSnapshot.searchTerms
              );
              if (promoteSuggestions.length === 0 && negativeSuggestions.length === 0) {
                return null;
              }
              return (
                <div
                  id="mkt-search-term-suggestions"
                  className="grid grid-cols-1 md:grid-cols-2 gap-3"
                >
                  {promoteSuggestions.length > 0 && (
                    <div className="bg-emerald-950/30 border border-emerald-700/40 rounded-xl p-3 space-y-2">
                      <div className="text-xs font-black text-emerald-300">
                        + Parole chiave promettenti da aggiungere ({promoteSuggestions.length})
                      </div>
                      <div className="space-y-1.5">
                        {promoteSuggestions.slice(0, 8).map((s) => (
                          <div
                            key={`prom-${s.campaignId}-${s.term}`}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                &quot;{s.term}&quot;{' '}
                                <span className="text-[10px] text-emerald-300">
                                  ({s.lang.toUpperCase()})
                                </span>
                              </div>
                              <div className="text-[10px] text-stone-400">{s.reason}</div>
                            </div>
                            {onPromoteSearchTerm && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void onPromoteSearchTerm(s.term, s.campaignId)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-700/60 hover:bg-emerald-600/80 text-white px-2 py-1 rounded-lg flex-shrink-0"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Aggiungi</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {negativeSuggestions.length > 0 && (
                    <div className="bg-red-950/30 border border-red-700/40 rounded-xl p-3 space-y-2">
                      <div className="text-xs font-black text-red-300">
                        − Termini fuori tema da bloccare ({negativeSuggestions.length})
                      </div>
                      <div className="space-y-1.5">
                        {negativeSuggestions.slice(0, 8).map((s) => (
                          <div
                            key={`neg-${s.campaignId}-${s.term}`}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{s.term}</div>
                              <div className="text-[10px] text-stone-400">{s.reason}</div>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void onBlockSearchTerm(s.term, s.campaignId)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-800/70 hover:bg-red-700/90 text-white px-2 py-1 rounded-lg flex-shrink-0"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Blocca</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Search Terms Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-stone-300">Ricerche Reali degli Utenti</h4>
              {deepSnapshot.searchTerms.length === 0 ? (
                <p className="text-xs text-stone-400">
                  Nessuna ricerca ancora registrata (appariranno qui appena la campagna inizia a generare impression).
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-800 text-stone-400 text-[10px] uppercase">
                        <th className="py-2 pr-3">Termine Cercato</th>
                        <th className="py-2 pr-3 text-right">Vis.</th>
                        <th className="py-2 pr-3 text-right">Click</th>
                        <th className="py-2 pr-3 text-right">Spesa</th>
                        <th className="py-2 text-right">Azioni</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-800/70">
                      {deepSnapshot.searchTerms.slice(0, 20).map((st) => (
                        <tr key={`${st.campaignId}-${st.term}`}>
                          <td className="py-2 pr-3 text-white font-medium">{st.term}</td>
                          <td className="py-2 pr-3 text-right text-stone-400">{st.impressions}</td>
                          <td className="py-2 pr-3 text-right text-stone-200 font-bold">{st.clicks}</td>
                          <td className="py-2 pr-3 text-right text-amber-300">{formatThb(st.costThb)}</td>
                          <td className="py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              {onPromoteSearchTerm && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => void onPromoteSearchTerm(st.term, st.campaignId)}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/50 px-2 py-1 rounded-lg"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Aggiungi</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void onBlockSearchTerm(st.term, st.campaignId)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-700/50 px-2 py-1 rounded-lg"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Blocca</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
