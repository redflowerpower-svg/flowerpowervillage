import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

/**
 * Isolated Telegram Bank Slip OCR Webhook for BOTH:
 * - Flower Power Village (Topic thread ID 2 inside supergroup -1005704695279)
 * - Flower Power Pizza   (Pizza topic inside supergroup -1005704695279)
 *
 * STRICT COMPARTMENT ISOLATION:
 * - Zero imports from api/_helpers/, server/, or src/.
 * - Reads all credentials exclusively from process.env (zero hardcoded secrets).
 * - Uses Gemini Vision REST API for Thai/English bank slips (K PLUS, Bangkok Bank, SCB, Krungthai, PromptPay).
 * - Saves drafts in acc_village_history (dataset="tg_slip_draft") for safe 1-tap confirmation & code switching.
 */

type SlipBranch = "village" | "pizza";

const DEFAULT_SUPERGROUP_CHAT_ID = "-1005704695279";
const DEFAULT_VILLAGE_THREAD_ID = "2";
const DEFAULT_PIZZA_THREAD_ID = "4";
const DEFAULT_WEBHOOK_URL = "https://flowerpowervillage.com/api/acc-slip-webhook";

const PIZZA_QUICK_ITEMS = [
  "Market",
  "Gasoline",
  "Makro",
  "Makro Invoice",
  "Public Water",
  "Egg",
  "Gas",
  "Ice",
  "Zaino",
  "PEA Electricity",
  "River House",
  "7-Eleven",
  "Jum Jim",
  "Accounting",
  "THAI ORGA",
] as const;

const VILLAGE_CODES = [
  "ORDINARY",
  "MAINT-FP",
  "DEV-FP",
  "MAINT-GH",
  "DEV-GH",
  "COSTS-JV",
  "DEV-JV",
  "COSTS-SPA",
  "DEV-SPA",
  "ACCOUNT",
  "WATER",
  "DIESEL",
  "ENERGY-FP",
  "ENERGY-JV",
  "TRSFR-OUT-WEE",
  "TRSFR-IN-WEE",
  "TRSFR-OUT-SPA",
  "TRSFR-IN-SPA",
] as const;

type VillageCode = (typeof VILLAGE_CODES)[number];

const VILLAGE_PARTNER_TAG: Partial<Record<VillageCode, string>> = {
  ORDINARY: "PON",
  "MAINT-FP": "PON",
  "COSTS-JV": "WEE",
  "DEV-JV": "WEE",
  "COSTS-SPA": "SPA",
  "DEV-SPA": "SPA",
  ACCOUNT: "PON",
  "ENERGY-FP": "PON",
  "ENERGY-JV": "WEE",
  "TRSFR-OUT-WEE": "WEE",
  "TRSFR-IN-WEE": "WEE",
  "TRSFR-OUT-SPA": "SPA",
  "TRSFR-IN-SPA": "SPA",
};

const PIZZA_METHODS = ["CASH", "BANK KIT", "BANK BSS", "RED", "SIMO", "PON"] as const;
type PizzaMethod = (typeof PIZZA_METHODS)[number];

export interface ParsedSlip {
  isPaymentSlip: boolean;
  dateIso: string;
  amountThb: number;
  bankName: string;
  senderAccountLast4: string;
  senderName: string;
  recipientName: string;
  referenceId: string;
  memo: string;
  suggestedDescription: string;
}

interface KbankSupplierRow {
  bankName: string;
  label: string;
}

interface SlipDraft {
  id: string;
  chatId: string;
  threadId: number | null;
  messageId: number;
  branch: SlipBranch;
  dateIso: string;
  amountThb: number;
  bankName: string;
  senderAccountLast4: string;
  senderName: string;
  recipientName: string;
  referenceId: string;
  memo: string;
  caption: string;
  villageCode: VillageCode;
  villageTarget?: "cost" | "rest_out_cost";
  villageDescription: string;
  isElectricity?: boolean;
  appliedRestOutCostAmount?: number;
  pizzaMethod: PizzaMethod;
  pizzaDescription: string;
  matchedRule: string;
  duplicateWarning: string;
  archived?: boolean;
  sheetSynced?: boolean;
  awaitingDescription?: boolean;
  replyPromptMsgId?: number;
  createdAt: string;
}

function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}

