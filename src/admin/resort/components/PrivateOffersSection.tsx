import React, { useEffect, useState, useCallback } from 'react';
import {
  Link2,
  Copy,
  Check,
  Sparkles,
  Calendar,
  Users,
  Mail,
  User,
  Phone,
  Coffee,
  Loader2,
  RefreshCw,
  XCircle,
  MessageSquare,
  ExternalLink,
  AlertCircle
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { ACCOMMODATIONS } from '../../../booking/resort/config/accommodations';

interface PrivateOfferItem {
  token: string;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  accommodationId: number;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomBaseNightly: number;
  discountPercent: number;
  roomDiscountedNightly: number;
  breakfastCount: number;
  breakfastUnitPrice: number;
  totalAmount: number;
  depositPercent: number;
  depositAmount: number;
  notes?: string;
  status: 'active' | 'redeemed' | 'expired' | 'cancelled';
  expiresAt: string;
  createdAt: string;
}

const RESORT_ROOMS = ACCOMMODATIONS.filter(a => a.category !== 'TEST');

function addDaysIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function buildOfferUrl(token: string): string {
  return `https://www.flowerpowervillage.com/village/offer/${token}`;
}

export const PrivateOffersSection: React.FC = () => {
  const [accommodationId, setAccommodationId] = useState<number>(449724);
  const [checkIn, setCheckIn] = useState<string>(addDaysIso(7));
  const [checkOut, setCheckOut] = useState<string>(addDaysIso(12));
  const [adults, setAdults] = useState<number>(2);
  const [children, setChildren] = useState<number>(0);
  const [guestName, setGuestName] = useState<string>('');
  const [guestEmail, setGuestEmail] = useState<string>('');
  const [guestPhone, setGuestPhone] = useState<string>('');
  const [roomBaseNightly, setRoomBaseNightly] = useState<number>(1690);
  const [discountPercent, setDiscountPercent] = useState<number>(10);
  const [breakfastCount, setBreakfastCount] = useState<number>(0);
  const [breakfastUnitPrice, setBreakfastUnitPrice] = useState<number>(150);
  const [depositPercent, setDepositPercent] = useState<number>(30);
  const [expiresInDays, setExpiresInDays] = useState<number>(14);
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOffer, setCreatedOffer] = useState<{ offer: PrivateOfferItem; url: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [offers, setOffers] = useState<PrivateOfferItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const selectedRoom = RESORT_ROOMS.find(r => r.octorateId === accommodationId) || RESORT_ROOMS[0];

  const nights = (() => {
    if (!checkIn || !checkOut) return 1;
    const diff = new Date(`${checkOut}T00:00:00Z`).getTime() - new Date(`${checkIn}T00:00:00Z`).getTime();
    return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  })();

  const discountedNightly = Math.round(roomBaseNightly * (1 - discountPercent / 100));
  const roomTotal = discountedNightly * nights;
  const breakfastTotal = breakfastCount * breakfastUnitPrice * nights;
  const grandTotal = roomTotal + breakfastTotal;
  const depositAmount = Math.round(grandTotal * (depositPercent / 100));
  const balanceOnArrival = grandTotal - depositAmount;

  const getBearerToken = async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  };

  const fetchOffersList = useCallback(async () => {
    setLoadingList(true);
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/private-offer?action=list', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data?.offers)) {
        setOffers(data.offers);
      }
    } catch (err) {
      console.warn('[PrivateOffersSection] list error:', err);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchOffersList();
  }, [fetchOffersList]);

  const handleRoomChange = (newId: number) => {
    setAccommodationId(newId);
    const room = RESORT_ROOMS.find(r => r.octorateId === newId);
    if (room?.pricePerNight) {
      setRoomBaseNightly(room.pricePerNight);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!guestName.trim() || !guestEmail.trim()) {
      setErrorMsg('Inserisci Nome/Cognome ed Email del cliente.');
      return;
    }
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setErrorMsg('La data di partenza deve essere successiva alla data di arrivo.');
      return;
    }
    if (roomBaseNightly <= 0) {
      setErrorMsg('Inserisci un prezzo per notte valido.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getBearerToken();
      if (!token) {
        throw new Error('Sessione admin scaduta: effettua nuovamente il login.');
      }

      const res = await fetch('/api/private-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          guestPhone: guestPhone.trim(),
          accommodationId: selectedRoom.octorateId,
          roomName: selectedRoom.name,
          checkIn,
          checkOut,
          adults,
          children,
          roomBaseNightly,
          discountPercent,
          breakfastCount,
          breakfastUnitPrice,
          depositPercent,
          expiresInDays,
          notes: notes.trim(),
          origin: window.location.origin
        })
      });

      const data = await res.json();
      if (!res.ok || !data?.offer) {
        throw new Error(data?.error || 'Errore nella generazione del link privato.');
      }

      const officialUrl = buildOfferUrl(data.offer.token);
      setCreatedOffer({ offer: data.offer, url: officialUrl });
      fetchOffersList();
    } catch (err: any) {
      setErrorMsg(err.message || 'Impossibile generare il link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOffer = async (offerToken: string) => {
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/private-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'cancel', token: offerToken })
      });
      if (res.ok) {
        fetchOffersList();
      }
    } catch (err) {
      console.warn('[PrivateOffersSection] cancel error:', err);
    }
  };

  const buildWhatsappMessage = (item: PrivateOfferItem, url: string) => {
    const bfLine =
      item.breakfastCount > 0
        ? `\n• ${item.breakfastCount} Breakfasts included: ${item.breakfastUnitPrice} THB each (${item.breakfastCount * item.breakfastUnitPrice} THB/night)`
        : '';
    return [
      `Hi ${item.guestName},`,
      '',
      `Here is your private reservation link for ${item.roomName} (${item.checkIn} → ${item.checkOut}, ${item.nights} nights, ${item.adults} Adults${item.children > 0 ? ` + ${item.children} Children` : ''}):`,
      `• Room rate: ${item.roomBaseNightly.toLocaleString()} THB - ${item.discountPercent}% = ${item.roomDiscountedNightly.toLocaleString()} THB/night${bfLine}`,
      `• Total stay: ${item.totalAmount.toLocaleString()} THB`,
      `• ${item.depositPercent}% Deposit to confirm: ${item.depositAmount.toLocaleString()} THB (+ gateway fee)`,
      '',
      `Complete your booking and pay the deposit securely here:`,
      url,
      '',
      `Confirmation PDF will be sent automatically to ${item.guestEmail}.`
    ].join('\n');
  };

  const statusBadge = (status: PrivateOfferItem['status']) => {
    switch (status) {
      case 'active':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      case 'redeemed':
        return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
      case 'cancelled':
        return 'bg-red-500/20 text-red-300 border-red-500/40';
      default:
        return 'bg-stone-700/60 text-stone-300 border-stone-600';
    }
  };

  return (
    <div id="private-offers-section" className="max-w-7xl mx-auto space-y-6">
      {/* Generator Card */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Generatore Link Prenotazione Privata</h2>
              <p className="text-xs text-stone-400">
                Crea un link monouso su misura con tariffa negoziata, eventuale sconto, colazioni e pagamento deposito immediato (Ksher / PayPal).
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
            Telegram: usa /booking nel Topic Booking Editor
          </span>
        </div>

        <form id="private-offer-admin-form" onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Room */}
            <div>
              <label htmlFor="po-room" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Sistemazione
              </label>
              <select
                id="po-room"
                value={accommodationId}
                onChange={e => handleRoomChange(Number(e.target.value))}
                className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {RESORT_ROOMS.map(r => (
                  <option key={r.octorateId} value={r.octorateId}>
                    {r.name} ({r.category})
                  </option>
                ))}
              </select>
            </div>

            {/* Guests */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="po-adults" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Adulti
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="po-adults"
                    type="number"
                    min={1}
                    max={12}
                    value={adults}
                    onChange={e => setAdults(Math.max(1, Number(e.target.value)))}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="po-children" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Bambini
                </label>
                <input
                  id="po-children"
                  type="number"
                  min={0}
                  max={8}
                  value={children}
                  onChange={e => setChildren(Math.max(0, Number(e.target.value)))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Dates */}
            <div>
              <label htmlFor="po-checkin" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Data di Arrivo (Check-in)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="po-checkin"
                  type="date"
                  required
                  value={checkIn}
                  onChange={e => setCheckIn(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
            <div>
              <label htmlFor="po-checkout" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Data di Partenza (Check-out)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="po-checkout"
                  type="date"
                  required
                  value={checkOut}
                  onChange={e => setCheckOut(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Guest Name & Email */}
            <div>
              <label htmlFor="po-guest-name" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Nome e Cognome Cliente
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="po-guest-name"
                  type="text"
                  required
                  placeholder="es. Andrea MITTAG"
                  value={guestName}
                  onChange={e => setGuestName(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
            <div>
              <label htmlFor="po-guest-email" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Email Cliente (per PDF conferma)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="po-guest-email"
                  type="email"
                  required
                  placeholder="es. cliente@email.com"
                  value={guestEmail}
                  onChange={e => setGuestEmail(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Pricing */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="po-base-price" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Prezzo Stanza / Notte (THB)
                </label>
                <input
                  id="po-base-price"
                  type="number"
                  min={1}
                  required
                  value={roomBaseNightly}
                  onChange={e => setRoomBaseNightly(Math.max(0, Number(e.target.value)))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="po-discount" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Sconto Stanza (%)
                </label>
                <input
                  id="po-discount"
                  type="number"
                  min={0}
                  max={100}
                  value={discountPercent}
                  onChange={e => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Breakfasts */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="po-bf-count" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Colazioni Incluse / Giorno
                </label>
                <div className="relative">
                  <Coffee className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="po-bf-count"
                    type="number"
                    min={0}
                    max={16}
                    value={breakfastCount}
                    onChange={e => setBreakfastCount(Math.max(0, Number(e.target.value)))}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="po-bf-price" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Prezzo / Colazione (THB)
                </label>
                <input
                  id="po-bf-price"
                  type="number"
                  min={0}
                  value={breakfastUnitPrice}
                  onChange={e => setBreakfastUnitPrice(Math.max(0, Number(e.target.value)))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Phone & Deposit % */}
            <div>
              <label htmlFor="po-guest-phone" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Telefono / WhatsApp (opzionale)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="po-guest-phone"
                  type="tel"
                  placeholder="Il cliente potrà inserirlo al pagamento"
                  value={guestPhone}
                  onChange={e => setGuestPhone(e.target.value)}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="po-deposit-pct" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Deposito (%)
                </label>
                <input
                  id="po-deposit-pct"
                  type="number"
                  min={1}
                  max={100}
                  value={depositPercent}
                  onChange={e => setDepositPercent(Math.min(100, Math.max(1, Number(e.target.value))))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="po-expires-days" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                  Scadenza Link (giorni)
                </label>
                <input
                  id="po-expires-days"
                  type="number"
                  min={1}
                  max={365}
                  value={expiresInDays}
                  onChange={e => setExpiresInDays(Math.min(365, Math.max(1, Number(e.target.value))))}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="po-notes" className="block text-xs font-bold text-stone-300 uppercase mb-1.5">
                Note Interne (opzionale)
              </label>
              <input
                id="po-notes"
                type="text"
                placeholder="es. Accordo diretto WhatsApp, overbooking recovery, ecc."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Live Summary & Generate Button */}
          <div className="lg:col-span-4 bg-stone-950 border border-stone-800 rounded-2xl p-5 flex flex-col justify-between space-y-5">
            <div className="space-y-3 text-sm">
              <h3 className="text-sm font-black uppercase tracking-wide text-emerald-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> Riepilogo Calcolo Live
              </h3>

              <div className="flex justify-between text-stone-300">
                <span>Soggiorno ({selectedRoom?.name})</span>
                <span className="font-bold text-white">{nights} notti</span>
              </div>
              <div className="flex justify-between text-stone-300">
                <span>
                  Camera ({discountedNightly.toLocaleString()} THB/notte
                  {discountPercent > 0 ? ` · -${discountPercent}%` : ''})
                </span>
                <span className="font-bold text-white">{roomTotal.toLocaleString()} THB</span>
              </div>
              {breakfastCount > 0 && (
                <div className="flex justify-between text-stone-300">
                  <span>
                    {breakfastCount} Colazioni × {breakfastUnitPrice} THB × {nights}g
                  </span>
                  <span className="font-bold text-white">{breakfastTotal.toLocaleString()} THB</span>
                </div>
              )}

              <div className="border-t border-stone-800 pt-3 flex justify-between text-base">
                <span className="font-bold text-stone-200">Totale Soggiorno</span>
                <span className="font-black text-white">{grandTotal.toLocaleString()} THB</span>
              </div>

              <div className="bg-emerald-950/50 border border-emerald-700/40 rounded-xl p-3 space-y-1">
                <div className="flex justify-between text-emerald-300 font-bold">
                  <span>Deposito ({depositPercent}%)</span>
                  <span>{depositAmount.toLocaleString()} THB</span>
                </div>
                <div className="flex justify-between text-xs text-emerald-400/80">
                  <span>Saldo all'arrivo</span>
                  <span>{balanceOnArrival.toLocaleString()} THB</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {errorMsg && (
                <div className="bg-red-950/60 border border-red-700/50 text-red-200 text-xs rounded-xl p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                id="po-generate-btn"
                type="submit"
                disabled={submitting}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black py-3 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-950/50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Generazione in corso...
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" /> Genera Link Privato
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Created Offer Banner */}
        {createdOffer && (
          <div className="mt-6 bg-emerald-950/40 border border-emerald-600/50 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-black text-emerald-300">
                ✅ Link privato pronto per {createdOffer.offer.guestName} ({createdOffer.offer.roomName})
              </p>
              <a
                href={createdOffer.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 hover:text-white underline"
              >
                Apri anteprima <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-[260px] bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-amber-300 select-all break-all">
                {createdOffer.url}
              </code>
              <button
                type="button"
                id="po-copy-created-link"
                onClick={() => handleCopy(createdOffer.url, 'created-link')}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer transition"
              >
                {copiedKey === 'created-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'created-link' ? 'Copiato!' : 'Copia Link'}
              </button>
              <button
                type="button"
                id="po-copy-created-wa"
                onClick={() =>
                  handleCopy(buildWhatsappMessage(createdOffer.offer, createdOffer.url), 'created-wa')
                }
                className="inline-flex items-center gap-1.5 bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer transition"
              >
                {copiedKey === 'created-wa' ? <Check className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}
                {copiedKey === 'created-wa' ? 'Messaggio Copiato!' : 'Copia Messaggio WhatsApp'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent Offers List */}
      <div className="bg-stone-900/90 border border-stone-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-black text-white">Storico Link Privati Generati</h3>
          <button
            type="button"
            id="po-refresh-list"
            onClick={fetchOffersList}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 px-3 py-1.5 rounded-xl cursor-pointer transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} /> Aggiorna
          </button>
        </div>

        {offers.length === 0 ? (
          <p className="text-xs text-stone-400 py-4">Nessuna offerta privata trovata.</p>
        ) : (
          <div className="space-y-2.5">
            {offers.map(item => {
              const url = buildOfferUrl(item.token);
              return (
                <div
                  key={item.token}
                  className="bg-stone-950/80 border border-stone-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${statusBadge(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                      <span className="text-sm font-bold text-white">{item.guestName}</span>
                      <span className="text-xs text-stone-400">({item.guestEmail})</span>
                    </div>
                    <p className="text-xs text-stone-400">
                      <strong className="text-stone-200">{item.roomName}</strong> · {item.checkIn} → {item.checkOut} (
                      {item.nights} notti) · Totale:{' '}
                      <strong className="text-amber-300">{item.totalAmount.toLocaleString()} THB</strong> · Deposito:{' '}
                      <strong className="text-emerald-300">{item.depositAmount.toLocaleString()} THB</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(url, `list-${item.token}`)}
                      className="inline-flex items-center gap-1 text-xs font-bold bg-stone-800 hover:bg-stone-700 text-stone-200 px-3 py-1.5 rounded-lg cursor-pointer transition"
                    >
                      {copiedKey === `list-${item.token}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === `list-${item.token}` ? 'Copiato' : 'Copia Link'}
                    </button>
                    {item.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleCancelOffer(item.token)}
                        className="inline-flex items-center gap-1 text-xs font-bold bg-red-950/60 hover:bg-red-900/60 text-red-300 border border-red-800/50 px-2.5 py-1.5 rounded-lg cursor-pointer transition"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Annulla
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
