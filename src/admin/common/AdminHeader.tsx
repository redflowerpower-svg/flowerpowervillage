import { LogOut, ArrowLeftRight, Shield, Pizza, Hotel, FileText, CreditCard, Tablet, Video, Sun, Moon, Calculator, TrendingUp } from 'lucide-react';
import type { AdminTheme } from '../AdminMain';

interface AdminHeaderProps {
  userEmail?: string;
  activeDept: 'gateway' | 'pizza' | 'resort' | 'docs' | 'payments' | 'accounting';
  onSelectDept: (dept: 'gateway' | 'pizza' | 'resort' | 'docs' | 'payments' | 'accounting') => void;
  onLogout: () => void;
  theme: AdminTheme;
  onChangeTheme: (theme: AdminTheme) => void;
}

export function AdminHeader({ userEmail, activeDept, onSelectDept, onLogout, theme, onChangeTheme }: AdminHeaderProps) {
  return (
    <header className="print:hidden bg-stone-900/90 backdrop-blur-md border-b border-stone-800 static sm:sticky sm:top-0 z-40 px-3 sm:px-6 py-3 w-full">
      <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Left Branding */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-sm shadow-inner">
            FP
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-white font-extrabold text-sm tracking-tight">
                Flower Power Admin
              </h1>
              <span className="inline-flex items-center gap-1 bg-stone-800 border border-stone-700 text-stone-300 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                <Shield className="w-3 h-3 text-emerald-400" />
                Staff Portal
              </span>
            </div>
            <p className="text-stone-400 text-[11px]">
              Ranong & Koh Phayam Management System
            </p>
          </div>
        </div>

        {/* Center / Active Dept Indicator */}
        <div className="flex items-center gap-2 bg-stone-950/80 p-1.5 rounded-2xl border border-stone-800">
          {activeDept === 'gateway' && (
            <span className="text-xs font-bold text-amber-400 px-3 py-1 bg-amber-500/10 rounded-xl border border-amber-500/20">
              🔀 Seleziona Reparto (Bivio)
            </span>
          )}
          {activeDept === 'pizza' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-red-400 px-3 py-1 bg-red-500/10 rounded-xl border border-red-500/20">
                <Pizza className="w-3.5 h-3.5" /> Pizzeria & Delivery (Ranong)
              </span>
              <button
                onClick={() => onSelectDept('gateway')}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 px-2.5 py-1 rounded-xl transition-all cursor-pointer"
                title="Torna alla selezione reparto"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline font-semibold">Cambia Reparto</span>
              </button>
              <a
                href="/kitchen"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-white bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-700/50 px-2.5 py-1 rounded-xl transition-all cursor-pointer font-bold shadow-sm"
                title="Apri lo Schermo Cucina (KDS) per Tablet Samsung o cellulare orizzontale"
              >
                <Tablet className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Tablet Cucina</span>
              </a>
              <a
                href="/dining"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-white bg-amber-950/40 hover:bg-amber-900/60 border border-amber-700/50 px-2.5 py-1 rounded-xl transition-all cursor-pointer font-bold shadow-sm"
                title="Apri la Modalità Tablet Tavoli (Sconto 5% al tavolo + Lead Capture)"
              >
                <Tablet className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Tablet Tavoli (-5%)</span>
              </a>
            </div>
          )}
          {activeDept === 'resort' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 px-3 py-1 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                <Hotel className="w-3.5 h-3.5" /> Resort & Booking (Koh Phayam)
              </span>
              <button
                onClick={() => onSelectDept('gateway')}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 px-2.5 py-1 rounded-xl transition-all cursor-pointer"
                title="Torna alla selezione reparto"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline font-semibold">Cambia Reparto</span>
              </button>
            </div>
          )}
          {activeDept === 'docs' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-400 px-3 py-1 bg-sky-500/10 rounded-xl border border-sky-500/20">
                <FileText className="w-3.5 h-3.5" /> Web Reader & Documenti
              </span>
              <button
                onClick={() => onSelectDept('gateway')}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 px-2.5 py-1 rounded-xl transition-all cursor-pointer"
                title="Torna alla selezione reparto"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline font-semibold">Cambia Reparto</span>
              </button>
            </div>
          )}
          {activeDept === 'payments' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 px-3 py-1 bg-amber-500/10 rounded-xl border border-amber-500/20">
                <CreditCard className="w-3.5 h-3.5" /> Centro Pagamenti & Gateway
              </span>
              <button
                onClick={() => onSelectDept('gateway')}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 px-2.5 py-1 rounded-xl transition-all cursor-pointer"
                title="Torna alla selezione reparto"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline font-semibold">Cambia Reparto</span>
              </button>
            </div>
          )}
          {activeDept === 'accounting' && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-300 px-3 py-1 bg-indigo-500/10 rounded-xl border border-indigo-500/20">
                <Calculator className="w-3.5 h-3.5" /> Contabilità & Fiscale (Locale)
              </span>
              <button
                onClick={() => onSelectDept('gateway')}
                className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white bg-stone-900 hover:bg-stone-800 border border-stone-700 px-2.5 py-1 rounded-xl transition-all cursor-pointer"
                title="Torna alla selezione reparto"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline font-semibold">Cambia Reparto</span>
              </button>
            </div>
          )}
        </div>

        {/* Right User Info, Theme Selector, Social Studio & Logout */}
        <div className="flex items-center gap-2.5 flex-wrap justify-center">
          {/* Theme Switcher (Dark / Light) */}
          <div
            role="group"
            aria-label="Selettore tema dashboard"
            className="inline-flex items-center p-0.5 rounded-xl bg-stone-950/80 border border-stone-800 shadow-inner"
          >
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              aria-pressed={theme === 'dark'}
              title="Tema Scuro (Dark Mode)"
              className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                theme === 'dark'
                  ? 'bg-stone-800 text-amber-400 shadow-sm'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Scuro</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              aria-pressed={theme === 'light'}
              title="Tema Chiaro (Sfondo Bianco)"
              className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-amber-600 shadow-sm border border-stone-200'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chiaro</span>
            </button>
          </div>

          <a
            id="admin-header-marketing-link"
            href="/marketing"
            className="flex items-center gap-1.5 text-xs text-amber-300 hover:text-white bg-amber-950/40 hover:bg-amber-900/60 border border-amber-700/50 px-2.5 py-1.5 rounded-xl transition-all cursor-pointer font-bold shadow-sm"
            title="Apri Dashboard Google Ads & Maps Marketing (MCC 702-239-9693)"
          >
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Ads &amp; Maps</span>
          </a>

          <a
            href="/social-studio"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs text-fuchsia-300 hover:text-white bg-fuchsia-950/40 hover:bg-fuchsia-900/60 border border-fuchsia-700/50 px-2.5 py-1.5 rounded-xl transition-all cursor-pointer font-bold shadow-sm"
            title="Apri Flower Power Social Studio (AutoCut, TikTok, Reels)"
          >
            <Video className="w-3.5 h-3.5 text-fuchsia-400" />
            <span className="hidden sm:inline">Social Studio</span>
          </a>

          {userEmail && (
            <span className="text-xs text-stone-400 font-medium hidden lg:inline px-1">
              {userEmail}
            </span>
          )}
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 text-xs font-bold text-stone-300 hover:text-red-400 bg-stone-800 hover:bg-red-950/40 border border-stone-700 hover:border-red-800/60 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Esci</span>
          </button>
        </div>
      </div>
    </header>
  );
}