function todayBangkokIso(): string {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function normalizeSlipDateIso(raw: string | undefined | null): string {
  const s = String(raw || "").trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    let y = Number.parseInt(iso[1], 10);
    const m = Number.parseInt(iso[2], 10);
    const d = Number.parseInt(iso[3], 10);
    if (y >= 2400) y -= 543; // Thai Buddhist Era (e.g. 2569 -> 2026)
    if (y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const d = Number.parseInt(dmy[1], 10);
    const m = Number.parseInt(dmy[2], 10);
    let y = Number.parseInt(dmy[3], 10);
    if (y >= 2400) y -= 543;
    else if (y >= 60 && y <= 99) y = 2000 + y - 43; // Thai B.E. short year (69 -> 2026)
    else if (y < 100) y += 2000;
    if (y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return todayBangkokIso();
}

export function getSeasonForDate(isoDate: string): string {
  const y = Number.parseInt(isoDate.slice(0, 4), 10);
  const m = Number.parseInt(isoDate.slice(5, 7), 10);
  const startYear = m >= 11 ? y : y - 1;
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

export function resolveBranchFromThread(
  threadId: number | string | null | undefined,
  villageThreadId = DEFAULT_VILLAGE_THREAD_ID,
  pizzaThreadId = ""
): SlipBranch | null {
  const tid = threadId !== null && threadId !== undefined ? String(threadId).trim() : "";
  if (tid && tid === villageThreadId.trim()) return "village";
  if (pizzaThreadId.trim()) {
    return tid === pizzaThreadId.trim() ? "pizza" : null;
  }
  return "pizza";
}

export function matchVillageRestOutCost(
  text: string
): { label: string } | null {
  const s = String(text || "");
  if (/\b(CP[_\s-]*AXTRA(?:[_\s-]*PUBLIC)?|CP[_\s-]*ASTRA(?:[_\s-]*PUBLIC)?|CPIASTRA|MAKRO|MACRO|MARKRO)\b|แม็คโคร/i.test(s)) {
    return { label: "Makro" };
  }
  if (/\bZAINO\b/i.test(s)) {
    return { label: "Zaino" };
  }
  if (/AOUYPORN\s*BOON/i.test(s)) {
    return { label: "Aouyporn Boon" };
  }
  if (/THAI\s*ORGA/i.test(s)) {
    return { label: "Thai Orga" };
  }
  if (/\bDAVID\b/i.test(s)) {
    return { label: "David" };
  }
  return null;
}

export function classifyVillageSlip(
  parsed: ParsedSlip,
  caption: string,
  suppliers: KbankSupplierRow[]
): { code: VillageCode; description: string; matchedRule: string } {
  const captionUpper = String(caption || "").toUpperCase();
  const combinedUpper = `${caption} ${parsed.recipientName} ${parsed.memo} ${parsed.suggestedDescription}`.toUpperCase();

  // 1. Explicit cost code in user caption
  for (const code of VILLAGE_CODES) {
    if (captionUpper.includes(code)) {
      const cleaned = caption.replace(new RegExp(code, "i"), "").trim();
      return {
        code,
        description: cleaned || parsed.recipientName || parsed.suggestedDescription || code,
        matchedRule: `Codice caption: ${code}`,
      };
    }
  }

  // 2. Match configured KBank supplier directory
  for (const sup of suppliers) {
    const key = String(sup.bankName || "").trim().toUpperCase();
    if (key && combinedUpper.includes(key)) {
      return {
        code: "ORDINARY",
        description: sup.label || sup.bankName,
        matchedRule: `Fornitore: ${sup.bankName}`,
      };
    }
  }

  // 3. Domain keywords (exact Excel category mapping)
  if (/P\.?\s*J\.?\s*POWER|พีเจ\s*เพาเวอร์/i.test(combinedUpper)) {
    return { code: "ENERGY-FP", description: "Energy (select meter)", matchedRule: "Electricity: PJ Power" };
  }
  if (/ENERGY\s*(JUNGLE|JV)|ELECTRICITY\s*(JUNGLE|JV)/i.test(combinedUpper)) {
    return { code: "ENERGY-JV", description: caption.trim() || "Energy Jungle Villa", matchedRule: "Auto: ENERGY-JV" };
  }
  if (/\b(ELECTRICITY|ENERGY\s+FLOWER\s+POWER|ENERGY\s+SAUNA|ENERGY\s+GUEST\s*HOUSE|ENERGY\s+LODGES|PEA\b)/i.test(combinedUpper)) {
    return { code: "ENERGY-FP", description: caption.trim() || "Energy", matchedRule: "Auto: ENERGY-FP" };
  }
  if (/PUBLIC\s*WATER|\bWATER\b|ประปา/i.test(combinedUpper)) {
    return {
      code: "WATER",
      description: caption.trim() || "Public Water",
      matchedRule: "Auto: WATER",
    };
  }
  if (/\b(ACCOUNTING|ACCOUNTANT|TAX|VAT|SSO|SOCIAL\s*SECURITY|DBD)\b|บัญชี|ภาษี|ประกันสังคม/i.test(combinedUpper)) {
    return {
      code: "ACCOUNT",
      description: caption.trim() || "Accounting",
      matchedRule: "Auto: ACCOUNT",
    };
  }
  if (/\bDIESEL\b|ดีเซล/i.test(combinedUpper)) {
    return {
      code: "DIESEL",
      description: caption.trim() || "Diesel",
      matchedRule: "Auto: DIESEL",
    };
  }
  if (combinedUpper.includes("WEE") || combinedUpper.includes("JUNGLE VILLA")) {
    return {
      code: "TRSFR-OUT-WEE",
      description: caption.trim() || "Transfer OUT Wee",
      matchedRule: "Partner: WEE / JUNGLE",
    };
  }
  if (/\bSPA\b/.test(combinedUpper)) {
    return {
      code: "TRSFR-OUT-SPA",
      description: caption.trim() || "Transfer OUT SPA",
      matchedRule: "Partner: SPA",
    };
  }

  return {
    code: "ORDINARY",
    description: caption.trim() || parsed.suggestedDescription || parsed.recipientName || "Bank Transfer",
    matchedRule: "Default: ORDINARY",
  };
}

export function classifyPizzaSlip(
  parsed: ParsedSlip,
  caption: string
): { method: PizzaMethod; description: string; matchedRule: string } {
  const captionUpper = String(caption || "").toUpperCase();
  const senderUpper = `${parsed.senderName} ${parsed.senderAccountLast4}`.toUpperCase();
  const combinedUpper = `${caption} ${parsed.recipientName} ${parsed.memo} ${parsed.suggestedDescription}`.toUpperCase();

  let method: PizzaMethod = "RED";
  if (captionUpper.includes("BANK KIT") || senderUpper.includes("KIT")) method = "BANK KIT";
  else if (captionUpper.includes("BANK BSS") || senderUpper.includes("BSS")) method = "BANK BSS";
  else if (captionUpper.includes("SIMO") || senderUpper.includes("SIMO")) method = "SIMO";
  else if (captionUpper.includes("CASH")) method = "CASH";
  else if (
    captionUpper.includes("PON") ||
    senderUpper.includes("7820") ||
    senderUpper.includes("782-0") ||
    senderUpper.includes("3782") ||
    senderUpper.includes("ONLY PON")
  ) {
    method = "PON";
  }

  let description = caption.trim() || parsed.suggestedDescription || parsed.recipientName || "Bank Transfer";
  let matchedRule = `Method: ${method}`;

  if (/\b(MAKRO|MACRO|MARKRO)\s+INVOICE\b/i.test(combinedUpper)) {
    description = "Makro Invoice";
    matchedRule = "Preset: Makro Invoice";
  } else if (
    /\b(MAKRO|MACRO|MARKRO|CP\s*AXTRA)\b/i.test(combinedUpper) ||
    combinedUpper.includes("แม็คโคร")
  ) {
    description = "Makro";
    matchedRule = "Preset: Makro (CP AXTRA)";
  } else if (/\bZAINO\b/i.test(combinedUpper)) {
    description = "Zaino";
    matchedRule = "Preset: Zaino";
  }

  return { method, description, matchedRule };
}

function getSupabase() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new Error("SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY mancante.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getConfig() {
  return {
    botToken: (process.env.ACCOUNTING_TG_BOT_TOKEN || "").trim(),
    webhookSecret: (process.env.ACCOUNTING_TG_WEBHOOK_SECRET || "").trim(),
    chatId: (process.env.ACCOUNTING_TG_CHAT_ID || DEFAULT_SUPERGROUP_CHAT_ID).trim(),
    villageThreadId: (process.env.ACCOUNTING_TG_VILLAGE_THREAD_ID || DEFAULT_VILLAGE_THREAD_ID).trim(),
    pizzaThreadId: (process.env.ACCOUNTING_TG_PIZZA_THREAD_ID || DEFAULT_PIZZA_THREAD_ID).trim(),
    allowedUsers: (process.env.ACCOUNTING_TG_ALLOWED_USERS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    geminiKey: (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || "").trim(),
    sheetUrl: (process.env.GOOGLE_SHEET_SYNC_URL || "").trim(),
    sheetSecret: (process.env.GOOGLE_SHEET_SYNC_SECRET || "").trim(),
  };
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtThb(n: number): string {
  return `${Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit | undefined,
  stepLabel: string,
  retries = 2,
  timeoutMs = 10000
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
        continue;
      }
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`[${stepLabel}] ${msg}`);
}

async function tgCall(botToken: string, method: string, payload: Record<string, unknown>) {
  const res = await fetchWithRetry(
    `https://api.telegram.org/bot${botToken}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    `tg_${method}`,
    2,
    8000
  );
  return (await res.json()) as { ok?: boolean; result?: any; description?: string };
}

async function downloadTelegramFile(botToken: string, fileId: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const info = await tgCall(botToken, "getFile", { file_id: fileId });
  const filePath = info?.result?.file_path;
  if (!info?.ok || !filePath) {
    throw new Error(`Telegram getFile fallito: ${info?.description || "file_path mancante"}`);
  }
  const fileRes = await fetchWithRetry(
    `https://api.telegram.org/file/bot${botToken}/${filePath}`,
    undefined,
    "tg_download",
    2,
    10000
  );
  if (!fileRes.ok) throw new Error(`Download file Telegram fallito (HTTP ${fileRes.status})`);
  const arr = await fileRes.arrayBuffer();
  const ext = String(filePath).toLowerCase();
  const mimeType = ext.endsWith(".png")
    ? "image/png"
    : ext.endsWith(".webp")
    ? "image/webp"
    : "image/jpeg";
  return { buffer: Buffer.from(arr), mimeType };
}

async function parseSlipWithGemini(
  geminiKey: string,
  buffer: Buffer,
  mimeType: string
): Promise<ParsedSlip> {
  const prompt = [
    "You are an OCR parser specialized in Thai & English payment receipts, bank transfer slips, and online order payment confirmations.",
    "This includes: bank transfer slips (K PLUS / Kasikornbank, Bangkok Bank, SCB, Krungthai, TTB, PromptPay, TrueMoney),",
    "AND e-commerce / app / card payment receipts & order confirmations (Lazada, Shopee, TikTok Shop, Makro Pro, Grab, 7-Eleven, utility bills, credit/debit card receipts).",
    "Analyze the image and respond ONLY with a valid JSON object (no markdown, no explanation) with these exact fields:",
    "{",
    '  "isPaymentSlip": boolean,',
    '  "dateIso": "YYYY-MM-DD",',
    '  "amountThb": number,',
    '  "bankName": string,',
    '  "senderAccountLast4": string,',
    '  "senderName": string,',
    '  "recipientName": string,',
    '  "referenceId": string,',
    '  "memo": string,',
    '  "suggestedDescription": string',
    "}",
    "Rules:",
    "- Set isPaymentSlip=true for ANY receipt, bank transfer slip, paid order confirmation (e.g. Lazada / Shopee total paid), invoice marked paid, or card/wallet payment screenshot showing a total amount.",
    "- Only set isPaymentSlip=false if the image is clearly NOT a payment/purchase/order receipt (e.g. a selfie, food photo, room photo, scenery, meme).",
    "- Convert Thai Buddhist Era years (e.g. 2569 or 69) to Gregorian year (2026) in dateIso.",
    "- If the receipt has no explicit year, assume the current year (2026). If no date is visible at all, leave dateIso empty.",
    "- amountThb must be the final TOTAL paid as a positive number with decimals (no commas or currency symbols).",
    "- For e-commerce screenshots (Lazada, Shopee, etc.), set recipientName to the platform/store name (e.g. 'Lazada') and referenceId to the Order ID / Payment ID if visible.",
    "- Keep recipientName in readable Latin or Thai as printed.",
    "- suggestedDescription should be short and clear (e.g. 'Lazada', recipient, or main item).",
  ].join("\n");

  const models = [
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.7-flash",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
  ];
  const errors: string[] = [];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: buffer.toString("base64") } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
          },
        }),
      });
    } catch (fetchErr) {
      errors.push(`${model}:${fetchErr instanceof Error ? fetchErr.name : "err"}`);
      continue;
    }

    if (!res.ok) {
      errors.push(`${model}:HTTP${res.status}`);
      continue;
    }

    const json = (await res.json()) as any;
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = String(text).replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
    if (!cleaned) {
      errors.push(`${model}:empty`);
      continue;
    }

    const raw = JSON.parse(cleaned) as Partial<ParsedSlip>;
    return {
      isPaymentSlip: Boolean(raw.isPaymentSlip),
      dateIso: normalizeSlipDateIso(raw.dateIso),
      amountThb: round2(Number(raw.amountThb) || 0),
      bankName: String(raw.bankName || "").trim(),
      senderAccountLast4: String(raw.senderAccountLast4 || "").replace(/\D/g, "").slice(-4),
      senderName: String(raw.senderName || "").trim(),
      recipientName: String(raw.recipientName || "").trim(),
      referenceId: String(raw.referenceId || "").trim(),
      memo: String(raw.memo || "").trim(),
      suggestedDescription: String(raw.suggestedDescription || "").trim(),
    };
  }

  throw new Error(`Gemini OCR fallito (${errors.join(", ")})`);
}

