import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../../lib/supabase';
import type { CartItemSaved } from '../../../pizza/types';
import {
  classifyPizzaOrderType,
  extractOrderMetadata,
  type PizzaOrderServiceType
} from '../../../pizza/utils/orderMetadata';
import { 
  Calendar, 
  X, 
  Loader2, 
  Download, 
  Search, 
  FileText, 
  Clock, 
  MapPin, 
  Phone, 
  AlertCircle
} from 'lucide-react';

interface PizzaOrderHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SERVICE_TYPE_LABELS: Record<PizzaOrderServiceType, string> = {
  delivery: 'Delivery',
  dine_in: 'Al Tavolo',
  takeaway: 'Takeaway',
  reservation: 'Prenotazione'
};

const getDiscountDisplay = (rawAddress?: string) => {
  const meta = extractOrderMetadata(rawAddress || '');
  const discountAmount = meta.discountAmount || 0;
  const promoCode = meta.promoCode || '';
  const isFirstOrder10 = discountAmount > 0 && !promoCode;
  let csvLabel = 'Nessuno';
  if (promoCode) {
    csvLabel = discountAmount > 0 ? `Coupon ${promoCode} (-${discountAmount}฿)` : `Coupon ${promoCode}`;
  } else if (isFirstOrder10) {
    csvLabel = `Sconto 10% (-${discountAmount}฿)`;
  }
  return { meta, discountAmount, promoCode, isFirstOrder10, csvLabel };
};

const formatBangkokDate = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(d);

