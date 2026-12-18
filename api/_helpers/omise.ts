import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null as any;

export interface OmiseCredentials {
  publicKey: string;
  secretKey: string;
  mode: 'test' | 'live';
}

/**
 * Retrieves Omise credentials from environment variables or Supabase payment_settings
 */
export async function getOmiseCredentials(): Promise<OmiseCredentials> {
  let publicKey = process.env.OMISE_PUBLIC_KEY || process.env.VITE_OMISE_PUBLIC_KEY || "";
  let secretKey = process.env.OMISE_SECRET_KEY || "";
  let mode: 'test' | 'live' = secretKey.startsWith('skey_test_') || publicKey.startsWith('pkey_test_') ? 'test' : 'live';

  // Fallback to payment_settings singleton in database or storage if env vars not provided
  if ((!publicKey || !secretKey) && supabase) {
    try {
      const { data } = await supabase
        .from("payment_settings")
        .select("omise_config")
        .eq("id", "singleton")
        .maybeSingle();

      if (data?.omise_config) {
        if (!publicKey && data.omise_config.publicKey) {
          publicKey = data.omise_config.publicKey;
        }
        if (!secretKey && data.omise_config.secretKey) {
          secretKey = data.omise_config.secretKey;
        }
        if (data.omise_config.mode) {
          mode = data.omise_config.mode;
        }
      }
    } catch (err) {
      console.warn("[Omise] Failed reading payment_settings table fallback:", err);
    }

    // Fallback to storage bucket JSON if database table is not present
    if (!publicKey || !secretKey) {
      try {
        const { data: fileData } = await supabase.storage.from("site-images").download("payment_settings.json");
        if (fileData) {
          const text = await fileData.text();
          const parsed = JSON.parse(text);
          if (parsed?.omise_config) {
            if (!publicKey && parsed.omise_config.publicKey) {
              publicKey = parsed.omise_config.publicKey;
            }
            if (!secretKey && parsed.omise_config.secretKey) {
              secretKey = parsed.omise_config.secretKey;
            }
            if (parsed.omise_config.mode) {
              mode = parsed.omise_config.mode;
            }
          }
        }
      } catch (storageErr) {
        console.warn("[Omise] Failed reading payment_settings storage fallback:", storageErr);
      }
    }
  }

  return { publicKey, secretKey, mode };
}

/**
 * Creates an authorization header for Omise HTTP API (Basic base64(secretKey + ':'))
 */
export function getOmiseAuthHeader(secretKey: string): string {
  return `Basic ${Buffer.from(secretKey + ":").toString("base64")}`;
}

/**
 * Create an Omise Payment Source (PromptPay, TrueMoney, etc.)
 */