interface DuplicateCheckResult {
  kind: "none" | "exact" | "possible";
  warning: string;
  existingBranch?: SlipBranch;
  existingDate?: string;
  existingDesc?: string;
  existingAmount?: number;
}

async function checkDuplicateDetailed(
  sb: ReturnType<typeof getSupabase>,
  draft: Pick<SlipDraft, "branch" | "dateIso" | "amountThb" | "referenceId">
): Promise<DuplicateCheckResult> {
  const period = draft.dateIso.slice(0, 7);
  const refClean = draft.referenceId.trim();

  // Check exact reference ID across BOTH branches first (same bank receipt can NEVER be saved twice!)
  const { data: vRowsData } = await sb
    .from("acc_village_costs")
    .select("id, entry_date, amount, description, notes")
    .eq("period", period);
  const vRows = Array.isArray(vRowsData) ? vRowsData : [];

  const { data: pRowData } = await sb
    .from("acc_pizza_months")
    .select("costs")
    .eq("period", period)
    .maybeSingle();
  const pCosts = Array.isArray(pRowData?.costs) ? (pRowData.costs as Array<Record<string, unknown>>) : [];

  if (refClean) {
    const vExact = vRows.find(
      (r) =>
        String(r.notes || "").includes(refClean) ||
        String(r.id || "").includes(refClean.slice(-12))
    );
    if (vExact) {
      return {
        kind: "exact",
        warning: `⛔ DUPLICATE RECEIPT: same reference already saved in Village (${vExact.description} — ${fmtThb(Number(vExact.amount))}).`,
        existingBranch: "village",
        existingDate: String(vExact.entry_date).slice(0, 10),
        existingDesc: String(vExact.description || ""),
        existingAmount: Number(vExact.amount || 0),
      };
    }

    const { data: dRowsData } = await sb
      .from("acc_village_daily")
      .select("entry_date, notes, restaurant")
      .eq("period", period);
    const dRows = Array.isArray(dRowsData) ? dRowsData : [];
    const safeRef = refClean.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16);
    const dExact = dRows.find(
      (r) =>
        String(r.notes || "").includes(refClean) ||
        (safeRef && String(r.notes || "").includes(`Slip:${safeRef}`))
    );
    if (dExact) {
      return {
        kind: "exact",
        warning: `⛔ DUPLICATE RECEIPT: same reference already saved in Village Out Cost Restaurant (${String(dExact.entry_date).slice(0, 10)}).`,
        existingBranch: "village",
        existingDate: String(dExact.entry_date).slice(0, 10),
        existingDesc: "Out Cost Restaurant",
        existingAmount: draft.amountThb,
      };
    }

    const pExact = pCosts.find(
      (c) =>
        String(c.note || "").includes(refClean) ||
        String(c.id || "").includes(refClean.slice(-12))
    );
    if (pExact) {
      return {
        kind: "exact",
        warning: `⛔ DUPLICATE RECEIPT: same reference already saved in Pizza (${String(pExact.description || "")} — ${fmtThb(Number(pExact.amount || 0))}).`,
        existingBranch: "pizza",
        existingDate: String(pExact.date || "").slice(0, 10),
        existingDesc: String(pExact.description || ""),
        existingAmount: Number(pExact.amount || 0),
      };
    }
  }

  // Soft check (same date + same amount inside target branch)
  if (draft.branch === "village") {
    const byAmt = vRows.find(
      (r) =>
        String(r.entry_date).slice(0, 10) === draft.dateIso &&
        Math.abs(Number(r.amount) - draft.amountThb) < 0.05
    );
    if (byAmt) {
      return {
        kind: "possible",
        warning: `⚠️ POSSIBLE DUPLICATE: same date and amount already exist (${byAmt.description}).`,
      };
    }
    return { kind: "none", warning: "" };
  }

  const byAmt = pCosts.find(
    (c) =>
      String(c.date || "").slice(0, 10) === draft.dateIso &&
      Math.abs(Number(c.amount || 0) - draft.amountThb) < 0.05
  );
  if (byAmt) {
    return {
      kind: "possible",
      warning: `⚠️ POSSIBLE DUPLICATE: same date and amount already in Pizza (${String(byAmt.description || "")}).`,
    };
  }
  return { kind: "none", warning: "" };
}

async function checkDuplicate(
  sb: ReturnType<typeof getSupabase>,
  draft: Pick<SlipDraft, "branch" | "dateIso" | "amountThb" | "referenceId">
): Promise<string> {
  const res = await checkDuplicateDetailed(sb, draft);
  return res.warning;
}

type InlineBtn = {
  text: string;
  callback_data: string;
  style?: "success" | "danger" | "primary";
};

function choiceBtn(label: string, selected: boolean, callback_data: string): InlineBtn {
  return {
    text: label,
    callback_data,
    ...(selected ? { style: "success" as const } : {}),
  };
}

function sectionHeaderRow(title: string): InlineBtn[] {
  return [{ text: `━━ ${title} ━━`, callback_data: "sl:noop" }];
}

function stripBtnStyles(replyMarkup: Record<string, unknown>, draft: SlipDraft): Record<string, unknown> {
  const kb = (replyMarkup.inline_keyboard as InlineBtn[][]) || [];
  const selectedDesc = draft.branch === "village" ? draft.villageCode : draft.pizzaDescription;
  const selectedMethod = draft.branch === "pizza" ? draft.pizzaMethod : "";
  const cleaned = kb.map((row) =>
    row.map((btn) => {
      const { style, ...rest } = btn;
      if (style === "success" && !rest.callback_data.startsWith("sl:ok:")) {
        if (rest.text === selectedDesc || rest.text === selectedMethod || rest.callback_data.includes(":vc:") || rest.callback_data.includes(":pq:") || rest.callback_data.includes(":pm:")) {
          return { ...rest, text: `🟢 ${rest.text}` };
        }
      }
      return rest;
    })
  );
  return { inline_keyboard: cleaned };
}

async function editDraftCardSafe(
  botToken: string,
  chatId: string,
  messageId: number,
  draft: SlipDraft,
  card: { text: string; reply_markup: Record<string, unknown> }
) {
  const res = await tgCall(botToken, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: card.text,
    parse_mode: "HTML",
    reply_markup: card.reply_markup,
  });
  if (!res?.ok) {
    await tgCall(botToken, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: card.text,
      parse_mode: "HTML",
      reply_markup: stripBtnStyles(card.reply_markup, draft),
    });
  }
}

