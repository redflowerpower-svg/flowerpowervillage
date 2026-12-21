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
  UploadCloud,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  Eye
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
  reconciled?: boolean;
}

export interface PaymentAnomalyRecord {
  sessionId: string;
  status: string;
  gateway: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  accommodationName: string;
  checkIn: string;
  checkOut: string;
  depositAmount: number;
  grandTotal: number;
  offerToken: string | null;
  replacesOctorateId: string | null;
  octorateError: string | null;
  createdAt: number;
  updatedAt: number;
}

const RECONCILED_KSHER_MONTHS = new Set(['2026-11']);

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

function getDefaultAccountingMonth(): string {
  const now = new Date();
  if (now.getDate() <= 5) {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  }
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function toBangkokISO(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr || '').slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch {
    return String(dateStr || '').slice(0, 10);
  }
}

function formatDDMMYYYY(isoDate: string): string {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const AccountingReportsTab: React.FC = () => {
  const [selectedDept, setSelectedDept] = useState<'all' | 'resort' | 'pizza'>('all');
  const [selectedGateway, setSelectedGateway] = useState<'all' | 'ksher' | 'omise' | 'paypal'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getDefaultAccountingMonth());
  const [dateFrom, setDateFrom] = useState<string>(() => getMonthBounds(getDefaultAccountingMonth()).from);
  const [dateTo, setDateTo] = useState<string>(() => getMonthBounds(getDefaultAccountingMonth()).to);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [records, setRecords] = useState<PaymentInvoiceRecord[]>([]);
  const [paymentAnomalies, setPaymentAnomalies] = useState<PaymentAnomalyRecord[]>([]);
  const [recoveringSessionId, setRecoveringSessionId] = useState<string | null>(null);
  const [reconcilingAll, setReconcilingAll] = useState<boolean>(false);
  const [anomalyFeedback, setAnomalyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [previewGateway, setPreviewGateway] = useState<'ksher' | 'omise' | 'paypal'>('ksher');
  const [omiseAvailableBalance, setOmiseAvailableBalance] = useState<number>(0);
  const [omiseTransfers, setOmiseTransfers] = useState<any[]>([]);
  const [includeKsherReceipts, setIncludeKsherReceipts] = useState<boolean>(true);
  const [etaxPreviewLoading, setEtaxPreviewLoading] = useState<boolean>(false);
  const [etaxPreviewError, setEtaxPreviewError] = useState<string | null>(null);
  const [etaxPreview, setEtaxPreview] = useState<{
    configured: boolean;
    congruenceStatus: 'matched' | 'mismatch' | 'not_configured' | 'no_receipts';
    message: string;
    statementTotals: { gross: number; feeWithVat: number; net: number };
    pdfTotals: { gross: number; feeWithVat: number; net: number; withholdingTax: number };
    diffGross: number;
    diffFeeVat: number;
    diffNet: number;
    receipts: Array<{
      fileName: string;
      documentNo: string;
      documentType: 'tax_invoice' | 'credit_note';
      issueDateISO: string;
      transAmount: number;
      feeWithVat: number;
      creditAmount: number;
      withholdingTax: number;
    }>;
  } | null>(null);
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
    ksherEtax?: {
      configured: boolean;
      congruenceStatus: 'matched' | 'mismatch' | 'not_configured' | 'no_receipts';
      message: string;
      statementTotals: { gross: number; feeWithVat: number; net: number };
      pdfTotals: { gross: number; feeWithVat: number; net: number; withholdingTax: number };
      diffGross: number;
      diffFeeVat: number;
      diffNet: number;
      driveFolderId?: string;
      driveFolderPath?: string;
      driveFolderUrl?: string;
      receipts: Array<{
        fileName: string;
        documentNo: string;
        documentType: 'tax_invoice' | 'credit_note';
        issueDateISO: string;
        transAmount: number;
        feeWithVat: number;
        creditAmount: number;
        withholdingTax: number;
        driveFileId?: string;
        webViewLink?: string;
      }>;
    };
    warnings?: string[];
    payload?: {
      ksher?: { totals?: { gross: number; feeWithVat: number; netToBank: number }; items?: any[] };
      omise?: { totals?: { gross: number; feeWithVat: number; net: number; availableBalance: number }; items?: any[] };
    };
  } | null>(null);

  const loadTransactionsAndAnomalies = () => {
    setLoading(true);
    return Promise.all([
      fetch('/api/payments-admin?action=get-transactions').then((r) => r.json()).catch(() => ({ transactions: [], anomalies: [] })),
      fetch('/api/payments-admin?action=omise-list-charges').then((r) => r.json()).catch(() => ({ charges: [] }))
    ])
      .then(([txData, omiseData]) => {
        setLoading(false);
        const dbRecords: PaymentInvoiceRecord[] = Array.isArray(txData?.transactions) ? txData.transactions : [];
        const anomalyRows: PaymentAnomalyRecord[] = Array.isArray(txData?.anomalies) ? txData.anomalies : [];
        setPaymentAnomalies(anomalyRows);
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
        setRecords(merged);
        setOmiseAvailableBalance(Number(omiseData?.balance?.available ?? 0));
        setOmiseTransfers(Array.isArray(omiseData?.transfers) ? omiseData.transfers : []);
      })
      .catch((err) => {
        setLoading(false);
        setRecords([]);
        console.warn('Could not fetch DB/Omise transactions:', err);
      });
  };

  useEffect(() => {
    void loadTransactionsAndAnomalies();
  }, []);

  const handleRecoverKsherOrder = async (sessionId: string) => {
    setRecoveringSessionId(sessionId);
    setAnomalyFeedback(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        setAnomalyFeedback({ type: 'err', text: 'Sessione Admin non attiva per recuperare ordini Ksher.' });
        return;
      }
      const res = await fetch('/api/payments-admin?action=ksher-recover-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ sessionId })
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setAnomalyFeedback({
          type: 'err',
          text: data?.error || `Recupero non riuscito per ${sessionId} (stato: ${data?.octorateStatus || data?.ksherResult || 'errore'}).`
        });
      } else {
        setAnomalyFeedback({
          type: 'ok',
          text: `Ordine ${sessionId} recuperato e confermato su Octorate (#${data.octorateReservationId}).`
        });
      }
      await loadTransactionsAndAnomalies();
    } catch (err: any) {
      setAnomalyFeedback({ type: 'err', text: err?.message || 'Errore di rete durante il recupero Ksher.' });
    } finally {
      setRecoveringSessionId(null);
    }
  };

  const handleReconcileAllKsherPending = async () => {
    setReconcilingAll(true);
    setAnomalyFeedback(null);
    try {
      const res = await fetch('/api/payments-admin?action=ksher-reconcile-pending');
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setAnomalyFeedback({ type: 'err', text: data?.error || 'Errore durante la riconciliazione Ksher.' });
      } else {
        setAnomalyFeedback({
          type: 'ok',
          text: `Riconciliazione completata: controllati ${data.checked || 0}, recuperati ${data.reconciled || 0}, scaduti ${data.expired || 0}.`
        });
      }
      await loadTransactionsAndAnomalies();
    } catch (err: any) {
      setAnomalyFeedback({ type: 'err', text: err?.message || 'Errore di rete durante la riconciliazione.' });
    } finally {
      setReconcilingAll(false);
    }
  };

  const fetchKsherEtaxPreview = async () => {
    if (!dateFrom || !dateTo) return;
    setEtaxPreviewLoading(true);
    setEtaxPreviewError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        setEtaxPreviewError('Sessione Admin non attiva per il controllo Gmail Ksher.');
        return;
      }
      const res = await fetch('/api/payments-admin?action=ksher-etax-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ period: selectedMonth, dateFrom, dateTo })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Errore controllo Gmail e-Tax Ksher.');
      }
      setEtaxPreview(data.ksherEtax || null);
    } catch (err: any) {
      setEtaxPreviewError(err?.message || 'Errore di rete durante il controllo Gmail Ksher.');
    } finally {
      setEtaxPreviewLoading(false);
    }
  };

  useEffect(() => {
    fetchKsherEtaxPreview();
  }, [selectedMonth, dateFrom, dateTo]);

  const handleMonthChange = (newMonth: string) => {
    setSelectedMonth(newMonth);
    if (/^\d{4}-\d{2}$/.test(newMonth)) {
      const bounds = getMonthBounds(newMonth);
      setDateFrom(bounds.from);
      setDateTo(bounds.to);
    }
  };

  // Filter records (using Asia/Bangkok date to match server PDF/CSV exports 1:1)
  const dateFilteredBase = records.filter((r) => {
    const matchesDept = selectedDept === 'all' || r.department === selectedDept;
    const recDate = toBangkokISO(r.date);
    const matchesDateRange =
      (!dateFrom || recDate >= dateFrom) &&
      (!dateTo || recDate <= dateTo);
    const matchesSearch =
      searchQuery === '' ||
      r.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.orderNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.transactionId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.serviceDescription.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesDept && matchesDateRange && matchesSearch;
  });

  const filteredRecords = dateFilteredBase.filter(
    (r) => selectedGateway === 'all' || r.gateway === selectedGateway
  );

  // Per-gateway totals (Ksher, Omise, PayPal separated)
  const ksherPreviewRecords = dateFilteredBase.filter((r) => r.gateway === 'ksher');
  const omisePreviewRecords = dateFilteredBase.filter((r) => r.gateway === 'omise');
  const paypalPreviewRecords = dateFilteredBase.filter((r) => r.gateway === 'paypal');

  const ksherGross = ksherPreviewRecords.reduce((acc, r) => acc + r.grossAmount, 0);
  const ksherFees = ksherPreviewRecords.reduce((acc, r) => acc + r.gatewayFee, 0);
  const ksherNet = ksherPreviewRecords.reduce((acc, r) => acc + r.netAmount, 0);

  const omiseGross = omisePreviewRecords.reduce((acc, r) => acc + r.grossAmount, 0);
  const omiseFees = omisePreviewRecords.reduce((acc, r) => acc + r.gatewayFee, 0);
  const omiseNet = omisePreviewRecords.reduce((acc, r) => acc + r.netAmount, 0);

  const paypalGross = paypalPreviewRecords.reduce((acc, r) => acc + r.grossAmount, 0);
  const paypalFees = paypalPreviewRecords.reduce((acc, r) => acc + r.gatewayFee, 0);
  const paypalNet = paypalPreviewRecords.reduce((acc, r) => acc + r.netAmount, 0);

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
        mode,
        includeKsherReceipts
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
        triggerBrowserDownload(new Blob([byteNums], { type: 'application/pdf' }), `Ksher_Statement_${label}_ONLY_PON.pdf`);
        await pause();
      }
      // 1b. PDF ufficiali e-Tax Ksher (da Gmail)
      if (Array.isArray(dl.ksherEtaxPdfs)) {
        for (const kpdf of dl.ksherEtaxPdfs) {
          const byteChars = atob(kpdf.base64);
          const byteNums = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
          triggerBrowserDownload(new Blob([byteNums], { type: 'application/pdf' }), kpdf.fileName);
          await pause();
        }
      }
      // 2. PDF A4 Omise (senza firma)
      if (dl.omisePdfBase64) {
        const byteChars = atob(dl.omisePdfBase64);
        const byteNums = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
        triggerBrowserDownload(new Blob([byteNums], { type: 'application/pdf' }), `Omise_Statement_${label}_ONLY_PON.pdf`);
        await pause();
      }
      // 3. CSV Ksher (6 colonne)
      if (dl.ksherCsvContent) {
        triggerBrowserDownload(new Blob([dl.ksherCsvContent], { type: 'text/csv;charset=utf-8' }), `Ksher_Statement_${label}_ONLY_PON.csv`);
        await pause();
      }
      // 4. CSV Omise
      if (dl.omiseCsvContent) {
        triggerBrowserDownload(new Blob([dl.omiseCsvContent], { type: 'text/csv;charset=utf-8' }), `Omise_Statement_${label}_ONLY_PON.csv`);
        await pause();
      }
      // 5. JSON unificato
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
      {/* Anomalies / Stuck / Blocked Payments Panel (Excluded from Tax Totals) */}
      {(paymentAnomalies.length > 0 || anomalyFeedback) && (
        <section
          id="ksher-anomalies-panel"
          aria-label="Ordini bloccati o in attesa di conferma"
          className="bg-red-950/40 border border-red-500/40 rounded-3xl p-5 shadow-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-300 flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-red-200">
                  Ordini in Sospeso / Bloccati / Da Verificare ({paymentAnomalies.length})
                </h3>
                <p className="text-xs text-red-200/80 mt-0.5">
                  Ultimi 14 giorni. Questi ordini non alterano i totali fiscali finché non risultano confermati su Octorate.
                </p>
              </div>
            </div>
            <button
              type="button"
              id="btn-reconcile-ksher-pending"
              disabled={reconcilingAll}
              onClick={handleReconcileAllKsherPending}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reconcilingAll ? 'animate-spin' : ''}`} />
              <span>{reconcilingAll ? 'Riconciliazione...' : 'Riconcilia Tutti i Pending Ksher'}</span>
            </button>
          </div>

          {anomalyFeedback && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-bold border ${
                anomalyFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/70 border-red-500/50 text-red-200'
              }`}
            >
              {anomalyFeedback.text}
            </div>
          )}

          {paymentAnomalies.length > 0 && (
            <div className="space-y-2.5">
              {paymentAnomalies.map((an) => {
                const isKsherRow = an.gateway === 'ksher' || an.sessionId.startsWith('FP');
                const badgeClass =
                  an.status === 'overbooking_blocked'
                    ? 'bg-red-500/20 text-red-200 border-red-400/50'
                    : an.status === 'octorate_failed'
                      ? 'bg-orange-500/20 text-orange-200 border-orange-400/50'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50';
                return (
                  <div
                    key={an.sessionId}
                    className="bg-stone-950/70 border border-stone-800 rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-white">{an.sessionId}</span>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${badgeClass}`}>
                          {an.status}
                        </span>
                        {an.offerToken && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/40">
                            Offerta Privata
                          </span>
                        )}
                        <span className="text-[11px] font-bold text-stone-400">
                          {an.gateway.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-stone-200">
                        <span className="font-bold">{an.guestName}</span>
                        {an.guestEmail ? ` (${an.guestEmail})` : ''} · {an.accommodationName || 'Alloggio'} · {an.checkIn} → {an.checkOut} ·{' '}
                        <span className="font-black text-amber-300">Caparra {Number(an.depositAmount || 0).toLocaleString('it-IT')} THB</span>
                      </p>
                      {an.octorateError && (
                        <p className="text-[11px] text-red-300/90 break-words">{an.octorateError}</p>
                      )}
                    </div>
                    {isKsherRow && (
                      <button
                        type="button"
                        disabled={recoveringSessionId === an.sessionId}
                        onClick={() => handleRecoverKsherOrder(an.sessionId)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl text-xs font-black flex items-center gap-2 whitespace-nowrap cursor-pointer self-start lg:self-auto"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${recoveringSessionId === an.sessionId ? 'animate-spin' : ''}`} />
                        <span>
                          {recoveringSessionId === an.sessionId
                            ? 'Verifica Ksher...'
                            : 'Verifica Ksher & Recupera su Octorate'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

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
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={localDownloadLoading}
              onClick={handleDownloadLocalPackage}
              className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              {localDownloadLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {localDownloadLoading
                  ? 'Preparazione PDF + CSV + JSON...'
                  : 'Scarica Locale (PDF A4 + CSV Ksher/Omise + JSON)'}
              </span>
            </button>

            <label
              htmlFor="chk-include-ksher-etax"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 cursor-pointer select-none hover:border-amber-500/40 transition-colors"
            >
              <input
                id="chk-include-ksher-etax"
                type="checkbox"
                checked={includeKsherReceipts}
                onChange={(e) => setIncludeKsherReceipts(e.target.checked)}
                className="accent-amber-500 w-3.5 h-3.5 rounded"
              />
              <span>Includi PDF e-Tax Ksher (Montly Accounting Pon)</span>
            </label>

            <button
              type="button"
              id="btn-export-accounting-drive"
              disabled={driveExportLoading}
              onClick={handleExportToGoogleDrive}
              className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-60 text-stone-950 rounded-xl text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              {driveExportLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <UploadCloud className="w-4 h-4" />
              )}
              <span>
                {driveExportLoading
                  ? `Salvataggio su Google Drive...`
                  : `Salva su Google Drive (Red-Utilities-Apps)`}
              </span>
            </button>
          </div>
        </div>

        {/* Live Gmail Ksher e-Tax Detection Status */}
        <div className="mt-4 p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              {etaxPreviewLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                  <span className="text-stone-300">Verifica email fatture Ksher su Gmail (redflowerpower@gmail.com)...</span>
                </>
              ) : etaxPreviewError ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                  <span className="text-red-300">{etaxPreviewError}</span>
                </>
              ) : etaxPreview ? (
                <span
                  className={
                    etaxPreview.congruenceStatus === 'matched'
                      ? 'text-emerald-300'
                      : etaxPreview.congruenceStatus === 'mismatch' || etaxPreview.congruenceStatus === 'no_receipts'
                      ? 'text-amber-300'
                      : 'text-stone-400'
                  }
                >
                  {etaxPreview.congruenceStatus === 'matched' ? '✅ ' : '⚠️ '}
                  Gmail Ksher e-Tax ({selectedMonth}): {etaxPreview.message}
                </span>
              ) : (
                <span className="text-stone-400">Controllo Gmail Ksher non ancora eseguito.</span>
              )}
            </div>

            <button
              type="button"
              id="btn-refresh-ksher-etax-preview"
              disabled={etaxPreviewLoading}
              onClick={fetchKsherEtaxPreview}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-400 text-stone-300 hover:text-amber-300 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${etaxPreviewLoading ? 'animate-spin' : ''}`} />
              <span>Ricontrolla Gmail</span>
            </button>
          </div>

          {etaxPreview && etaxPreview.receipts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {etaxPreview.receipts.map((r) => (
                <span
                  key={r.documentNo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 font-mono text-[10px]"
                >
                  <span>{r.fileName}</span>
                  <span className="text-emerald-400 font-bold">
                    (฿{r.transAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })})
                  </span>
                </span>
              ))}
            </div>
          )}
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

            {driveExportResult.ksherEtax && (
              <div
                className={`p-3 rounded-xl border space-y-2 ${
                  driveExportResult.ksherEtax.congruenceStatus === 'matched'
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                    : driveExportResult.ksherEtax.congruenceStatus === 'mismatch' ||
                      driveExportResult.ksherEtax.congruenceStatus === 'no_receipts'
                    ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                    : 'bg-stone-950/60 border-stone-700 text-stone-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[11px]">
                    {driveExportResult.ksherEtax.congruenceStatus === 'matched' ? '✅ ' : '⚠️ '}
                    Verifica Congruità PDF e-Tax Ksher: {driveExportResult.ksherEtax.message}
                  </div>
                  {driveExportResult.ksherEtax.driveFolderUrl && (
                    <a
                      href={driveExportResult.ksherEtax.driveFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 text-stone-950 font-black text-[11px] hover:bg-amber-300 transition-colors"
                    >
                      <span>Apri {driveExportResult.ksherEtax.driveFolderPath?.split('/').pop()?.trim() || 'Cartella Pon'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {driveExportResult.ksherEtax.receipts.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {driveExportResult.ksherEtax.receipts.map((r) => (
                      <a
                        key={r.documentNo}
                        href={r.webViewLink || (r.driveFileId ? `https://drive.google.com/file/d/${r.driveFileId}/view` : '#')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950/80 border border-stone-700 hover:border-amber-400 text-stone-200 hover:text-amber-300 font-mono text-[10px] transition-colors"
                      >
                        <span>{r.fileName} (฿{r.transAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>
                        {r.driveFileId && <ExternalLink className="w-3 h-3" />}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {driveExportResult.warnings && driveExportResult.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300/90">
                Note: {driveExportResult.warnings.join(' • ')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Per-Gateway Summary Cards (Ksher / Omise / PayPal separated) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Ksher Pay Card */}
        <button
          type="button"
          onClick={() => { setPreviewGateway('ksher'); setShowPreview(true); }}
          className={`text-left bg-stone-900/90 border rounded-3xl p-5 shadow-lg transition-all cursor-pointer ${
            previewGateway === 'ksher'
              ? 'border-emerald-500/70 ring-1 ring-emerald-500/40'
              : 'border-stone-800 hover:border-emerald-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-black text-emerald-400 uppercase tracking-wide flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Ksher Pay (Resort)
            </span>
            <div className="flex items-center gap-1.5">
              {RECONCILED_KSHER_MONTHS.has(selectedMonth) ? (
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  ✓ Riconciliato KBank
                </span>
              ) : (
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  ⚠ Solo Sito (Da Riconciliare KBank)
                </span>
              )}
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                {ksherPreviewRecords.length} tx
              </span>
            </div>
          </div>
          <div className="text-2xl font-black font-mono text-white">
            ฿{ksherNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
            <span className="text-[11px] text-emerald-400 font-sans font-bold">Netto Banca</span>
          </div>
          <div className="mt-2 pt-2 border-t border-stone-800 flex items-center justify-between text-[11px] font-mono text-stone-400">
            <span>Lordo: ฿{ksherGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-amber-400">Fee: -฿{ksherFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </button>

        {/* Omise Card */}
        {(() => {
          const paidTransfersInPeriod = omiseTransfers.filter((tr: any) => {
            if (!tr?.paid) return false;
            const d = toBangkokDateISO(tr.paid_at || tr.created_at);
            return Boolean(d && (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo));
          });
          const transferredNet = paidTransfersInPeriod.reduce((acc: number, tr: any) => {
            const amt = Number(tr.amount || 0) / 100;
            const fee = (Number(tr.fee || 0) + Number(tr.fee_vat || 0)) / 100;
            return acc + (tr.net != null ? Number(tr.net) / 100 : amt - fee);
          }, 0);
          const hasBankTransfer = paidTransfersInPeriod.length > 0;

          return (
            <button
              type="button"
              onClick={() => { setPreviewGateway('omise'); setShowPreview(true); }}
              className={`text-left bg-stone-900/90 border rounded-3xl p-5 shadow-lg transition-all cursor-pointer ${
                previewGateway === 'omise'
                  ? 'border-sky-500/70 ring-1 ring-sky-500/40'
                  : 'border-stone-800 hover:border-sky-500/40'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-black text-sky-400 uppercase tracking-wide flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4" /> Omise (Pizzeria)
                </span>
                <div className="flex items-center gap-1.5">
                  {hasBankTransfer ? (
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      ✓ Transfer KBank ({paidTransfersInPeriod.length})
                    </span>
                  ) : (
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      ⏳ Saldo su Omise (Non prelevato)
                    </span>
                  )}
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/30">
                    {omisePreviewRecords.length} tx
                  </span>
                </div>
              </div>
              <div className="text-2xl font-black font-mono text-white">
                ฿{(hasBankTransfer ? transferredNet : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                <span className="text-[11px] text-sky-400 font-sans font-bold">
                  {hasBankTransfer ? 'Incassato in Banca' : 'In Banca (Non prelevato)'}
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-stone-800 flex items-center justify-between text-[11px] font-mono text-stone-400">
                <span>Mese su Omise: ฿{omiseNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                <span className="text-sky-300">Saldo tot: ฿{omiseAvailableBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </button>
          );
        })()}

        {/* PayPal Card */}
        <button
          type="button"
          onClick={() => { setPreviewGateway('paypal'); setShowPreview(true); }}
          className={`text-left bg-stone-900/90 border rounded-3xl p-5 shadow-lg transition-all cursor-pointer ${
            previewGateway === 'paypal'
              ? 'border-amber-500/70 ring-1 ring-amber-500/40'
              : 'border-stone-800 hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-black text-amber-400 uppercase tracking-wide flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" /> PayPal
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
              {paypalPreviewRecords.length} tx
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-white">
            ฿{paypalNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
            <span className="text-[11px] text-amber-400 font-sans font-bold">Netto</span>
          </div>
          <div className="mt-2 pt-2 border-t border-stone-800 flex items-center justify-between text-[11px] font-mono text-stone-400">
            <span>Lordo: ฿{paypalGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-amber-400">Fee: -฿{paypalFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </button>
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

      {/* Inline A4 Statement Preview */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-black text-white">
              Anteprima Prospetto Ufficiale A4 (Senza Firma)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewGateway('ksher')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                previewGateway === 'ksher'
                  ? 'bg-emerald-500 text-stone-950 font-black'
                  : 'bg-stone-950 text-stone-300 border border-stone-800 hover:border-emerald-500/50'
              }`}
            >
              Ksher Pay ({ksherPreviewRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setPreviewGateway('omise')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                previewGateway === 'omise'
                  ? 'bg-sky-500 text-stone-950 font-black'
                  : 'bg-stone-950 text-stone-300 border border-stone-800 hover:border-sky-500/50'
              }`}
            >
              Omise Pizzeria ({omisePreviewRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setPreviewGateway('paypal')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                previewGateway === 'paypal'
                  ? 'bg-amber-500 text-stone-950 font-black'
                  : 'bg-stone-950 text-stone-300 border border-stone-800 hover:border-amber-500/50'
              }`}
            >
              PayPal ({paypalPreviewRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-stone-950 text-stone-300 border border-stone-800 hover:border-stone-600 cursor-pointer"
            >
              {showPreview ? 'Nascondi Anteprima' : 'Mostra Anteprima'}
            </button>
          </div>
        </div>

        {showPreview && (() => {
          const activeList =
            previewGateway === 'ksher'
              ? ksherPreviewRecords
              : previewGateway === 'omise'
                ? omisePreviewRecords
                : paypalPreviewRecords;
          const activeGross =
            previewGateway === 'ksher'
              ? ksherGross
              : previewGateway === 'omise'
                ? omiseGross
                : paypalGross;
          const activeFees =
            previewGateway === 'ksher'
              ? ksherFees
              : previewGateway === 'omise'
                ? omiseFees
                : paypalFees;
          const activeNet =
            previewGateway === 'ksher'
              ? ksherNet
              : previewGateway === 'omise'
                ? omiseNet
                : paypalNet;
          const gatewayTitle =
            previewGateway === 'ksher'
              ? 'Ksher Pay (Merchant ID: mch39593)'
              : previewGateway === 'omise'
                ? 'Omise / Opn Payments (Pizzeria Ranong)'
                : 'PayPal';
          const badgeTitle =
            previewGateway === 'ksher'
              ? 'Ksher Payment Reconciliation Statement'
              : previewGateway === 'omise'
                ? 'Omise / Opn Payments Statement'
                : 'PayPal Payment Statement';
          const docPrefix =
            previewGateway === 'ksher' ? 'KSH' : previewGateway === 'omise' ? 'OMI' : 'PPL';
          const gwLabel =
            previewGateway === 'ksher' ? 'Ksher' : previewGateway === 'omise' ? 'Omise' : 'PayPal';
          const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

          return (
            <div className="bg-white text-slate-800 rounded-xl p-6 sm:p-8 shadow-2xl border border-slate-300 overflow-x-auto">
              {/* Document Header */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b-2 border-slate-900 pb-4 mb-5">
                <div>
                  <h4 className="text-lg font-extrabold text-slate-900 tracking-tight m-0">ONLY PON CO., LTD.</h4>
                  <p className="text-[11px] text-slate-600 mt-1">14/32 Moo 1, Tambon Koh Phayam, Mueang Ranong, Ranong 85000, Thailand</p>
                  <p className="text-[11px] text-slate-600">
                    Bank Account: Kasikornbank (Ranong Branch) — A/C No. <strong className="text-slate-900">182-3-50786-7</strong>
                  </p>
                  <p className="text-[11px] text-slate-600">Payment Gateway: {gatewayTitle}</p>
                </div>
                <div className="sm:text-right">
                  <span className="inline-block bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1 rounded uppercase tracking-wide mb-1.5">
                    {badgeTitle}
                  </span>
                  <p className="text-[11px] text-slate-700">
                    <strong>Period:</strong> {formatDDMMYYYY(dateFrom)} – {formatDDMMYYYY(dateTo)}
                  </p>
                  <p className="text-[11px] text-slate-700">
                    <strong>Document Ref:</strong> {docPrefix}-{selectedMonth}-OP
                  </p>
                  <p className="text-[11px] text-slate-700">
                    <strong>Currency:</strong> THB (Thai Baht)
                  </p>
                </div>
              </div>

              {/* 3 KPI Boxes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                <div className="border border-slate-300 rounded-md p-3 bg-slate-50">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    {gwLabel} Gross ({selectedMonth})
                  </div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">{fmt(activeGross)} ฿</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Total Paid by Customers</div>
                </div>
                <div className="border border-slate-300 rounded-md p-3 bg-slate-50">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Fee + 7% VAT ({selectedMonth})</div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">{fmt(activeFees)} ฿</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {previewGateway === 'ksher'
                      ? '3.5% MDR + 7% VAT (3.745%)'
                      : previewGateway === 'omise'
                        ? 'Gateway Fee + 7% VAT'
                        : 'PayPal Processing Fee'}
                  </div>
                </div>
                <div className="border border-slate-300 rounded-md p-3 bg-slate-50">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    {previewGateway === 'ksher' ? 'Ksher Net in Bank' : `${gwLabel} Net`} ({selectedMonth})
                  </div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">{fmt(activeNet)} ฿</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{activeList.length} Transactions Recorded</div>
                </div>
              </div>

              {/* Section Title */}
              <div className="text-xs font-extrabold uppercase tracking-wide text-slate-900 border-l-4 border-slate-900 pl-2 mb-2">
                1. {gatewayTitle} — Statement ({selectedMonth})
              </div>

              {/* Statement Table */}
              <table className="w-full border-collapse text-[11px] mb-3">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 border-t border-slate-300 border-b-2 border-slate-400">
                    <th className="text-left py-2 px-2 font-bold">
                      {previewGateway === 'ksher' ? 'Bank Credit Date' : 'Date'}
                    </th>
                    <th className="text-left py-2 px-2 font-bold">
                      {previewGateway === 'ksher' ? 'Bank Ref / Gateway Ref' : 'Charge ID'}
                    </th>
                    <th className="text-left py-2 px-2 font-bold">Customer / Description</th>
                    <th className="text-right py-2 px-2 font-bold">Gross Paid</th>
                    <th className="text-right py-2 px-2 font-bold">Fee + 7% VAT</th>
                    <th className="text-right py-2 px-2 font-bold">
                      {previewGateway === 'ksher' ? 'Net to Bank' : 'Net'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-6 text-slate-400">
                        Nessuna transazione {previewGateway.toUpperCase()} trovata nell&apos;intervallo {formatDDMMYYYY(dateFrom)} – {formatDDMMYYYY(dateTo)}.
                      </td>
                    </tr>
                  ) : (
                    activeList.map((item) => (
                      <tr key={item.id} className="border-b border-slate-200">
                        <td className="py-2 px-2 whitespace-nowrap">
                          {new Date(item.date).toLocaleString('en-GB', {
                            timeZone: 'Asia/Bangkok',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false
                          }).replace(',', '')}
                        </td>
                        <td className="py-2 px-2 font-mono text-[10px]">
                          {item.transactionId || item.orderNo}
                          {item.orderNo && item.orderNo !== item.transactionId ? (
                            <span className="block text-slate-500">{item.orderNo}</span>
                          ) : null}
                        </td>
                        <td className="py-2 px-2">
                          {item.customerName}
                          {item.serviceDescription ? ` (${item.serviceDescription})` : ''}
                        </td>
                        <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{fmt(item.grossAmount)} ฿</td>
                        <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{fmt(item.gatewayFee)} ฿</td>
                        <td className="py-2 px-2 text-right font-mono font-semibold whitespace-nowrap">{fmt(item.netAmount)} ฿</td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-slate-50 font-extrabold border-t-2 border-slate-500 border-b-2 border-slate-900">
                    <td colSpan={3} className="py-2 px-2">
                      TOTAL {previewGateway.toUpperCase()} ({selectedMonth})
                    </td>
                    <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{fmt(activeGross)} ฿</td>
                    <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{fmt(activeFees)} ฿</td>
                    <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{fmt(activeNet)} ฿</td>
                  </tr>
                </tbody>
              </table>

              <div className="bg-slate-50 border border-slate-300 rounded-md p-2.5 text-[10.5px] text-slate-700">
                <strong>Reconciliation Notes:</strong>{' '}
                {previewGateway === 'ksher'
                  ? 'Ksher settles weekly on Wednesdays via Kasikornbank Direct Credit at a net rate of 96.255% (3.5% MDR + 7% VAT = 3.745%). Official electronic statement (no signature required).'
                  : 'Omise funds remain in the gateway balance until transferred to Kasikornbank. Official electronic statement (no signature required).'}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
