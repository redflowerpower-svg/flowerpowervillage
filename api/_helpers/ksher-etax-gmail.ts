// pdfjs-dist is loaded lazily inside parseKsherEtaxPdfBuffer to avoid Vercel serverless worker/init issues

export interface GmailKsherConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export interface KsherEtaxPdfDocument {
  messageId: string;
  emailDate: string;
  subject: string;
  fileName: string;
  documentNo: string;
  documentType: "tax_invoice" | "credit_note";
  issueDateISO: string;
  transAmount: number;
  commission: number;
  vat: number;
  feeWithVat: number;
  creditAmount: number;
  withholdingTax: number;
  buffer: Buffer;
}

export interface KsherEtaxFetchResult {
  configured: boolean;
  receipts: KsherEtaxPdfDocument[];
  totals: {
    gross: number;
    commission: number;
    vat: number;
    feeWithVat: number;
    net: number;
    withholdingTax: number;
  };
  warnings: string[];
}

function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (isNaN(d.getTime())) return dateISO;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function toGmailSlashDate(dateISO: string): string {
  return dateISO.replace(/-/g, "/");
}

function decodeBase64UrlToBuffer(b64url: string): Buffer {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(b64, "base64");
}

function parseNumberToken(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Retrieves Gmail OAuth credentials for redflowerpower@gmail.com from env or Supabase `telegram_config` (`id = 'gmail_ksher'`).
 */
export async function getGmailKsherConfig(supabaseAdmin?: any): Promise<GmailKsherConfig> {
  let clientId =
    process.env.GMAIL_KSHER_CLIENT_ID ||
    process.env.GOOGLE_DRIVE_CLIENT_ID ||
    process.env.GOOGLE_CLIENT_ID ||
    "";
  let clientSecret =
    process.env.GMAIL_KSHER_CLIENT_SECRET ||
    process.env.GOOGLE_DRIVE_CLIENT_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    "";
  let refreshToken = process.env.GMAIL_KSHER_REFRESH_TOKEN || "";

  if ((!clientId || !clientSecret || !refreshToken) && supabaseAdmin) {
    try {
      const { data: gmailRow } = await supabaseAdmin
        .from("telegram_config")
        .select("bot_token, chat_id")
        .eq("id", "gmail_ksher")
        .maybeSingle();

      if (gmailRow) {
        if (!refreshToken && gmailRow.bot_token) refreshToken = gmailRow.bot_token;
        if (gmailRow.chat_id) {
          try {
            const parsed = JSON.parse(gmailRow.chat_id);
            if (!clientId && parsed.client_id) clientId = parsed.client_id;
            if (!clientSecret && parsed.client_secret) clientSecret = parsed.client_secret;
            if (!refreshToken && parsed.refresh_token) refreshToken = parsed.refresh_token;
          } catch {
            // chat_id may store plain email label
          }
        }
      }

      if (!clientId || !clientSecret) {
        const { data: driveRow } = await supabaseAdmin
          .from("telegram_config")
          .select("chat_id")
          .eq("id", "google_drive")
          .maybeSingle();
        if (driveRow?.chat_id) {
          try {
            const parsed = JSON.parse(driveRow.chat_id);
            if (!clientId && parsed.client_id) clientId = parsed.client_id;
            if (!clientSecret && parsed.client_secret) clientSecret = parsed.client_secret;
          } catch {
            // ignore non-JSON
          }
        }
      }
    } catch (e) {
      console.warn("[GmailKsher] Error reading config from Supabase:", e);
    }
  }

  return { clientId, clientSecret, refreshToken };
}

async function getGmailAccessToken(config: GmailKsherConfig): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Gmail OAuth refresh failed: ${JSON.stringify(data)}`);
  }
  return data.access_token;
}

/**
 * Extracts Ksher e-Tax invoice metadata and GrandTotal amounts from a PDF Buffer.
 */
export async function parseKsherEtaxPdfBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{
  documentNo: string;
  documentType: "tax_invoice" | "credit_note";
  issueDateISO: string;
  transAmount: number;
  commission: number;
  vat: number;
  feeWithVat: number;
  creditAmount: number;
  withholdingTax: number;
}> {
  const isCreditNoteDefault = /^CN-/i.test(fileName) || fileName.includes("CN-KC-");
  const docNoMatchDefault = fileName.match(/((?:CN-)?KC-[A-Z0-9-]+)/i);
  const fnDateMatchDefault = fileName.match(/^(\d{4})(\d{2})(\d{2})_/);
  const defaultIssueDate = fnDateMatchDefault
    ? `${fnDateMatchDefault[1]}-${fnDateMatchDefault[2]}-${fnDateMatchDefault[3]}`
    : "";

  let tokens: string[] = [];
  try {
    const pdfjsLib: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
    try {
      await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    } catch {
      // ignore if worker already registered
    }
    const uint8 = new Uint8Array(buffer);
    const doc = await pdfjsLib.getDocument({
      data: uint8,
      useWorkerFetch: false,
      isEvalSupported: false,
      verbosity: 0
    }).promise;

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      for (const item of tc.items as any[]) {
        const s = String(item?.str || "").trim();
        if (s) tokens.push(s);
      }
    }
  } catch (pdfErr: any) {
    console.warn("[GmailKsher] PDF text extraction fallback for", fileName, pdfErr?.message || pdfErr);
    return {
      documentNo: docNoMatchDefault ? docNoMatchDefault[1] : fileName.replace(/\.pdf$/i, ""),
      documentType: isCreditNoteDefault ? "credit_note" : "tax_invoice",
      issueDateISO: defaultIssueDate,
      transAmount: 0,
      commission: 0,
      vat: 0,
      feeWithVat: 0,
      creditAmount: 0,
      withholdingTax: 0
    };
  }

  const fullText = tokens.join(" ");
  const isCreditNote =
    isCreditNoteDefault ||
    fullText.includes("ใบลดหนี้") ||
    fullText.toLowerCase().includes("credit note");

  const docNoMatch =
    fullText.match(/\b((?:CN-)?KC-[A-Z0-9-]+)\b/i) ||
    docNoMatchDefault;
  const documentNo = docNoMatch ? docNoMatch[1] : fileName.replace(/\.pdf$/i, "");

  let issueDateISO = defaultIssueDate;
  if (!issueDateISO) {
    const textDateMatch = fullText.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
    if (textDateMatch) {
      issueDateISO = `${textDateMatch[3]}-${textDateMatch[2]}-${textDateMatch[1]}`;
    }
  }

  let transAmount = 0;
  let commission = 0;
  let vat = 0;
  let creditAmount = 0;
  let withholdingTax = 0;

  const grandIdx = tokens.findIndex((t) => /GrandTotal|จำนวนเงินรวมทั้งสิ้น/i.test(t));
  if (grandIdx !== -1) {
    const nums: number[] = [];
    for (let i = grandIdx + 1; i < Math.min(tokens.length, grandIdx + 16); i++) {
      const parsed = parseNumberToken(tokens[i]);
      if (parsed !== null) {
        nums.push(parsed);
        if (nums.length >= 5) break;
      }
    }
    if (nums.length >= 4) {
      transAmount = round2(nums[0]);
      commission = round2(nums[1]);
      vat = round2(nums[2]);
      creditAmount = round2(nums[3]);
      if (nums.length >= 5) withholdingTax = round2(nums[4]);
    }
  }

  return {
    documentNo,
    documentType: isCreditNote ? "credit_note" : "tax_invoice",
    issueDateISO,
    transAmount,
    commission,
    vat,
    feeWithVat: round2(commission + vat),
    creditAmount,
    withholdingTax
  };
}

function collectPdfParts(part: any, out: Array<{ filename: string; attachmentId: string }>) {
  if (!part) return;
  if (part.filename && /\.pdf$/i.test(part.filename) && part.body?.attachmentId) {
    out.push({ filename: String(part.filename), attachmentId: String(part.body.attachmentId) });
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      collectPdfParts(child, out);
    }
  }
}

/**
 * Fetches all Ksher e-Tax PDF receipts from `redflowerpower@gmail.com` whose issue date falls within `[dateFrom, dateTo]`.
 */
export async function fetchKsherEtaxPdfsForRange(
  dateFrom: string,
  dateTo: string,
  supabaseAdmin?: any
): Promise<KsherEtaxFetchResult> {
  const warnings: string[] = [];
  const config = await getGmailKsherConfig(supabaseAdmin);

  if (!config.refreshToken || !config.clientId || !config.clientSecret) {
    warnings.push(
      "Credenziali OAuth Gmail (GMAIL_KSHER_REFRESH_TOKEN) non ancora configurate per redflowerpower@gmail.com: download automatico PDF e-Tax Ksher saltato."
    );
    return {
      configured: false,
      receipts: [],
      totals: { gross: 0, commission: 0, vat: 0, feeWithVat: 0, net: 0, withholdingTax: 0 },
      warnings
    };
  }

  const accessToken = await getGmailAccessToken(config);
  const searchAfter = toGmailSlashDate(addDaysISO(dateFrom, -3));
  const searchBefore = toGmailSlashDate(addDaysISO(dateTo, 25));
  const q = `in:anywhere from:ksher-etax@ksher.com after:${searchAfter} before:${searchBefore}`;

  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=${encodeURIComponent(q)}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const listData = await listRes.json();
  if (!listRes.ok) {
    throw new Error(`Gmail messages.list failed (${listRes.status}): ${JSON.stringify(listData)}`);
  }

  const messageIds: string[] = Array.isArray(listData.messages)
    ? listData.messages.map((m: any) => String(m.id))
    : [];

  const seenDocNos = new Set<string>();
  const receipts: KsherEtaxPdfDocument[] = [];

  for (const msgId of messageIds) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!msgRes.ok) continue;
    const msgData = await msgRes.json();
    const headers: Array<{ name: string; value: string }> = msgData?.payload?.headers || [];
    const subject = headers.find((h) => h.name.toLowerCase() === "subject")?.value || "";
    const emailDate = headers.find((h) => h.name.toLowerCase() === "date")?.value || "";

    const pdfParts: Array<{ filename: string; attachmentId: string }> = [];
    collectPdfParts(msgData?.payload, pdfParts);

    for (const part of pdfParts) {
      const attRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}/attachments/${encodeURIComponent(part.attachmentId)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!attRes.ok) continue;
      const attData = await attRes.json();
      if (!attData?.data) continue;

      const buffer = decodeBase64UrlToBuffer(String(attData.data));
      const parsed = await parseKsherEtaxPdfBuffer(buffer, part.filename);

      if (parsed.issueDateISO && (parsed.issueDateISO < dateFrom || parsed.issueDateISO > dateTo)) {
        continue;
      }

      const dedupKey = parsed.documentNo || part.filename;
      if (seenDocNos.has(dedupKey)) continue;
      seenDocNos.add(dedupKey);

      receipts.push({
        messageId: msgId,
        emailDate,
        subject,
        fileName: part.filename,
        ...parsed,
        buffer
      });
    }
  }

  receipts.sort((a, b) => a.issueDateISO.localeCompare(b.issueDateISO) || a.fileName.localeCompare(b.fileName));

  const invoiceDocs = receipts.filter((r) => r.documentType === "tax_invoice");
  const totals = {
    gross: round2(invoiceDocs.reduce((acc, r) => acc + r.transAmount, 0)),
    commission: round2(invoiceDocs.reduce((acc, r) => acc + r.commission, 0)),
    vat: round2(invoiceDocs.reduce((acc, r) => acc + r.vat, 0)),
    feeWithVat: round2(invoiceDocs.reduce((acc, r) => acc + r.feeWithVat, 0)),
    net: round2(invoiceDocs.reduce((acc, r) => acc + r.creditAmount, 0)),
    withholdingTax: round2(invoiceDocs.reduce((acc, r) => acc + r.withholdingTax, 0))
  };

  return { configured: true, receipts, totals, warnings };
}