function renderDraftCard(draft: SlipDraft): { text: string; reply_markup: Record<string, unknown> } {
  const isVillage = draft.branch === "village";
  const isRestOut = isVillage && draft.villageTarget === "rest_out_cost";
  const isElec = isVillage && Boolean(draft.isElectricity) && !isRestOut;
  const header = draft.archived
    ? isVillage
      ? isRestOut
        ? "✅ <b>ARCHIVED — OUT COST RESTAURANT</b>"
        : isElec
        ? "⚡ <b>ARCHIVED — ELECTRICITY (PJ POWER)</b>"
        : "✅ <b>ARCHIVED — FLOWER POWER VILLAGE</b>"
      : `✅ <b>ARCHIVED — FLOWER POWER PIZZA</b>${draft.sheetSynced ? " <i>(Supabase + Sheet)</i>" : " <i>(Supabase)</i>"}`
    : isVillage
    ? isElec
      ? "⚡ <b>ELECTRICITY (PJ POWER) — SELECT METER</b>"
      : "🏝️ <b>NEW EXPENSE — FLOWER POWER VILLAGE</b>"
    : "🍕 <b>NEW EXPENSE — FLOWER POWER PIZZA</b>";

  const lines = [
    header,
    "",
    `📅 Date: <b>${escHtml(draft.dateIso)}</b>`,
    `💰 Amount: <b>${escHtml(fmtThb(draft.amountThb))}</b>`,
    isVillage
      ? isRestOut
        ? `🏷️ Code: <b>Out Cost Restaurant</b> <i>(added to daily closing)</i>`
        : isElec
        ? `🏷️ Code: <b>${escHtml(draft.villageCode)}</b> <i>(Electricity)</i>`
        : `🏷️ Code: <b>${escHtml(draft.villageCode)}</b>`
      : `💳 Method: <b>${escHtml(draft.pizzaMethod)}</b>`,
    `📝 Description: <b>${escHtml(isVillage ? draft.villageDescription : draft.pizzaDescription)}</b>`,
  ];

  if (draft.recipientName) lines.push(`👤 Recipient: ${escHtml(draft.recipientName)}`);
  if (draft.bankName) {
    lines.push(`🏦 Bank: ${escHtml(draft.bankName)}${draft.senderAccountLast4 ? ` (••${escHtml(draft.senderAccountLast4)})` : ""}`);
  }
  if (draft.referenceId) lines.push(`🔖 Ref.: <code>${escHtml(draft.referenceId)}</code>`);
  if (draft.matchedRule) lines.push(`🤖 Match: <i>${escHtml(draft.matchedRule)}</i>`);
  if (draft.duplicateWarning) {
    lines.push("");
    lines.push(escHtml(draft.duplicateWarning));
  }

  const id = draft.id;
  const rows: InlineBtn[][] = [];

  if (isVillage) {
    if (draft.isElectricity) {
      rows.push(sectionHeaderRow("1. SELECT ELECTRICITY METER"));
      rows.push([
        choiceBtn("Flower Power", !isRestOut && draft.villageDescription === "Energy Flower Power", `sl:em:${id}:FP`),
        choiceBtn("Sauna", !isRestOut && draft.villageDescription === "Energy Sauna", `sl:em:${id}:SAUNA`),
      ]);
      rows.push([
        choiceBtn("Jungle Villa", !isRestOut && draft.villageDescription === "Energy Jungle Villa", `sl:em:${id}:JV`),
        choiceBtn("GuestHouse", !isRestOut && draft.villageDescription === "Energy GuestHouse", `sl:em:${id}:GH`),
      ]);
      rows.push([
        choiceBtn("ORDINARY", !isRestOut && draft.villageCode === "ORDINARY", `sl:vc:${id}:ORDINARY`),
        choiceBtn("OUT COST REST.", isRestOut, `sl:vc:${id}:REST_OUT`),
      ]);
    } else {
      // Section 1: ONLY 2 options for regular Village slips (ORDINARY vs Out Cost Restaurant)
      rows.push(sectionHeaderRow("1. DESCRIPTION / CODE"));
      rows.push([
        choiceBtn("ORDINARY", !isRestOut, `sl:vc:${id}:ORDINARY`),
        choiceBtn("OUT COST REST.", isRestOut, `sl:vc:${id}:REST_OUT`),
      ]);
    }
  } else {
    // Section 1: Quick Descriptions (ALL 15 real items from Accounting Pizza Mini App)
    rows.push(sectionHeaderRow("1. DESCRIPTION"));
    for (let i = 0; i < PIZZA_QUICK_ITEMS.length; i += 3) {
      const slice = PIZZA_QUICK_ITEMS.slice(i, i + 3);
      rows.push(
        slice.map((item, offset) =>
          choiceBtn(item, draft.pizzaDescription === item, `sl:pq:${id}:${i + offset}`)
        )
      );
    }

    // Section 2: Payment Method (2 clean rows of 3)
    rows.push(sectionHeaderRow("2. PAYMENT METHOD"));
    rows.push([
      choiceBtn("RED", draft.pizzaMethod === "RED", `sl:pm:${id}:RED`),
      choiceBtn("KIT", draft.pizzaMethod === "BANK KIT", `sl:pm:${id}:BANK KIT`),
      choiceBtn("BSS", draft.pizzaMethod === "BANK BSS", `sl:pm:${id}:BANK BSS`),
    ]);
    rows.push([
      choiceBtn("SIMO", draft.pizzaMethod === "SIMO", `sl:pm:${id}:SIMO`),
      choiceBtn("PON", draft.pizzaMethod === "PON", `sl:pm:${id}:PON`),
      choiceBtn("CASH", draft.pizzaMethod === "CASH", `sl:pm:${id}:CASH`),
    ]);
  }

  // Section 3: Submit / Actions
  rows.push(sectionHeaderRow(draft.archived ? "ACTIONS (ALREADY ARCHIVED)" : isVillage ? "2. SUBMIT" : "3. SUBMIT"));
  rows.push([
    { text: "✏️ Description", callback_data: `sl:ed:${id}` },
    {
      text: isVillage ? "🔀 Move to 🍕 Pizza" : "🔀 Move to 🏝️ Village",
      callback_data: `sl:br:${id}`,
    },
  ]);
  rows.push([
    { text: draft.archived ? "✅ Done" : "✅ Confirm & Save", callback_data: `sl:ok:${id}`, style: "primary" },
    { text: draft.archived ? "🗑️ Delete" : "❌ Cancel", callback_data: `sl:no:${id}`, style: "danger" },
  ]);

  return {
    text: lines.join("\n"),
    reply_markup: { inline_keyboard: rows },
  };
}

async function saveDraft(sb: ReturnType<typeof getSupabase>, draft: SlipDraft) {
  const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  try {
    await sb
      .from("acc_village_history")
      .delete()
      .eq("dataset", "tg_slip_draft")
      .lt("updated_at", cutoffIso);
  } catch {
    // Best-effort cleanup of abandoned drafts older than 48h
  }

  await sb.from("acc_village_history").upsert(
    {
      id: `tg_slip_draft_${draft.id}`,
      dataset: "tg_slip_draft",
      season: "draft",
      period: draft.dateIso.slice(0, 7),
      payload: draft,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
}

async function loadDraft(sb: ReturnType<typeof getSupabase>, id: string): Promise<SlipDraft | null> {
  const { data } = await sb
    .from("acc_village_history")
    .select("payload")
    .eq("id", `tg_slip_draft_${id}`)
    .maybeSingle();
  return (data?.payload as SlipDraft) || null;
}

async function deleteDraft(sb: ReturnType<typeof getSupabase>, id: string) {
  await sb.from("acc_village_history").delete().eq("id", `tg_slip_draft_${id}`);
}

function getVillageSlipId(draft: SlipDraft): string {
  const safeRef = draft.referenceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16) || draft.id;
  return `slip-${safeRef}`;
}

function getPizzaSlipId(draft: SlipDraft): string {
  const safeRef = draft.referenceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16) || draft.id;
  return `tgslip-${safeRef}`;
}

