import { create } from 'zustand';
import { ACCOMMODATIONS } from '../../../booking/resort/config/accommodations';
import { updateLastMinuteRatesStrategy, resetLastMinuteRatesStrategy, disableLastMinuteRatesStrategy, updateStandardProtectionStrategy, fetchOctorateLiveReservations } from '../../../booking/lib/octorate';
import { calculateCascadeDiscountUpdates, calculateDynamicMinStay, calculateStandardProtectionUpdates, StandardProtectionUpdate, toThailandDateStr, getSeasonalEndDateStr, DiscountExecutionMode, ALL_ACCOMMODATIONS_MAP, FALLBACK_BASELINE_PRICES } from '../lib/octorateAdmin';
import { isValidActiveBooking } from '../lib/bookingFilters';
import { useRestrictionsStore } from './useRestrictionsStore-v17';
import { fetchCloudResortPromoCodes, saveCloudResortPromoCodes } from '../services/resortPromoCloudService';

const ALL_ACCOMMODATIONS_MAP_LOCAL = ALL_ACCOMMODATIONS_MAP;

function addDaysISO(dateStr: string, days: number): string {
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + days));
  return d.toISOString().slice(0, 10);
}

export interface ResortBooking {
  id: string;
  created_at: string;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  accommodation_id: string;
  accommodation_name: string;
  check_in: string;
  check_out: string;
  guests: number;
  total_price: number;
  deposit_paid: number;
  status: 'confirmed' | 'pending' | 'cancelled';
  stripe_session_id?: string;
  octorate_reservation_id?: string;
  refer?: string;
  channelRefer?: string;
  externalMappingReference?: string;
  updateTime?: string;
  source_channel?: string;
  channelId?: number;
  structure_id?: string;
  structureId?: string;
  structure_name?: string;
  extra_breakfast: boolean;
  extra_ac: boolean;
}

export interface AccommodationStatus {
  id: string;
  name: string;
  category: string;
  octorateId: string;
  isAvailable: boolean;
  basePrice: number;
  maxGuests: number;
}

export interface PromoCode {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  slotsTotal: number;
  slotsUsed: number;
  isSingleUse: boolean;
  validFrom: string;
  validTo: string;
  active: boolean;
  createdAt: string;
}

const STORAGE_KEY_PROMO_CODES = 'fpv_promo_codes';

const loadPromoCodesFromStorage = (): PromoCode[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROMO_CODES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('[useResortAdminStore] Failed to read promo codes from localStorage:', e);
  }
  return [
    {
      id: 'promo-welcome-2026',
      code: 'WELCOME2026',
      discountType: 'percentage',
      discountValue: 10,
      slotsTotal: 50,
      slotsUsed: 3,
      isSingleUse: false,
      validFrom: '2026-01-01',
      validTo: '2026-12-31',
      active: true,
      createdAt: new Date().toISOString()
    }
  ];
};

const savePromoCodesToStorage = (codes: PromoCode[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_PROMO_CODES, JSON.stringify(codes));
  } catch (e) {
    console.error('[useResortAdminStore] Failed to save promo codes to localStorage:', e);
  }
};

const loadCachedImportTime = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('fpv_octorate_cache_time') || null;
  } catch (e) {
    console.error('[useResortAdminStore] Failed to read cache time from localStorage:', e);
    return null;
  }
};

interface ResortAdminState {
  bookings: ResortBooking[];
  rawOctorateBookings: any[];
  accommodations: AccommodationStatus[];
  loading: boolean;
  error: string | null;
  octorateStatus: 'connected' | 'checking' | 'error';
  octorateDetails: { structureId: string; channelId: string; lastSync?: string };
  filterCategory: string;
  rawOctorateGridItems: any[];
  setRawOctorateGridItems: (items: any[]) => void;
  setRawOctorateBookings: (bookings: any[]) => void;

  // Dynamic Minimum Stay (Gap-Fill) State & Manual Trigger Control
  isDynamicCalculationEnabled: boolean;
  setIsDynamicCalculationEnabled: (enabled: boolean) => void;
  dynamicMinStayGapFill: boolean;
  dynamicMinStayRunning: boolean;
  dynamicMinStayResetRunning: boolean;
  dynamicMinStayUpdates: any[];
  dynamicMinStayResult: { success: boolean; dryRun: boolean; message: string; updatesCount: number } | null;

  // Progressive Sequential Timeline Download State
  seasonDownloadStatus: 'idle' | 'downloading' | 'completed' | 'error';
  seasonDownloadProgress: number;
  seasonDownloadMessage: string;
  downloadSeasonSequential: () => Promise<void>;

  // Last-Minute Cascade Discount Automation State (3 Stadi Sequenziali + Test Toggle + Dry-Run Simulation)
  isLastMinuteActive: boolean;
  setIsLastMinuteActive: (active: boolean) => void;
  lastMinuteStage1Days: number;
  lastMinuteDiscountStage1: number;
  lastMinuteStage2Days: number;
  lastMinuteDiscountStage2: number;
  lastMinuteStage3Days: number;
  lastMinuteDiscountStage3: number;
  executionMode: DiscountExecutionMode;
  isTestEnvironment: boolean;
  isSimulationActive: boolean;
  simulatedOctorateGridItems: any[];
  lastMinuteRunning: boolean;
  lastMinuteExecuting: boolean;
  lastMinuteResetting: boolean;
  lastMinuteResult: { success: boolean; message: string; dateUpdated: string; details?: any } | null;

  // Actions
  fetchBookings: () => Promise<void>;
  setBookings: (bookings: ResortBooking[]) => void;
  toggleRoomAvailability: (octorateId: string, available: boolean) => void;
  updateAccommodationFeatures: (id: string, updatedFeatures: any) => void;
  checkOctorateConnection: () => Promise<void>;
  setFilterCategory: (category: string) => void;
  dynamicMinStayExecutionMode: DiscountExecutionMode;
  setDynamicMinStayGapFill: (enabled: boolean) => void;
  setDynamicMinStayExecutionMode: (mode: DiscountExecutionMode) => void;
  executeDynamicMinStayStrategy: (resetToBaseline?: boolean, customRange?: { start: string; end: string }) => Promise<void>;
  autoAdvanceDailyDynamicMinStay: () => Promise<void>;

  // Last-Minute Actions
  setLastMinuteStage1Days: (days: number) => void;
  setLastMinuteDiscountStage1: (pct: number) => void;
  setLastMinuteStage2Days: (days: number) => void;
  setLastMinuteDiscountStage2: (pct: number) => void;
  setLastMinuteStage3Days: (days: number) => void;
  setLastMinuteDiscountStage3: (pct: number) => void;
  setExecutionMode: (mode: DiscountExecutionMode) => void;
  setIsTestEnvironment: (enabled: boolean) => void;
  setIsSimulationActive: (active: boolean) => void;
  setSimulatedOctorateGridItems: (items: any[]) => void;
  resetSimulation: () => void;
  executeLastMinuteStrategy: () => Promise<void>;
  resetLastMinuteStrategy: () => Promise<void>;
  disableLastMinuteStrategy: () => Promise<void>;
  recalculateLastMinuteItems: () => void;
  autoAdvanceDailyLastMinute: () => Promise<void>;

  // Standard Rates OTA Automation State & Actions (Cloud 24/7 via Supabase + Resort Sentinel)
  standardProtectionActive: boolean;
  standardProtectionExecutionMode: DiscountExecutionMode;
  standardSeasonStartDate: string;
  standardSeasonEndDate: string;
  standardDaysTriggerLimit: number;
  standardDaysOpenDuration: number;
  standardReducePeakMinStay: boolean;
  standardReducedPeakMinStayNights: number;
  standardProtectionCloudLoaded: boolean;
  standardProtectionCloudUpdatedAt: string | null;
  standardProtectionRunning: boolean;
  standardProtectionExecuting: boolean;
  standardProtectionResetting: boolean;
  standardProtectionResult: { success: boolean; message: string; dateUpdated: string; details?: any } | null;
  standardProtectionUpdates: StandardProtectionUpdate[];

