import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bed,
  Zap,
  AlertTriangle,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  ChevronDown,
  BookmarkCheck,
  Undo2,
  RotateCcw,
  Loader2,
  Cloud,
  CalendarDays,
  SlidersHorizontal
} from 'lucide-react';
import { useResortAdminStore } from '../store/useResortAdminStore';
import { toThailandDateStr } from '../lib/octorateAdmin';

const formatLastUpdateStr = (dateVal?: string | number | Date | null): string => {
  if (!dateVal) return 'Nessuna operazione eseguita';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return 'Nessuna operazione eseguita';
  return d.toLocaleString('it-IT');
};

const addDaysIso = (isoStr: string, days: number): string => {
  const [y, m, d] = isoStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
};

const formatDateShortIT = (isoStr: string): string => {
  if (!isoStr || isoStr.length < 10) return isoStr;
  const [y, m, d] = isoStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

interface StandardRatesProtectionSectionProps {
  isOpen?: boolean;
  onToggle?: () => void;
  borderless?: boolean;
}

export const StandardRatesProtectionSection: React.FC<StandardRatesProtectionSectionProps> = ({
  isOpen: externalIsOpen,
  onToggle: externalOnToggle,
  borderless = false
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isOpen = externalIsOpen !== undefined ? externalIsOpen : internalIsOpen;
  const handleToggle = externalOnToggle || (() => setInternalIsOpen(!internalIsOpen));

  const {
    standardProtectionActive,
    standardSeasonStartDate,
    standardSeasonEndDate,
    standardDaysTriggerLimit,
    standardDaysOpenDuration,
    standardReducePeakMinStay,
    standardReducedPeakMinStayNights,
    standardProtectionCloudLoaded,
    standardProtectionCloudUpdatedAt,
    standardProtectionRunning,
    standardProtectionExecuting,
    standardProtectionResetting,
    standardProtectionResult,
    setStandardProtectionActive,
    setStandardSeasonStartDate,
    setStandardSeasonEndDate,
    setStandardDaysTriggerLimit,
    setStandardDaysOpenDuration,
    setStandardReducePeakMinStay,
    setStandardReducedPeakMinStayNights,
    loadStandardOtaConfigFromCloud,
    executeStandardProtectionStrategy,
    saveStandardRatesSnapshot,
    rollbackStandardRatesSnapshot
  } = useResortAdminStore();

  const seasonStartRef = useRef<HTMLInputElement>(null);
  const seasonEndRef = useRef<HTMLInputElement>(null);
  const [snapshotMessage, setSnapshotMessage] = useState<string | null>(null);
  const [deactivateArmed, setDeactivateArmed] = useState(false);
  const [executeArmed, setExecuteArmed] = useState(false);

  useEffect(() => {
    if (!standardProtectionCloudLoaded) {
      loadStandardOtaConfigFromCloud();
    }
  }, [standardProtectionCloudLoaded, loadStandardOtaConfigFromCloud]);

  useEffect(() => {
    if (!deactivateArmed) return;
    const timer = setTimeout(() => setDeactivateArmed(false), 4500);
    return () => clearTimeout(timer);
  }, [deactivateArmed]);

  useEffect(() => {
    if (!executeArmed) return;
    const timer = setTimeout(() => setExecuteArmed(false), 4500);
    return () => clearTimeout(timer);
  }, [executeArmed]);

  // Calcolo anteprima live identica al motore serverless `computeStandardOtaRanges`
  const preview = useMemo(() => {
    const todayStr = toThailandDateStr(new Date());
    const openDays = Math.max(1, Math.min(60, Math.round(standardDaysTriggerLimit || 15)));
    const ctaDays = Math.max(0, Math.min(30, Math.round(standardDaysOpenDuration ?? 10)));
    const sStart = standardSeasonStartDate || '2026-12-16';
    const sEnd = standardSeasonEndDate >= sStart ? standardSeasonEndDate : sStart;

    const openUntil = addDaysIso(todayStr, openDays);
    const preSeasonCtaEnd = ctaDays > 0 ? addDaysIso(sStart, ctaDays - 1) : addDaysIso(sStart, -1);
    const dynamicCtaEnd = ctaDays > 0 ? addDaysIso(openUntil, ctaDays) : openUntil;
    const effectiveCtaEnd = dynamicCtaEnd >= preSeasonCtaEnd ? dynamicCtaEnd : preSeasonCtaEnd;

    const effStart = todayStr > sStart ? todayStr : sStart;

    let openRange: { dateFrom: string; dateTo: string } | null = null;
    let onlyCheckOutRange: { dateFrom: string; dateTo: string } | null = null;
    let closedRange: { dateFrom: string; dateTo: string } | null = null;

    if (effStart <= sEnd) {
      let cur = effStart;
      let guard = 0;
      while (cur <= sEnd && guard++ < 800) {
        let mode: 'open' | 'only_checkout' | 'closed' = 'closed';
        if (!standardProtectionActive) {
          mode = ctaDays > 0 && cur <= preSeasonCtaEnd ? 'only_checkout' : 'closed';
        } else if (cur <= openUntil) {
          mode = 'open';
        } else if (ctaDays > 0 && cur <= effectiveCtaEnd) {
          mode = 'only_checkout';
        } else {
          mode = 'closed';
        }

        if (mode === 'open') {
          if (!openRange) openRange = { dateFrom: cur, dateTo: cur };
          else openRange.dateTo = cur;
        } else if (mode === 'only_checkout') {
          if (!onlyCheckOutRange) onlyCheckOutRange = { dateFrom: cur, dateTo: cur };
          else onlyCheckOutRange.dateTo = cur;
        } else {
          if (!closedRange) closedRange = { dateFrom: cur, dateTo: cur };
          else closedRange.dateTo = cur;
        }
        cur = addDaysIso(cur, 1);
      }
    }

    const peakStart = '2026-12-16';
    const peakEnd = '2027-01-15';
    const msStart = todayStr > peakStart ? todayStr : peakStart;
    const msEnd = openUntil < peakEnd ? openUntil : peakEnd;
    const minStayReducedRange =
      standardReducePeakMinStay && msStart <= msEnd ? { dateFrom: msStart, dateTo: msEnd } : null;

    return {
      todayStr,
      openUntil,
      openRange,
      onlyCheckOutRange,
      closedRange,
      minStayReducedRange
    };
  }, [
    standardProtectionActive,
    standardSeasonStartDate,
    standardSeasonEndDate,
    standardDaysTriggerLimit,
    standardDaysOpenDuration,
    standardReducePeakMinStay
  ]);

  const anyAutomationOn = standardProtectionActive || standardReducePeakMinStay;

  return (
    <div
      className={
        borderless
          ? 'space-y-3 transition-all'
          : 'bg-cyan-950/20 border-4 border-double border-cyan-500/40 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xl shadow-cyan-950/30 ring-1 ring-cyan-500/10 transition-all'
      }
    >
      {/* 1. HEADER SECTION */}
      <div
        onClick={borderless ? undefined : handleToggle}
        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 select-none ${
          borderless
            ? 'border-b border-cyan-500/30 pb-3'
            : `cursor-pointer group ${isOpen ? 'border-b border-cyan-500/30 pb-2.5' : ''}`
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-300 flex-shrink-0 shadow">
            <Bed className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white tracking-tight flex items-center gap-2 uppercase group-hover:text-cyan-300 transition-colors">
              TARIFFE STANDARD OTA &amp; MINSTAY PEAK — CLOUD 24/7
            </h3>
            <p className="text-stone-400 text-[11px] font-medium">
              Apertura dinamica Standard 7d su Booking.com, Expedia e Agoda + riduzione opzionale Minimo Notti Peak (attiva anche a PC spento tramite Resort Sentinel)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
            <Cloud className="w-3 h-3" />
            CLOUD 24/7 · SOLO PRODUZIONE
          </span>
          {!borderless && (
            <ChevronDown
              className={`w-5 h-5 text-cyan-400 transition-transform duration-200 flex-shrink-0 ${
                isOpen ? 'rotate-180' : 'rotate-0'
              }`}
            />
          )}
        </div>
      </div>

      {isOpen && (
        <div className="space-y-4">
          {/* 2. MASTER STATUS BANNER + TOGGLE STANDARD 7D */}
          <div
            className={`p-4 rounded-2xl border transition-all duration-300 ${
              standardProtectionActive
                ? 'bg-emerald-950/30 border-emerald-500/40 shadow-lg shadow-emerald-950/20'
                : 'bg-stone-900/60 border-stone-800'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                    standardProtectionActive
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-stone-800 border-stone-700 text-stone-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-black uppercase tracking-wider ${
                        standardProtectionActive ? 'text-emerald-300' : 'text-stone-300'
                      }`}
                    >
                      {standardProtectionActive
                        ? '🟢 STANDARD 7D OTA ATTIVA (SCORRIMENTO NOTTURNO CLOUD)'
                        : '⚪ STANDARD 7D OTA SPENTA (SACRO GRAAL IN STOP-SELL)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    {standardProtectionActive
                      ? `Apre 18 camere attive fino a +${standardDaysTriggerLimit}gg, poi ${standardDaysOpenDuration}gg Only Check-Out (chiuso agli arrivi) e Stop-Sell sul resto. Tariffe AC e standby sempre blindate.`
                      : 'Quando spenta, la Tariffa Standard 7d rimane chiusa in Stop-Sell dal 26 Dicembre al 31 Marzo secondo il Sacro Graal.'}
                  </p>
                  {standardProtectionCloudUpdatedAt && (
                    <span className="text-[10px] text-stone-500 font-mono block mt-1">
                      Ultimo salvataggio cloud: {formatLastUpdateStr(standardProtectionCloudUpdatedAt)}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                id="toggle-standard-7d-ota"
                onClick={() => setStandardProtectionActive(!standardProtectionActive)}
                disabled={standardProtectionRunning}
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  standardProtectionActive
                    ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-md shadow-emerald-950/40'
                    : 'bg-stone-800 hover:bg-stone-700 border-stone-600 text-stone-200'
                }`}
              >
                {standardProtectionActive ? 'STANDARD 7D: ON' : 'STANDARD 7D: OFF'}
              </button>
            </div>
          </div>

          {/* 3. CONFIGURATION FIELDS (4 COLUMNS) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Inizio Stagione */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="std-season-start"
                className="text-[10px] font-black uppercase text-stone-400 tracking-wider"
              >
                📅 Inizio High Season
              </label>
              <input
                id="std-season-start"
                type="date"
                ref={seasonStartRef}
                value={standardSeasonStartDate}
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => setStandardSeasonStartDate(e.target.value)}
                className="bg-stone-900 border border-cyan-500/30 text-stone-200 text-xs font-mono font-bold rounded-lg p-2 focus:border-cyan-400 focus:outline-none cursor-pointer [color-scheme:dark]"
              />
            </div>

            {/* Fine Stagione */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="std-season-end"
                className="text-[10px] font-black uppercase text-stone-400 tracking-wider"
              >
                📅 Fine High Season
              </label>
              <input
                id="std-season-end"
                type="date"
                ref={seasonEndRef}
                value={standardSeasonEndDate}
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => setStandardSeasonEndDate(e.target.value)}
                className="bg-stone-900 border border-cyan-500/30 text-stone-200 text-xs font-mono font-bold rounded-lg p-2 focus:border-cyan-400 focus:outline-none cursor-pointer [color-scheme:dark]"
              />
            </div>

            {/* Giorni Apertura Completa */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="std-open-days"
                className="text-[10px] font-black uppercase text-emerald-400 tracking-wider truncate"
                title="Quanti giorni prima del check-in aprire completamente la Tariffa 7d (arrivi + partenze)"
              >
                🟢 Finestra Aperta (GG)
              </label>
              <div className="flex items-center bg-stone-900 border border-emerald-500/35 rounded-lg px-2">
                <input
                  id="std-open-days"
                  type="number"
                  min={1}
                  max={60}
                  value={standardDaysTriggerLimit}
                  onChange={(e) => setStandardDaysTriggerLimit(parseInt(e.target.value, 10) || 15)}
                  className="bg-transparent text-stone-200 text-xs font-mono font-bold p-2 w-full focus:outline-none"
                />
                <span className="text-[10px] text-stone-400 font-bold">gg</span>
              </div>
            </div>

            {/* Giorni Only Check-Out (Chiuso agli Arrivi) */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="std-cta-days"
                className="text-[10px] font-black uppercase text-amber-400 tracking-wider truncate"
                title="Giorni successivi in cui sono bloccati i nuovi arrivi (closedArrival: true) ma consentito il check-out"
              >
                🟡 Only Check-Out (GG)
              </label>
              <div className="flex items-center bg-stone-900 border border-amber-500/35 rounded-lg px-2">
                <input
                  id="std-cta-days"
                  type="number"
                  min={0}
                  max={30}
                  value={standardDaysOpenDuration}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setStandardDaysOpenDuration(isNaN(parsed) ? 0 : parsed);
                  }}
                  className="bg-transparent text-stone-200 text-xs font-mono font-bold p-2 w-full focus:outline-none"
                />
                <span className="text-[10px] text-stone-400 font-bold">gg</span>
              </div>
            </div>
          </div>

          {/* 4. DEDICATED PEAK MIN-STAY REDUCTION BOX (5 -> 3 NIGHTS ON MOTHER RATE) */}
          <div
            className={`p-4 rounded-2xl border transition-all ${
              standardReducePeakMinStay
                ? 'bg-violet-950/30 border-violet-500/45 shadow-lg shadow-violet-950/20'
                : 'bg-stone-900/50 border-stone-800'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                    standardReducePeakMinStay
                      ? 'bg-violet-500/20 border-violet-400/50 text-violet-300'
                      : 'bg-stone-800 border-stone-700 text-stone-400'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h4
                    className={`text-xs font-black uppercase tracking-wider ${
                      standardReducePeakMinStay ? 'text-violet-300' : 'text-stone-300'
                    }`}
                  >
                    RIDUZIONE MINIMO NOTTI PEAK (TARIFFA MADRE · 16 DIC – 15 GEN)
                  </h4>
                  <p className="text-[11px] text-stone-400 mt-0.5 leading-relaxed">
                    Abbassa il soggiorno minimo da <strong>5</strong> a{' '}
                    <strong className="text-violet-300">{standardReducedPeakMinStayNights} notti</strong> sulla
                    Tariffa Madre <strong>solo dentro i {standardDaysTriggerLimit} giorni aperti</strong>. I{' '}
                    {standardDaysOpenDuration} giorni successivi Only Check-Out restano protetti a{' '}
                    <strong>5 notti</strong> e il Gap-Fill per buchi da 1–2 notti rimane sempre attivo.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-end md:self-center flex-shrink-0">
                <div className="flex items-center bg-stone-950 border border-violet-500/35 rounded-xl px-2.5 py-1">
                  <label
                    htmlFor="std-peak-minstay-nights"
                    className="text-[10px] font-black uppercase text-violet-300 mr-2 whitespace-nowrap"
                  >
                    Min. Notti:
                  </label>
                  <input
                    id="std-peak-minstay-nights"
                    type="number"
                    min={2}
                    max={5}
                    value={standardReducedPeakMinStayNights}
                    onChange={(e) => setStandardReducedPeakMinStayNights(parseInt(e.target.value, 10) || 3)}
                    className="bg-transparent text-white text-xs font-mono font-black w-10 text-center focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  id="toggle-peak-minstay-reduction"
                  onClick={() => setStandardReducePeakMinStay(!standardReducePeakMinStay)}
                  disabled={standardProtectionRunning}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    standardReducePeakMinStay
                      ? 'bg-violet-600 hover:bg-violet-500 border-violet-400 text-white shadow-md shadow-violet-950/40'
                      : 'bg-stone-800 hover:bg-stone-700 border-stone-600 text-stone-300'
                  }`}
                >
                  {standardReducePeakMinStay ? 'MINSTAY PEAK: ON' : 'MINSTAY PEAK: OFF'}
                </button>
              </div>
            </div>
          </div>

          {/* 5. LIVE PREVIEW OF COMPUTED BANDS TODAY (THAILAND TIME) */}
          <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-cyan-500/25 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" />
                ANTEPRIMA DATE ESATTE CALCOLATE OGGI ({formatDateShortIT(preview.todayStr)} · ORA THAILANDIA)
              </span>
              <span className="text-[10px] text-stone-500 font-mono">
                18 alloggi reali attivi · Firewall AC attivo
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
                <div className="text-[10px] font-black uppercase text-emerald-400">🟢 Aperto Completo (7d)</div>
                <div className="font-mono font-bold text-stone-200 mt-0.5">
                  {preview.openRange
                    ? `${formatDateShortIT(preview.openRange.dateFrom)} ➔ ${formatDateShortIT(preview.openRange.dateTo)}`
                    : 'Nessuna data aperta'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30">
                <div className="text-[10px] font-black uppercase text-amber-400">🟡 Only Check-Out (7d)</div>
                <div className="font-mono font-bold text-stone-200 mt-0.5">
                  {preview.onlyCheckOutRange
                    ? `${formatDateShortIT(preview.onlyCheckOutRange.dateFrom)} ➔ ${formatDateShortIT(preview.onlyCheckOutRange.dateTo)}`
                    : 'Nessuna data CTA'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-rose-950/30 border border-rose-500/30">
                <div className="text-[10px] font-black uppercase text-rose-400">🔴 Stop-Sell Totale (7d)</div>
                <div className="font-mono font-bold text-stone-200 mt-0.5">
                  {preview.closedRange
                    ? `${formatDateShortIT(preview.closedRange.dateFrom)} ➔ ${formatDateShortIT(preview.closedRange.dateTo)}`
                    : 'Nessuna data chiusa'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-violet-950/30 border border-violet-500/30">
                <div className="text-[10px] font-black uppercase text-violet-400">
                  🟣 MinStay Madre (5➔{standardReducedPeakMinStayNights}n)
                </div>
                <div className="font-mono font-bold text-stone-200 mt-0.5">
                  {preview.minStayReducedRange
                    ? `${formatDateShortIT(preview.minStayReducedRange.dateFrom)} ➔ ${formatDateShortIT(preview.minStayReducedRange.dateTo)}`
                    : standardReducePeakMinStay
                    ? 'Nessuna data Peak entro soglia'
                    : 'Spento (5 notti fisso)'}
                </div>
              </div>
            </div>
          </div>

          {/* Temporary Snapshot Feedback Banner */}
          {snapshotMessage && (
            <div className="p-2.5 bg-cyan-950/60 border border-cyan-500/50 rounded-xl text-cyan-300 text-xs font-bold flex items-center gap-2 shadow-md">
              <CheckCircle className="w-4 h-4 text-cyan-400 flex-shrink-0" />
              <span>{snapshotMessage}</span>
            </div>
          )}

          {/* 6. ACTION BUTTONS ROW */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-cyan-500/20">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  saveStandardRatesSnapshot();
                  setSnapshotMessage('💾 Configurazione di default salvata!');
                  setTimeout(() => setSnapshotMessage(null), 3500);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-black uppercase tracking-wider rounded-xl bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-300 transition-all cursor-pointer shadow-sm"
                title="Salva la configurazione attuale come riferimento locale"
              >
                <BookmarkCheck className="w-3.5 h-3.5 text-cyan-400" />
                <span>SALVA DEFAULT</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const res = rollbackStandardRatesSnapshot();
                  setSnapshotMessage(res.message);
                  setTimeout(() => setSnapshotMessage(null), 4000);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-black uppercase tracking-wider rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-white transition-all cursor-pointer shadow-sm"
                title="Ripristina i valori predefiniti salvati"
              >
                <Undo2 className="w-3.5 h-3.5 text-amber-400" />
                <span>ROLLBACK DEFAULT</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-end">
              {anyAutomationOn && (
                <button
                  type="button"
                  id="btn-reset-standard-ota-sacred-grail"
                  onClick={() => {
                    if (!deactivateArmed) {
                      setDeactivateArmed(true);
                      return;
                    }
                    setDeactivateArmed(false);
                    executeStandardProtectionStrategy(true);
                  }}
                  disabled={standardProtectionRunning}
                  className={`flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-black uppercase tracking-wider rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${
                    deactivateArmed
                      ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white animate-pulse'
                      : 'bg-stone-950 hover:bg-rose-950/40 border-rose-500/40 text-rose-300'
                  }`}
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${standardProtectionResetting ? 'animate-spin' : ''}`} />
                  <span>
                    {standardProtectionResetting
                      ? 'Ripristino...'
                      : deactivateArmed
                      ? 'CONFERMI SPEGNIMENTO TOTALE?'
                      : 'SPEGNI TUTTO E RIPRISTINA SACRO GRAAL'}
                  </span>
                </button>
              )}

              <button
                type="button"
                id="btn-save-apply-standard-ota"
                onClick={() => {
                  if (!executeArmed) {
                    setExecuteArmed(true);
                    return;
                  }
                  setExecuteArmed(false);
                  executeStandardProtectionStrategy(false);
                }}
                disabled={standardProtectionRunning}
                className={`flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50 ${
                  executeArmed
                    ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 ring-2 ring-amber-300 animate-pulse'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/50'
                }`}
              >
                {standardProtectionExecuting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvataggio e push su Octorate...</span>
                  </>
                ) : executeArmed ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>CONFERMI SALVATAGGIO E PUSH LIVE?</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    <span>SALVA E APPLICA SU OCTORATE (CLOUD 24/7)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 7. EXECUTION FEEDBACK MESSAGE */}
          {standardProtectionResult && (
            <div
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                standardProtectionResult.success
                  ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
                  : 'bg-red-950/40 border-red-800/60 text-red-300'
              }`}
            >
              <div className="font-bold flex items-center gap-2">
                {standardProtectionResult.success ? (
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
                )}
                <span>{standardProtectionResult.message}</span>
              </div>
              <span className="text-[10px] text-stone-400 font-mono block mt-1">
                Aggiornato: {formatLastUpdateStr(standardProtectionResult.dateUpdated)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
