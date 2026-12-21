import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Calendar,
  Users,
  CheckCircle2,
  Coffee,
  CreditCard,
  ShieldCheck,
  Sparkles,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Building2,
  Phone,
  Mail,
  User,
  Wind
} from "lucide-react";
import { fetchAccommodations, Accommodation } from "../data/accommodationsService";

interface PrivateOfferSegmentData {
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
  extraGuestNightly?: number;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount: number;
  breakfastUnitPrice: number;
  subtotal: number;
}

interface PrivateOfferData {
  token: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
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
  extraGuestNightly?: number;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount: number;
  breakfastUnitPrice: number;
  segments?: PrivateOfferSegmentData[];
  totalAmount: number;
  depositPercent: number;
  depositAmount: number;
  notes: string;
  status: "active" | "redeemed" | "expired" | "cancelled";
  expiresAt: string;
}

function formatDateDisplay(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default function PrivateOfferPage() {
  const { token } = useParams<{ token: string }>();
  const [offer, setOffer] = useState<PrivateOfferData | null>(null);
  const [roomInfo, setRoomInfo] = useState<Accommodation | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"ksher" | "paypal" | "bank_transfer">("ksher");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("booking");
    if (status === "failed") return "Payment was not completed. Please try again or choose another payment method.";
    if (status === "cancelled") return "Payment was cancelled. You can retry whenever you are ready.";
    return null;
  });
  const [bankTransferInfo, setBankTransferInfo] = useState<any | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) {
        setError("Invalid offer link.");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/private-offer?token=${encodeURIComponent(token)}`);
        const data = await res.json();
        if (!res.ok || !data?.offer) {
          throw new Error(data?.error || "Private offer not found.");
        }
        if (cancelled) return;

        const loadedOffer: PrivateOfferData = data.offer;
        setOffer(loadedOffer);
        setGuestName(loadedOffer.guestName);
        setGuestEmail(loadedOffer.guestEmail);
        setGuestPhone(loadedOffer.guestPhone || "");

        // Fetch matching accommodation photos & features
        try {
          const accs = await fetchAccommodations();
          const match = accs.find(
            (a) =>
              Number(a.id) === Number(loadedOffer.accommodationId) ||
              a.name.toLowerCase() === loadedOffer.roomName.toLowerCase()
          );
          if (!cancelled && match) {
            setRoomInfo(match);
          }
        } catch {
          // Non-blocking: offer still renders cleanly without gallery
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Unable to load offer.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <main id="private-offer-loading" className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-[#2d4a3e]">
          <Loader2 className="w-8 h-8 animate-spin" />
          <p className="text-sm font-medium">Loading your private reservation offer...</p>
        </div>
      </main>
    );
  }

  if (error || !offer) {
    return (
      <main id="private-offer-error" className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center border border-stone-200">
          <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-stone-900 mb-2">Offer Unavailable</h1>
          <p className="text-stone-600 text-sm mb-6">{error || "This private offer link is no longer valid."}</p>
          <a
            href="/village"
            className="inline-block bg-[#2d4a3e] text-white px-6 py-2.5 rounded-xl font-semibold text-sm hover:bg-[#233b31] transition"
          >
            Go to Flower Power Village
          </a>
        </div>
      </main>
    );
  }

  if (offer.status !== "active") {
    return (
      <main id="private-offer-inactive" className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center border border-stone-200">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-stone-900 mb-2">
            {offer.status === "redeemed" ? "Reservation Already Confirmed" : "Offer Expired"}
          </h1>
          <p className="text-stone-600 text-sm mb-6">
            {offer.status === "redeemed"
              ? "The deposit for this private offer has already been paid. A confirmation email has been sent to your address."
              : "This private offer link has expired. Please contact us on WhatsApp or email for a new link."}
          </p>
          <a
            href="/village"
            className="inline-block bg-[#2d4a3e] text-white px-6 py-2.5 rounded-xl font-semibold text-sm hover:bg-[#233b31] transition"
          >
            Visit Flower Power Village
          </a>
        </div>
      </main>
    );
  }

  const roomTotal = offer.roomDiscountedNightly * offer.nights;
  const extraGuestNightly = Number(offer.extraGuestNightly || 0);
  const extraGuestTotal = extraGuestNightly * offer.nights;
  const acNightly = offer.extraAC ? Number(offer.acNightlyPrice || 0) : 0;
  const acTotal = acNightly * offer.nights;
  const breakfastNightly = offer.breakfastCount * offer.breakfastUnitPrice;
  const breakfastTotal = breakfastNightly * offer.nights;
  const balanceDue = offer.totalAmount - offer.depositAmount;
  const processingRate = paymentMethod === "ksher" ? 0.04 : paymentMethod === "paypal" ? 0.10 : 0;
  const payableDeposit = Math.round(offer.depositAmount * (1 + processingRate));
  const photos = Array.isArray(roomInfo?.images) && roomInfo.images.length ? roomInfo.images : [];
  const featureList = Array.isArray(roomInfo?.features) && roomInfo.features.length
    ? roomInfo.features
    : ["Private Desk", "Private Balcony", "Hot Shower", "High-Speed WiFi"];

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!guestName.trim() || !guestEmail.trim() || !guestPhone.trim()) {
      setSubmitError("Please fill in your full name, email, and phone/WhatsApp number.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerToken: offer.token,
          accommodationId: offer.accommodationId,
          roomName: offer.roomName,
          checkIn: offer.checkIn,
          checkOut: offer.checkOut,
          guests: offer.adults + offer.children,
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          guestPhone: guestPhone.trim(),
          extraBreakfast: offer.breakfastCount > 0,
          extraAC: Boolean(offer.extraAC),
          paymentMethod,
          paymentChannel: paymentMethod === "ksher" ? "card" : undefined,
          lang: "EN",
          origin: window.location.origin
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Unable to start payment session.");
      }

      if (data.isBankTransfer) {
        setBankTransferInfo(data);
        setSubmitting(false);
        return;
      }

      if (data.url) {
        if (data.sessionId) {
          try {
            const pendingPayload = JSON.stringify({
              sessionId: data.sessionId,
              gateway: paymentMethod,
              offerToken: offer.token,
              replacesOctorateId: offer.replacesOctorateId || null,
              accommodationId: offer.accommodationId,
              accommodationName: offer.roomName,
              checkIn: offer.checkIn,
              checkOut: offer.checkOut,
              nights: offer.nights,
              guests: offer.adults + offer.children,
              guestName: guestName.trim(),
              guestEmail: guestEmail.trim(),
              guestPhone: guestPhone.trim(),
              extraBreakfast: offer.breakfastCount > 0,
              extraAC: Boolean(offer.extraAC),
              grandTotal: data.grandTotal ?? offer.totalAmount,
              depositAmount: data.depositAmount ?? payableDeposit,
              balanceDue: data.balanceDue ?? balanceDue,
              lang: "EN"
            });
            sessionStorage.setItem(`pending_booking_${data.sessionId}`, pendingPayload);
            localStorage.setItem(`pending_booking_${data.sessionId}`, pendingPayload);
            sessionStorage.setItem("latest_pending_booking", pendingPayload);
            localStorage.setItem("latest_pending_booking", pendingPayload);
          } catch {
            // Non-blocking: server-side Supabase store remains authoritative
          }
        }
        window.location.href = data.url;
      } else {
        throw new Error("Payment gateway URL missing.");
      }
    } catch (err: any) {
      setSubmitError(err.message || "Payment initialization failed.");
      setSubmitting(false);
    }
  };

  return (
    <main id="private-offer-page" className="min-h-screen bg-[#faf8f5] text-stone-900 pb-16">
      {/* Header */}
      <header className="bg-[#2d4a3e] text-white py-5 px-4 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/FP_04_-_LOGO_OFFICIAL_HD.png"
              alt="Flower Power Village"
              className="w-11 h-11 rounded-full bg-white p-0.5 object-contain"
            />
            <div>
              <p className="text-xs uppercase tracking-widest text-amber-300 font-bold">
                Flower Power Village · Koh Phayam
              </p>
              <h1 className="text-lg sm:text-xl font-extrabold">Private Reservation Offer</h1>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 bg-amber-400/20 border border-amber-300/40 text-amber-200 px-3 py-1 rounded-full text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" /> Reserved for {offer.guestName}
          </span>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left column: Accommodation + Offer Breakdown */}
        <section className="lg:col-span-7 space-y-5">
          {/* Room Gallery Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
            {photos.length > 0 && (
              <div className="relative h-64 sm:h-80 bg-stone-200">
                <img
                  src={photos[photoIndex]}
                  alt={`${offer.roomName} photo ${photoIndex + 1}`}
                  className="w-full h-full object-cover"
                />
                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      id="offer-photo-prev"
                      aria-label="Previous photo"
                      onClick={() => setPhotoIndex((p) => (p - 1 + photos.length) % photos.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white p-2 rounded-full transition"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      id="offer-photo-next"
                      aria-label="Next photo"
                      onClick={() => setPhotoIndex((p) => (p + 1) % photos.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white p-2 rounded-full transition"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span className="absolute bottom-3 right-3 bg-black/60 text-white text-xs px-2.5 py-1 rounded-full">
                      {photoIndex + 1} / {photos.length}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
                  {roomInfo?.category || "The Hub Guesthouse"}
                </span>
                <span className="text-xs font-semibold text-stone-500">
                  {offer.nights} Nights · {offer.adults} Adults{offer.children > 0 ? ` + ${offer.children} Children` : ""}
                </span>
              </div>

              <h2 className="text-2xl font-extrabold text-stone-900 mb-2">{offer.roomName}</h2>
              <p className="text-sm text-stone-600 leading-relaxed mb-4">
                {roomInfo?.description_en ||
                  "Comfortable accommodation at Flower Power Village with King-size bed, private desk, hot shower, balcony, shared kitchen access and high-speed WiFi."}
              </p>

              <div className="flex flex-wrap gap-2">
                {roomInfo?.beds && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-stone-100 text-stone-700 px-3 py-1.5 rounded-lg font-medium">
                    <BedDouble className="w-3.5 h-3.5 text-[#2d4a3e]" /> {roomInfo.beds}
                  </span>
                )}
                {featureList.map(
                  (feat) => (
                    <span
                      key={feat}
                      className="inline-flex items-center gap-1 text-xs bg-stone-100 text-stone-700 px-3 py-1.5 rounded-lg font-medium"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {feat}
                    </span>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Agreed Pricing Breakdown */}
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 p-5 sm:p-6">
            <h3 className="text-base font-bold text-stone-900 mb-4 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#2d4a3e]" /> Stay & Agreed Rate Summary
            </h3>

            <div className="grid grid-cols-2 gap-3 mb-5 bg-[#faf8f5] p-3.5 rounded-xl border border-stone-200/80 text-sm">
              <div>
                <p className="text-xs text-stone-500">Check-in</p>
                <p className="font-bold text-stone-900">{formatDateDisplay(offer.checkIn)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Check-out</p>
                <p className="font-bold text-stone-900">{formatDateDisplay(offer.checkOut)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Duration</p>
                <p className="font-bold text-stone-900">{offer.nights} Nights</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Guests</p>
                <p className="font-bold text-stone-900 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#2d4a3e]" />
                  {offer.adults} Adults{offer.children > 0 ? `, ${offer.children} Children` : ""}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              {offer.segments && offer.segments.length >= 2 ? (
                <>
                  {offer.segments.map((seg, idx) => {
                    const segRoomTotal = seg.roomDiscountedNightly * seg.nights;
                    const segBreakfastTotal = seg.breakfastCount * seg.breakfastUnitPrice * seg.nights;
                    return (
                      <div key={`${seg.accommodationId}-${idx}`} className="bg-[#faf8f5] border border-stone-200/80 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2d4a3e]">
                              Stay {idx + 1} of {offer.segments!.length}
                            </p>
                            <p className="font-bold text-stone-900">
                              {seg.roomName} ({seg.nights} nights)
                            </p>
                            <p className="text-xs text-stone-500">
                              {formatDateDisplay(seg.checkIn)} → {formatDateDisplay(seg.checkOut)}
                            </p>
                            <p className="text-xs text-emerald-700 font-medium mt-0.5">
                              <span className="line-through text-stone-400 mr-1.5">
                                {seg.roomBaseNightly.toLocaleString()} THB
                              </span>
                              {seg.roomDiscountedNightly.toLocaleString()} THB/night ({seg.discountPercent}% Website Discount)
                            </p>
                          </div>
                          <p className="font-bold text-stone-900 whitespace-nowrap">{segRoomTotal.toLocaleString()} THB</p>
                        </div>
                        {seg.breakfastCount > 0 && (
                          <div className="flex items-center justify-between gap-4 text-xs text-stone-600 pt-1.5 border-t border-stone-200/70">
                            <span className="flex items-center gap-1.5">
                              <Coffee className="w-3.5 h-3.5 text-amber-600" />
                              {seg.breakfastCount} Breakfasts/day × {seg.nights} mornings ({seg.breakfastUnitPrice.toLocaleString()} THB, no discount)
                            </span>
                            <span className="font-semibold text-stone-800 whitespace-nowrap">{segBreakfastTotal.toLocaleString()} THB</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex items-center justify-between gap-4 text-xs text-stone-500 px-1">
                    <span className="flex items-center gap-1.5">
                      <Wind className="w-3.5 h-3.5 text-stone-400" />
                      Air Conditioning
                    </span>
                    <span className="font-medium text-stone-600">Not included (available upon request)</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold text-stone-900">
                        {offer.roomName} ({offer.nights} nights)
                      </p>
                      <p className="text-xs text-emerald-700 font-medium">
                        <span className="line-through text-stone-400 mr-1.5">
                          {offer.roomBaseNightly.toLocaleString()} THB
                        </span>
                        {offer.roomDiscountedNightly.toLocaleString()} THB/night ({offer.discountPercent}% Website Discount)
                      </p>
                    </div>
                    <p className="font-bold text-stone-900 whitespace-nowrap">{roomTotal.toLocaleString()} THB</p>
                  </div>

                  {extraGuestTotal > 0 && (
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-stone-900 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-[#2d4a3e]" />
                          Extra Guests ({offer.nights} nights)
                        </p>
                        <p className="text-xs text-stone-500">
                          {extraGuestNightly.toLocaleString()} THB/night
                        </p>
                      </div>
                      <p className="font-bold text-stone-900 whitespace-nowrap">{extraGuestTotal.toLocaleString()} THB</p>
                    </div>
                  )}

                  {offer.extraAC && acTotal > 0 && (
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-stone-900 flex items-center gap-1.5">
                          <Wind className="w-4 h-4 text-sky-600" />
                          Air Conditioning Included ({offer.nights} nights)
                        </p>
                        <p className="text-xs text-stone-500">
                          {acNightly.toLocaleString()} THB/night
                        </p>
                      </div>
                      <p className="font-bold text-stone-900 whitespace-nowrap">{acTotal.toLocaleString()} THB</p>
                    </div>
                  )}

                  {offer.breakfastCount > 0 && (
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-stone-900 flex items-center gap-1.5">
                          <Coffee className="w-4 h-4 text-amber-600" />
                          {offer.breakfastCount} Breakfasts Included ({offer.nights} mornings)
                        </p>
                        <p className="text-xs text-stone-500">
                          Special rate: {offer.breakfastUnitPrice.toLocaleString()} THB per breakfast ({breakfastNightly.toLocaleString()} THB/day)
                        </p>
                      </div>
                      <p className="font-bold text-stone-900 whitespace-nowrap">{breakfastTotal.toLocaleString()} THB</p>
                    </div>
                  )}
                </>
              )}

              <div className="border-t border-stone-200 pt-3 flex items-center justify-between text-base">
                <span className="font-bold text-stone-900">Total Stay</span>
                <span className="font-extrabold text-stone-900">{offer.totalAmount.toLocaleString()} THB</span>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold text-emerald-900">
                    Deposit Due Now ({offer.depositPercent}%)
                  </span>
                  <span className="font-extrabold text-emerald-900">
                    {offer.depositAmount.toLocaleString()} THB
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-emerald-800">
                  <span>Balance due upon arrival</span>
                  <span className="font-semibold">{balanceDue.toLocaleString()} THB</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right column: Guest Info & Payment Gateway */}
        <section className="lg:col-span-5">
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 p-5 sm:p-6 sticky top-6">
            <h3 className="text-lg font-extrabold text-stone-900 mb-1">Confirm & Pay Deposit</h3>
            <p className="text-xs text-stone-500 mb-5">
              Confirmation PDF will be sent immediately to your email after payment.
            </p>

            {bankTransferInfo ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2 text-sm">
                <p className="font-bold text-amber-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4" /> Bank Transfer Selected
                </p>
                <p className="text-amber-800 text-xs">
                  Reference: <strong>{bankTransferInfo.sessionId}</strong>
                </p>
                <p className="text-amber-800 text-xs">
                  Deposit Amount: <strong>{bankTransferInfo.depositAmount?.toLocaleString()} THB</strong>
                </p>
                <p className="text-amber-800 text-xs">
                  Please send your transfer slip via WhatsApp or email to confirm your booking.
                </p>
              </div>
            ) : (
              <form id="private-offer-checkout-form" onSubmit={handleCheckout} className="space-y-4">
                <div>
                  <label htmlFor="offer-guest-name" className="block text-xs font-semibold text-stone-700 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="offer-guest-name"
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2d4a3e]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="offer-guest-email" className="block text-xs font-semibold text-stone-700 mb-1">
                    Email for Confirmation
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="offer-guest-email"
                      type="email"
                      required
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2d4a3e]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="offer-guest-phone" className="block text-xs font-semibold text-stone-700 mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="offer-guest-phone"
                      type="tel"
                      required
                      placeholder="+49 ... / WhatsApp"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2d4a3e]"
                    />
                  </div>
                </div>

                <div>
                  <p className="block text-xs font-semibold text-stone-700 mb-2">Payment Method</p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      id="offer-pay-ksher"
                      onClick={() => setPaymentMethod("ksher")}
                      className={`w-full text-left p-3 rounded-xl border text-sm transition flex items-center justify-between ${
                        paymentMethod === "ksher"
                          ? "border-[#2d4a3e] bg-emerald-50/60 ring-1 ring-[#2d4a3e]"
                          : "border-stone-200 hover:border-stone-300"
                      }`}
                    >
                      <span className="font-semibold text-stone-900 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-[#2d4a3e]" />
                        Card / PromptPay (Ksher)
                      </span>
                      <span className="text-xs text-stone-500">+4% fee</span>
                    </button>

                    <button
                      type="button"
                      id="offer-pay-paypal"
                      onClick={() => setPaymentMethod("paypal")}
                      className={`w-full text-left p-3 rounded-xl border text-sm transition flex items-center justify-between ${
                        paymentMethod === "paypal"
                          ? "border-[#2d4a3e] bg-emerald-50/60 ring-1 ring-[#2d4a3e]"
                          : "border-stone-200 hover:border-stone-300"
                      }`}
                    >
                      <span className="font-semibold text-stone-900">PayPal</span>
                      <span className="text-xs text-stone-500">+10% fee</span>
                    </button>
                  </div>
                </div>

                <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-600">Payable Deposit Now</span>
                    <span className="text-lg font-extrabold text-[#2d4a3e]">
                      {payableDeposit.toLocaleString()} THB
                    </span>
                  </div>
                </div>

                {submitError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl p-3">
                    {submitError}
                  </div>
                )}

                <button
                  id="offer-confirm-pay-btn"
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#2d4a3e] hover:bg-[#233b31] disabled:opacity-60 text-white font-bold py-3.5 px-4 rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Redirecting to Payment Gateway...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" /> Confirm & Pay {payableDeposit.toLocaleString()} THB
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
