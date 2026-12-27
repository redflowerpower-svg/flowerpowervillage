import { VercelRequest, VercelResponse } from "@vercel/node";
import { stripe } from "../_helpers/stripe.js";
import { generateConfirmationPDF } from "../_helpers/booking-confirmation.js";
import { getPendingBookingAsync } from "../_helpers/pending-bookings.js";
import { ALL_OCTORATE_STRUCTURE_IDS } from "../_helpers/octorate-structures.js";
import { createClient } from "@supabase/supabase-js";
import { CACHE_KEY_BOOKINGS_MASTER, MasterBookingsCachePayload, readCacheRow } from "../_helpers/octorate-cache.js";
import { octorateFetch } from "../_helpers/octorate-fetch.js";

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null as any;

const OCTORATE_STRUCTURE_ID = process.env.VITE_OCTORATE_STRUCTURE_ID || "366879";

export async function handleDownloadConfirmation(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { session_id, octorate_id } = req.query;
  if (!session_id || typeof session_id !== "string") {
    return res.status(400).json({ error: "Missing or invalid session_id parameter" });
  }

  const rawOrigin = req.headers?.origin || req.headers?.referer || "https://flowerpower-phayam.com";
  const websiteUrl = Array.isArray(rawOrigin) ? rawOrigin[0] : String(rawOrigin).split("?")[0].replace(/\/$/, "");

  try {
    const isKsher = session_id.startsWith("FPBK") || !session_id.startsWith("cs_");

    if (isKsher) {
      let octorateReservationId = (typeof octorate_id === "string" && octorate_id.trim()) ? octorate_id.trim() : null;
      let metadata: Record<string, any> = {};

      // 1. Controllo preventivo nella cache Supabase `bookings_master_v1` (0 chiamate Octorate!), fallback live solo se assente
      try {
        let octResData: any = null;
        const cachedBookings = await readCacheRow<MasterBookingsCachePayload>(supabase, CACHE_KEY_BOOKINGS_MASTER);
        if (cachedBookings?.payload?.data) {
          octResData = cachedBookings.payload.data.find((item: any) =>
            (octorateReservationId && String(item.id) === String(octorateReservationId)) ||
            (item.refer && String(item.refer).includes(session_id)) ||
            (item.channelRefer && String(item.channelRefer).includes(session_id))
          ) || null;
        }

        const { data: tokenData } = !octResData
          ? await supabase
              .from("octorate_tokens")
              .select("access_token")
              .eq("id", "singleton")
              .maybeSingle()
          : { data: null };

        const accessToken = tokenData?.access_token;
        if (!octResData && accessToken) {
          if (octorateReservationId && /^\d+$/.test(octorateReservationId)) {
            for (const sId of ALL_OCTORATE_STRUCTURE_IDS) {
              const singleRes = await octorateFetch(
                `https://api.octorate.com/connect/rest/v1/reservation/${sId}/${octorateReservationId}`,
                {
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    Accept: "application/json"
                  }
                },
                { supabaseAdmin: supabase, caller: "download-confirmation", priority: "normal" }
              );
              if (singleRes.ok) {
                octResData = await singleRes.json();
                break;
              }
            }
          }

          if (!octResData) {
            const startDate = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
            const endDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
            for (const sId of ALL_OCTORATE_STRUCTURE_IDS) {
              const listRes = await octorateFetch(
                `https://api.octorate.com/connect/rest/v1/reservation/${sId}?type=STAY&startDate=${startDate}&endDate=${endDate}&size=50&page=0`,
                {
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    Accept: "application/json"
                  }
                },
                { supabaseAdmin: supabase, caller: "download-confirmation:search", priority: "low" }
              );
              if (listRes.ok) {
                const listJson = await listRes.json();
                const items = Array.isArray(listJson) ? listJson : (listJson.data || []);
                octResData = items.find((item: any) =>
                  (item.refer && item.refer.includes(session_id)) ||
                  (item.channelRefer && item.channelRefer.includes(session_id)) ||
                  (item.privateNotes && item.privateNotes.includes(session_id)) ||
                  (octorateReservationId && String(item.id) === String(octorateReservationId))
                );
                if (octResData) break;
              }
            }
          }
        }

        if (octResData) {
            octorateReservationId = String(octResData.id || octorateReservationId || "");
            const cached = await getPendingBookingAsync(session_id, supabase);
            const guestObj = (octResData.guests && octResData.guests[0]) || {};
            const guestName = octResData.guestsList ||
                              guestObj.customerName ||
                              `${guestObj.givenName || octResData.firstName || ""} ${guestObj.familyName || octResData.lastName || ""}`.trim() ||
                              cached?.guestName ||
                              "Guest";
            const guestEmail = octResData.guestMailAddress || guestObj.email || cached?.guestEmail || "";
            const guestPhone = guestObj.phone || cached?.guestPhone || "";
            const checkIn = (octResData.checkin || "").slice(0, 10) || cached?.checkIn || "";
            const checkOut = (octResData.checkout || "").slice(0, 10) || cached?.checkOut || "";
            const nights = (checkIn && checkOut)
              ? Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)))
              : Number(cached?.nights || 1);
            const grandTotal = Number(octResData.totalGross || cached?.grandTotal || 0);
            const depositAmount = Number(octResData.totalPaid || cached?.depositAmount || Math.round(grandTotal * 0.3));
            const balanceDue = Number(grandTotal - depositAmount);

            metadata = {
              accommodationId: octResData.product || cached?.accommodationId || undefined,
              guestName,
              guestEmail,
              guestPhone,
              accommodationName: cached?.accommodationName || octResData.roomName || "Flower Power Village",
              roomName: cached?.accommodationName || octResData.roomName || "Flower Power Village",
              checkIn,
              checkOut,
              nights: String(nights),
              guests: String(octResData.totalGuest || cached?.guests || 1),
              grandTotal: String(grandTotal),
              totalPrice: String(grandTotal),
              depositAmount: String(depositAmount),
              depositPaid: String(depositAmount),
              balanceDue: String(balanceDue),
              extraBreakfast: cached ? String(cached.extraBreakfast) : undefined,
              extraAC: cached ? String(cached.extraAC) : undefined,
              promoCode: cached?.promoCode || "",
              discountAmount: cached ? String(cached.discountAmount || 0) : undefined,
              lang: cached?.lang || "EN",
              gateway: "ksher",
              stripeSessionId: session_id
            };
          }
      } catch (octErr) {
        console.warn("[Download API] Octorate live fetch fallback notice:", octErr);
      }

      // 2. Fallback to persistent Supabase / in-memory pending booking if Octorate data was missing
      if (!metadata.guestName || !metadata.checkIn) {
        const cached = await getPendingBookingAsync(session_id, supabase);
        if (cached) {
          if (cached.octorateReservationId && (!octorateReservationId || octorateReservationId.startsWith("KSHER-"))) {
            octorateReservationId = cached.octorateReservationId;
          }
          metadata = {
            accommodationId: cached.accommodationId,
            guestName: cached.guestName,
            guestEmail: cached.guestEmail,
            guestPhone: cached.guestPhone,
            accommodationName: cached.accommodationName,
            roomName: cached.accommodationName,
            checkIn: cached.checkIn,
            checkOut: cached.checkOut,
            nights: String(cached.nights || 1),
            guests: String(cached.guests || 1),
            grandTotal: String(cached.grandTotal || 0),
            totalPrice: String(cached.grandTotal || 0),
            depositAmount: String(cached.depositAmount || 0),
            depositPaid: String(cached.depositAmount || 0),
            balanceDue: String(cached.balanceDue || 0),
            extraBreakfast: String(cached.extraBreakfast),
            extraAC: String(cached.extraAC),
            promoCode: cached.promoCode || "",
            discountAmount: String(cached.discountAmount || 0),
            lang: cached.lang || "EN",
            gateway: "ksher",
            stripeSessionId: session_id
          };
        }
      }

      // 3. Failsafe minimum metadata
      if (!metadata.guestName) {
        metadata = {
          guestName: "Guest",
          guestEmail: "",
          guestPhone: "",
          accommodationName: "Flower Power Village",
          roomName: "Flower Power Village",
          checkIn: new Date().toISOString().slice(0, 10),
          checkOut: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
          nights: "1",
          guests: "1",
          grandTotal: "0",
          totalPrice: "0",
          depositAmount: "0",
          depositPaid: "0",
          balanceDue: "0",
          gateway: "ksher",
          stripeSessionId: session_id
        };
      }

      // 4. Generate PDF confirmation buffer
      const pdfBuffer = await generateConfirmationPDF(metadata, octorateReservationId, websiteUrl);

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="Flower_Power_Booking_${octorateReservationId || session_id.substring(0, 10)}.pdf"`
      );
      return res.status(200).send(pdfBuffer);
    }

    // 2. STRIPE CHECKOUT SESSION RETRIEVAL
    const session = await stripe.checkout.sessions.retrieve(session_id);

    if (session.payment_status !== "paid") {
      return res.status(400).json({
        error: "Reservation is not confirmed (session unpaid)",
        status: session.payment_status
      });
    }

    const metadata = session.metadata || {};
    if (!metadata.accommodationId || !metadata.checkIn || !metadata.checkOut || !metadata.guestName) {
      return res.status(422).json({
        error: "Session paid but booking metadata is incomplete or missing in Stripe session",
        metadata: session.metadata
      });
    }

    const stripeWebsiteUrl = session.success_url ? new URL(session.success_url).origin : websiteUrl;
    const octorateReservationId = metadata.octorateReservationId || null;

    const pdfBuffer = await generateConfirmationPDF(metadata, octorateReservationId, stripeWebsiteUrl);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Flower_Power_Booking_${octorateReservationId || session_id.substring(0, 10)}.pdf"`
    );
    return res.status(200).send(pdfBuffer);
  } catch (error: any) {
    console.error("[Download API] PDF generation failed:", error);
    return res.status(500).json({ error: error.message || "Failed to download booking confirmation" });
  }
}