async function commitVillageSlip(sb: ReturnType<typeof getSupabase>, draft: SlipDraft) {
  const { error } = await sb.from("acc_village_costs").upsert(
    {
      id: getVillageSlipId(draft),
      season: getSeasonForDate(draft.dateIso),
      period: draft.dateIso.slice(0, 7),
      entry_date: draft.dateIso,
      code: draft.villageCode,
      description: draft.villageDescription,
      amount: draft.amountThb,
      quantity: null,
      partner_tag: VILLAGE_PARTNER_TAG[draft.villageCode] || null,
      source: "telegram_slip",
      notes: [draft.referenceId ? `Ref: ${draft.referenceId}` : "", draft.recipientName]
        .filter(Boolean)
        .join(" | "),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(error.message);
}

async function removeVillageSlip(sb: ReturnType<typeof getSupabase>, draft: SlipDraft) {
  await sb.from("acc_village_costs").delete().eq("id", getVillageSlipId(draft));
}

function getSlipShortRef(draft: SlipDraft): string {
  return draft.referenceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16) || draft.id;
}

async function addVillageRestaurantOutCost(
  sb: ReturnType<typeof getSupabase>,
  draft: SlipDraft
): Promise<number> {
  // Idempotent: if already applied for this draft, do not double-add
  if (draft.appliedRestOutCostAmount && draft.appliedRestOutCostAmount > 0) {
    return draft.appliedRestOutCostAmount;
  }

  const refTag = `[Slip:${getSlipShortRef(draft)}]`;
  const { data: existing } = await sb
    .from("acc_village_daily")
    .select("*")
    .eq("entry_date", draft.dateIso)
    .maybeSingle();

  const existingRow = (existing as Record<string, any>) || null;
  const existingRest = (existingRow?.restaurant as Record<string, any>) || {};
  const existingNotes = String(existingRow?.notes || "");
  if (existingNotes.includes(refTag)) {
    draft.appliedRestOutCostAmount = draft.amountThb;
    return Number(existingRest.outCosts || 0);
  }

  const prevOutCosts = Number(existingRest.outCosts || 0);
  const nextOutCosts = round2(prevOutCosts + draft.amountThb);
  const nextRest = { ...existingRest, outCosts: nextOutCosts };
  const noteLabel = draft.villageDescription || draft.recipientName || "";
  const noteAddition = `${refTag} Out Cost ${fmtThb(draft.amountThb)}${noteLabel ? ` (${noteLabel})` : ""}`;
  const nextNotes = existingNotes ? `${existingNotes}\n${noteAddition}` : noteAddition;

  const { error } = await sb.from("acc_village_daily").upsert(
    {
      entry_date: draft.dateIso,
      season: getSeasonForDate(draft.dateIso),
      period: draft.dateIso.slice(0, 7),
      restaurant: nextRest,
      extra: existingRow?.extra || {},
      activities: existingRow?.activities || {},
      market: existingRow?.market || {},
      notes: nextNotes,
      source: existingRow?.source || "telegram_slip",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "entry_date" }
  );
  if (error) throw new Error(error.message);

  draft.appliedRestOutCostAmount = draft.amountThb;
  return nextOutCosts;
}

async function removeVillageRestaurantOutCost(
  sb: ReturnType<typeof getSupabase>,
  draft: SlipDraft
) {
  const refTag = `[Slip:${getSlipShortRef(draft)}]`;
  const { data: existing } = await sb
    .from("acc_village_daily")
    .select("*")
    .eq("entry_date", draft.dateIso)
    .maybeSingle();
  const existingRow = (existing as Record<string, any>) || null;
  if (!existingRow) {
    draft.appliedRestOutCostAmount = 0;
    return;
  }

  const existingRest = (existingRow.restaurant as Record<string, any>) || {};
  const subtractAmt = Number(draft.appliedRestOutCostAmount || 0);
  const nextOutCosts = round2(Math.max(0, Number(existingRest.outCosts || 0) - subtractAmt));
  const nextRest = { ...existingRest, outCosts: nextOutCosts };
  const nextNotes = String(existingRow.notes || "")
    .split(/\r?\n/)
    .filter((line) => !line.includes(refTag))
    .join("\n")
    .trim();

  await sb
    .from("acc_village_daily")
    .update({
      restaurant: nextRest,
      notes: nextNotes,
      updated_at: new Date().toISOString(),
    })
    .eq("entry_date", draft.dateIso);

  draft.appliedRestOutCostAmount = 0;
}

async function removePizzaSlipWithSheetSync(
  sb: ReturnType<typeof getSupabase>,
  draft: SlipDraft,
  sheetUrl: string,
  sheetSecret: string
) {
  const period = draft.dateIso.slice(0, 7);
  const year = Number.parseInt(period.slice(0, 4), 10);
  const month = Number.parseInt(period.slice(5, 7), 10);
  const targetId = getPizzaSlipId(draft);

  const { data: localData } = await sb
    .from("acc_pizza_months")
    .select("*")
    .eq("period", period)
    .maybeSingle();
  const existingRow = (localData as Record<string, any>) || null;
  if (!existingRow) return;

  const costs = (Array.isArray(existingRow.costs) ? existingRow.costs : []).filter(
    (c: Record<string, unknown>) => String(c.id || "") !== targetId
  );
  await sb
    .from("acc_pizza_months")
    .update({ costs, updated_at: new Date().toISOString() })
    .eq("period", period);

  if (sheetUrl && sheetSecret) {
    try {
      await fetch(sheetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "push_month",
          secret: sheetSecret,
          record: {
            year,
            month,
            period,
            costs,
            dailyHotSpring: existingRow.daily_hot_spring || {},
            lineman: existingRow.lineman || { gross: 0, commission: 0, net: 0 },
            shopee: existingRow.shopee || { gross: 0, commission: 0, net: 0 },
            salaries: existingRow.salaries || [],
            notes: existingRow.notes || "",
          },
        }),
      });
    } catch {
      // Best-effort Sheet sync on delete
    }
  }
}

async function commitPizzaSlipWithSheetSync(
  sb: ReturnType<typeof getSupabase>,
  draft: SlipDraft,
  sheetUrl: string,
  sheetSecret: string
): Promise<{ sheetSynced: boolean }> {
  const period = draft.dateIso.slice(0, 7);
  const year = Number.parseInt(period.slice(0, 4), 10);
  const month = Number.parseInt(period.slice(5, 7), 10);

  let sheetSynced = false;
  let existingRow: Record<string, any> | null = null;

  const { data: localData } = await sb
    .from("acc_pizza_months")
    .select("*")
    .eq("period", period)
    .maybeSingle();
  existingRow = (localData as Record<string, any>) || null;

  let costs: Array<Record<string, unknown>> = Array.isArray(existingRow?.costs)
    ? [...existingRow.costs]
    : [];

  // Pull fresh month from Google Sheet first so manager's latest entries are never overwritten
  let remoteMonth: Record<string, any> | null = null;
  if (sheetUrl && sheetSecret) {
    try {
      const pullUrl = `${sheetUrl}?action=pull_month&period=${encodeURIComponent(period)}&secret=${encodeURIComponent(sheetSecret)}`;
      const pullRes = await fetch(pullUrl, { method: "GET" });
      if (pullRes.ok) {
        const pullJson = (await pullRes.json()) as any;
        if (pullJson?.ok && pullJson?.month) {
          remoteMonth = pullJson.month as Record<string, any>;
          if (Array.isArray(remoteMonth.costs)) {
            costs = [...remoteMonth.costs];
          }
        }
      }
    } catch {
      // Fall back to Supabase copy
    }
  }

  const newCost = {
    id: getPizzaSlipId(draft),
    date: draft.dateIso,
    description: draft.pizzaDescription,
    amount: draft.amountThb,
    method: draft.pizzaMethod,
    source: "telegram",
    note: draft.referenceId ? `Ref: ${draft.referenceId}` : `Slip ${draft.bankName}`.trim(),
  };

  const existingIdx = costs.findIndex((c) => c.id === newCost.id);
  if (existingIdx >= 0) {
    costs[existingIdx] = newCost;
  } else {
    costs.push(newCost);
  }
  costs.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  const dailyHotSpring = remoteMonth?.dailyHotSpring || existingRow?.daily_hot_spring || {};
  const lineman = remoteMonth?.lineman || existingRow?.lineman || { gross: 0, commission: 0, net: 0 };
  const shopee = remoteMonth?.shopee || existingRow?.shopee || { gross: 0, commission: 0, net: 0 };
  const salaries = remoteMonth?.salaries || existingRow?.salaries || [];
  const notes = remoteMonth?.historical?.notes ?? existingRow?.notes ?? "";

  const { error: upsertErr } = await sb.from("acc_pizza_months").upsert(
    {
      period,
      year,
      month,
      costs,
      daily_hot_spring: dailyHotSpring,
      lineman,
      shopee,
      salaries,
      notes,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "period" }
  );
  if (upsertErr) {
    throw new Error(`Supabase acc_pizza_months upsert fallito: ${upsertErr.message}`);
  }

  if (sheetUrl && sheetSecret) {
    try {
      const pushRes = await fetch(sheetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "push_month",
          secret: sheetSecret,
          record: {
            year,
            month,
            period,
            costs,
            dailyHotSpring,
            lineman,
            shopee,
            salaries,
            notes,
          },
        }),
      });
      const pushJson = (await pushRes.json().catch(() => null)) as any;
      sheetSynced = Boolean(pushRes.ok && pushJson?.ok !== false);
    } catch {
      sheetSynced = false;
    }
  }

  return { sheetSynced };
}