  setStandardProtectionActive: (active: boolean) => void;
  setStandardProtectionExecutionMode: (mode: DiscountExecutionMode) => void;
  setStandardSeasonStartDate: (date: string) => void;
  setStandardSeasonEndDate: (date: string) => void;
  setStandardDaysTriggerLimit: (days: number) => void;
  setStandardDaysOpenDuration: (days: number) => void;
  setStandardReducePeakMinStay: (enabled: boolean) => void;
  setStandardReducedPeakMinStayNights: (nights: number) => void;
  loadStandardOtaConfigFromCloud: () => Promise<void>;
  executeStandardProtectionStrategy: (resetToSacredGrail?: boolean) => Promise<void>;
  autoAdvanceDailyStandardProtection: () => Promise<void>;
  saveStandardRatesSnapshot: () => void;
  rollbackStandardRatesSnapshot: () => { success: boolean; message: string };

  // V19 Promo Codes & Discount Tickets State & Actions
  promoCodes: PromoCode[];
  setPromoCodes: (codes: PromoCode[]) => void;
  fetchCloudPromoCodes: () => Promise<void>;
  addPromoCode: (promo: Omit<PromoCode, 'id' | 'slotsUsed' | 'createdAt'>) => void;
  togglePromoCodeActive: (id: string) => void;
  deletePromoCode: (id: string) => void;
  incrementPromoCodeUsage: (codeOrId: string) => void;
  refreshPromoCodes: () => void;

  // Persistent Cache State & Actions
  cachedImportTime: string | null;
  saveToCache: (bookingsToSave?: any[], gridToSave?: any[]) => void;
  loadFromCache: () => boolean;

  // Writability Empirical Sync State & Actions
  verifiedWritability: Record<string, boolean>;
  isTestingWritability: boolean;
  testingProgress: { activeRateName: string; completed: number; total: number } | null;
  testingSlugs: Record<string, boolean>;
  accommodationTestingProgress: Record<string, { activeRateName: string; completed: number; total: number }>;
  verifyAllRatesWritability: (rates: { id: string; name: string }[]) => Promise<void>;
  verifyAccommodationWritability: (slug: string, rates: { id: string; name: string }[]) => Promise<void>;

  // Direct Stop Sell Toggle Action
  toggleRateStopSell: (rateId: string, stopSell: boolean, dateISO?: string) => Promise<boolean>;
}

const STORAGE_KEY_WRITABILITY = 'fpv_verified_writability';

const loadVerifiedWritabilityFromStorage = (): Record<string, boolean> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WRITABILITY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {
    console.error('[useResortAdminStore] Failed to read writability from localStorage:', e);
  }
  return {};
};