export function PizzaOrderHistoryModal({ isOpen, onClose }: PizzaOrderHistoryModalProps) {
  const todayStr = formatBangkokDate(new Date());
  const sevenDaysAgoDate = new Date();
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6);
  const sevenDaysAgoStr = formatBangkokDate(sevenDaysAgoDate);
  
  const [startDate, setStartDate] = useState<string>(sevenDaysAgoStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [dateRangeType, setDateRangeType] = useState<string>('last7');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState<string>('');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | PizzaOrderServiceType>('all');
  const [onlyDiscount10, setOnlyDiscount10] = useState<boolean>(false);
  
  const [viewedOrders, setViewedOrders] = useState<any[]>([]);
  const [viewLoading, setViewLoading] = useState<boolean>(false);
  const [exportLoading, setExportLoading] = useState<boolean>(false);
  const [hasViewed, setHasViewed] = useState<boolean>(false);

  const serviceStats = useMemo(() => {
    const stats = {
      all: { count: 0, total: 0 },
      delivery: { count: 0, total: 0 },
      dine_in: { count: 0, total: 0 },
      takeaway: { count: 0, total: 0 },
      reservation: { count: 0, total: 0 },
      discount10Count: 0
    };

    for (const order of viewedOrders) {
      const type = classifyPizzaOrderType(order);
      const isVoid = order.status === 'rejected' || order.status === 'cancelled';
      const amt = isVoid ? 0 : (Number(order.total) || 0);
      stats.all.count += 1;
      stats.all.total += amt;
      stats[type].count += 1;
      stats[type].total += amt;

      const { isFirstOrder10 } = getDiscountDisplay(order.address);
      if (isFirstOrder10) {
        stats.discount10Count += 1;
      }
    }

    return stats;
  }, [viewedOrders]);

  useEffect(() => {
    if (isOpen) {
      // Auto fetch today's historical orders on modal open
      handleViewOrders();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getPresetDates = (type: string) => {
    const today = new Date();

    switch (type) {
      case 'today':
        return { start: formatBangkokDate(today), end: formatBangkokDate(today) };
      case 'yesterday': {
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        return { start: formatBangkokDate(yesterday), end: formatBangkokDate(yesterday) };
      }
      case 'last7': {
        const last7 = new Date(today);
        last7.setDate(today.getDate() - 6);
        return { start: formatBangkokDate(last7), end: formatBangkokDate(today) };
      }
      case 'thisMonth': {
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        return { start: formatBangkokDate(startOfMonth), end: formatBangkokDate(today) };
      }
      case 'lastMonth': {
        const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
        return { start: formatBangkokDate(startOfLastMonth), end: formatBangkokDate(endOfLastMonth) };
      }
      case 'all': {
        return { start: '2024-01-01', end: formatBangkokDate(today) };
      }
      default:
        return { start: startDate, end: endDate };
    }
  };

  const fetchHistoryOrders = async (
    sDate: string,
    eDate: string,
    rangeType: string,
    ascending: boolean,
    rowLimit: number
  ) => {
    let query = supabase.from('pizza_orders').select('*');
    if (rangeType !== 'all') {
      const startIso = `${sDate}T00:00:00+07:00`;
      const endIso = `${eDate}T23:59:59+07:00`;
      query = query.gte('created_at', startIso).lte('created_at', endIso);
    }
    const { data, error } = await query
      .order('created_at', { ascending })
      .limit(rowLimit);
    if (error) throw error;
    return data || [];
  };

  const handleViewOrders = async (
    overrideStart?: string,
    overrideEnd?: string,
    overrideRangeType?: string
  ) => {
    setViewLoading(true);
    setHasViewed(true);
    try {
      const activeType = overrideRangeType ?? dateRangeType;
      const sDate = overrideStart ?? startDate;
      const eDate = overrideEnd ?? endDate;
      const data = await fetchHistoryOrders(sDate, eDate, activeType, false, 500);
      setViewedOrders(data);
    } catch (err: any) {
      console.error('[PizzaOrderHistoryModal] Error fetching orders:', err);
      alert('Errore durante il recupero degli ordini: ' + err.message);
    } finally {
      setViewLoading(false);
    }
  };

  const handleRangeTypeChange = (type: string) => {
    setDateRangeType(type);
    if (type === 'all') {
      const { start, end } = getPresetDates('all');
      setStartDate(start);
      setEndDate(end);
      handleViewOrders(start, end, 'all');
    } else if (type !== 'custom') {
      const { start, end } = getPresetDates(type);
      setStartDate(start);
      setEndDate(end);
      handleViewOrders(start, end, type);
    }
  };

  const handleExportExcel = async () => {
    setExportLoading(true);
    try {
      const rawExportOrders = await fetchHistoryOrders(startDate, endDate, dateRangeType, true, 1000);
      const exportOrders = rawExportOrders.filter((order: any) => {
        if (orderTypeFilter !== 'all' && classifyPizzaOrderType(order) !== orderTypeFilter) {
          return false;
        }
        if (onlyDiscount10 && !getDiscountDisplay(order.address).isFirstOrder10) {
          return false;
        }
        return true;
      });
      if (exportOrders.length === 0) {
        alert('Nessun ordine trovato nel periodo selezionato con i filtri attivi.');
        setExportLoading(false);
        return;
      }

      // UTF-8 BOM + semicolon separator for Excel
      let csvContent = '\uFEFF'; 
      const headers = [
        'ID Ordine',
        'Tipo Servizio',
        'Data e Ora',
        'Cliente',
        'Telefono',
        'Indirizzo',
        'Metodo Pagamento',
        'Sconto',
        'Totale (THB)',
        'Stato',
        'Dettaglio Piatti'
      ];
      csvContent += headers.join(';') + '\n';

      exportOrders.forEach((order: any) => {
        const orderId = order.id ? String(order.id).substring(0, 8).toUpperCase() : 'N/A';
        const serviceType = classifyPizzaOrderType(order);
        const serviceLabel = SERVICE_TYPE_LABELS[serviceType];
        const dateStr = order.created_at ? new Date(order.created_at).toLocaleString('it-IT') : 'N/A';
        const clientName = (order.customer_name || 'Cliente').replace(/;/g, ' ');
        const phoneNum = (order.phone || '').replace(/;/g, ' ');
        
        const { meta, csvLabel } = getDiscountDisplay(order.address);
        const cleanAddress = (serviceType === 'dine_in' && meta.tableStation ? `Tavolo ${meta.tableStation}` : meta.cleanAddress)
          .replace(/;/g, ' ')
          .replace(/\n/g, ' ');
        const payMethod = order.payment_method?.includes('card') ? 'Carta (Omise)' : (order.payment_method?.includes('promptpay') ? 'PromptPay (QR)' : 'Contanti');
        const totalAmount = order.total || 0;
        const statusStr = order.status;
        
        const itemsList = (Array.isArray(order.items) ? order.items : []) as CartItemSaved[];
        const itemsText = itemsList
          .map(item => `${item.quantity || 1}x ${item.name || 'Articolo'}${item.selectedVariant ? ` (${item.selectedVariant})` : ''}`)
          .join(', ')
          .replace(/;/g, ' ');

        const row = [
          orderId,
          serviceLabel,
          dateStr,
          clientName,
          phoneNum,
          cleanAddress,
          payMethod,
          csvLabel,
          totalAmount,
          statusStr,
          itemsText
        ];
        
        csvContent += row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(';') + '\n';
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `storico_ordini_${startDate}_al_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      console.error('[PizzaOrderHistoryModal] Error exporting CSV:', err);
      alert('Errore durante l\'esportazione: ' + err.message);
    } finally {
      setExportLoading(false);
    }
  };

  const filteredOrders = viewedOrders.filter(order => {
    if (orderTypeFilter !== 'all' && classifyPizzaOrderType(order) !== orderTypeFilter) {
      return false;
    }
    if (onlyDiscount10 && !getDiscountDisplay(order.address).isFirstOrder10) {
      return false;
    }

    const query = archiveSearchQuery.toLowerCase().trim();
    if (!query) return true;
    
    const orderId = order.id ? String(order.id).substring(0, 8).toLowerCase() : '';
    const customer = (order.customer_name || '').toLowerCase();
    const phone = (order.phone || '').toLowerCase();
    const address = (order.address || '').toLowerCase();
    const status = (order.status || '').toLowerCase();
    const payment = (order.payment_method || '').toLowerCase();
    
    const itemsList = (Array.isArray(order.items) ? order.items : []) as CartItemSaved[];
    const itemsText = itemsList.map(i => (i.name || '').toLowerCase()).join(' ');

    return orderId.includes(query) ||
           customer.includes(query) ||
           phone.includes(query) ||
           address.includes(query) ||
           status.includes(query) ||
           payment.includes(query) ||
           itemsText.includes(query);
  });

  return (
    <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 animate-fadeIn">
      <div className="bg-stone-900 border border-stone-800 w-full max-w-5xl h-[92vh] sm:h-[88vh] p-3.5 sm:p-5 text-stone-200 relative rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-800 pb-4 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-600/10 border border-red-500/20 rounded-2xl text-red-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base uppercase tracking-widest font-black text-white">
                Archivio Storico Ordini Database
              </h3>
              <p className="text-xs text-stone-400">Filtra per intervallo temporale, cerca nel database ed esporta in CSV</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-2xl flex items-center justify-center text-stone-400 hover:text-white hover:bg-stone-800 transition-all cursor-pointer border border-stone-800"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Layout */}
        <div className="flex-1 flex flex-col md:flex-row gap-4 mt-3 overflow-y-auto md:overflow-hidden">
          
          {/* Left Controls Pane */}
          <div className="w-full md:w-72 flex flex-col justify-between flex-shrink-0 border-b md:border-b-0 md:border-r border-stone-800 pb-3 md:pb-0 md:pr-5 gap-3 md:overflow-y-auto">
            <div className="space-y-4">
              {/* Preset Selector */}
              <div className="space-y-1.5">
                <label className="text-[10px] text-stone-400 font-extrabold uppercase tracking-wider block">Periodo Rapido</label>
                <select
                  value={dateRangeType}
                  onChange={e => handleRangeTypeChange(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-800 p-2.5 rounded-xl text-stone-200 text-xs focus:outline-none focus:border-red-500 cursor-pointer"
                >
                  <option value="today">Oggi</option>
                  <option value="yesterday">Ieri</option>
                  <option value="last7">Ultimi 7 Giorni</option>
                  <option value="thisMonth">Questo Mese</option>
                  <option value="lastMonth">Mese Scorso</option>
                  <option value="all">Tutto lo Storico</option>
                  <option value="custom">Periodo Personalizzato</option>
                </select>
              </div>

              {/* Date Inputs */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-stone-400 font-extrabold uppercase tracking-wider block">Da</label>
                  <input
                    type="date"
                    disabled={dateRangeType !== 'custom'}
                    className="w-full bg-stone-950 border border-stone-800 p-2 rounded-xl text-stone-200 text-xs focus:outline-none focus:border-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-stone-400 font-extrabold uppercase tracking-wider block">A</label>
                  <input
                    type="date"
                    disabled={dateRangeType !== 'custom'}
                    className="w-full bg-stone-950 border border-stone-800 p-2 rounded-xl text-stone-200 text-xs focus:outline-none focus:border-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Search Bar */}
              <div className="space-y-1.5 pt-2 border-t border-stone-800">
                <label className="text-[10px] text-red-400 font-extrabold uppercase tracking-wider block">Filtra Risultati</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-stone-500" />
                  <input
                    className="w-full bg-stone-950 border border-stone-800 pl-8 pr-3 py-2 rounded-xl text-stone-200 placeholder-stone-500 focus:outline-none focus:border-red-500 text-xs"
                    placeholder="Nome, telefono, ID ordine, piatto..."
                    value={archiveSearchQuery}
                    onChange={e => setArchiveSearchQuery(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 mt-4 md:mt-0">
              <button
                type="button"
                onClick={() => handleViewOrders()}
                disabled={viewLoading}
                className="w-full py-2.5 border border-red-500/40 bg-red-600/10 text-red-400 hover:bg-red-600/20 text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {viewLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Caricamento...
                  </>
                ) : (
                  <>
                    <FileText className="w-4 h-4" />
                    Ricarica / Visualizza Ordini ({viewedOrders.length})
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exportLoading}
                className="w-full py-2.5 bg-red-600 hover:bg-red-500 disabled:bg-stone-800 disabled:text-stone-500 text-white text-xs tracking-wider uppercase font-black rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-red-950/40"
              >
                {exportLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generazione CSV...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Esporta CSV / Excel
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Orders List Display */}
          <div className="flex-1 flex flex-col min-h-[360px] md:min-h-0 md:overflow-hidden bg-stone-950/60 rounded-2xl border border-stone-800/80 p-3 sm:p-4 gap-3">
            {hasViewed && !viewLoading && (
              <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-stone-800/80 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setOrderTypeFilter('all')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                    orderTypeFilter === 'all'
                      ? 'bg-red-600 text-white border-red-500 shadow-sm'
                      : 'bg-stone-900 text-stone-300 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <span>Tutti</span>
                  <span className="opacity-80 font-mono">({serviceStats.all.count} • {serviceStats.all.total}฿)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderTypeFilter('delivery')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                    orderTypeFilter === 'delivery'
                      ? 'bg-sky-600 text-white border-sky-500 shadow-sm'
                      : 'bg-stone-900 text-sky-300 border-stone-800 hover:border-sky-500/40'
                  }`}
                >
                  <span>🛵 Delivery</span>
                  <span className="opacity-80 font-mono">({serviceStats.delivery.count} • {serviceStats.delivery.total}฿)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderTypeFilter('dine_in')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                    orderTypeFilter === 'dine_in'
                      ? 'bg-purple-600 text-white border-purple-500 shadow-sm'
                      : 'bg-stone-900 text-purple-300 border-stone-800 hover:border-purple-500/40'
                  }`}
                >
                  <span>🍽️ Al Tavolo</span>
                  <span className="opacity-80 font-mono">({serviceStats.dine_in.count} • {serviceStats.dine_in.total}฿)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderTypeFilter('takeaway')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                    orderTypeFilter === 'takeaway'
                      ? 'bg-teal-600 text-white border-teal-500 shadow-sm'
                      : 'bg-stone-900 text-teal-300 border-stone-800 hover:border-teal-500/40'
                  }`}
                >
                  <span>🥡 Takeaway</span>
                  <span className="opacity-80 font-mono">({serviceStats.takeaway.count} • {serviceStats.takeaway.total}฿)</span>
                </button>

                {(serviceStats.reservation.count > 0 || orderTypeFilter === 'reservation') && (
                  <button
                    type="button"
                    onClick={() => setOrderTypeFilter('reservation')}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                      orderTypeFilter === 'reservation'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : 'bg-stone-900 text-emerald-300 border-stone-800 hover:border-emerald-500/40'
                    }`}
                  >
                    <span>📅 Prenotazioni</span>
                    <span className="opacity-80 font-mono">({serviceStats.reservation.count})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOnlyDiscount10(prev => !prev)}
                  className={`ml-auto px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border flex items-center gap-1.5 ${
                    onlyDiscount10
                      ? 'bg-amber-500 text-stone-950 border-amber-400 shadow-sm'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                  }`}
                >
                  <span>✨ Solo Sconto 10%</span>
                  <span className="font-mono">({serviceStats.discount10Count})</span>
                </button>
              </div>
            )}
            {!hasViewed ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500">
                <Calendar size={48} className="opacity-20 stroke-1 mb-3 text-stone-400" />
                <p className="text-xs font-medium max-w-sm">
                  Seleziona un periodo temporale e clicca <strong>"Visualizza Ordini"</strong> per consultare lo storico del database.
                </p>
              </div>
            ) : viewLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-red-400">
                <Loader2 size={36} className="animate-spin mb-3" />
                <p className="text-xs font-bold uppercase tracking-wider">Caricamento ordini dal database...</p>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500">
                <AlertCircle size={40} className="opacity-30 stroke-1 mb-3 text-stone-400" />
                <p className="text-xs font-bold uppercase tracking-wider">Nessun ordine trovato</p>
                <p className="text-xs text-stone-500 mt-1">Nessun record corrisponde ai filtri selezionati per il periodo indicato.</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {filteredOrders.map((order) => {
                  const orderId = order.id ? String(order.id).substring(0, 8).toUpperCase() : 'N/A';
                  const dateStr = order.created_at ? new Date(order.created_at).toLocaleString('it-IT') : 'N/A';
                  const serviceType = classifyPizzaOrderType(order);
                  const { meta, discountAmount, promoCode, isFirstOrder10 } = getDiscountDisplay(order.address);
                  const displayAddress = serviceType === 'dine_in' && meta.tableStation
                    ? `Tavolo ${meta.tableStation}`
                    : meta.cleanAddress;
                  const originalTotal = discountAmount > 0 ? Math.round((Number(order.total) || 0) + discountAmount) : 0;
                  const itemsList = (Array.isArray(order.items) ? order.items : []) as CartItemSaved[];

                  const getServiceBadge = (st: PizzaOrderServiceType) => {
                    switch (st) {
                      case 'dine_in':
                        return (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            🍽️ Al Tavolo{meta.tableStation ? ` • ${meta.tableStation}` : ''}
                          </span>
                        );
                      case 'takeaway':
                        return (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-teal-500/20 text-teal-300 border border-teal-500/30">
                            🥡 Takeaway
                          </span>
                        );
                      case 'reservation':
                        return (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            📅 Prenotazione
                          </span>
                        );
                      default:
                        return (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-sky-500/20 text-sky-300 border border-sky-500/30">
                            🛵 Delivery
                          </span>
                        );
                    }
                  };

                  const getStatusBadge = (st: string) => {
                    switch (st) {
                      case 'new':
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-red-600/20 text-red-400 border border-red-500/30">Nuovo</span>;
                      case 'preparing':
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500/20 text-amber-400 border border-amber-500/30">In Preparazione</span>;
                      case 'delivering':
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-blue-500/20 text-blue-400 border border-blue-500/30">In Consegna</span>;
                      case 'completed':
                      case 'settled':
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">Completato</span>;
                      case 'rejected':
                      case 'cancelled':
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-stone-700 text-stone-300 border border-stone-600">Annullato</span>;
                      default:
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-stone-800 text-stone-400">{st}</span>;
                    }
                  };

                  return (
                    <div key={order.id} className="bg-stone-900 border border-stone-800 rounded-xl p-3.5 space-y-2 hover:border-stone-700 transition-all">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800/80 pb-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black text-white font-mono">#{orderId}</span>
                          {getServiceBadge(serviceType)}
                          {getStatusBadge(order.status)}
                          {isFirstOrder10 && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              ✨ Sconto 10% (-{discountAmount}฿)
                            </span>
                          )}
                          {promoCode && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              🎟️ Coupon {promoCode}{discountAmount > 0 ? ` (-${discountAmount}฿)` : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 text-xs">
                          <span className="text-stone-400 flex items-center gap-1 text-[11px]">
                            <Clock size={12} /> {dateStr}
                          </span>
                          <div className="flex items-baseline gap-1.5">
                            {discountAmount > 0 && (
                              <del className="text-stone-500 text-[11px] font-mono">{originalTotal} ฿</del>
                            )}
                            <span className="font-black text-amber-400">{order.total || 0} ฿</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div>
                          <p className="font-extrabold text-stone-200">{order.customer_name || 'Cliente non specificato'}</p>
                          {order.phone && (
                            <p className="text-stone-400 text-[11px] flex items-center gap-1 mt-0.5">
                              <Phone size={11} className="text-stone-500" /> {order.phone}
                            </p>
                          )}
                          {displayAddress && (
                            <p className="text-stone-400 text-[11px] flex items-center gap-1 mt-0.5 line-clamp-1">
                              <MapPin size={11} className="text-stone-500 flex-shrink-0" /> {displayAddress}
                            </p>
                          )}
                        </div>

                        <div className="bg-stone-950/40 p-2 rounded-lg border border-stone-850">
                          <p className="text-[10px] uppercase font-bold text-stone-500 mb-1">Piatti Ordinati ({itemsList.length})</p>
                          <div className="space-y-0.5 max-h-20 overflow-y-auto pr-1">
                            {itemsList.map((item, idx) => {
                              const nameStr = typeof item.name === 'string' ? item.name : ((item.name as any)?.name || (item.name as any)?.nameIt || 'Articolo');
                              const variantStr = typeof item.selectedVariant === 'string' ? item.selectedVariant : ((item.selectedVariant as any)?.name || '');
                              return (
                                <p key={idx} className="text-[11px] text-stone-300 leading-tight">
                                  <span className="font-bold text-red-400">{item.quantity || 1}x</span> {nameStr}
                                  {variantStr && <span className="text-stone-500 text-[10px]"> ({variantStr})</span>}
                                </p>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