export async function handleAccountingSlipWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method === "GET" || req.method === "HEAD") {
    return res.status(200).json({ ok: true, service: "accounting-slip-webhook" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const cfg = getConfig();
  if (!cfg.botToken) {
    return res.status(200).json({ ok: false, skipped: "ACCOUNTING_TG_BOT_TOKEN non configurato" });
  }

  if (cfg.webhookSecret) {
    const headerSecret = String(req.headers["x-telegram-bot-api-secret-token"] || "");
    if (headerSecret !== cfg.webhookSecret) {
      return res.status(401).json({ ok: false, error: "Webhook secret non valido." });
    }
  }

  const update = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {};
  let step = "init";

  try {
    // 1. Callback query (confirmation / edit buttons)
    if (update.callback_query) {
      const cb = update.callback_query;
      const fromId = String(cb?.from?.id || "");
      const dataStr = String(cb?.data || "");
      const cbId = String(cb?.id || "");

      if (cfg.allowedUsers.length > 0 && !cfg.allowedUsers.includes(fromId)) {
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: "User not authorized.",
          show_alert: true,
        });
        return res.status(200).json({ ok: true });
      }

      if (dataStr === "sl:noop") {
        await tgCall(cfg.botToken, "answerCallbackQuery", { callback_query_id: cbId });
        return res.status(200).json({ ok: true });
      }

      if (!dataStr.startsWith("sl:")) {
        return res.status(200).json({ ok: true });
      }

      const parts = dataStr.split(":");
      const action = parts[1];
      const draftId = parts[2];
      const value = parts.slice(3).join(":");
      const sb = getSupabase();

      const draft = await loadDraft(sb, draftId);
      if (!draft) {
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: "Draft expired or already saved.",
        });
        return res.status(200).json({ ok: true });
      }

      if (action === "ed") {
        const promptRes = await tgCall(cfg.botToken, "sendMessage", {
          chat_id: draft.chatId,
          ...(draft.threadId ? { message_thread_id: draft.threadId } : {}),
          reply_to_message_id: draft.messageId,
          parse_mode: "HTML",
          text: `✏️ Reply to this message with the <b>description</b> for <b>${escHtml(fmtThb(draft.amountThb))}</b>:`,
          reply_markup: { force_reply: true, selective: true },
        });
        draft.awaitingDescription = true;
        draft.replyPromptMsgId = promptRes?.result?.message_id;
        await saveDraft(sb, draft);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: "Reply with your description.",
        });
        return res.status(200).json({ ok: true });
      }

      if (action === "no") {
        if (draft.archived) {
          if (draft.branch === "village") {
            if (draft.villageTarget === "rest_out_cost") {
              await removeVillageRestaurantOutCost(sb, draft);
            } else {
              await removeVillageSlip(sb, draft);
            }
          } else {
            await removePizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
          }
        }
        await deleteDraft(sb, draftId);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: draft.archived ? "Deleted from accounting." : "Cancelled.",
        });
        await tgCall(cfg.botToken, "editMessageText", {
          chat_id: draft.chatId,
          message_id: draft.messageId,
          text: draft.archived
            ? "🗑️ <b>Expense deleted</b> (removed from accounting)."
            : "❌ <b>Expense cancelled</b> (not saved to accounting).",
          parse_mode: "HTML",
        });
        return res.status(200).json({ ok: true });
      }

      if (action === "br") {
        const oldBranch = draft.branch;
        draft.branch = oldBranch === "village" ? "pizza" : "village";
        if (draft.archived) {
          if (oldBranch === "village") {
            if (draft.villageTarget === "rest_out_cost") {
              await removeVillageRestaurantOutCost(sb, draft);
            } else {
              await removeVillageSlip(sb, draft);
            }
            const { sheetSynced } = await commitPizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
            draft.sheetSynced = sheetSynced;
          } else {
            await removePizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
            if (draft.villageTarget === "rest_out_cost") {
              await addVillageRestaurantOutCost(sb, draft);
            } else {
              await commitVillageSlip(sb, draft);
            }
            draft.sheetSynced = undefined;
          }
        }
        draft.duplicateWarning = draft.archived ? "" : await checkDuplicate(sb, draft);
        await saveDraft(sb, draft);
        const card = renderDraftCard(draft);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: `Moved to ${draft.branch === "village" ? "Village" : "Pizza"}`,
        });
        await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        return res.status(200).json({ ok: true });
      }

      if (action === "em") {
        const meterMap: Record<string, { code: VillageCode; desc: string; label: string }> = {
          FP: { code: "ENERGY-FP", desc: "Energy Flower Power", label: "Flower Power" },
          SAUNA: { code: "ENERGY-FP", desc: "Energy Sauna", label: "Sauna" },
          JV: { code: "ENERGY-JV", desc: "Energy Jungle Villa", label: "Jungle Villa (WEE)" },
          GH: { code: "ENERGY-FP", desc: "Energy GuestHouse", label: "GuestHouse" },
        };
        const chosen = meterMap[value];
        if (chosen) {
          draft.villageTarget = "cost";
          draft.villageCode = chosen.code;
          draft.villageDescription = chosen.desc;
          draft.isElectricity = true;
          draft.matchedRule = `Electricity meter: ${chosen.label}`;
          if (draft.archived && draft.branch === "village") {
            await removeVillageRestaurantOutCost(sb, draft);
            await commitVillageSlip(sb, draft);
          }
          await saveDraft(sb, draft);
          const card = renderDraftCard(draft);
          await tgCall(cfg.botToken, "answerCallbackQuery", {
            callback_query_id: cbId,
            text: `Meter: ${chosen.label}`,
          });
          await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        }
        return res.status(200).json({ ok: true });
      }

      if (action === "vc" && (value === "ORDINARY" || value === "REST_OUT")) {
        if (value === "REST_OUT") {
          draft.villageTarget = "rest_out_cost";
          draft.matchedRule = "Selected: Out Cost Restaurant";
          if (draft.archived && draft.branch === "village") {
            await removeVillageSlip(sb, draft);
            await addVillageRestaurantOutCost(sb, draft);
          }
          await saveDraft(sb, draft);
          const card = renderDraftCard(draft);
          await tgCall(cfg.botToken, "answerCallbackQuery", {
            callback_query_id: cbId,
            text: "Moved to Restaurant Out Costs!",
          });
          await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
          return res.status(200).json({ ok: true });
        }

        // ORDINARY
        draft.villageTarget = "cost";
        draft.villageCode = "ORDINARY";
        draft.matchedRule = "Selected: ORDINARY";
        if (draft.archived && draft.branch === "village") {
          await removeVillageRestaurantOutCost(sb, draft);
          await commitVillageSlip(sb, draft);
        }
        await saveDraft(sb, draft);
        const card = renderDraftCard(draft);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: "Saved as ORDINARY cost!",
        });
        await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        return res.status(200).json({ ok: true });
      }

      if (action === "pm" && (PIZZA_METHODS as readonly string[]).includes(value)) {
        draft.pizzaMethod = value as PizzaMethod;
        draft.matchedRule = `Selected method: ${value}`;
        if (draft.archived && draft.branch === "pizza") {
          const { sheetSynced } = await commitPizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
          draft.sheetSynced = sheetSynced;
        }
        await saveDraft(sb, draft);
        const card = renderDraftCard(draft);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: `Method: ${value}`,
        });
        await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        return res.status(200).json({ ok: true });
      }

      if (action === "pq") {
        const idx = Number.parseInt(value, 10);
        if (Number.isFinite(idx) && idx >= 0 && idx < PIZZA_QUICK_ITEMS.length) {
          draft.pizzaDescription = PIZZA_QUICK_ITEMS[idx];
          draft.matchedRule = `Selected description: ${draft.pizzaDescription}`;
          if (draft.archived && draft.branch === "pizza") {
            const { sheetSynced } = await commitPizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
            draft.sheetSynced = sheetSynced;
          }
          await saveDraft(sb, draft);
          const card = renderDraftCard(draft);
          await tgCall(cfg.botToken, "answerCallbackQuery", {
            callback_query_id: cbId,
            text: `Description: ${draft.pizzaDescription}`,
          });
          await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        }
        return res.status(200).json({ ok: true });
      }

      if (action === "pp") {
        draft.pizzaDescription =
          value === "MI" ? "Makro Invoice" : value === "MK" ? "Makro" : value === "ZN" ? "Zaino" : draft.pizzaDescription;
        draft.matchedRule = `Preset: ${draft.pizzaDescription}`;
        if (draft.archived && draft.branch === "pizza") {
          const { sheetSynced } = await commitPizzaSlipWithSheetSync(sb, draft, cfg.sheetUrl, cfg.sheetSecret);
          draft.sheetSynced = sheetSynced;
        }
        await saveDraft(sb, draft);
        const card = renderDraftCard(draft);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: `Description: ${draft.pizzaDescription}`,
        });
        await editDraftCardSafe(cfg.botToken, draft.chatId, draft.messageId, draft, card);
        return res.status(200).json({ ok: true });
      }

      if (action === "ok") {
        if (draft.branch === "village") {
          if (draft.villageTarget === "rest_out_cost") {
            await addVillageRestaurantOutCost(sb, draft);
            await deleteDraft(sb, draftId);
            await tgCall(cfg.botToken, "answerCallbackQuery", {
              callback_query_id: cbId,
              text: "Confirmed in Restaurant Out Costs!",
            });
            await tgCall(cfg.botToken, "editMessageText", {
              chat_id: draft.chatId,
              message_id: draft.messageId,
              text: `✅ <b>Archived in Restaurant Out Costs</b>\n📅 ${escHtml(draft.dateIso)} · <b>${escHtml(fmtThb(draft.amountThb))}</b>\n🧾 Out Cost Restaurant — ${escHtml(draft.villageDescription)}`,
              parse_mode: "HTML",
            });
            return res.status(200).json({ ok: true });
          }

          await commitVillageSlip(sb, draft);
          await deleteDraft(sb, draftId);
          await tgCall(cfg.botToken, "answerCallbackQuery", {
            callback_query_id: cbId,
            text: "Confirmed & archived in Accounting Village!",
          });
          await tgCall(cfg.botToken, "editMessageText", {
            chat_id: draft.chatId,
            message_id: draft.messageId,
            text: `✅ <b>Archived in Accounting Village</b>\n📅 ${escHtml(draft.dateIso)} · <b>${escHtml(fmtThb(draft.amountThb))}</b>\n🏷️ ${escHtml(draft.villageCode)} — ${escHtml(draft.villageDescription)}`,
            parse_mode: "HTML",
          });
          return res.status(200).json({ ok: true });
        }

        const { sheetSynced } = await commitPizzaSlipWithSheetSync(
          sb,
          draft,
          cfg.sheetUrl,
          cfg.sheetSecret
        );
        await deleteDraft(sb, draftId);
        await tgCall(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: cbId,
          text: "Confirmed & archived in Accounting Pizza!",
        });
        await tgCall(cfg.botToken, "editMessageText", {
          chat_id: draft.chatId,
          message_id: draft.messageId,
          text: `✅ <b>Archived in Accounting Pizza</b> (${sheetSynced ? "Supabase + Google Sheet" : "Supabase"})\n📅 ${escHtml(draft.dateIso)} · <b>${escHtml(fmtThb(draft.amountThb))}</b>\n💳 ${escHtml(draft.pizzaMethod)} — ${escHtml(draft.pizzaDescription)}`,
          parse_mode: "HTML",
        });
        return res.status(200).json({ ok: true });
      }

      return res.status(200).json({ ok: true });
    }

    // 2. Incoming message
    const msg = update.message;
    if (!msg || !msg.chat) return res.status(200).json({ ok: true });

    const chatIdStr = String(msg.chat.id);
    if (chatIdStr !== cfg.chatId) {
      return res.status(200).json({ ok: true });
    }

    const fromId = String(msg?.from?.id || "");
    if (cfg.allowedUsers.length > 0 && !cfg.allowedUsers.includes(fromId)) {
      return res.status(200).json({ ok: true });
    }

    const threadId = msg.message_thread_id ?? null;
    const textCmd = String(msg.text || "").trim().toLowerCase();

    if (textCmd.startsWith("/topicid")) {
      const detected = resolveBranchFromThread(threadId, cfg.villageThreadId, cfg.pizzaThreadId);
      const label =
        detected === "village"
          ? "🏝️ Flower Power Village"
          : detected === "pizza"
          ? "🍕 Flower Power Pizza"
          : "Unassigned";
      await tgCall(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        ...(threadId ? { message_thread_id: threadId } : {}),
        reply_to_message_id: msg.message_id,
        parse_mode: "HTML",
        text: `📍 <b>Chat ID:</b> <code>${escHtml(chatIdStr)}</code>\n🧵 <b>Topic Thread ID:</b> <code>${escHtml(threadId ?? "general")}</code>\n🔀 <b>Destination:</b> ${label}`,
      });
      return res.status(200).json({ ok: true });
    }

    if (/^\/(acc|accounting)(?:@|\s|$)/.test(textCmd)) {
      const detected = resolveBranchFromThread(threadId, cfg.villageThreadId, cfg.pizzaThreadId);
      const isVillageTopic = detected === "village";
      await tgCall(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        ...(threadId ? { message_thread_id: threadId } : {}),
        text: isVillageTopic
          ? "🏝️ <b>Flower Power Village Accounting</b>\nFast, clean mobile app synced live with Supabase."
          : "🍕 <b>Flower Power Pizza Accounting</b>\nFast, clean mobile app (zero Google banner) synced live with Supabase & Sheet.",
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [
              isVillageTopic
                ? {
                    text: "🏝️ Open Village Accounting",
                    url: "https://flowerpowervillage.com/fp-village-accounting",
                  }
                : {
                    text: "🍕 Open Pizza Accounting",
                    url: "https://flowerpowervillage.com/fp-pizza-accounting",
                  },
            ],
          ],
        },
      });
      return res.status(200).json({ ok: true });
    }

    // Check for photo or image document
    let fileId = "";
    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      fileId = String(msg.photo[msg.photo.length - 1].file_id || "");
    } else if (msg.document && String(msg.document.mime_type || "").startsWith("image/")) {
      fileId = String(msg.document.file_id || "");
    }

    if (!fileId) {
      // Check if user is replying with a manual description for a draft awaitingDescription
      const rawText = String(msg.text || "").trim();
      const replyToId = msg.reply_to_message?.message_id;
      if (rawText && !rawText.startsWith("/")) {
        const sb = getSupabase();
        const { data: openDrafts } = await sb
          .from("acc_village_history")
          .select("payload")
          .eq("dataset", "tg_slip_draft")
          .order("updated_at", { ascending: false })
          .limit(10);
        const candidates = (openDrafts || [])
          .map((r: any) => r.payload as SlipDraft)
          .filter((d) => d && d.awaitingDescription && d.chatId === chatIdStr);
        const matched =
          (replyToId ? candidates.find((d) => d.replyPromptMsgId === replyToId || d.messageId === replyToId) : null) ||
          candidates.find((d) => (d.threadId ?? null) === (threadId ?? null));
        if (matched) {
          if (matched.branch === "village") {
            matched.villageDescription = rawText;
            const reClass = classifyVillageSlip(
              {
                isPaymentSlip: true,
                dateIso: matched.dateIso,
                amountThb: matched.amountThb,
                bankName: matched.bankName,
                senderAccountLast4: matched.senderAccountLast4,
                senderName: matched.senderName,
                recipientName: matched.recipientName,
                referenceId: matched.referenceId,
                memo: matched.memo,
                suggestedDescription: rawText,
              },
              rawText,
              []
            );
            if (reClass.code !== "ORDINARY" && matched.villageTarget !== "rest_out_cost") {
              matched.villageCode = reClass.code;
              if (reClass.code === "ENERGY-FP" && /P\.?\s*J\.?\s*POWER|พีเจ\s*เพาเวอร์/i.test(rawText)) {
                matched.isElectricity = true;
              }
              matched.matchedRule = `Manual + ${reClass.matchedRule}`;
            } else {
              matched.matchedRule = "Manual description";
            }
          } else {
            matched.pizzaDescription = rawText;
            matched.matchedRule = "Manual description";
          }
          matched.awaitingDescription = false;
          const promptMsgId = matched.replyPromptMsgId;
          matched.replyPromptMsgId = undefined;

          if (matched.archived) {
            if (matched.branch === "village") {
              if (matched.villageTarget === "rest_out_cost") {
                await removeVillageRestaurantOutCost(sb, matched);
                await addVillageRestaurantOutCost(sb, matched);
              } else {
                await commitVillageSlip(sb, matched);
              }
            } else {
              const { sheetSynced } = await commitPizzaSlipWithSheetSync(
                sb,
                matched,
                cfg.sheetUrl,
                cfg.sheetSecret
              );
              matched.sheetSynced = sheetSynced;
            }
          }

          await saveDraft(sb, matched);
          const card = renderDraftCard(matched);
          await editDraftCardSafe(cfg.botToken, matched.chatId, matched.messageId, matched, card);
          if (promptMsgId) {
            await tgCall(cfg.botToken, "deleteMessage", { chat_id: chatIdStr, message_id: promptMsgId });
          }
          await tgCall(cfg.botToken, "deleteMessage", { chat_id: chatIdStr, message_id: msg.message_id });
          return res.status(200).json({ ok: true, updatedDescription: true });
        }
      }
      return res.status(200).json({ ok: true });
    }

    const branch = resolveBranchFromThread(threadId, cfg.villageThreadId, cfg.pizzaThreadId);
    if (!branch) return res.status(200).json({ ok: true });

    if (!cfg.geminiKey) {
      await tgCall(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        ...(threadId ? { message_thread_id: threadId } : {}),
        reply_to_message_id: msg.message_id,
        text: "⚠️ GEMINI_API_KEY non configurata su Vercel.",
      });
      return res.status(200).json({ ok: true });
    }

    step = "send_status";
    const statusMsg = await tgCall(cfg.botToken, "sendMessage", {
      chat_id: chatIdStr,
      ...(threadId ? { message_thread_id: threadId } : {}),
      reply_to_message_id: msg.message_id,
      text: "🔍 Reading bank receipt with AI...",
    });
    const statusMsgId = statusMsg?.result?.message_id;

    step = "download_file";
    const { buffer, mimeType } = await downloadTelegramFile(cfg.botToken, fileId);
    step = "gemini_ocr";
    const parsed = await parseSlipWithGemini(cfg.geminiKey, buffer, mimeType);

    if (!parsed.isPaymentSlip || parsed.amountThb <= 0) {
      // Ignore normal photos quietly (delete temp status message)
      if (statusMsgId) {
        await tgCall(cfg.botToken, "deleteMessage", { chat_id: chatIdStr, message_id: statusMsgId });
      }
      return res.status(200).json({ ok: true, ignored: "not_a_slip" });
    }

    const sb = getSupabase();
    const caption = String(msg.caption || "").trim();
    const season = getSeasonForDate(parsed.dateIso);

    let suppliers: KbankSupplierRow[] = [];
    try {
      const { data: cfgRow } = await sb
        .from("acc_village_config")
        .select("kbank_suppliers")
        .eq("season", season)
        .maybeSingle();
      if (Array.isArray(cfgRow?.kbank_suppliers)) {
        suppliers = cfgRow.kbank_suppliers as KbankSupplierRow[];
      }
    } catch {
      suppliers = [];
    }

    const vClass = classifyVillageSlip(parsed, caption, suppliers);
    const pClass = classifyPizzaSlip(parsed, caption);
    const combinedSlipText = `${caption} ${parsed.recipientName} ${parsed.memo} ${parsed.suggestedDescription}`;
    const isPjPower =
      vClass.code === "ENERGY-FP" &&
      /P\.?\s*J\.?\s*POWER|พีเจ\s*เพาเวอร์/i.test(combinedSlipText);
    const restOutMatch =
      branch === "village" && !isPjPower ? matchVillageRestOutCost(combinedSlipText) : null;

    const draftId = crypto.randomBytes(5).toString("hex");
    const draft: SlipDraft = {
      id: draftId,
      chatId: chatIdStr,
      threadId,
      messageId: statusMsgId || msg.message_id,
      branch,
      dateIso: parsed.dateIso,
      amountThb: parsed.amountThb,
      bankName: parsed.bankName,
      senderAccountLast4: parsed.senderAccountLast4,
      senderName: parsed.senderName,
      recipientName: parsed.recipientName,
      referenceId: parsed.referenceId,
      memo: parsed.memo,
      caption,
      villageCode: isPjPower ? "ENERGY-FP" : restOutMatch ? "ORDINARY" : vClass.code,
      villageTarget: restOutMatch ? "rest_out_cost" : "cost",
      villageDescription: isPjPower
        ? "Energy (select meter)"
        : restOutMatch
        ? restOutMatch.label
        : vClass.description,
      isElectricity: isPjPower,
      appliedRestOutCostAmount: 0,
      pizzaMethod: pClass.method,
      pizzaDescription: pClass.description,
      matchedRule:
        branch === "village"
          ? isPjPower
            ? "Electricity: PJ Power (select meter)"
            : restOutMatch
            ? `Auto: Out Cost Restaurant (${restOutMatch.label})`
            : vClass.matchedRule
          : pClass.matchedRule,
      duplicateWarning: "",
      createdAt: new Date().toISOString(),
    };

    step = "check_duplicate";
    const dupCheck = await checkDuplicateDetailed(sb, draft);
    if (dupCheck.kind === "exact") {
      const branchLabel =
        dupCheck.existingBranch === "village"
          ? "🏝️ Flower Power Village"
          : "🍕 Flower Power Pizza";
      const dupText = [
        "⛔ <b>DUPLICATE RECEIPT — DISCARDED</b>",
        "",
        `This receipt is <b>already recorded</b> in <b>${branchLabel}</b>:`,
        `📅 Date: <b>${escHtml(dupCheck.existingDate || draft.dateIso)}</b>`,
        `💰 Amount: <b>${escHtml(fmtThb(dupCheck.existingAmount ?? draft.amountThb))}</b>`,
        `📝 Description: <b>${escHtml(dupCheck.existingDesc || "—")}</b>`,
        draft.referenceId ? `🔖 Ref.: <code>${escHtml(draft.referenceId)}</code>` : "",
        "",
        "<i>Duplicate copy discarded automatically. Nothing was saved.</i>",
      ]
        .filter((l, i, arr) => l !== "" || (i > 0 && arr[i - 1] !== ""))
        .join("\n");

      if (statusMsgId) {
        await tgCall(cfg.botToken, "editMessageText", {
          chat_id: chatIdStr,
          message_id: statusMsgId,
          text: dupText,
          parse_mode: "HTML",
        });
      } else {
        await tgCall(cfg.botToken, "sendMessage", {
          chat_id: chatIdStr,
          ...(threadId ? { message_thread_id: threadId } : {}),
          reply_to_message_id: msg.message_id,
          text: dupText,
          parse_mode: "HTML",
        });
      }
      return res.status(200).json({ ok: true, discarded: "exact_duplicate" });
    }

    draft.duplicateWarning = dupCheck.warning;
    step = "auto_archive";
    if (draft.branch === "village") {
      if (draft.villageTarget === "rest_out_cost") {
        await addVillageRestaurantOutCost(sb, draft);
      } else {
        await commitVillageSlip(sb, draft);
      }
      draft.archived = true;
    } else {
      const { sheetSynced } = await commitPizzaSlipWithSheetSync(
        sb,
        draft,
        cfg.sheetUrl,
        cfg.sheetSecret
      );
      draft.archived = true;
      draft.sheetSynced = sheetSynced;
    }

    step = "save_draft";
    await saveDraft(sb, draft);

    step = "send_card";
    const card = renderDraftCard(draft);
    if (statusMsgId) {
      await editDraftCardSafe(cfg.botToken, chatIdStr, statusMsgId, draft, card);
    } else {
      await tgCall(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        ...(threadId ? { message_thread_id: threadId } : {}),
        reply_to_message_id: msg.message_id,
        text: card.text,
        parse_mode: "HTML",
        reply_markup: card.reply_markup,
      });
    }

    return res.status(200).json({ ok: true, draftId, archived: true });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const errMsg = rawMsg.startsWith("[") ? rawMsg : `[${step}] ${rawMsg}`;
    console.error("[accounting-slip-webhook]", errMsg);
    try {
      const msgObj = update?.message;
      if (msgObj?.chat?.id && cfg.botToken) {
        await tgCall(cfg.botToken, "sendMessage", {
          chat_id: String(msgObj.chat.id),
          ...(msgObj.message_thread_id ? { message_thread_id: msgObj.message_thread_id } : {}),
          reply_to_message_id: msgObj.message_id,
          parse_mode: "HTML",
          text: `⚠️ <b>Receipt read error:</b> ${escHtml(errMsg.slice(0, 220))}`,
        });
      }
    } catch {
      // Ignore secondary Telegram failure
    }
    return res.status(200).json({ ok: false, error: errMsg });
  }
}

