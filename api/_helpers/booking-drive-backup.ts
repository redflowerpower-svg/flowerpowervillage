/**
 * Real-time & permanent Google Drive backup for every website booking.
 * Root folder on Google Drive: `Flower Power Village Reservations / YYYY-MM /`
 *
 * Non-blocking by design: any Drive error is logged and swallowed so checkout
 * and booking confirmation flows are never interrupted.
 */

import { createClient } from "@supabase/supabase-js";
import { ensureGoogleDriveFolderPath, upsertFileToGoogleDrive } from "./google-drive.js";
import type { PendingBookingRecord } from "./pending-bookings.js";

export const DRIVE_RESERVATIONS_ROOT = "Flower Power Village Reservations";

function getDefaultSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  return url && key ? createClient(url, key) : null;
}

function formatBangkokDate(tsMs: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(tsMs));
}

function formatBangkokDateTime(tsMs: number): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date(tsMs));
}

function sanitizeFilenamePart(value: string, fallback: string): string {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return cleaned || fallback;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildBookingDriveFileName(record: PendingBookingRecord, ext: "json" | "pdf" = "json"): string {
  const createdMs = Number(record.createdAt || Date.now());
  const dateStr = formatBangkokDate(createdMs);
  const sessionSafe = sanitizeFilenamePart(record.sessionId, "BOOKING");
  const guestSafe = sanitizeFilenamePart(record.guestName, "Guest");
  const roomSafe = sanitizeFilenamePart(record.accommodationName, `Room_${record.accommodationId || "0"}`);
  return `${dateStr}_${sessionSafe}_${guestSafe}_${roomSafe}.${ext}`;
}

/**
 * Uploads the official confirmation PDF (the same PDF downloadable right after payment)
 * into `Flower Power Village Reservations / YYYY-MM /` on Google Drive.
 */
export async function backupBookingPdfToGoogleDrive(
  record: PendingBookingRecord,
  pdfBuffer: Buffer
): Promise<{ folderUrl?: string; fileId?: string } | null> {
  try {
    if (!record?.sessionId || !pdfBuffer?.length) return null;
    const createdMs = Number(record.createdAt || Date.now());
    const yearMonth = formatBangkokDate(createdMs).slice(0, 7);
    const folderId = await ensureGoogleDriveFolderPath([DRIVE_RESERVATIONS_ROOT, yearMonth]);
    const fileName = buildBookingDriveFileName({ ...record, createdAt: createdMs }, "pdf");

    const uploadRes = await upsertFileToGoogleDrive({
      fileName,
      mimeType: "application/pdf",
      buffer: pdfBuffer,
      folderId
    });

    return {
      folderUrl: `https://drive.google.com/drive/folders/${folderId}`,
      fileId: uploadRes.id
    };
  } catch (err: any) {
    console.warn(`[DriveBookingBackup] PDF backup warning for ${record?.sessionId}:`, err?.message || err);
    return null;
  }
}

/**
 * Rebuilds and uploads `Registro_Prenotazioni_YYYY-MM.csv` to Google Drive
 * from all `pending_booking_*` rows in Supabase for that Bangkok month.
 */
export async function syncMonthlyReservationsCsvToGoogleDrive(
  yearMonth: string,
  supabaseAdmin?: any,
  targetFolderId?: string
): Promise<{ fileId?: string; folderUrl?: string } | null> {
  try {
    const client = supabaseAdmin || getDefaultSupabaseAdmin();
    if (!client) return null;

    const { data: kvRows, error } = await client
      .from("telegram_config")
      .select("id, bot_token, chat_id, updated_at")
      .like("id", "pending_booking_%");

    if (error || !Array.isArray(kvRows)) {
      console.warn("[DriveBookingBackup] Could not read pending_booking_* from Supabase:", error?.message);
      return null;
    }

    const monthlyRecords: PendingBookingRecord[] = [];
    for (const row of kvRows) {
      if (!row?.bot_token) continue;
      try {
        const parsed = JSON.parse(row.bot_token) as PendingBookingRecord;
        if (!parsed?.sessionId) continue;
        const createdMs = Number(parsed.createdAt || Date.parse(row.updated_at || "") || Date.now());
        const ym = formatBangkokDate(createdMs).slice(0, 7);
        if (ym === yearMonth) {
          monthlyRecords.push({ ...parsed, createdAt: createdMs });
        }
      } catch {
        // Ignore malformed JSON rows
      }
    }

    monthlyRecords.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    const headers = [
      "CreatedAt_BKK",
      "Status",
      "SessionId",
      "OctorateId",
      "Gateway",
      "GuestName",
      "GuestEmail",
      "GuestPhone",
      "Accommodation",
      "CheckIn",
      "CheckOut",
      "Nights",
      "Guests",
      "DepositTHB",
      "GrandTotalTHB",
      "BalanceDueTHB",
      "EmailSent",
      "OctorateError"
    ];

    const lines = [headers.join(",")];
    for (const rec of monthlyRecords) {
      const rowValues = [
        formatBangkokDateTime(Number(rec.createdAt || Date.now())),
        rec.status || "pending",
        rec.sessionId,
        rec.octorateReservationId || "",
        rec.gateway || "ksher",
        rec.guestName || "",
        rec.guestEmail || "",
        rec.guestPhone || "",
        rec.accommodationName || `#${rec.accommodationId || ""}`,
        rec.checkIn || "",
        rec.checkOut || "",
        rec.nights ?? "",
        rec.guests ?? "",
        rec.depositAmount ?? 0,
        rec.grandTotal ?? 0,
        rec.balanceDue ?? 0,
        rec.emailSent ? "YES" : "NO",
        rec.octorateError || ""
      ];
      lines.push(rowValues.map(escapeCsvCell).join(","));
    }

    const folderId =
      targetFolderId || (await ensureGoogleDriveFolderPath([DRIVE_RESERVATIONS_ROOT, yearMonth]));
    const csvContent = "\uFEFF" + lines.join("\r\n");

    const uploadRes = await upsertFileToGoogleDrive({
      fileName: `Registro_Prenotazioni_${yearMonth}.csv`,
      mimeType: "text/csv; charset=utf-8",
      buffer: Buffer.from(csvContent, "utf8"),
      folderId
    });

    return {
      fileId: uploadRes.id,
      folderUrl: `https://drive.google.com/drive/folders/${folderId}`
    };
  } catch (err: any) {
    console.warn("[DriveBookingBackup] Monthly CSV sync warning:", err?.message || err);
    return null;
  }
}

/**
 * Saves or updates a single booking JSON snapshot + refreshes the monthly CSV ledger
 * inside `Flower Power Village Reservations / YYYY-MM /` on Google Drive.
 */
export async function backupBookingToGoogleDrive(
  record: PendingBookingRecord,
  supabaseAdmin?: any
): Promise<{ folderUrl?: string; fileId?: string; csvFileId?: string } | null> {
  try {
    if (!record?.sessionId) return null;

    const createdMs = Number(record.createdAt || Date.now());
    const updatedMs = Number(record.updatedAt || Date.now());
    const yearMonth = formatBangkokDate(createdMs).slice(0, 7);

    const folderId = await ensureGoogleDriveFolderPath([DRIVE_RESERVATIONS_ROOT, yearMonth]);
    const fileName = buildBookingDriveFileName({ ...record, createdAt: createdMs });

    const snapshot = {
      sessionId: record.sessionId,
      gateway: record.gateway,
      status: record.status || "pending",
      octorateReservationId: record.octorateReservationId || null,
      octorateStructureId: record.octorateStructureId || null,
      octorateError: record.octorateError || null,
      guestName: record.guestName,
      guestEmail: record.guestEmail,
      guestPhone: record.guestPhone,
      accommodationId: record.accommodationId,
      accommodationName: record.accommodationName,
      checkIn: record.checkIn,
      checkOut: record.checkOut,
      nights: record.nights,
      guests: record.guests,
      extraBreakfast: Boolean(record.extraBreakfast),
      extraAC: Boolean(record.extraAC),
      acType: record.acType || null,
      acPricePerNight: record.acPricePerNight ?? null,
      acTotal: record.acTotal ?? null,
      depositAmount: record.depositAmount,
      grandTotal: record.grandTotal,
      balanceDue: record.balanceDue,
      promoCode: record.promoCode || null,
      discountType: record.discountType || null,
      discountValue: record.discountValue ?? null,
      discountAmount: record.discountAmount ?? 0,
      emailSent: Boolean(record.emailSent),
      lang: record.lang || "EN",
      origin: record.origin || null,
      createdAtBkk: formatBangkokDateTime(createdMs),
      updatedAtBkk: formatBangkokDateTime(updatedMs),
      createdAtIso: new Date(createdMs).toISOString(),
      updatedAtIso: new Date(updatedMs).toISOString()
    };

    const jsonUpload = await upsertFileToGoogleDrive({
      fileName,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(snapshot, null, 2), "utf8"),
      folderId
    });

    const csvResult = await syncMonthlyReservationsCsvToGoogleDrive(
      yearMonth,
      supabaseAdmin,
      folderId
    );

    return {
      folderUrl: `https://drive.google.com/drive/folders/${folderId}`,
      fileId: jsonUpload.id,
      csvFileId: csvResult?.fileId
    };
  } catch (err: any) {
    console.warn(`[DriveBookingBackup] Backup warning for ${record?.sessionId}:`, err?.message || err);
    return null;
  }
}
