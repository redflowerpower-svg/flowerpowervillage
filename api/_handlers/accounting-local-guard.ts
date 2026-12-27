import { VercelRequest, VercelResponse } from "@vercel/node";
import { getSupabaseClient, sendDepartmentTelegramMessage } from "../_helpers/telegram.js";
import {
  handleAccountingSlipWebhook,
  handleAccountingSlipWebhookSetup,
} from "./accounting-slip-webhook.js";
import { handleAccountingMobileApi } from "./accounting-mobile-api.js";

const MONTHS_IT = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
];

function getPreviousMonthBangkok(): { year: number; month: number; period: string; label: string } {
  const bkkNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const year = bkkNow.getUTCMonth() === 0 ? bkkNow.getUTCFullYear() - 1 : bkkNow.getUTCFullYear();
  const month = bkkNow.getUTCMonth() === 0 ? 12 : bkkNow.getUTCMonth();
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const label = `${MONTHS_IT[month - 1]} ${year}`;
  return { year, month, period, label };
}

function getPreviousPeriodStr(year: number, month: number): string {
  const py = month === 1 ? year - 1 : year;
  const pm = month === 1 ? 12 : month - 1;
  return `${py}-${String(pm).padStart(2, "0")}`;
}

/**
 * Lightweight online guard for /api/acc/* when deployed on Vercel.
 * Heavy local accounting engines (mupdf, local Google Drive G:\, headless Edge PDF)
 * run EXCLUSIVELY in the local Vite middleware (server/accounting/viteAccountingPlugin.ts).
 *
 * Exception: /api/acc/monthly-reminder-cron runs lightweight read-only checks on Supabase
 * and sends a Telegram reminder on the 2nd of each month at 10:00 Bangkok time.
 */