export async function handleAccountingSlipWebhookSetup(req: VercelRequest, res: VercelResponse) {
  const cfg = getConfig();
  const authHeader = String(req.headers.authorization || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const querySecret = String(req.query?.secret || "").trim();
  const provided = bearer || querySecret;
  const expected = cfg.webhookSecret || (process.env.CRON_SECRET || "").trim();

  if (!expected || provided !== expected) {
    return res.status(401).json({ ok: false, error: "Autorizzazione non valida." });
  }
  if (!cfg.botToken) {
    return res.status(400).json({ ok: false, error: "ACCOUNTING_TG_BOT_TOKEN mancante su Vercel." });
  }

  const targetUrl = String(req.query?.url || DEFAULT_WEBHOOK_URL).trim();
  const setRes = await tgCall(cfg.botToken, "setWebhook", {
    url: targetUrl,
    ...(cfg.webhookSecret ? { secret_token: cfg.webhookSecret } : {}),
    allowed_updates: ["message", "callback_query"],
  });
  await tgCall(cfg.botToken, "setMyCommands", {
    commands: [
      { command: "acc", description: "Open Accounting App (Village / Pizza)" },
      { command: "topicid", description: "Show current topic ID" },
    ],
  });
  const info = await tgCall(cfg.botToken, "getWebhookInfo", {});

  return res.status(200).json({
    ok: Boolean(setRes.ok),
    webhookUrl: targetUrl,
    chatId: cfg.chatId,
    villageThreadId: cfg.villageThreadId,
    pizzaThreadId: cfg.pizzaThreadId || "(tutti gli altri topic del supergruppo)",
    pendingUpdates: info?.result?.pending_update_count ?? 0,
    lastError: info?.result?.last_error_message || null,
  });
}