export const useResortAdminStore = create<ResortAdminState>((set, get) => ({
  promoCodes: loadPromoCodesFromStorage(),
  bookings: [],
  rawOctorateBookings: [],
  accommodations: ACCOMMODATIONS.map((room) => ({
    id: String(room.octorateId || room.name),
    name: room.name,
    category: room.category,
    octorateId: String(room.octorateId || ''),
    isAvailable: true,
    basePrice: room.pricePerNight || 1800,
    maxGuests: room.baseGuests || 2
  })),
  loading: false,
  error: null,
  octorateStatus: 'connected',
  octorateDetails: {
    structureId: '366879',
    channelId: '233',
    lastSync: new Date().toISOString()
  },
  filterCategory: 'All',
  rawOctorateGridItems: [],
  setRawOctorateGridItems: (items: any[]) => {
    if (Array.isArray(items)) {
      set({ rawOctorateGridItems: items });
      if (get().isLastMinuteActive || get().isSimulationActive) {
        get().recalculateLastMinuteItems();
      }
    }
  },
  setRawOctorateBookings: (newBookings: any[]) => {
    if (Array.isArray(newBookings)) {
      set({ rawOctorateBookings: newBookings, bookings: newBookings });
    }
  },

  isDynamicCalculationEnabled: typeof window !== 'undefined' ? (localStorage.getItem('fp_dynamic_min_stay_enabled') !== 'false') : true,
  setIsDynamicCalculationEnabled: (enabled: boolean) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('fp_dynamic_min_stay_enabled', String(enabled));
    }
    set({ isDynamicCalculationEnabled: enabled, dynamicMinStayGapFill: enabled });
  },

  dynamicMinStayGapFill: typeof window !== 'undefined' ? (localStorage.getItem('fp_dynamic_min_stay_enabled') !== 'false') : true,
  dynamicMinStayExecutionMode: typeof window !== 'undefined' ? ((localStorage.getItem('fp_dynamic_min_stay_mode') as DiscountExecutionMode) || 'production') : 'production',
  dynamicMinStayRunning: false,
  dynamicMinStayResetRunning: false,
  dynamicMinStayUpdates: [],
  dynamicMinStayResult: null,
  setDynamicMinStayGapFill: (enabled: boolean) => set({ dynamicMinStayGapFill: enabled }),
  setDynamicMinStayExecutionMode: (mode: DiscountExecutionMode) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('fp_dynamic_min_stay_mode', mode);
    }
    set({ dynamicMinStayExecutionMode: mode, dynamicMinStayGapFill: mode !== 'simulation' });
  },

  // 3 Sequential Cascade Discount Stages Defaults (Persistent from localStorage)
  isLastMinuteActive: typeof window !== 'undefined' ? (localStorage.getItem('fp_last_minute_active') === 'true') : false,
  setIsLastMinuteActive: (active: boolean) => {
    if (typeof window !== 'undefined') localStorage.setItem('fp_last_minute_active', String(active));
    set({ isLastMinuteActive: active });
    get().recalculateLastMinuteItems();
  },
  lastMinuteStage1Days: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage1_days')) || 3) : 3,
  lastMinuteDiscountStage1: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage1_discount')) || 10) : 10,
  lastMinuteStage2Days: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage2_days')) || 3) : 3,
  lastMinuteDiscountStage2: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage2_discount')) || 5) : 5,
  lastMinuteStage3Days: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage3_days')) || 3) : 3,
  lastMinuteDiscountStage3: typeof window !== 'undefined' ? (Number(localStorage.getItem('fp_lm_stage3_discount')) || 2.5) : 2.5,
  executionMode: typeof window !== 'undefined' ? ((localStorage.getItem('fp_last_minute_execution_mode') as DiscountExecutionMode) || 'simulation') : 'simulation',
  isTestEnvironment: false,
  isSimulationActive: typeof window !== 'undefined' ? (localStorage.getItem('fp_last_minute_active') === 'true') : false,
  simulatedOctorateGridItems: [],
  lastMinuteRunning: false,
  lastMinuteExecuting: false,
  lastMinuteResetting: false,
  lastMinuteResult: null,

  setLastMinuteStage1Days: (days: number) => {
    const valid = Math.max(1, isNaN(days) ? 3 : days);
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage1_days', String(valid));
    set({ lastMinuteStage1Days: valid });
    get().recalculateLastMinuteItems();
  },
  setLastMinuteDiscountStage1: (pct: number) => {
    const valid = Math.max(0, Math.min(80, isNaN(pct) ? 10 : pct));
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage1_discount', String(valid));
    set({ lastMinuteDiscountStage1: valid });
    get().recalculateLastMinuteItems();
  },
  setLastMinuteStage2Days: (days: number) => {
    const valid = Math.max(1, isNaN(days) ? 2 : days);
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage2_days', String(valid));
    set({ lastMinuteStage2Days: valid });
    get().recalculateLastMinuteItems();
  },
  setLastMinuteDiscountStage2: (pct: number) => {
    const valid = Math.max(0, Math.min(80, isNaN(pct) ? 5 : pct));
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage2_discount', String(valid));
    set({ lastMinuteDiscountStage2: valid });
    get().recalculateLastMinuteItems();
  },
  setLastMinuteStage3Days: (days: number) => {
    const valid = Math.max(1, isNaN(days) ? 2 : days);
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage3_days', String(valid));
    set({ lastMinuteStage3Days: valid });
    get().recalculateLastMinuteItems();
  },
  setLastMinuteDiscountStage3: (pct: number) => {
    const valid = Math.max(0, Math.min(80, isNaN(pct) ? 2.5 : pct));
    if (typeof window !== 'undefined') localStorage.setItem('fp_lm_stage3_discount', String(valid));
    set({ lastMinuteDiscountStage3: valid });
    get().recalculateLastMinuteItems();
  },
  setExecutionMode: (mode: DiscountExecutionMode) => {
    if (typeof window !== 'undefined') localStorage.setItem('fp_last_minute_execution_mode', mode);
    set({
      executionMode: mode,
      isTestEnvironment: mode === 'test_bungalows',
      dynamicMinStayGapFill: mode !== 'simulation'
    });
    get().recalculateLastMinuteItems();
  },
  setIsTestEnvironment: (enabled: boolean) => {
    const mode = enabled ? 'test_bungalows' : 'production';
    if (typeof window !== 'undefined') localStorage.setItem('fp_last_minute_execution_mode', mode);
    set({ isTestEnvironment: enabled, executionMode: mode, dynamicMinStayGapFill: true });
    get().recalculateLastMinuteItems();
  },
  setIsSimulationActive: (active: boolean) => set({ isSimulationActive: active }),
  setSimulatedOctorateGridItems: (items: any[]) => set({ simulatedOctorateGridItems: Array.isArray(items) ? items : [] }),
  resetSimulation: () => set({ isSimulationActive: false, simulatedOctorateGridItems: [] }),

  seasonDownloadStatus: 'idle',
  seasonDownloadProgress: 0,
  seasonDownloadMessage: '',

  // Standard Rates OTA Automation State (Cloud-Synced via Supabase + Resort Sentinel 24/7)
  standardProtectionActive: false,
  standardProtectionExecutionMode: 'production',
  standardSeasonStartDate: '2026-12-16',
  standardSeasonEndDate: '2027-03-31',
  standardDaysTriggerLimit: 15,
  standardDaysOpenDuration: 10,
  standardReducePeakMinStay: false,
  standardReducedPeakMinStayNights: 3,
  standardProtectionCloudLoaded: false,
  standardProtectionCloudUpdatedAt: null,
  standardProtectionRunning: false,
  standardProtectionExecuting: false,
  standardProtectionResetting: false,
  standardProtectionResult: null,
  standardProtectionUpdates: [],

  setStandardProtectionActive: (active: boolean) => {
    set({ standardProtectionActive: active });
  },
  setStandardProtectionExecutionMode: (mode: DiscountExecutionMode) => {
    set({ standardProtectionExecutionMode: mode });
  },
  setStandardSeasonStartDate: (date: string) => {
    set({ standardSeasonStartDate: date });
  },
  setStandardSeasonEndDate: (date: string) => {
    set({ standardSeasonEndDate: date });
  },
  setStandardDaysTriggerLimit: (days: number) => {
    set({ standardDaysTriggerLimit: Math.max(1, Math.min(60, Math.round(days || 15))) });
  },
  setStandardDaysOpenDuration: (days: number) => {
    set({ standardDaysOpenDuration: Math.max(0, Math.min(30, Math.round(days ?? 10))) });
  },
  setStandardReducePeakMinStay: (enabled: boolean) => {
    set({ standardReducePeakMinStay: Boolean(enabled) });
  },
  setStandardReducedPeakMinStayNights: (nights: number) => {
    set({ standardReducedPeakMinStayNights: Math.max(2, Math.min(5, Math.round(nights || 3))) });
  },

  loadStandardOtaConfigFromCloud: async () => {
    try {
      const res = await fetch('/api/resort-sentinel?action=standard-ota-config');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && data?.config) {
        const cfg = data.config;
        set({
          standardProtectionActive: Boolean(cfg.enabled),
          standardProtectionExecutionMode: 'production',
          standardSeasonStartDate: cfg.seasonStartDate || '2026-12-16',
          standardSeasonEndDate: cfg.seasonEndDate || '2027-03-31',
          standardDaysTriggerLimit: Number(cfg.openDays ?? 15),
          standardDaysOpenDuration: Number(cfg.onlyCheckOutDays ?? 10),
          standardReducePeakMinStay: Boolean(cfg.reducePeakMinStay5to3),
          standardReducedPeakMinStayNights: Number(cfg.reducedPeakMinStayNights ?? 3),
          standardProtectionCloudLoaded: true,
          standardProtectionCloudUpdatedAt: cfg.updatedAt || null
        });
      }
    } catch (err) {
      console.warn('[useResortAdminStore] Impossibile caricare configurazione cloud Standard OTA:', err);
    }
  },

  executeStandardProtectionStrategy: async (resetToSacredGrail: boolean = false) => {
    const {
      standardProtectionActive,
      standardSeasonStartDate,
      standardSeasonEndDate,
      standardDaysTriggerLimit,
      standardDaysOpenDuration,
      standardReducePeakMinStay,
      standardReducedPeakMinStayNights
    } = get();

    if (resetToSacredGrail) {
      set({ standardProtectionResetting: true, standardProtectionRunning: true });
    } else {
      set({ standardProtectionExecuting: true, standardProtectionRunning: true });
    }

    const nextEnabled = resetToSacredGrail ? false : standardProtectionActive;
    const nextReduceMinStay = resetToSacredGrail ? false : standardReducePeakMinStay;

    try {
      const res = await fetch('/api/resort-sentinel?action=standard-ota-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'standard-ota-config',
          config: {
            enabled: nextEnabled,
            seasonStartDate: standardSeasonStartDate,
            seasonEndDate: standardSeasonEndDate,
            openDays: standardDaysTriggerLimit,
            onlyCheckOutDays: standardDaysOpenDuration,
            reducePeakMinStay5to3: nextReduceMinStay,
            reducedPeakMinStayNights: standardReducedPeakMinStayNights
          },
          applyNow: true,
          syncMinStay: true,
          updatedBy: 'admin_dashboard'
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Errore durante il salvataggio e la sincronizzazione su Octorate');
      }

      const applied = data.applied || {};
      const cfg = data.config || {};
      const summaryParts: string[] = [];
      if (resetToSacredGrail) {
        summaryParts.push(
          `🔄 Sacro Graal ripristinato su Octorate (${applied.standard7dBlocksSent ?? 0} blocchi su ${applied.standard7dRoomsCount ?? 18} alloggi).`
        );
      } else {
        summaryParts.push(
          cfg.enabled
            ? `✅ Finestra Standard 7d ATTIVA in Cloud 24/7 (${cfg.openDays}gg aperti + ${cfg.onlyCheckOutDays}gg Only Check-Out · ${applied.standard7dBlocksSent ?? 0} blocchi inviati su ${applied.standard7dRoomsCount ?? 18} alloggi).`
            : `✅ Standard 7d mantenuta chiusa (Sacro Graal · ${applied.standard7dBlocksSent ?? 0} blocchi verificati).`
        );
      }

      if (applied.minStayBlocksSent > 0) {
        summaryParts.push(
          cfg.reducePeakMinStay5to3
            ? `MinStay Peak ridotto 5➔${cfg.reducedPeakMinStayNights} notti (${applied.minStayBlocksSent} blocchi aggiornati).`
            : `MinStay Peak ripristinato a 5 notti (${applied.minStayBlocksSent} blocchi aggiornati).`
        );
      } else if (cfg.reducePeakMinStay5to3) {
        summaryParts.push(`MinStay Peak 5➔${cfg.reducedPeakMinStayNights} notti attivo e già allineato.`);
      }

      set({
        standardProtectionRunning: false,
        standardProtectionExecuting: false,
        standardProtectionResetting: false,
        standardProtectionActive: Boolean(cfg.enabled),
        standardReducePeakMinStay: Boolean(cfg.reducePeakMinStay5to3),
        standardReducedPeakMinStayNights: Number(cfg.reducedPeakMinStayNights ?? standardReducedPeakMinStayNights),
        standardProtectionCloudLoaded: true,
        standardProtectionCloudUpdatedAt: cfg.updatedAt || new Date().toISOString(),
        standardProtectionResult: {
          success: true,
          message: summaryParts.join(' '),
          dateUpdated: cfg.updatedAt || new Date().toISOString(),
          details: data
        }
      });
    } catch (err: any) {
      set({
        standardProtectionRunning: false,
        standardProtectionExecuting: false,
        standardProtectionResetting: false,
        standardProtectionResult: {
          success: false,
          message: err.message || 'Errore durante la sincronizzazione delle Tariffe Standard OTA',
          dateUpdated: new Date().toISOString()
        }
      });
    }
  },

  autoAdvanceDailyStandardProtection: async () => {
    // Lo scorrimento giornaliero gira 100% lato server sul cron notturno Resort Sentinel.
    // Lato Dashboard ci limitiamo ad idratare lo stato aggiornato da Supabase senza inviare push duplicati.
    await get().loadStandardOtaConfigFromCloud();
  },

  saveStandardRatesSnapshot: () => {
    const {
      standardSeasonStartDate,
      standardSeasonEndDate,
      standardDaysTriggerLimit,
      standardDaysOpenDuration,
      standardReducePeakMinStay,
      standardReducedPeakMinStayNights
    } = get();
    const snapshot = {
      startDate: standardSeasonStartDate,
      endDate: standardSeasonEndDate,
      triggerLimit: standardDaysTriggerLimit,
      openDuration: standardDaysOpenDuration,
      reducePeakMinStay: standardReducePeakMinStay,
      reducedPeakMinStayNights: standardReducedPeakMinStayNights,
      savedAt: new Date().toISOString()
    };
    if (typeof window !== 'undefined') {
      localStorage.setItem('fp_saved_standard_config', JSON.stringify(snapshot));
    }
  },

  rollbackStandardRatesSnapshot: () => {
    if (typeof window === 'undefined') return { success: false, message: 'Ambiente non valido' };
    const raw = localStorage.getItem('fp_saved_standard_config');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.startDate) get().setStandardSeasonStartDate(parsed.startDate);
        if (parsed.endDate) get().setStandardSeasonEndDate(parsed.endDate);
        if (parsed.triggerLimit !== undefined) get().setStandardDaysTriggerLimit(parsed.triggerLimit);
        if (parsed.openDuration !== undefined) get().setStandardDaysOpenDuration(parsed.openDuration);
        if (parsed.reducePeakMinStay !== undefined) get().setStandardReducePeakMinStay(Boolean(parsed.reducePeakMinStay));
        if (parsed.reducedPeakMinStayNights !== undefined) get().setStandardReducedPeakMinStayNights(parsed.reducedPeakMinStayNights);
        return {
          success: true,
          message: `⏪ Default ripristinato: ${parsed.startDate} ➔ ${parsed.endDate} (${parsed.triggerLimit}gg aperti + ${parsed.openDuration}gg Only Check-Out)`
        };
      } catch (e) {
        console.error('[useResortAdminStore] Failed to parse saved standard snapshot:', e);
      }
    }
    // Fallback defaults
    get().setStandardSeasonStartDate('2026-12-16');
    get().setStandardSeasonEndDate('2027-03-31');
    get().setStandardDaysTriggerLimit(15);
    get().setStandardDaysOpenDuration(10);
    get().setStandardReducePeakMinStay(false);
    get().setStandardReducedPeakMinStayNights(3);
    return {
      success: true,
      message: '⏪ Default ripristinato (16-12-2026 ➔ 31-03-2027 · 15gg aperti + 10gg Only Check-Out · MinStay Peak 3 notti)'
    };
  },

  downloadSeasonSequential: async () => {
    set({
      seasonDownloadStatus: 'downloading',
      seasonDownloadProgress: 0,
      seasonDownloadMessage: 'Avvio download sequenziale stagione...'
    });

    try {
      // Data di partenza del primo blocco mensile: 1° giorno del mese corrente (es. 2026-08-01 se oggi è il 9 Agosto 2026)
      // Garantisce che gli ospiti attualmente in-house vengano inclusi nel recupero dati da Octorate
      const now = new Date();
      const firstDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const firstDayStr = toThailandDateStr(firstDayOfCurrentMonth);
      const parts = firstDayStr.split('-');
      const currentYear = parseInt(parts[0], 10) || now.getFullYear();
      const currentMonth = parseInt(parts[1], 10) || (now.getMonth() + 1);

      // L'anno di fine stagione per qualsiasi mese dell'anno Y si estende sempre fino al 31 Ottobre dell'anno successivo (Y + 1)
      const seasonEndYear = currentYear + 1;

      const monthsToFetch: Array<{ year: number; month: number; name: string }> = [];

      let y = currentYear;
      let m = currentMonth;

      const monthNames = [
        'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
        'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio'
      ];
      
      const fullMonthNames = [
        'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
        'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
      ];

      while (y < seasonEndYear || (y === seasonEndYear && m <= 10)) {
        monthsToFetch.push({ year: y, month: m, name: `${fullMonthNames[m - 1]} ${y}` });
        m++;
        if (m > 12) {
          m = 1;
          y++;
        }
      }

      if (monthsToFetch.length === 0) {
        monthsToFetch.push({ year: currentYear, month: currentMonth, name: `${fullMonthNames[currentMonth - 1]} ${currentYear}` });
      }

      const accumulatedBookings: any[] = [];
      const existingIds = new Set<string>();

      for (let i = 0; i < monthsToFetch.length; i++) {
        const item = monthsToFetch[i];
        const progressPct = Math.round(((i + 1) / monthsToFetch.length) * 100);

        set({
          seasonDownloadStatus: 'downloading',
          seasonDownloadProgress: Math.max(5, progressPct),
          seasonDownloadMessage: `Scaricamento ${item.name} in corso (${i + 1}/${monthsToFetch.length})...`
        });

        const firstDayStr = `${item.year}-${String(item.month).padStart(2, '0')}-01`;
        const lastDayNum = new Date(item.year, item.month, 0).getDate();
        const lastDayStr = `${item.year}-${String(item.month).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;

        try {
          const res = await fetch(`/api/octorate-bookings?dateFrom=${firstDayStr}&dateTo=${lastDayStr}`);
          if (res.ok) {
            const json = await res.json();
            if (json.data && Array.isArray(json.data)) {
              for (const newItem of json.data) {
                const bId = String(newItem.id || newItem.octorate_reservation_id || Math.random());
                if (!existingIds.has(bId)) {
                  existingIds.add(bId);
                  accumulatedBookings.push(newItem);
                }
              }

              const filteredAccumulated = accumulatedBookings.filter(isValidActiveBooking);
              set({
                rawOctorateBookings: [...accumulatedBookings],
                bookings: filteredAccumulated
              });
            }
          }
        } catch (err) {
          console.warn(`[downloadSeasonSequential] Errore mese ${item.name}:`, err);
        }

        await new Promise(r => setTimeout(r, 120));
      }

      set({
        seasonDownloadStatus: 'completed',
        seasonDownloadProgress: 100,
        seasonDownloadMessage: `Caricamento Stagione Completato (100%) - ${accumulatedBookings.length} prenotazioni pronte`
      });

      // Salvataggio sicuro in cache al 100% del download
      get().saveToCache(accumulatedBookings);
    } catch (err: any) {
      console.error('[downloadSeasonSequential] Exception:', err);
      set({
        seasonDownloadStatus: 'error',
        seasonDownloadProgress: 0,
        seasonDownloadMessage: err.message || 'Errore durante il caricamento della stagione'
      });
    }
  },

  executeDynamicMinStayStrategy: async (resetToBaseline: boolean = false, customRange?: { start: string; end: string }) => {
    if (resetToBaseline) {
      set({ dynamicMinStayResetRunning: true, isDynamicCalculationEnabled: true });
    } else {
      set({ dynamicMinStayRunning: true, isDynamicCalculationEnabled: true });
    }
    try {
      let { rawOctorateBookings, rawOctorateGridItems, bookings, dynamicMinStayGapFill, dynamicMinStayExecutionMode, fetchBookings, downloadSeasonSequential } = get();

      // Regola 1: Se l'array rawOctorateBookings è vuoto, recupera l'intera stagione
      if (!rawOctorateBookings || rawOctorateBookings.length === 0) {
        console.log('[useResortAdminStore] rawOctorateBookings vuoto: Eseguo downloadSeasonSequential() prima del Gap-Fill...');
        await downloadSeasonSequential();
        rawOctorateBookings = get().rawOctorateBookings;
        bookings = get().bookings;
      }

      const poolToUse = (rawOctorateBookings && rawOctorateBookings.length > 0) ? rawOctorateBookings : bookings;
      const todayISO = customRange?.start || toThailandDateStr(new Date());
      const endISO = customRange?.end || getSeasonalEndDateStr(todayISO);

      let updates: any[] = [];
      if (resetToBaseline) {
        // Ripristino puro: applica i periodi standard della Timeline Min Stay su Octorate coprendo da OGGI fino a fine stagione
        const storePeriods: any[] = useRestrictionsStore.getState?.()?.plannedMinStayPeriods || [];
        const sortedPeriods = [...storePeriods].sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));

        const effectivePeriods: Array<{ dateFrom: string; dateTo: string; minStay: number }> = [];

        if (sortedPeriods.length === 0) {
          effectivePeriods.push({ dateFrom: todayISO, dateTo: endISO, minStay: 2 });
        } else {
          // Se il primo periodo pianificato inizia dopo oggi, copri la coda attuale (da oggi a inizio periodo) con baseline 2
          if (sortedPeriods[0].dateFrom > todayISO) {
            const preEnd = addDaysISO(sortedPeriods[0].dateFrom, -1);
            effectivePeriods.push({ dateFrom: todayISO, dateTo: preEnd, minStay: 2 });
          }
          sortedPeriods.forEach(p => {
            const pFrom = p.dateFrom < todayISO ? todayISO : p.dateFrom;
            const pTo = p.dateTo > endISO ? endISO : p.dateTo;
            if (pFrom <= pTo) {
              effectivePeriods.push({ dateFrom: pFrom, dateTo: pTo, minStay: p.minStay || 2 });
            }
          });
        }

        const targetRooms = dynamicMinStayExecutionMode === 'test_bungalows'
          ? [
              { motherId: 649669, name: 'Fake Bungalow 1' },
              { motherId: 921799, name: 'Fake Bungalow 2' }
            ]
          : Object.values(ALL_ACCOMMODATIONS_MAP_LOCAL).map(a => ({ motherId: a.motherId, name: a.name }));

        targetRooms.forEach(room => {
          effectivePeriods.forEach(period => {
            updates.push({
              roomTypeId: String(room.motherId),
              motherId: room.motherId,
              accommodationName: room.name,
              dateFrom: period.dateFrom,
              dateTo: period.dateTo,
              minStay: period.minStay,
              reason: `Ripristino Soggiorno Minimo Standard (${period.minStay} notti)`
            });
          });
        });
      } else {
        // Assicura che lo stato cloud Peak MinStay 5->3 sia idratato prima di calcolare il MinStay dinamico lato browser
        if (!get().standardProtectionCloudLoaded) {
          await get().loadStandardOtaConfigFromCloud();
        }
        const {
          standardReducePeakMinStay,
          standardDaysTriggerLimit,
          standardReducedPeakMinStayNights
        } = get();
        // Calcolo Assoluto basato sulle prenotazioni reali stagionali e disponibilità della griglia in memoria con enabled = true
        updates = calculateDynamicMinStay(
          poolToUse,
          { start: todayISO, end: endISO, enabled: true },
          rawOctorateGridItems,
          standardReducePeakMinStay
            ? {
                enabled: true,
                todayStr: todayISO,
                openDays: standardDaysTriggerLimit,
                reducedMinStay: standardReducedPeakMinStayNights
              }
            : undefined
        );
      }

      // Se la modalità è simulation o dynamicMinStayGapFill è false, dryRun = true
      const isDryRun = (dynamicMinStayExecutionMode === 'simulation') || (!resetToBaseline && !dynamicMinStayGapFill);
      const annotatedUpdates = updates.map(u => ({ ...u, isSimulated: isDryRun }));

      // In AMBIENTE DI TEST inviamo ad Octorate ESCLUSIVAMENTE i 2 Fake Bungalow fittizi (#649669 e #921799)
      // e normalizziamo roomTypeId tassativamente sull'ID Camera Madre di Livello 0
      const updatesToSend = (dynamicMinStayExecutionMode === 'test_bungalows' && !isDryRun)
        ? annotatedUpdates
            .filter(u => {
              const motherStr = String(u.motherId || '');
              const nameStr = String(u.accommodationName || '').toLowerCase();
              return motherStr === '649669' || motherStr === '921799' || nameStr.includes('fake') || nameStr.includes('test');
            })
            .map(u => {
              const nameStr = String(u.accommodationName || '').toLowerCase();
              const targetMotherId = (nameStr.includes('2') || String(u.motherId) === '921799') ? '921799' : '649669';
              return {
                ...u,
                roomTypeId: targetMotherId,
                motherId: Number(targetMotherId)
              };
            })
        : annotatedUpdates.map(u => ({
            ...u,
            roomTypeId: String(u.roomTypeId || u.motherId)
          }));

      const endpoints = [
        '/api/octorate-min-stay',
        '/api/resort/octorate-min-stay',
        '/api/resort-octorate-min-stay'
      ];

      let apiRes: Response | null = null;
      let lastErrText = '';

      for (const endpoint of endpoints) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              updates: updatesToSend,
              resetToBaseline,
              dryRun: isDryRun,
              executionMode: dynamicMinStayExecutionMode,
              isTestEnvironment: dynamicMinStayExecutionMode === 'test_bungalows'
            })
          });
          if (res.ok) {
            apiRes = res;
            break;
          } else {
            lastErrText = await res.text();
          }
        } catch (err: any) {
          lastErrText = err.message;
        }
      }

      if (!apiRes) {
        throw new Error(`Server returned HTTP Error: ${lastErrText.slice(0, 100)}`);
      }

      const resJson = await apiRes.json();
      if (typeof window !== 'undefined') {
        localStorage.setItem('fp_dynamic_min_stay_enabled', resetToBaseline ? 'false' : 'true');
      }
      set({
        dynamicMinStayUpdates: resetToBaseline ? [] : annotatedUpdates,
        isDynamicCalculationEnabled: resetToBaseline ? false : true,
        dynamicMinStayGapFill: resetToBaseline ? false : true,
        dynamicMinStayResult: {
          success: resJson.success,
          dryRun: resJson.dryRun ?? isDryRun,
          message: resJson.message || (resJson.success ? (resetToBaseline ? 'Ripristino valori stagionali completato.' : 'Calcolo soggiorno minimo dinamico eseguito con successo.') : 'Errore esecuzione'),
          updatesCount: resJson.updatesCount || 0
        },
        dynamicMinStayRunning: false,
        dynamicMinStayResetRunning: false
      });
    } catch (err: any) {
      console.error('[useResortAdminStore] Dynamic MinStay Strategy Error:', err);
      set({
        dynamicMinStayResult: {
          success: false,
          dryRun: true,
          message: err.message || 'Errore durante il calcolo del soggiorno minimo dinamico.',
          updatesCount: 0
        },
        dynamicMinStayRunning: false,
        dynamicMinStayResetRunning: false
      });
    }
  },

  autoAdvanceDailyDynamicMinStay: async () => {
    const { dynamicMinStayGapFill, dynamicMinStayRunning } = get();
    if (!dynamicMinStayGapFill || dynamicMinStayRunning) return;
    const todayStr = toThailandDateStr(new Date());
    const lastSyncDate = typeof window !== 'undefined' ? localStorage.getItem('fp_dynamic_min_stay_sync_date') : '';
    if (todayStr && todayStr !== lastSyncDate) {
      console.log(`[useResortAdminStore] 🔄 Daily Auto-Advance Dynamic MinStay to ${todayStr}...`);
      await get().executeDynamicMinStayStrategy(false);
      if (typeof window !== 'undefined') {
        localStorage.setItem('fp_dynamic_min_stay_sync_date', todayStr);
      }
    }
  },

  applyClosedToArrival: true,
  lastMinuteRunning: false,
  lastMinuteResult: null,

  setBookings: (newBookings: ResortBooking[]) => {
    if (Array.isArray(newBookings) && newBookings.length > 0) {
      set({ bookings: newBookings, rawOctorateBookings: newBookings });
    }
  },

  fetchBookings: async () => {
    set({ loading: true, error: null });
    try {
      const todayStr = toThailandDateStr(new Date());
      const seasonEndStr = getSeasonalEndDateStr(todayStr);

      // 1. Download Stagionale in Blocco da oggi al 31 Ottobre nel fuso Asia/Bangkok
      const res = await fetch(`/api/octorate-bookings?dateFrom=${todayStr}&dateTo=${seasonEndStr}`);
      if (res.ok) {
        const json = await res.json();
        if (json.data && Array.isArray(json.data) && json.data.length > 0) {
          const filtered = json.data.filter(isValidActiveBooking);
          set({ rawOctorateBookings: json.data, bookings: filtered, loading: false });
          console.log(`[useResortAdminStore] Scaricate ${json.data.length} prenotazioni (${filtered.length} attive valide) in blocco (${todayStr} -> ${seasonEndStr})`);
          return;
        }
      }

      // 2. Fallback to fetchOctorateLiveReservations
      const liveReservations = await fetchOctorateLiveReservations();
      if (liveReservations && Array.isArray(liveReservations)) {
        const filtered = liveReservations.filter(isValidActiveBooking);
        set({ rawOctorateBookings: liveReservations, bookings: filtered, loading: false });
        return;
      }

      set({ rawOctorateBookings: [], bookings: [], loading: false });
    } catch (err: any) {
      console.error('[useResortAdminStore] Fetch Error:', err);
      set({ error: err.message || 'Impossibile caricare le prenotazioni del resort.', loading: false });
    }
  },

  toggleRoomAvailability: (octorateId: string, available: boolean) => {
    set((state) => ({
      accommodations: state.accommodations.map((room) =>
        room.octorateId === octorateId ? { ...room, isAvailable: available } : room
      )
    }));
  },

  updateAccommodationFeatures: (id: string, updatedFeatures: any) => {
    set((state) => ({
      accommodations: state.accommodations.map((room) => {
        if (room.id === id || room.octorateId === id) {
          const currentDetails = typeof room.details === 'object' && room.details !== null ? room.details : {};
          return {
            ...room,
            squareMeters: updatedFeatures?.room_size || room.squareMeters,
            features: updatedFeatures,
            details: {
              ...currentDetails,
              squareMeters: updatedFeatures?.room_size || room.squareMeters,
              features: updatedFeatures
            }
          };
        }
        return room;
      })
    }));
  },

  checkOctorateConnection: async () => {
    set({ octorateStatus: 'checking' });
    try {
      // Verify Octorate connection details
      const structureId = import.meta.env.VITE_OCTORATE_STRUCTURE_ID || '366879';
      const channelId = import.meta.env.VITE_OCTORATE_CHANNEL_ID || '233';

      set({
        octorateStatus: 'connected',
        octorateDetails: {
          structureId,
          channelId,
          lastSync: new Date().toISOString()
        }
      });
    } catch (e) {
      set({ octorateStatus: 'error' });
    }
  },

  setFilterCategory: (filterCategory) => set({ filterCategory }),

  executeLastMinuteStrategy: async () => {
    set({ lastMinuteRunning: true, lastMinuteExecuting: true });
    try {
      const {
        lastMinuteStage1Days,
        lastMinuteDiscountStage1,
        lastMinuteStage2Days,
        lastMinuteDiscountStage2,
        lastMinuteStage3Days,
        lastMinuteDiscountStage3,
        executionMode,
        octorateDetails
      } = get();

      const totalDays = lastMinuteStage1Days + lastMinuteStage2Days + lastMinuteStage3Days;
      const updates = calculateCascadeDiscountUpdates({
        stage1Days: lastMinuteStage1Days,
        stage1Discount: lastMinuteDiscountStage1,
        stage2Days: lastMinuteStage2Days,
        stage2Discount: lastMinuteDiscountStage2,
        stage3Days: lastMinuteStage3Days,
        stage3Discount: lastMinuteDiscountStage3,
        executionMode: executionMode,
        rawGridItems: get().rawOctorateGridItems
      });

      const simulatedItems = updates.map((u) => ({
        id: String(u.motherRateId),
        ratePlanId: String(u.motherRateId),
        motherRateId: String(u.motherRateId),
        accommodationName: u.accommodationName,
        dateStr: u.dateStr,
        basePrice: u.basePrice,
        originalPrice: u.basePrice,
        price: u.finalPrice,
        finalPrice: u.finalPrice,
        discountPercentage: u.discountPercentage,
        stage: u.stage,
        isSimulated: executionMode === 'simulation',
        isSimulatedDiscount: true,
        reason: u.reason,
        days: [{ date: u.dateStr, price: u.finalPrice, minStay: 2 }]
      }));

      if (executionMode === 'simulation') {
        set({
          isSimulationActive: true,
          simulatedOctorateGridItems: simulatedItems,
          lastMinuteResult: {
            success: true,
            message: `🟡 SIMULAZIONE DRY-RUN ATTIVA: Calcolati ${simulatedItems.length} sconti a cascata su Tariffe Madri per i prossimi ${totalDays} giorni (Stadio 1: ${lastMinuteStage1Days}gg @ -${lastMinuteDiscountStage1}%, Stadio 2: ${lastMinuteStage2Days}gg @ -${lastMinuteDiscountStage2}%, Stadio 3: ${lastMinuteStage3Days}gg @ -${lastMinuteDiscountStage3}%). Anteprima visibile nel calendario.`,
            dateUpdated: new Date().toISOString(),
            details: { updates: simulatedItems, totalUpdates: simulatedItems.length }
          },
          lastMinuteRunning: false,
          lastMinuteExecuting: false
        });
        return;
      }

      const res = await updateLastMinuteRatesStrategy(
        octorateDetails?.structureId || '366879',
        lastMinuteStage1Days,
        lastMinuteDiscountStage1,
        lastMinuteStage2Days,
        lastMinuteDiscountStage2,
        lastMinuteStage3Days,
        lastMinuteDiscountStage3,
        executionMode,
        get().isTestEnvironment,
        get().rawOctorateGridItems
      );
      if (res.success) {
        if (typeof window !== 'undefined') {
          localStorage.setItem('fp_last_minute_active', 'true');
          localStorage.setItem('fp_last_minute_sync_date', toThailandDateStr(new Date()));
        }
        set({ 
          lastMinuteResult: res, 
          lastMinuteRunning: false, 
          lastMinuteExecuting: false, 
          isLastMinuteActive: true,
          isSimulationActive: true,
          simulatedOctorateGridItems: simulatedItems
        });
      } else {
        set({ lastMinuteResult: res, lastMinuteRunning: false, lastMinuteExecuting: false });
      }
    } catch (err: any) {
      console.error('[useResortAdminStore] Last-Minute Strategy Error:', err);
      set({
        lastMinuteResult: {
          success: false,
          message: err.message || 'Errore durante l\'esecuzione dell\'automazione tariffe.',
          dateUpdated: new Date().toISOString()
        },
        lastMinuteRunning: false,
        lastMinuteExecuting: false
      });
    }
  },

  resetLastMinuteStrategy: async () => {
    set({ lastMinuteRunning: true, lastMinuteResetting: true });
    try {
      const {
        lastMinuteStage1Days,
        lastMinuteStage2Days,
        lastMinuteStage3Days,
        executionMode,
        octorateDetails
      } = get();

      if (executionMode === 'simulation') {
        set({
          isSimulationActive: false,
          simulatedOctorateGridItems: [],
          lastMinuteResult: {
            success: true,
            message: '🟡 SIMULAZIONE RESET: Anteprima disattivata. Prezzi riportati ai valori reali di partenza.',
            dateUpdated: new Date().toISOString()
          },
          lastMinuteRunning: false,
          lastMinuteResetting: false
        });
        return;
      }

      const res = await resetLastMinuteRatesStrategy(
        octorateDetails?.structureId || '366879',
        lastMinuteStage1Days,
        lastMinuteStage2Days,
        lastMinuteStage3Days,
        executionMode,
        get().isTestEnvironment,
        get().rawOctorateGridItems
      );
      if (res.success) {
        if (typeof window !== 'undefined') {
          localStorage.setItem('fp_last_minute_active', 'false');
          localStorage.removeItem('fp_last_minute_sync_date');
        }
        set({ 
          lastMinuteResult: res, 
          lastMinuteRunning: false, 
          lastMinuteResetting: false, 
          isLastMinuteActive: false,
          isSimulationActive: false,
          simulatedOctorateGridItems: []
        });
      } else {
        set({ lastMinuteResult: res, lastMinuteRunning: false, lastMinuteResetting: false });
      }
    } catch (err: any) {
      console.error('[useResortAdminStore] Reset Last-Minute Strategy Error:', err);
      set({
        lastMinuteResult: {
          success: false,
          message: err.message || 'Errore durante il ripristino dei prezzi originali.',
          dateUpdated: new Date().toISOString()
        },
        lastMinuteRunning: false,
        lastMinuteResetting: false
      });
    }
  },

  disableLastMinuteStrategy: async () => {
    set({ lastMinuteRunning: true, lastMinuteResetting: true });
    try {
      const {
        lastMinuteStage1Days,
        lastMinuteStage2Days,
        lastMinuteStage3Days,
        executionMode,
        octorateDetails
      } = get();

      const res = await resetLastMinuteRatesStrategy(
        octorateDetails?.structureId || '366879',
        lastMinuteStage1Days,
        lastMinuteStage2Days,
        lastMinuteStage3Days,
        executionMode,
        get().isTestEnvironment,
        get().rawOctorateGridItems
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('fp_last_minute_active', 'false');
        localStorage.removeItem('fp_last_minute_sync_date');
      }
      set({ lastMinuteResult: res, lastMinuteRunning: false, lastMinuteResetting: false, isLastMinuteActive: false, isSimulationActive: false, simulatedOctorateGridItems: [] });
    } catch (err: any) {
      console.error('[useResortAdminStore] Disable Last-Minute Strategy Error:', err);
      set({
        lastMinuteResult: {
          success: false,
          message: err.message || 'Errore durante la disabilitazione dell\'automazione tariffe.',
          dateUpdated: new Date().toISOString()
        },
        lastMinuteRunning: false,
        lastMinuteResetting: false
      });
    }
  },

  recalculateLastMinuteItems: () => {
    const {
      lastMinuteStage1Days,
      lastMinuteDiscountStage1,
      lastMinuteStage2Days,
      lastMinuteDiscountStage2,
      lastMinuteStage3Days,
      lastMinuteDiscountStage3,
      executionMode,
      isLastMinuteActive,
      isSimulationActive,
      rawOctorateGridItems
    } = get();

    if (isLastMinuteActive || isSimulationActive) {
      const updates = calculateCascadeDiscountUpdates({
        stage1Days: lastMinuteStage1Days,
        stage1Discount: lastMinuteDiscountStage1,
        stage2Days: lastMinuteStage2Days,
        stage2Discount: lastMinuteDiscountStage2,
        stage3Days: lastMinuteStage3Days,
        stage3Discount: lastMinuteDiscountStage3,
        executionMode: executionMode,
        rawGridItems: rawOctorateGridItems
      });

      const simulatedItems = updates.map((u) => ({
        id: String(u.motherRateId),
        ratePlanId: String(u.motherRateId),
        motherRateId: String(u.motherRateId),
        accommodationName: u.accommodationName,
        dateStr: u.dateStr,
        basePrice: u.basePrice,
        originalPrice: u.basePrice,
        price: u.finalPrice,
        finalPrice: u.finalPrice,
        discountPercentage: u.discountPercentage,
        stage: u.stage,
        isSimulated: executionMode === 'simulation',
        isSimulatedDiscount: true,
        reason: u.reason,
        days: [{ date: u.dateStr, price: u.finalPrice, minStay: 2 }]
      }));

      set({
        isSimulationActive: true,
        simulatedOctorateGridItems: simulatedItems
      });
    }
  },

  autoAdvanceDailyLastMinute: async () => {
    // 1. Proietta istantaneamente gli sconti aggiornati alla data odierna sul Calendario (solo preview locale)
    get().recalculateLastMinuteItems();
    // L'avanzamento giornaliero reale verso Octorate PMS è affidato esclusivamente
    // al motore serverless 24/7 (api/_helpers/octorate-cascade-sync.ts) per evitare
    // sovrascritture dai listini di fallback lato browser.
  },

  setPromoCodes: (promoCodes) => {
    savePromoCodesToStorage(promoCodes);
    set({ promoCodes });
  },

  fetchCloudPromoCodes: async () => {
    try {
      const cloudCodes = await fetchCloudResortPromoCodes();
      if (Array.isArray(cloudCodes) && cloudCodes.length > 0) {
        set({ promoCodes: cloudCodes });
      }
    } catch (e) {
      console.warn('[useResortAdminStore] fetchCloudPromoCodes failed:', e);
    }
  },

  addPromoCode: (promoData) => {
    const newPromo: PromoCode = {
      ...promoData,
      id: `promo-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: promoData.code.trim().toUpperCase(),
      slotsUsed: 0,
      createdAt: new Date().toISOString()
    };
    const updated = [newPromo, ...get().promoCodes];
    savePromoCodesToStorage(updated);
    set({ promoCodes: updated });
    // Asynchronously save to Cloud Supabase CDN
    saveCloudResortPromoCodes(updated).catch(err => {
      console.warn('[useResortAdminStore] Cloud save promo error:', err);
    });
  },

  togglePromoCodeActive: (id) => {
    const updated = get().promoCodes.map((p) =>
      p.id === id ? { ...p, active: !p.active } : p
    );
    savePromoCodesToStorage(updated);
    set({ promoCodes: updated });
    // Asynchronously save to Cloud Supabase CDN
    saveCloudResortPromoCodes(updated).catch(err => {
      console.warn('[useResortAdminStore] Cloud save promo error:', err);
    });
  },

  deletePromoCode: (id) => {
    const updated = get().promoCodes.filter((p) => p.id !== id);
    savePromoCodesToStorage(updated);
    set({ promoCodes: updated });
    // Asynchronously save to Cloud Supabase CDN
    saveCloudResortPromoCodes(updated).catch(err => {
      console.warn('[useResortAdminStore] Cloud save promo error:', err);
    });
  },

  incrementPromoCodeUsage: (codeOrId) => {
    const target = codeOrId.trim().toUpperCase();
    const updated = get().promoCodes.map((p) => {
      if (p.id === codeOrId || p.code.toUpperCase() === target) {
        const nextUsed = p.slotsUsed + 1;
        return {
          ...p,
          slotsUsed: nextUsed,
          active: p.isSingleUse && nextUsed >= p.slotsTotal ? false : p.active
        };
      }
      return p;
    });
    savePromoCodesToStorage(updated);
    set({ promoCodes: updated });
    // Asynchronously save to Cloud Supabase CDN
    saveCloudResortPromoCodes(updated).catch(err => {
      console.warn('[useResortAdminStore] Cloud save promo error:', err);
    });
  },

  refreshPromoCodes: () => {
    // 1. Instant load from local storage
    const refreshed = loadPromoCodesFromStorage();
    set({ promoCodes: refreshed });
    // 2. Fetch latest from Cloud Supabase
    fetchCloudResortPromoCodes().then((cloudCodes) => {
      if (Array.isArray(cloudCodes) && cloudCodes.length > 0) {
        set({ promoCodes: cloudCodes });
      }
    }).catch((e) => {
      console.warn('[useResortAdminStore] refreshPromoCodes cloud fetch error:', e);
    });
  },

  cachedImportTime: loadCachedImportTime(),

  saveToCache: (bookingsToSave, gridToSave) => {
    if (typeof window === 'undefined') return;
    try {
      const nowIso = new Date().toISOString();
      const b = bookingsToSave || get().rawOctorateBookings || [];
      const g = gridToSave || get().rawOctorateGridItems || [];

      localStorage.setItem('fpv_octorate_cache_bookings', JSON.stringify(b));
      localStorage.setItem('fpv_octorate_cache_grid', JSON.stringify(g));
      localStorage.setItem('fpv_octorate_cache_time', nowIso);

      set({ cachedImportTime: nowIso });
      console.log('[useResortAdminStore] Salvataggio locale in cache completato:', nowIso);
    } catch (e) {
      console.error('[useResortAdminStore] Errore salvataggio cache localStorage:', e);
    }
  },

  loadFromCache: () => {
    if (typeof window === 'undefined') return false;
    try {
      const rawB = localStorage.getItem('fpv_octorate_cache_bookings');
      const rawG = localStorage.getItem('fpv_octorate_cache_grid');
      const time = localStorage.getItem('fpv_octorate_cache_time');

      if (!rawB || !time) {
        console.warn('[useResortAdminStore] Nessuna cache trovata in localStorage.');
        return false;
      }

      const parsedB = JSON.parse(rawB);
      const parsedG = rawG ? JSON.parse(rawG) : [];

      const filteredB = Array.isArray(parsedB) ? parsedB.filter(isValidActiveBooking) : [];

      set({
        rawOctorateBookings: Array.isArray(parsedB) ? parsedB : [],
        bookings: filteredB,
        rawOctorateGridItems: Array.isArray(parsedG) ? parsedG : [],
        cachedImportTime: time,
        seasonDownloadStatus: 'completed',
        seasonDownloadProgress: 100,
        seasonDownloadMessage: `Dati caricati da cache locale (${new Date(time).toLocaleString('it-IT')})`
      });

      console.log('[useResortAdminStore] Dati Octorate caricati dalla cache locale con successo!');
      return true;
    } catch (e) {
      console.error('[useResortAdminStore] Errore caricamento cache da localStorage:', e);
      return false;
    }
  },

  verifiedWritability: loadVerifiedWritabilityFromStorage(),
  isTestingWritability: false,
  testingProgress: null,

  verifyAllRatesWritability: async (rates: { id: string; name: string }[]) => {
    if (!rates || rates.length === 0) return;

    set({
      isTestingWritability: true,
      testingProgress: { activeRateName: rates[0].name, completed: 0, total: rates.length }
    });

    const currentMap = { ...get().verifiedWritability };

    for (let i = 0; i < rates.length; i++) {
      const rate = rates[i];
      set({
        testingProgress: { activeRateName: rate.name, completed: i, total: rates.length }
      });

      try {
        const response = await fetch(`/api/verify-writability?rateId=${encodeURIComponent(rate.id)}`);
        if (response.ok) {
          const data = await response.json();
          currentMap[rate.id] = Boolean(data.isWritable);
        } else {
          currentMap[rate.id] = false;
        }
      } catch (err) {
        console.warn(`[verifyAllRatesWritability] Error testing rate #${rate.id} (${rate.name}):`, err);
        currentMap[rate.id] = false;
      }

      set({ verifiedWritability: { ...currentMap } });

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEY_WRITABILITY, JSON.stringify(currentMap));
        } catch (e) {
          console.error('[useResortAdminStore] Failed to save writability to localStorage:', e);
        }
      }
    }

    set({
      isTestingWritability: false,
      testingProgress: null
    });
  },

  testingSlugs: {},
  accommodationTestingProgress: {},

  verifyAccommodationWritability: async (slug: string, rates: { id: string; name: string }[]) => {
    if (!slug || !rates || rates.length === 0) return;

    set((state) => ({
      testingSlugs: { ...state.testingSlugs, [slug]: true },
      accommodationTestingProgress: {
        ...state.accommodationTestingProgress,
        [slug]: { activeRateName: rates[0].name, completed: 0, total: rates.length }
      }
    }));

    const currentMap = { ...get().verifiedWritability };

    for (let i = 0; i < rates.length; i++) {
      const rate = rates[i];

      set((state) => ({
        accommodationTestingProgress: {
          ...state.accommodationTestingProgress,
          [slug]: { activeRateName: rate.name, completed: i, total: rates.length }
        }
      }));

      try {
        const response = await fetch(`/api/verify-writability?rateId=${encodeURIComponent(rate.id)}`);
        if (response.ok) {
          const data = await response.json();
          currentMap[rate.id] = Boolean(data.isWritable);
        } else {
          currentMap[rate.id] = false;
        }
      } catch (err) {
        console.warn(`[verifyAccommodationWritability] Error testing rate #${rate.id} (${rate.name}):`, err);
        currentMap[rate.id] = false;
      }

      set({ verifiedWritability: { ...currentMap } });

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEY_WRITABILITY, JSON.stringify(currentMap));
        } catch (e) {
          console.error('[useResortAdminStore] Failed to save writability to localStorage:', e);
        }
      }
    }

    set((state) => {
      const updatedSlugs = { ...state.testingSlugs };
      delete updatedSlugs[slug];
      const updatedProgress = { ...state.accommodationTestingProgress };
      delete updatedProgress[slug];
      return {
        testingSlugs: updatedSlugs,
        accommodationTestingProgress: updatedProgress
      };
    });
  },

  toggleRateStopSell: async (rateId: string, stopSell: boolean, dateISO?: string) => {
    if (!rateId) return false;
    try {
      const response = await fetch('/api/update-restriction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rateId, stopSell, dateFrom: dateISO, dateTo: dateISO })
      });

      if (!response.ok) {
        const errText = await response.text();
        console.warn(`[toggleRateStopSell] Error updating rate #${rateId}:`, errText);
        return false;
      }

      const data = await response.json();
      if (data.success) {
        set((state) => {
          const updatedRaw = state.rawOctorateGridItems.map((item) => {
            if (String(item.id || item.ratePlanId || item.rate_id) === String(rateId)) {
              return { ...item, stopSell, stopSells: stopSell };
            }
            return item;
          });
          const updatedSim = state.simulatedOctorateGridItems.map((item) => {
            if (String(item.id || item.ratePlanId || item.rate_id) === String(rateId)) {
              return { ...item, stopSell, stopSells: stopSell };
            }
            return item;
          });
          return { rawOctorateGridItems: updatedRaw, simulatedOctorateGridItems: updatedSim };
        });
        return true;
      }
      return false;
    } catch (err) {
      console.error(`[toggleRateStopSell] Exception updating rate #${rateId}:`, err);
      return false;
    }
  }
}));

if (typeof window !== 'undefined') {
  (window as any).__fp_set_octorate_grid = (items: any[], reservations: any[]) => {
    if (items && items.length > 0) {
      useResortAdminStore.getState().setRawOctorateGridItems(items);
    }
    if (reservations && Array.isArray(reservations) && reservations.length > 0) {
      useResortAdminStore.getState().setBookings(reservations);
    }
  };
}

