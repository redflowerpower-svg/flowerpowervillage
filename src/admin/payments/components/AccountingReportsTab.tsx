import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Download,
  Calendar,
  Filter,
  CheckCircle2,
  Building2,
  Pizza,
  CreditCard,
  Search,
  DollarSign,
  TrendingUp,
  Receipt,
  FileText,
  CloudUpload,
  ExternalLink,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';

export interface PaymentInvoiceRecord {
  id: string;
  department: 'resort' | 'pizza';
  orderNo: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  serviceDescription: string;
  gateway: 'ksher' | 'omise' | 'paypal' | 'stripe';
  paymentChannel: 'card' | 'promptpay' | 'paypal_wallet' | string;
  grossAmount: number; // in THB
  gatewayFee: number; // in THB
  netAmount: number; // in THB
  currency: string;
  transactionId: string;
  date: string; // ISO string
  status: 'PAID' | 'REFUNDED';
}

// Sample initial data showing realistic records for Resort and Pizzeria (100% settled, zero deposit mentions)
const INITIAL_RECORDS: PaymentInvoiceRecord[] = [
  {
    id: 'INV-2026-001',
    department: 'resort',
    orderNo: 'FP-RESORT-2026-012',
    customerName: 'Marco Rossi',
    customerEmail: 'marco.rossi@example.it',
    customerPhone: '+39 340 1234567',
    serviceDescription: 'Jungle Villa (Koh Phayam) - Soggiorno Saldato (2 Notti)',
    gateway: 'ksher',
    paymentChannel: 'card',
    grossAmount: 3600,
    gatewayFee: 108,
    netAmount: 3492,
    currency: 'THB',
    transactionId: 'KSHER-39593-948172',
    date: '2026-08-30T10:15:00Z',
    status: 'PAID'
  },
  {
    id: 'INV-2026-002',
    department: 'pizza',
    orderNo: 'FP-PIZZA-2026-045',
    customerName: 'Somchai Prasert',
    customerEmail: 'somchai@email.th',
    customerPhone: '+66 81 234 5678',
    serviceDescription: '2x Pizza Margherita + 1x Pizza Diavola (Delivery Ranong - Saldato)',
    gateway: 'ksher',
    paymentChannel: 'promptpay',
    grossAmount: 780,
    gatewayFee: 6.24,
    netAmount: 773.76,
    currency: 'THB',
    transactionId: 'KSHER-PP-882190',
    date: '2026-08-30T12:30:00Z',
    status: 'PAID'
  },
  {
    id: 'INV-2026-003',
    department: 'resort',
    orderNo: 'FP-RESORT-2026-014',
    customerName: 'Hans Müller',
    customerEmail: 'hans.mueller@gmx.de',
    customerPhone: '+49 170 9876543',
    serviceDescription: 'Bungalow Vista Mare - Soggiorno Saldato (3 Notti)',
    gateway: 'paypal',
    paymentChannel: 'paypal_wallet',
    grossAmount: 5280, // Total with incorporated costs
    gatewayFee: 253.44,
    netAmount: 5026.56,
    currency: 'THB',
    transactionId: 'PAYPAL-984019284',
    date: '2026-08-29T16:45:00Z',
    status: 'PAID'
  },
  {
    id: 'INV-2026-004',
    department: 'pizza',
    orderNo: 'FP-PIZZA-2026-048',
    customerName: 'Elena Bianchi',
    customerEmail: 'elena.b@gmail.com',
    customerPhone: '+39 347 5556677',
    serviceDescription: 'Pizza 4 Formaggi + Patatine Fritte & Birra Singha (Saldato)',
    gateway: 'ksher',
    paymentChannel: 'card',
    grossAmount: 490,
    gatewayFee: 14.7,
    netAmount: 475.3,
    currency: 'THB',
    transactionId: 'KSHER-39593-948201',
    date: '2026-08-29T19:10:00Z',
    status: 'PAID'
  }
];