export async function handleAccountingLocalGuard(req: VercelRequest, res: VercelResponse) {
  const rawUrl = req.url || "";
  const pathname = rawUrl.split("?")[0].replace(/^\/+/, "").toLowerCase();
  const queryRoute = Array.isArray(req.query?.route)
    ? req.query.route.join("/")
    : String(req.query?.route || "");
  const normalizedPathname = pathname.replace(/^api\//i, "").replace(/\/$/, "");
  const cleanPath = (
    normalizedPathname === "acc" && queryRoute ? queryRoute : normalizedPathname || queryRoute || ""
  )
    .replace(/^api\//i, "")
    .replace(/\/$/, "")
    .toLowerCase();

  if ((cleanPath === "acc/status" || cleanPath === "acc-status") && (req.method === "GET" || req.method === "HEAD")) {
    return res.status(200).json({
      localMode: false,
      environment: "vercel",
      driveMounted: false,
      sheetSyncEnabled: false,
      supabaseConnected: false,
      message: "Il modulo Contabilità è disponibile solo in modalità locale sul PC (localhost).",
    });
  }

  if (cleanPath === "acc/slip-webhook" || cleanPath === "acc-slip-webhook") {
    return handleAccountingSlipWebhook(req, res);
  }

  if (cleanPath === "acc/slip-webhook-setup" || cleanPath === "acc-slip-webhook-setup") {
    return handleAccountingSlipWebhookSetup(req, res);
  }

  if (cleanPath === "acc/mobile-pizza" || cleanPath === "acc-mobile-pizza") {
    return handleAccountingMobileApi(req, res);
  }

  if (cleanPath === "acc/monthly-reminder-cron" || cleanPath === "acc-monthly-reminder-cron") {
    const isVercelCron = Boolean(req.headers["x-vercel-cron"]);
    const authHeader = String(req.headers.authorization || "");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const cronSecret = process.env.CRON_SECRET || "";
    const hasValidCronSecret = Boolean(cronSecret && token === cronSecret);

    let hasValidAdminSession = false;
    let supabase: ReturnType<typeof getSupabaseClient> | null = null;
    try {
      supabase = getSupabaseClient();
      if (!isVercelCron && !hasValidCronSecret && token) {
        const { data: userData } = await supabase.auth.getUser(token);
        hasValidAdminSession = Boolean(userData?.user);
      }
    } catch {
      supabase = null;
    }

    if (!isVercelCron && !hasValidCronSecret && !hasValidAdminSession) {
      return res.status(401).json({ ok: false, error: "Cron o sessione Admin non autorizzata." });
    }

    const { year, month, period, label } = getPreviousMonthBangkok();
    const prevResidualPeriod = getPreviousPeriodStr(year, month);

    let suppliersCount = 0;
    let hasLoyverse = false;
    let hasLineman = false;
    let hasShopee = false;
    let residualAmount: number | null = null;

    if (supabase) {
      try {
        const { data: monthRow } = await supabase
          .from("acc_pizza_months")
          .select("costs, loyverse_import, lineman, shopee")
          .eq("period", period)
          .maybeSingle();

        if (monthRow) {
          const costs = Array.isArray(monthRow.costs) ? monthRow.costs : [];
          suppliersCount = costs.filter((c: any) =>
            /\b((makro|macro|markro)\s+invoice|zaino)\b/i.test(String(c?.description || ""))
          ).length;
          hasLoyverse = Boolean(
            monthRow.loyverse_import &&
              Array.isArray(monthRow.loyverse_import.dishes) &&
              monthRow.loyverse_import.dishes.length > 0
          );
          hasLineman = Number(monthRow.lineman?.gross || 0) > 0;
          hasShopee = Number(monthRow.shopee?.gross || 0) > 0;
        }
      } catch {
        // Non-fatal read-only check
      }

      try {
        const { data: resRow } = await supabase
          .from("acc_village_monthly_residuals")
          .select("residual_for_next_month")
          .eq("period", prevResidualPeriod)
          .maybeSingle();
        if (resRow && resRow.residual_for_next_month != null) {
          residualAmount = Number(resRow.residual_for_next_month);
        }
      } catch {
        // Non-fatal read-only check
      }
    }

    const readyLines = [
      `• Loyverse API: ${hasLoyverse ? "già importato" : "pronto al download automatico"}`,
      `• Pagamenti Ksher & Omise: live dal gestionale`,
      `• Fatture Telegram Makro Invoice / Zaino: <b>${suppliersCount}</b> trovate per il Village`,
      `• LINE MAN / Shopee: ${hasLineman && hasShopee ? "già compilati" : "recuperabili da Gmail Bridge"}`,
    ];
    if (residualAmount !== null) {
      readyLines.push(`• Residuo Village riportato: <b>${residualAmount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} THB</b>`);
    }

    const message = [
      `📅 <b>Promemoria Chiusura Contabile — ${label} (${period})</b>`,
      ``,
      `<b>Già pronto / automatico:</b>`,
      ...readyLines,
      ``,
      `<b>3 azioni rapide rimaste (meno di 2 minuti):</b>`,
      `1️⃣ App <b>K-Shop</b> → 1 tap per inviare il report KPSR via email`,
      `2️⃣ App <b>K BIZ</b> → 2 clic "Send to Email" per estratti FPP (<code>782-0</code>) e FPV (<code>786-7</code>)`,
      `3️⃣ Apri sul PC: <code>http://localhost:3000/admin?dept=accounting</code> (Auto-Pilot + "Prepara Mese in 1 Clic")`,
    ].join("\n");

    const tgRes = await sendDepartmentTelegramMessage("village", message, {
      topic: "DAILY_REPORT",
      isServiceSuccess: true,
    });

    return res.status(200).json({
      ok: true,
      period,
      telegramSent: tgRes.success,
      error: tgRes.error,
    });
  }

  return res.status(503).json({
    localOnly: true,
    localMode: false,
    environment: "vercel",
    error: "Il modulo Contabilità è disponibile solo in modalità locale sul PC (localhost).",
  });
}