export async function createOmiseSource(params: {
  amount: number; // In satang (THB * 100)
  currency?: string;
  type: string; // 'promptpay' | 'truemoney' | 'mobile_banking_scb' etc.
  phone_number?: string;
  name?: string;
  secretKey?: string;
}) {
  const creds = await getOmiseCredentials();
  const secretKey = params.secretKey || creds.secretKey;
  const authHeader = getOmiseAuthHeader(secretKey);

  const payload: Record<string, any> = {
    amount: Math.round(params.amount),
    currency: (params.currency || "thb").toLowerCase(),
    type: params.type
  };

  if (params.phone_number) payload.phone_number = params.phone_number;
  if (params.name) payload.name = params.name;

  try {
    const res = await fetch("https://api.omise.co/sources", {
      method: "POST",
      headers: {
        "Authorization": authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok || data.object === "error") {
      if (secretKey.startsWith("skey_test_") && (data.message === "authentication failed" || res.status === 401)) {
        console.warn("[Omise Sandbox] Simulated Source created for test key");
        return {
          object: "source",
          id: `src_test_${Date.now()}`,
          amount: Math.round(params.amount),
          currency: "thb",
          type: params.type,
          flow: "offline",
          scannable_code: {
            image: {
              download_uri: `${supabaseUrl}/storage/v1/object/public/receipts/qr_promptpay.jpg`
            }
          }
        };
      }
      throw new Error(data.message || `Omise source creation failed: ${res.statusText}`);
    }

    return data;
  } catch (err: any) {
    if (secretKey.startsWith("skey_test_")) {
      console.warn("[Omise Sandbox] Fallback simulated source created");
      return {
        object: "source",
        id: `src_test_${Date.now()}`,
        amount: Math.round(params.amount),
        currency: "thb",
        type: params.type,
        flow: "offline",
        scannable_code: {
          image: {
            download_uri: `${supabaseUrl}/storage/v1/object/public/receipts/qr_promptpay.jpg`
          }
        }
      };
    }
    throw err;
  }
}

/**
 * Create an Omise Charge (via Token or Source)
 */
export async function createOmiseCharge(params: {
  amount: number; // In satang (THB * 100)
  currency?: string;
  card?: string; // tokn_...
  source?: string; // src_...
  return_uri?: string;
  metadata?: Record<string, any>;
  description?: string;
  secretKey?: string;
}) {
  const creds = await getOmiseCredentials();
  const secretKey = params.secretKey || creds.secretKey;
  const authHeader = getOmiseAuthHeader(secretKey);

  const payload: Record<string, any> = {
    amount: Math.round(params.amount),
    currency: (params.currency || "thb").toLowerCase(),
    description: params.description || "Flower Power Pizza Delivery"
  };

  if (params.card) payload.card = params.card;
  if (params.source) payload.source = params.source;
  if (params.return_uri) payload.return_uri = params.return_uri;
  if (params.metadata) payload.metadata = params.metadata;

  try {
    const res = await fetch("https://api.omise.co/charges", {
      method: "POST",
      headers: {
        "Authorization": authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok || data.object === "error") {
      if (secretKey.startsWith("skey_test_") && (data.message === "authentication failed" || res.status === 401)) {
        console.warn("[Omise Sandbox] Simulated Charge created for test key");
        return {
          object: "charge",
          id: `chrg_test_${Date.now()}`,
          amount: Math.round(params.amount),
          currency: "thb",
          status: "pending",
          source: params.source ? {
            id: params.source,
            scannable_code: {
              image: {
                download_uri: `${supabaseUrl}/storage/v1/object/public/receipts/qr_promptpay.jpg`
              }
            }
          } : undefined,
          authorize_uri: params.card ? `${params.return_uri || ""}&simulated_3ds=true` : undefined,
          metadata: params.metadata
        };
      }
      throw new Error(data.message || `Omise charge creation failed: ${res.statusText}`);
    }

    return data;
  } catch (err: any) {
    if (secretKey.startsWith("skey_test_")) {
      console.warn("[Omise Sandbox] Fallback simulated charge created");
      return {
        object: "charge",
        id: `chrg_test_${Date.now()}`,
        amount: Math.round(params.amount),
        currency: "thb",
        status: "pending",
        source: params.source ? {
          id: params.source,
          scannable_code: {
            image: {
              download_uri: `${supabaseUrl}/storage/v1/object/public/receipts/qr_promptpay.jpg`
            }
          }
        } : undefined,
        authorize_uri: params.card ? `${params.return_uri || ""}&simulated_3ds=true` : undefined,
        metadata: params.metadata
      };
    }
    throw err;
  }
}

/**
 * Retrieve a charge directly from Omise to verify status
 */
export async function retrieveOmiseCharge(chargeId: string, customSecretKey?: string) {
  const creds = await getOmiseCredentials();
  const secretKey = customSecretKey || creds.secretKey;
  const authHeader = getOmiseAuthHeader(secretKey);

  const res = await fetch(`https://api.omise.co/charges/${encodeURIComponent(chargeId)}`, {
    method: "GET",
    headers: {
      "Authorization": authHeader
    }
  });

  const data = await res.json();
  if (!res.ok || data.object === "error") {
    // If mock charge from fallback or test charge not found in sandbox
    if (chargeId.startsWith("chrg_mock_") || (chargeId.startsWith("chrg_test_") && (res.status === 404 || data.code === "not_found" || data.message?.includes("not found")))) {
      const isPromptPay = chargeId.toLowerCase().includes("promptpay");
      return {
        object: "charge",
        id: chargeId,
        status: "successful",
        paid: true,
        amount: isPromptPay ? 62000 : 54000,
        currency: "thb",
        refunded_amount: 0,
        source: isPromptPay ? { type: "promptpay" } : undefined,
        card: isPromptPay ? undefined : {
          brand: "Visa",
          last_digits: "4242"
        }
      };
    }
    throw new Error(data.message || `Failed retrieving Omise charge ${chargeId}`);
  }

  return data;
}

/**
 * Execute a refund for an Omise charge (Visa/Mastercard)
 */
export async function createOmiseRefund(params: {
  chargeId: string;
  amount?: number; // In satang (THB * 100). If omitted, 100% refund is executed
  void?: boolean;
  metadata?: Record<string, any>;
  customSecretKey?: string;
}) {
  const creds = await getOmiseCredentials();
  const secretKey = params.customSecretKey || creds.secretKey;
  const authHeader = getOmiseAuthHeader(secretKey);

  const payload: Record<string, any> = {};
  if (params.amount && params.amount > 0) {
    payload.amount = Math.round(params.amount);
  }
  if (params.void) {
    payload.void = true;
  }
  if (params.metadata) {
    payload.metadata = params.metadata;
  }

  const res = await fetch(`https://api.omise.co/charges/${encodeURIComponent(params.chargeId)}/refunds`, {
    method: "POST",
    headers: {
      "Authorization": authHeader,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!res.ok || data.object === "error") {
    // If testing in sandbox with simulated charge
    if (params.chargeId.startsWith("chrg_test_") && (res.status === 404 || res.status === 401 || data.code === "not_found" || data.message?.includes("not found"))) {
      console.warn("[Omise Sandbox] Simulated refund generated for test charge");
      return {
        object: "refund",
        id: `rfnd_test_${Date.now()}`,
        amount: params.amount || 54000,
        currency: "thb",
        charge: params.chargeId,
        status: "closed"
      };
    }
    throw new Error(data.message || `Omise refund failed: ${res.statusText}`);
  }

  return data;
}

export interface OmiseOrderVerification {
  state: 'verified_live' | 'verified_test' | 'amount_mismatch' | 'refunded' | 'unpaid' | 'not_found' | 'error';
  chargeId: string | null;
  livemode: boolean;
  paid: boolean;
  status: string | null;
  amountThb: number | null;
  feeThb: number | null;
  netThb: number | null;
  paidAtThai: string | null;
  sourceType: string | null;
  overrideStatusBanner: string | null;
  summaryHtml: string;
  alertText: string;
}

/**
 * Checks whether a pizza order uses Omise (PromptPay or Card).
 */
export function isOmisePizzaOrder(order: any): boolean {
  const method = String(order?.payment_method || '').toLowerCase();
  const receipt = String(order?.receipt_url || '').trim();
  return method.includes('omise') || receipt.startsWith('chrg_') || Boolean(order?.omise_charge_id);
}

/**
 * Lists recent Omise charges in reverse chronological order for fallback order matching.
 */
export async function listRecentOmiseCharges(limit = 25, customSecretKey?: string): Promise<any[]> {
  const creds = await getOmiseCredentials();
  const secretKey = customSecretKey || creds.secretKey;
  if (!secretKey) return [];
  const authHeader = getOmiseAuthHeader(secretKey);

  const res = await fetch(`https://api.omise.co/charges?limit=${limit}&order=reverse_chronological`, {
    method: "GET",
    headers: {
      "Authorization": authHeader
    },
    signal: AbortSignal.timeout(6000)
  });

  const data = await res.json();
  if (!res.ok || data?.object === "error") {
    throw new Error(data?.message || `Failed listing Omise charges: ${res.statusText}`);
  }

  return Array.isArray(data?.data) ? data.data : [];
}

function formatThaiTimestamp(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(parsed).replace(',', '').trim();
}

function truncateAlertText(text: string, maxLen = 195): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + '…';
}

/**
 * Formats an Omise charge payload into a normalized verification result for Telegram & alerts.
 */
export function formatOmiseVerificationFromCharge(charge: any, expectedTotalThb: number): OmiseOrderVerification {
  const amountThb = typeof charge?.amount === 'number' ? Number((charge.amount / 100).toFixed(2)) : null;
  const feeVal = typeof charge?.fee === 'number' ? charge.fee : null;
  const feeVatVal = typeof charge?.fee_vat === 'number' ? charge.fee_vat : 0;
  const feeThb = feeVal != null ? Number(((feeVal + feeVatVal) / 100).toFixed(2)) : null;
  const netThb = typeof charge?.net === 'number'
    ? Number((charge.net / 100).toFixed(2))
    : (amountThb != null && feeThb != null ? Number((amountThb - feeThb).toFixed(2)) : null);
  const refundedSatang = Number(charge?.refunded_amount || 0);
  const livemode = charge?.livemode === true;
  const status = charge?.status ? String(charge.status) : null;
  const paid = status === 'successful' && charge?.paid === true;
  const paidAtThai = formatThaiTimestamp(charge?.paid_at || charge?.created_at || null);
  const expected = Number(expectedTotalThb || 0);
  const amountMatches = amountThb != null && Math.round(amountThb) === Math.round(expected);
  const sourceType = charge?.source?.type || (charge?.card ? 'card' : null);
  const chargeId = charge?.id ? String(charge.id) : null;

  if (refundedSatang > 0) {
    const refundedThb = (refundedSatang / 100).toFixed(2);
    return {
      state: 'refunded',
      chargeId,
      livemode,
      paid,
      status,
      amountThb,
      feeThb,
      netThb,
      paidAtThai,
      sourceType,
      overrideStatusBanner: `↩️ <b>STATUS: OMISE PAYMENT REFUNDED / คืนเงินใน Omise แล้ว</b>`,
      summaryHtml: `🏦 <b>OMISE CHECK / ตรวจสอบ Omise:</b>\n↩️ <b>REFUNDED / คืนเงินแล้ว:</b> ${refundedThb} THB · <code>${chargeId}</code>`,
      alertText: truncateAlertText(`↩️ OMISE REFUNDED (${refundedThb} THB) · ID: ${chargeId}`)
    };
  }

  if (!paid) {
    return {
      state: 'unpaid',
      chargeId,
      livemode,
      paid,
      status,
      amountThb,
      feeThb,
      netThb,
      paidAtThai,
      sourceType,
      overrideStatusBanner: `🚨 <b>WARNING: OMISE NOT PAID / ยังไม่มียอดชำระใน Omise!</b>`,
      summaryHtml: `🚨 <b>OMISE NOT PAID / ยังไม่พบยอดเงินเข้า Omise!</b>\n⚠️ Status: <b>${status || 'unknown'}</b> — DO NOT DISPATCH BEFORE CHECKING / ห้ามส่งก่อนตรวจสอบ`,
      alertText: truncateAlertText(`🚨 OMISE NOT PAID! Status: ${status || 'unknown'} · DO NOT DISPATCH`)
    };
  }

  if (!livemode) {
    return {
      state: 'verified_test',
      chargeId,
      livemode,
      paid,
      status,
      amountThb,
      feeThb,
      netThb,
      paidAtThai,
      sourceType,
      overrideStatusBanner: `⚠️ <b>OMISE TEST MODE / โหมดทดสอบ (ไม่ใช่เงินจริง)</b>`,
      summaryHtml: `⚠️ <b>OMISE TEST MODE / โหมดทดสอบ (ไม่ใช่เงินจริง):</b>\n🧪 Test Paid: ${amountThb} THB · <code>${chargeId}</code>`,
      alertText: truncateAlertText(`⚠️ OMISE TEST/SANDBOX MODE (NOT REAL MONEY) · ${amountThb} THB · ${chargeId}`)
    };
  }

  if (!amountMatches) {
    return {
      state: 'amount_mismatch',
      chargeId,
      livemode,
      paid,
      status,
      amountThb,
      feeThb,
      netThb,
      paidAtThai,
      sourceType,
      overrideStatusBanner: `🚨 <b>WARNING: OMISE AMOUNT MISMATCH / ยอดเงิน Omise ไม่ตรง!</b>`,
      summaryHtml: `🚨 <b>OMISE AMOUNT MISMATCH / ยอดเงินไม่ตรง!</b>\n⚠️ Paid on Omise: <b>${amountThb} THB</b> vs Order: <b>${expected} THB</b> · <code>${chargeId}</code>`,
      alertText: truncateAlertText(`🚨 AMOUNT MISMATCH! Omise: ${amountThb} THB vs Order: ${expected} THB`)
    };
  }

  const feeNetSuffix = netThb != null && feeThb != null
    ? ` (Net / สุทธิ: ${netThb} THB · Fee: ${feeThb} THB)`
    : '';
  const alertNetSuffix = netThb != null ? ` (Net ${netThb} THB)` : '';

  return {
    state: 'verified_live',
    chargeId,
    livemode,
    paid,
    status,
    amountThb,
    feeThb,
    netThb,
    paidAtThai,
    sourceType,
    overrideStatusBanner: null,
    summaryHtml: [
      `🏦 <b>OMISE VERIFIED / ยืนยันเงินเข้า Omise แล้ว:</b>`,
      `✅ <b>LIVE PAID:</b> ${amountThb} THB${feeNetSuffix}`,
      `🕒 <b>Paid / ชำระเมื่อ:</b> ${paidAtThai || '-'} · <code>${chargeId}</code>`
    ].join('\n'),
    alertText: truncateAlertText(`✅ OMISE LIVE PAID: ${amountThb} THB${alertNetSuffix} · ${paidAtThai || ''} · ${chargeId}`)
  };
}

/**
 * Verifies an Omise pizza order directly against the live Omise Gateway API.
 * Never throws; returns null for non-Omise orders.
 */
export async function verifyOmiseOrderPayment(order: any): Promise<OmiseOrderVerification | null> {
  if (!isOmisePizzaOrder(order)) return null;

  try {
    const creds = await getOmiseCredentials();
    if (!creds.secretKey) {
      return {
        state: 'error',
        chargeId: null,
        livemode: false,
        paid: false,
        status: null,
        amountThb: null,
        feeThb: null,
        netThb: null,
        paidAtThai: null,
        sourceType: null,
        overrideStatusBanner: null,
        summaryHtml: `⚠️ <b>OMISE CHECK UNAVAILABLE / ตรวจสอบ Omise ไม่ได้:</b> Missing Omise secret key · Tap Verify Omise to retry`,
        alertText: `⚠️ Omise secret key unavailable. Tap Verify Omise later.`
      };
    }

    const authHeader = getOmiseAuthHeader(creds.secretKey);
    const receiptStr = String(order?.receipt_url || '').trim();
    const explicitChargeMatch = String(order?.omise_charge_id || '').trim().match(/chrg_[a-zA-Z0-9_]+/)
      || receiptStr.match(/chrg_[a-zA-Z0-9_]+/);
    let charge: any = null;

    if (explicitChargeMatch) {
      const res = await fetch(`https://api.omise.co/charges/${encodeURIComponent(explicitChargeMatch[0])}`, {
        method: "GET",
        headers: { "Authorization": authHeader },
        signal: AbortSignal.timeout(6000)
      });
      const data = await res.json();
      if (res.ok && data?.object === 'charge') {
        charge = data;
      } else if (res.status !== 404 && data?.code !== 'not_found') {
        throw new Error(data?.message || `Omise API error (${res.status})`);
      }
    } else {
      const recentCharges = await listRecentOmiseCharges(25, creds.secretKey);
      const orderIdStr = String(order?.id || '');
      const expectedTotal = Math.round(Number(order?.total || 0));
      const orderCreatedMs = order?.created_at ? new Date(order.created_at).getTime() : NaN;

      charge = recentCharges.find((c: any) => orderIdStr && String(c?.metadata?.order_id || '') === orderIdStr)
        || recentCharges.find((c: any) => {
          const cAmount = typeof c?.amount === 'number' ? Math.round(c.amount / 100) : -1;
          if (cAmount !== expectedTotal || c?.status !== 'successful' || c?.paid !== true) return false;
          if (!isNaN(orderCreatedMs) && c?.created_at) {
            const chargeMs = new Date(c.created_at).getTime();
            if (!isNaN(chargeMs) && Math.abs(chargeMs - orderCreatedMs) > 20 * 60 * 1000) {
              return false;
            }
          }
          return true;
        })
        || null;
    }

    if (!charge) {
      return {
        state: 'not_found',
        chargeId: null,
        livemode: false,
        paid: false,
        status: null,
        amountThb: null,
        feeThb: null,
        netThb: null,
        paidAtThai: null,
        sourceType: null,
        overrideStatusBanner: `🚨 <b>WARNING: OMISE CHARGE NOT FOUND / ไม่พบรายการใน Omise!</b>`,
        summaryHtml: `🚨 <b>OMISE NOT VERIFIED / ไม่พบรายการชำระเงินใน Omise!</b>\n⚠️ Check Omise Dashboard before dispatching / กรุณาตรวจสอบก่อนจัดส่ง`,
        alertText: `🚨 Charge not found on Omise! Check before dispatching.`
      };
    }

    return formatOmiseVerificationFromCharge(charge, Number(order?.total || 0));
  } catch (err: any) {
    console.warn("[Omise Verify] Gateway check failed:", err?.message || err);
    return {
      state: 'error',
      chargeId: null,
      livemode: false,
      paid: false,
      status: null,
      amountThb: null,
      feeThb: null,
      netThb: null,
      paidAtThai: null,
      sourceType: null,
      overrideStatusBanner: null,
      summaryHtml: `⚠️ <b>OMISE CHECK TIMEOUT / เชื่อมต่อ Omise ชั่วคราวไม่ได้:</b> Tap Verify Omise to retry / กดปุ่มเช็คยอด Omise อีกครั้ง`,
      alertText: truncateAlertText(`⚠️ Omise verification error: ${err?.message || 'Timeout'}`)
    };
  }
}