function getMonthBounds(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) {
    const now = new Date();
    const cy = now.getFullYear();
    const cm = now.getMonth() + 1;
    const ld = String(new Date(cy, cm, 0).getDate()).padStart(2, '0');
    const cym = `${cy}-${String(cm).padStart(2, '0')}`;
    return { from: `${cym}-01`, to: `${cym}-${ld}` };
  }
  const lastDay = String(new Date(y, m, 0).getDate()).padStart(2, '0');
  return { from: `${ym}-01`, to: `${ym}-${lastDay}` };
}

export const AccountingReportsTab: React.FC = () => {
  const [selectedDept, setSelectedDept] = useState<'all' | 'resort' | 'pizza'>('all');
  const [selectedGateway, setSelectedGateway] = useState<'all' | 'ksher' | 'omise' | 'paypal'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [dateFrom, setDateFrom] = useState<string>(() => getMonthBounds(new Date().toISOString().slice(0, 7)).from);
  const [dateTo, setDateTo] = useState<string>(() => getMonthBounds(new Date().toISOString().slice(0, 7)).to);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [records, setRecords] = useState<PaymentInvoiceRecord[]>(INITIAL_RECORDS);
  const [loading, setLoading] = useState<boolean>(false);
  const [driveExportLoading, setDriveExportLoading] = useState<boolean>(false);
  const [localDownloadLoading, setLocalDownloadLoading] = useState<boolean>(false);
  const [driveExportError, setDriveExportError] = useState<string | null>(null);
  const [driveExportResult, setDriveExportResult] = useState<{
    period: string;
    dateFrom?: string;
    dateTo?: string;
    folderId?: string;
    folderPath?: string;
    folderUrl?: string;
    files: Array<{ id: string; name: string; mimeType: string; webViewLink?: string }>;
    warnings?: string[];
    payload?: {
      ksher?: { totals?: { gross: number; feeWithVat: number; netToBank: number }; items?: any[] };
      omise?: { totals?: { gross: number; feeWithVat: number; net: number; availableBalance: number }; items?: any[] };
    };
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    Promise.all([
      fetch('/api/payments-admin?action=get-transactions').then((r) => r.json()).catch(() => ({ transactions: [] })),
      fetch('/api/payments-admin?action=omise-list-charges').then((r) => r.json()).catch(() => ({ charges: [] }))
    ])
      .then(([txData, omiseData]) => {
        if (!isMounted) return;
        setLoading(false);
        const dbRecords: PaymentInvoiceRecord[] = Array.isArray(txData?.transactions) ? txData.transactions : [];
        const omiseRecords: PaymentInvoiceRecord[] = (Array.isArray(omiseData?.charges) ? omiseData.charges : [])
          .filter((ch: any) => ch.paid && ch.status === 'successful' && !ch.refunded)
          .map((ch: any) => {
            const gross = Number(ch.amount || 0) / 100;
            const fee = (Number(ch.fee || 0) + Number(ch.fee_vat || 0)) / 100;
            const net = ch.net != null ? Number(ch.net) / 100 : gross - fee;
            return {
              id: String(ch.id),
              department: 'pizza' as const,
              orderNo: String(ch.metadata?.orderId || ch.id),
              customerName: String(ch.card?.name || ch.metadata?.customerName || 'Cliente Pizzeria'),
              customerEmail: String(ch.metadata?.customerEmail || ''),
              serviceDescription: String(ch.description || 'Ordine Pizzeria Omise'),
              gateway: 'omise' as const,
              paymentChannel: String(ch.source?.type || ch.card?.brand || 'card'),
              grossAmount: gross,
              gatewayFee: fee,
              netAmount: net,
              currency: String(ch.currency || 'THB').toUpperCase(),
              transactionId: String(ch.id),
              date: String(ch.created_at || new Date().toISOString()),
              status: 'PAID' as const
            };
          });

        const merged = [...dbRecords, ...omiseRecords];
        if (merged.length > 0) {
          setRecords(merged);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setLoading(false);
        console.warn('Could not fetch DB/Omise transactions, using standard records:', err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleMonthChange = (newMonth: string) => {
    setSelectedMonth(newMonth);
    if (/^\d{4}-\d{2}$/.test(newMonth)) {
      const bounds = getMonthBounds(newMonth);
      setDateFrom(bounds.from);
      setDateTo(bounds.to);
    }
  };

  // Filter records
  const filteredRecords = records.filter((r) => {
    const matchesDept = selectedDept === 'all' || r.department === selectedDept;
    const matchesGateway = selectedGateway === 'all' || r.gateway === selectedGateway;
    const recDate = String(r.date || '').slice(0, 10);
    const matchesDateRange =
      (!dateFrom || recDate >= dateFrom) &&
      (!dateTo || recDate <= dateTo);
    const matchesSearch =
      searchQuery === '' ||
      r.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.orderNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.transactionId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.serviceDescription.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesDept && matchesGateway && matchesDateRange && matchesSearch;
  });

  // Calculate totals
  const totalGross = filteredRecords.reduce((acc, r) => acc + r.grossAmount, 0);
  const totalFees = filteredRecords.reduce((acc, r) => acc + r.gatewayFee, 0);
  const totalNet = filteredRecords.reduce((acc, r) => acc + r.netAmount, 0);

  // CSV Exporter Helper
  const handleExportCSV = (gatewayFilter?: 'ksher' | 'omise' | 'paypal') => {
    const recordsToExport = filteredRecords.filter((r) =>
      !gatewayFilter ? true : r.gateway === gatewayFilter
    );

    if (recordsToExport.length === 0) {
      alert('Nessun record da esportare con i filtri selezionati.');
      return;
    }

    const headers = [
      'ID Fattura/Ricevuta',
      'Data e Ora (ICT/TH)',
      'Reparto',
      'Numero Ordine/Prenotazione',
      'Cliente',
      'Email',
      'Telefono',
      'Descrizione Servizio/Alloggio',
      'Gateway di Pagamento',
      'Canale/Metodo',
      'Totale Lordo (THB)',
      'Commissione Trattenuta (THB)',
      'Netto Accreditato (THB)',
      'ID Transazione Bancaria',
      'Stato'
    ];

    const rows = recordsToExport.map((r) => [
      `"${r.id}"`,
      `"${new Date(r.date).toLocaleString('it-IT')}"`,
      `"${r.department === 'resort' ? 'Resort (Koh Phayam)' : 'Pizzeria (Ranong)'}"`,
      `"${r.orderNo}"`,
      `"${r.customerName}"`,
      `"${r.customerEmail}"`,
      `"${r.customerPhone || ''}"`,
      `"${r.serviceDescription}"`,
      `"${r.gateway.toUpperCase()}"`,
      `"${r.paymentChannel}"`,
      `"${r.grossAmount.toFixed(2)}"`,
      `"${r.gatewayFee.toFixed(2)}"`,
      `"${r.netAmount.toFixed(2)}"`,
      `"${r.transactionId}"`,
      `"${r.status}"`
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);

    const prefix = gatewayFilter ? `Report_${gatewayFilter.toUpperCase()}` : 'Report_Completo';
    link.setAttribute(
      'download',
      `FlowerPower_${prefix}_${selectedMonth}_${selectedDept}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const triggerBrowserDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const callAccountingExportApi = async (mode: 'drive' | 'download') => {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) {
      throw new Error('Sessione Admin non attiva. Effettua nuovamente il login.');
    }

    const res = await fetch('/api/payments-admin?action=accounting-export', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        period: selectedMonth,
        dateFrom,
        dateTo,
        mode
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Errore durante esportazione contabile.');
    }
    return data;
  };

  const handleExportToGoogleDrive = async () => {
    if (!dateFrom || !dateTo) {
      setDriveExportError('Seleziona un intervallo di date valido (Da / A) prima di esportare su Google Drive.');
      return;
    }
    setDriveExportLoading(true);
    setDriveExportError(null);
    setDriveExportResult(null);
    try {
      const data = await callAccountingExportApi('drive');
      setDriveExportResult(data);
    } catch (err: any) {
      setDriveExportError(err?.message || 'Errore di rete durante esportazione su Google Drive.');
    } finally {
      setDriveExportLoading(false);
    }
  };

  const handleDownloadLocalPackage = async () => {
    if (!dateFrom || !dateTo) {
      setDriveExportError('Seleziona un intervallo di date valido (Da / A) prima di scaricare.');
      return;
    }
    setLocalDownloadLoading(true);
    setDriveExportError(null);
    try {
      const data = await callAccountingExportApi('download');
      const label = data.period || selectedMonth;
      const dl = data.downloads;
      if (!dl) throw new Error('Pacchetto download non restituito dal server.');

      const pause = () => new Promise((r) => setTimeout(r, 350));

      // 1. PDF A4 Ksher (senza firma)
      if (dl.pdfBase64) {
        const byteChars = atob(dl.pdfBase64);
        const byteNums = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
        triggerBrowserDownload(new Blob([byteNums], { type: 'application/pdf' }), `statement_${label}.pdf`);
        await pause();
      }
      // 2. CSV Ksher (6 colonne)
      if (dl.ksherCsvContent) {
        triggerBrowserDownload(new Blob([dl.ksherCsvContent], { type: 'text/csv;charset=utf-8' }), `statement_${label}.csv`);
        await pause();
      }
      // 3. CSV Omise
      if (dl.omiseCsvContent) {
        triggerBrowserDownload(new Blob([dl.omiseCsvContent], { type: 'text/csv;charset=utf-8' }), `omise_statement_${label}.csv`);
        await pause();
      }
      // 4. JSON unificato
      if (dl.jsonContent) {
        triggerBrowserDownload(new Blob([dl.jsonContent], { type: 'application/json' }), `accounting_${label}.json`);
      }
    } catch (err: any) {
      setDriveExportError(err?.message || 'Errore durante il download locale del pacchetto.');
    } finally {
      setLocalDownloadLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-3xl p-6 shadow-xl backdrop-blur-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0 shadow-inner">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Registri Fiscali & Fatture per il Commercialista
                </h2>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  Riconciliazione Automatica
                </span>
              </div>
              <p className="text-stone-400 text-xs sm:text-sm mt-1">
                Genera ed esporta i rendiconti mensili unificati o separati per Cash (Ksher) e PayPal con tutti i dettagli contabili.
              </p>
            </div>
          </div>

          {/* Quick Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExportCSV('ksher')}
              className="px-3.5 py-2 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Scarica Cash (Ksher)</span>
            </button>

            <button
              type="button"
              onClick={() => handleExportCSV('omise')}
              className="px-3.5 py-2 bg-sky-950/70 hover:bg-sky-900 border border-sky-500/40 text-sky-300 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
              <span>Scarica Omise (Pizzeria)</span>
            </button>

            <button
              type="button"
              onClick={() => handleExportCSV('paypal')}
              className="px-3.5 py-2 bg-amber-950/70 hover:bg-amber-900 border border-amber-500/40 text-amber-300 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-amber-400" />
              <span>Scarica PayPal</span>
            </button>

            <button
              type="button"
              disabled={localDownloadLoading}
              onClick={handleDownloadLocalPackage}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              {localDownloadLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {localDownloadLoading
                  ? 'Preparazione file...'
                  : 'Scarica Locale (PDF A4 + CSV Ksher/Omise + JSON)'}
              </span>
            </button>

            <button
              type="button"
              id="btn-export-accounting-drive"
              disabled={driveExportLoading}
              onClick={handleExportToGoogleDrive}
              className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-60 text-stone-950 rounded-xl text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              {driveExportLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                {driveExportLoading
                  ? `Salvataggio su Google Drive...`
                  : `Salva su Google Drive (Red Utilities Apps)`}
              </span>
            </button>
          </div>
        </div>

        {/* Google Drive Export Feedback */}
        {driveExportError && (
          <div className="mt-4 p-4 bg-red-950/40 border border-red-700/50 rounded-2xl flex items-center gap-3 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{driveExportError}</span>
          </div>
        )}

        {driveExportResult && (
          <div className="mt-4 p-4 bg-emerald-950/30 border border-emerald-500/40 rounded-2xl space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>
                  Cartella creata su Google Drive: <code className="font-mono text-white">{driveExportResult.folderPath}</code>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {driveExportResult.folderUrl && (
                  <a
                    href={driveExportResult.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 text-stone-950 font-black text-[11px] hover:bg-emerald-400 transition-colors"
                  >
                    <span>Apri Cartella su Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {driveExportResult.payload?.ksher?.totals && (
                  <span className="font-mono text-[11px] text-emerald-200 bg-emerald-900/40 px-2.5 py-1 rounded-lg border border-emerald-700/40">
                    Ksher: ฿{driveExportResult.payload.ksher.totals.gross.toFixed(2)} Lordo → ฿{driveExportResult.payload.ksher.totals.netToBank.toFixed(2)} Netto ({driveExportResult.payload.ksher.items?.length || 0} tx)
                  </span>
                )}
                {driveExportResult.payload?.omise?.totals && (
                  <span className="font-mono text-[11px] text-sky-200 bg-sky-900/40 px-2.5 py-1 rounded-lg border border-sky-700/40">
                    Omise: ฿{driveExportResult.payload.omise.totals.gross.toFixed(2)} Lordo → ฿{driveExportResult.payload.omise.totals.net.toFixed(2)} Netto ({driveExportResult.payload.omise.items?.length || 0} tx)
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {driveExportResult.files.map((f) => (
                <a
                  key={f.id}
                  href={f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950/80 border border-stone-700 hover:border-emerald-400 text-stone-200 hover:text-emerald-300 font-mono text-[11px] transition-colors"
                >
                  <span>{f.name}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>

            {driveExportResult.warnings && driveExportResult.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300/90">
                Note: {driveExportResult.warnings.join(' • ')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-stone-900/90 border border-stone-800 rounded-3xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-stone-400 text-xs mb-1">
            <span>Totale Incassato Lordo</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono text-white">
            ฿{totalGross.toLocaleString('it-IT', { minimumFractionDigits: 2 })} <span className="text-xs text-stone-500 font-sans">THB</span>
          </div>
          <span className="text-[10px] text-stone-500 mt-1 block">{filteredRecords.length} transazioni nel periodo</span>
        </div>

        <div className="bg-stone-900/90 border border-stone-800 rounded-3xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-stone-400 text-xs mb-1">
            <span>Commissioni Gateway Deducibili</span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black font-mono text-amber-400">
            - ฿{totalFees.toLocaleString('it-IT', { minimumFractionDigits: 2 })} <span className="text-xs text-stone-500 font-sans">THB</span>
          </div>
          <span className="text-[10px] text-stone-500 mt-1 block">Fatturate con Tax Invoice da Ksher</span>
        </div>

        <div className="bg-stone-900/90 border border-emerald-500/30 rounded-3xl p-5 shadow-lg bg-emerald-950/10">
          <div className="flex items-center justify-between text-emerald-400 text-xs mb-1">
            <span className="font-bold">Netto Effettivo in Banca</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-300">
            ฿{totalNet.toLocaleString('it-IT', { minimumFractionDigits: 2 })} <span className="text-xs text-stone-500 font-sans">THB</span>
          </div>
          <span className="text-[10px] text-emerald-500/80 mt-1 block">Accreditato sul conto aziendale</span>
        </div>
      </div>

      {/* Control Bar: Dropdowns & Filters */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          {/* Dropdown 1: Reparto Stagno */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stone-400 flex items-center gap-1.5 flex-shrink-0">
              <Building2 className="w-3.5 h-3.5 text-stone-300" /> Reparto:
            </span>
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value as any)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="all">🏢 Tutti i Reparti (Resort + Pizzeria)</option>
              <option value="resort">🏨 Solo Resort (Koh Phayam)</option>
              <option value="pizza">🍕 Solo Pizzeria Delivery (Ranong)</option>
            </select>
          </div>

          {/* Dropdown 2: Canale / Gateway */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stone-400 flex items-center gap-1.5 flex-shrink-0">
              <CreditCard className="w-3.5 h-3.5 text-stone-300" /> Gateway / Canale:
            </span>
            <select
              value={selectedGateway}
              onChange={(e) => setSelectedGateway(e.target.value as any)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="all">🌐 Tutti i Gateway di Pagamento</option>
              <option value="ksher">🟢 Solo Cash (Ksher - Carte & PromptPay)</option>
              <option value="omise">🔵 Solo Omise (Pizzeria Ranong)</option>
              <option value="paypal">🟡 Solo PayPal (+10% Surcharge)</option>
            </select>
          </div>

          {/* Dropdown 3: Mese + Intervallo Date Da / A */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-stone-400 flex items-center gap-1.5 flex-shrink-0">
              <Calendar className="w-3.5 h-3.5 text-stone-300" /> Mese:
            </span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-stone-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            />
            <span className="text-xs font-bold text-stone-400 ml-1">Da:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-stone-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            />
            <span className="text-xs font-bold text-stone-400">A:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-stone-950 border border-stone-800 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-stone-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            />
          </div>

          {/* Search Box */}
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cerca per cliente, ID o servizio..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-3xl shadow-xl overflow-hidden backdrop-blur-md">
        <div className="px-6 py-4 border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black text-white">
              Elenco Fatture & Transazioni Registrate ({filteredRecords.length})
            </h3>
          </div>
          <span className="text-xs text-stone-500 font-mono">Valuta Base: THB (฿)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-stone-300">
            <thead className="bg-stone-950/80 text-[11px] uppercase tracking-wider text-stone-400 font-bold border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">ID / Data</th>
                <th className="px-4 py-3">Reparto</th>
                <th className="px-4 py-3">Cliente & Contatti</th>
                <th className="px-4 py-3">Descrizione Ordine / Soggiorno</th>
                <th className="px-4 py-3">Gateway</th>
                <th className="px-4 py-3 text-right">Lordo (THB)</th>
                <th className="px-4 py-3 text-right">Commissione</th>
                <th className="px-4 py-3 text-right">Netto (THB)</th>
                <th className="px-4 py-3 text-center">Stato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-850 font-sans">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-stone-500">
                    Nessun pagamento registrato per i filtri selezionati nel mese di {selectedMonth}.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-stone-850/50 transition-colors">
                    <td className="px-4 py-3 font-mono">
                      <span className="font-bold text-white block">{rec.id}</span>
                      <span className="text-[10px] text-stone-500">
                        {new Date(rec.date).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {rec.department === 'resort' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <Building2 className="w-3 h-3" /> Resort
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          <Pizza className="w-3 h-3" /> Pizzeria
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-stone-100 block">{rec.customerName}</span>
                      <span className="text-[10px] text-stone-400 block truncate max-w-[140px]">{rec.customerEmail}</span>
                      {rec.customerPhone && <span className="text-[10px] text-stone-500 block font-mono">{rec.customerPhone}</span>}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <span className="text-[11px] text-stone-200 font-medium line-clamp-2">{rec.serviceDescription}</span>
                      <span className="text-[10px] text-stone-500 font-mono block mt-0.5">Ref: {rec.orderNo}</span>
                    </td>
                    <td className="px-4 py-3">
                      {rec.gateway === 'ksher' ? (
                        <div>
                          <span className="font-bold text-emerald-400 text-[11px] block">Cash (Ksher)</span>
                          <span className="text-[10px] text-stone-400 uppercase font-mono">{rec.paymentChannel}</span>
                        </div>
                      ) : rec.gateway === 'omise' ? (
                        <div>
                          <span className="font-bold text-sky-400 text-[11px] block">Omise</span>
                          <span className="text-[10px] text-stone-400 uppercase font-mono">{rec.paymentChannel}</span>
                        </div>
                      ) : (
                        <div>
                          <span className="font-bold text-amber-400 text-[11px] block">PayPal</span>
                          <span className="text-[10px] text-stone-400">+10% Surcharge</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-white">
                      ฿{rec.grossAmount.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-400/90 text-[11px]">
                      - ฿{rec.gatewayFee.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-emerald-400">
                      ฿{rec.netAmount.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" /> {rec.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
