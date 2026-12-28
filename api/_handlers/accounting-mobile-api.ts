import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

/**
 * Isolated Mobile Accounting API for /fp-accounting (Vercel + Supabase).
 * Handles Flower Power Pizza (Supabase acc_pizza_* + bidirectional Google Sheet sync
 * to prevent overwriting manager entries during transition) and lightweight Telegram
 * topic notifications for both Pizza (topic 4) and Village (topic 2).
 *
 * STRICT COMPARTMENT ISOLATION:
 * - Zero imports from api/_helpers/, server/, or src/.
 * - Reads credentials exclusively from process.env.
 * - Requires authenticated Supabase Bearer session for every request.
 */

const DEFAULT_SUPERGROUP_CHAT_ID = "-1005704695279";
const DEFAULT_VILLAGE_THREAD_ID = "2";
const DEFAULT_PIZZA_THREAD_ID = "4";

const LINEMAN_DEFAULT_COMMISSION_RATE = 0.463;
const SHOPEE_DEFAULT_COMMISSION_RATE = 0.396;

function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtThb(n: number): string {
  return `${round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`;
}

function getSupabaseAdmin() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getSheetConfig(): { url: string; secret: string } | null {
  const url = (process.env.GOOGLE_SHEET_SYNC_URL || "").trim();
  const secret = (process.env.GOOGLE_SHEET_SYNC_SECRET || "").trim();
  if (!url || !secret) return null;
  return { url, secret };
}

function getTelegramConfig() {
  return {
    botToken: (process.env.ACCOUNTING_TG_BOT_TOKEN || "").trim(),
    chatId: (process.env.ACCOUNTING_TG_CHAT_ID || DEFAULT_SUPERGROUP_CHAT_ID).trim(),
    villageThreadId: Number.parseInt(
      (process.env.ACCOUNTING_TG_VILLAGE_THREAD_ID || DEFAULT_VILLAGE_THREAD_ID).trim(),
      10
    ),
    pizzaThreadId: Number.parseInt(
      (process.env.ACCOUNTING_TG_PIZZA_THREAD_ID || DEFAULT_PIZZA_THREAD_ID).trim(),
      10
    ),
  };
}

async function notifyAccountingTelegram(branch: "pizza" | "village", htmlText: string) {
  const tg = getTelegramConfig();
  if (!tg.botToken || !tg.chatId) return false;
  const threadId = branch === "village" ? tg.villageThreadId : tg.pizzaThreadId;
  try {
    const res = await fetch(`https://api.telegram.org/bot${tg.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: tg.chatId,
        ...(Number.isFinite(threadId) && threadId > 0 ? { message_thread_id: threadId } : {}),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        text: htmlText,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function resolveAgency(
  inv: { gross?: number; commission?: number; net?: number } | undefined,
  defaultRate: number
) {
  const gross = round2(Number(inv?.gross) || 0);
  const commission = round2(Number(inv?.commission) || 0);
  const net = round2(Number(inv?.net) || 0);
  if (gross <= 0) return { gross: 0, commission: 0, net: 0 };
  if (commission === 0 && (net === 0 || Math.abs(net - gross) < 0.01)) {
    const est = round2(gross * defaultRate);
    return { gross, commission: est, net: round2(Math.max(0, gross - est)) };
  }
  return {
    gross,
    commission,
    net: net > 0 || commission > 0 ? round2(net || Math.max(0, gross - commission)) : gross,
  };
}

const ACTIVE_COST_METHODS = ["CASH", "BANK KIT", "BANK BSS", "RED", "SIMO", "PON"] as const;
const ALL_COST_METHODS = ["CASH", "BANK KIT", "BANK BSS", "RED", "SIMO", "PON", "BANK K"] as const;

interface RemotePizzaMonth {
  costs?: Array<Record<string, unknown>>;
  dailyHotSpring?: Record<string, number>;
  dailyBreakdown?: Record<string, Record<string, unknown>>;
  lineman?: { gross?: number; commission?: number; net?: number };
  shopee?: { gross?: number; commission?: number; net?: number };
  salaries?: Array<Record<string, unknown>>;
  salaryPayments?: Array<Record<string, unknown>>;
  historical?: {
    isSeededHistorical?: boolean;
    historicalWalkingStreetTotal?: number;
    historicalSalaryTotal?: number;
    historicalCostsCash?: number;
    notes?: string;
  };
}

function buildHistoricalPayload(
  localRow: Record<string, any> | null,
  remote: RemotePizzaMonth | null,
  notes: string
) {
  const remoteHist = remote?.historical || null;
  const localWs =
    localRow?.historical_walking_street_total != null
      ? round2(Number(localRow.historical_walking_street_total) || 0)
      : 0;
  const localSal =
    localRow?.historical_salary_total != null
      ? round2(Number(localRow.historical_salary_total))
      : undefined;
  const localCash =
    (localRow?.historical_costs_by_method as Record<string, unknown> | undefined)?.CASH != null
      ? round2(Number((localRow?.historical_costs_by_method as Record<string, unknown>).CASH))
      : undefined;
  const isSeeded = Boolean(
    remoteHist?.isSeededHistorical ??
      (localWs > 0 || localSal !== undefined || localCash !== undefined)
  );
  return {
    isSeededHistorical: isSeeded,
    historicalWalkingStreetTotal: round2(
      Number(remoteHist?.historicalWalkingStreetTotal ?? localWs) || 0
    ),
    historicalSalaryTotal:
      remoteHist?.historicalSalaryTotal !== undefined
        ? round2(Number(remoteHist.historicalSalaryTotal))
        : localSal,
    historicalCostsCash:
      remoteHist?.historicalCostsCash !== undefined
        ? round2(Number(remoteHist.historicalCostsCash))
        : localCash,
    notes,
  };
}

async function computePizzaStats(
  sb: ReturnType<typeof getSupabaseAdmin>,
  modeRaw: string,
  refRaw: string,
  fromRaw?: string,
  toRaw?: string
) {
  const { period: ref } = parsePeriod(refRaw);
  const refYear = Number.parseInt(ref.slice(0, 4), 10);
  const refMonth = Number.parseInt(ref.slice(5, 7), 10);

  const { data: rows, error } = await sb
    .from("acc_pizza_months")
    .select(
      "period, year, month, costs, daily_hot_spring, daily_breakdown, lineman, shopee, salaries, historical_costs_by_method, historical_walking_street_total, historical_salary_total"
    )
    .order("period", { ascending: true });
  if (error) throw new Error(`Failed loading pizza stats: ${error.message}`);

  const finalized = (Array.isArray(rows) ? rows : [])
    .filter((r: any) => /^\d{4}-\d{2}$/.test(String(r.period || "")))
    .map((r: any) => {
      const p = String(r.period);
      const costsList = Array.isArray(r.costs) ? r.costs : [];
      const hasCostRows = costsList.length > 0;
      const cbm: Record<string, number> = {};
      for (const m of ALL_COST_METHODS) cbm[m] = 0;

      let totalCosts = 0;
      if (hasCostRows) {
        for (const c of costsList) {
          const amt = Number(c?.amount) || 0;
          const rawMethod = String(c?.method || "CASH").trim();
          const mKey = (ALL_COST_METHODS as readonly string[]).includes(rawMethod)
            ? rawMethod
            : "CASH";
          cbm[mKey] = round2((cbm[mKey] || 0) + amt);
          totalCosts = round2(totalCosts + amt);
        }
      } else {
        const histCash = Number((r.historical_costs_by_method as any)?.CASH) || 0;
        if (histCash > 0) {
          cbm.CASH = round2(histCash);
          totalCosts = round2(histCash);
        }
      }

      const dhs = (r.daily_hot_spring as Record<string, number>) || {};
      let hsTotal = 0;
      for (let d = 1; d <= 31; d++) {
        hsTotal = round2(hsTotal + (Number(dhs[String(d)]) || 0));
      }
      const wsTotal = round2(Number(r.historical_walking_street_total) || 0);
      const lm = resolveAgency(r.lineman as any, LINEMAN_DEFAULT_COMMISSION_RATE);
      const sp = resolveAgency(r.shopee as any, SHOPEE_DEFAULT_COMMISSION_RATE);

      const salList = Array.isArray(r.salaries) ? r.salaries : [];
      const salSum = round2(salList.reduce((acc: number, s: any) => acc + (Number(s?.amount) || 0), 0));
      const histSal = r.historical_salary_total != null ? round2(Number(r.historical_salary_total) || 0) : 0;
      const totalSalary = salSum > 0 ? salSum : histSal;

      const totalIncomes = round2(hsTotal + wsTotal + lm.net + sp.net);
      const gain = round2(totalIncomes - totalCosts - totalSalary);

      return {
        period: p,
        hsTotal,
        wsTotal,
        linemanNet: lm.net,
        shopeeNet: sp.net,
        totalIncomes,
        totalCosts: round2(totalCosts),
        totalSalary: round2(totalSalary),
        gain,
        costsByMethod: cbm,
      };
    });

  const targetMode =
    modeRaw === "year" || modeRaw === "all" || modeRaw === "custom" ? modeRaw : "last12";
  let label = "";
  let filtered = finalized;
  if (targetMode === "custom" && fromRaw && toRaw) {
    const a = String(fromRaw).slice(0, 7);
    const b = String(toRaw).slice(0, 7);
    const startP = a <= b ? a : b;
    const endP = a <= b ? b : a;
    label = `Custom Range (${startP} → ${endP})`;
    filtered = finalized.filter((m) => m.period >= startP && m.period <= endP);
  } else if (targetMode === "year") {
    const yrStr = String(refYear);
    label = `Full Year ${yrStr}`;
    filtered = finalized.filter((m) => m.period.slice(0, 4) === yrStr);
  } else if (targetMode === "last12") {
    const allowed = new Set<string>();
    let startLabel = "";
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(refYear, refMonth - 1 - i, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      allowed.add(key);
      if (i === 11) startLabel = key;
    }
    label = `Last 12 Months (${startLabel} → ${ref})`;
    filtered = finalized.filter((m) => allowed.has(m.period));
  } else {
    label = "All Recorded Months";
  }

  const activeMonths = filtered.filter(
    (m) => m.totalIncomes > 0 || m.totalCosts > 0 || m.totalSalary > 0
  );

  const costsByMethod: Record<string, number> = {};
  for (const m of ALL_COST_METHODS) costsByMethod[m] = 0;

  let hsTotal = 0;
  let wsTotal = 0;
  let linemanNet = 0;
  let shopeeNet = 0;
  let totalIncomes = 0;
  let totalCosts = 0;
  let totalSalary = 0;
  let gain = 0;
  let bestMonth: (typeof activeMonths)[number] | null = null;
  let worstMonth: (typeof activeMonths)[number] | null = null;

  for (const m of activeMonths) {
    hsTotal = round2(hsTotal + m.hsTotal);
    wsTotal = round2(wsTotal + m.wsTotal);
    linemanNet = round2(linemanNet + m.linemanNet);
    shopeeNet = round2(shopeeNet + m.shopeeNet);
    totalIncomes = round2(totalIncomes + m.totalIncomes);
    totalCosts = round2(totalCosts + m.totalCosts);
    totalSalary = round2(totalSalary + m.totalSalary);
    gain = round2(gain + m.gain);
    for (const cm of ALL_COST_METHODS) {
      costsByMethod[cm] = round2((costsByMethod[cm] || 0) + (Number(m.costsByMethod[cm]) || 0));
    }
    if (!bestMonth || m.gain > bestMonth.gain) bestMonth = m;
    if (!worstMonth || m.gain < worstMonth.gain) worstMonth = m;
  }

  const marginPct = totalIncomes > 0 ? round2((gain / totalIncomes) * 100) : 0;
  const cnt = activeMonths.length || 1;
  const yearsSet = new Set(finalized.map((m) => m.period.slice(0, 4)));

  return {
    ok: true,
    mode: targetMode,
    refPeriod: ref,
    label,
    totals: {
      hsTotal,
      wsTotal,
      linemanNet,
      shopeeNet,
      totalIncomes,
      totalCosts,
      totalSalary,
      gain,
      marginPct,
      costsByMethod,
    },
    averages: {
      activeMonths: activeMonths.length,
      incomes: activeMonths.length > 0 ? round2(totalIncomes / cnt) : 0,
      costs: activeMonths.length > 0 ? round2(totalCosts / cnt) : 0,
      salaries: activeMonths.length > 0 ? round2(totalSalary / cnt) : 0,
      gain: activeMonths.length > 0 ? round2(gain / cnt) : 0,
    },
    bestMonth,
    worstMonth,
    months: [...activeMonths].reverse(),
    availableYears: Array.from(yearsSet).sort().reverse(),
    methods: [...ACTIVE_COST_METHODS],
  };
}

async function pullFreshPizzaMonthFromSheet(
  period: string
): Promise<{ month: RemotePizzaMonth | null; staff: Array<Record<string, unknown>> | null; ok: boolean }> {
  const cfg = getSheetConfig();
  if (!cfg) return { month: null, staff: null, ok: false };
  try {
    const url = `${cfg.url}?action=pull_month&period=${encodeURIComponent(period)}&secret=${encodeURIComponent(cfg.secret)}`;
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) return { month: null, staff: null, ok: false };
    const json = (await res.json()) as {
      ok?: boolean;
      month?: RemotePizzaMonth;
      staff?: Array<Record<string, unknown>>;
    };
    if (!json?.ok) return { month: null, staff: null, ok: false };
    return {
      month: json.month || null,
      staff: Array.isArray(json.staff) ? json.staff : null,
      ok: true,
    };
  } catch {
    return { month: null, staff: null, ok: false };
  }
}

async function pushPizzaMonthToSheet(record: Record<string, unknown>): Promise<boolean> {
  const cfg = getSheetConfig();
  if (!cfg) return false;
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "push_month",
        secret: cfg.secret,
        record,
      }),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return Boolean(res.ok && json?.ok !== false);
  } catch {
    return false;
  }
}

function parsePeriod(raw: unknown): { period: string; year: number; month: number } {
  const clean = String(raw || "").trim();
  const m = clean.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const year = Number.parseInt(m[1], 10);
    const month = Number.parseInt(m[2], 10);
    if (month >= 1 && month <= 12) return { period: `${year}-${m[2]}`, year, month };
  }
  const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const year = bkk.getUTCFullYear();
  const month = bkk.getUTCMonth() + 1;
  return { period: `${year}-${String(month).padStart(2, "0")}`, year, month };
}

function mergeMonth(
  period: string,
  year: number,
  month: number,
  localRow: Record<string, any> | null,
  remote: RemotePizzaMonth | null
) {
  const costs = Array.isArray(remote?.costs)
    ? [...remote.costs]
    : Array.isArray(localRow?.costs)
    ? [...localRow.costs]
    : [];

  const dailyHotSpring: Record<string, number> = {
    ...((localRow?.daily_hot_spring as Record<string, number>) || {}),
    ...(remote?.dailyHotSpring || {}),
  };

  const dailyBreakdown: Record<string, Record<string, unknown>> = {
    ...((localRow?.daily_breakdown as Record<string, Record<string, unknown>>) || {}),
    ...(remote?.dailyBreakdown || {}),
  };

  const lineman = resolveAgency(
    remote?.lineman || (localRow?.lineman as any),
    LINEMAN_DEFAULT_COMMISSION_RATE
  );
  const shopee = resolveAgency(
    remote?.shopee || (localRow?.shopee as any),
    SHOPEE_DEFAULT_COMMISSION_RATE
  );

  const baseSalaries = Array.isArray(remote?.salaries)
    ? remote.salaries.map((s) => ({ ...s }))
    : Array.isArray(localRow?.salaries)
    ? localRow.salaries.map((s: Record<string, unknown>) => ({ ...s }))
    : [];

  // Attach remote.salaryPayments (from Google Sheet SALARY_PAYMENTS tab) so both apps stay 1:1
  if (Array.isArray(remote?.salaryPayments)) {
    const byStaff = new Map<string, Array<Record<string, unknown>>>();
    for (const raw of remote.salaryPayments) {
      const sid = String(raw.staffId || "").trim();
      if (!sid) continue;
      const list = byStaff.get(sid) || [];
      list.push({
        id: String(raw.id || ""),
        date: String(raw.date || ""),
        type: String(raw.type || "").toLowerCase() === "salary" ? "salary" : "advance",
        amount: round2(Number(raw.amount) || 0),
        note: String(raw.note || ""),
      });
      byStaff.set(sid, list);
    }
    for (const s of baseSalaries) {
      const sid = String(s.staffId || "").trim();
      if (byStaff.has(sid)) {
        const list = byStaff.get(sid)!;
        s.payments = list;
        if (list.length > 0) {
          s.amount = round2(list.reduce((acc, x) => acc + (Number(x.amount) || 0), 0));
        }
      }
    }
    for (const [sid, list] of byStaff.entries()) {
      if (!baseSalaries.some((s) => String(s.staffId || "").trim() === sid)) {
        const sample = remote.salaryPayments.find((r) => String(r.staffId || "").trim() === sid);
        baseSalaries.push({
          staffId: sid,
          staffName: String(sample?.staffName || sid),
          amount: round2(list.reduce((acc, x) => acc + (Number(x.amount) || 0), 0)),
          note: "",
          payments: list,
        });
      }
    }
  }

  const salaries = baseSalaries;

  const notes =
    remote?.historical?.notes !== undefined
      ? String(remote.historical.notes)
      : String(localRow?.notes || "");

  return {
    period,
    year,
    month,
    costs,
    dailyHotSpring,
    dailyBreakdown,
    lineman,
    shopee,
    salaries,
    notes,
  };
}

function computeSumFromDailyBreakdown(
  dailyBreakdown: Record<string, Record<string, unknown>>,
  dailyHotSpring: Record<string, number>
) {
  let cash = 0;
  let scan = 0;
  let card = 0;
  let lineman = 0;
  let shopee = 0;
  let registerTotal = 0;
  let daysCount = 0;

  for (let d = 1; d <= 31; d++) {
    const key = String(d);
    const det = dailyBreakdown[key];
    const hs = Number(dailyHotSpring[key]) || 0;
    if (det) {
      const c = Number(det.cash) || 0;
      const s = Number(det.scan) || 0;
      const k = Number(det.card) || 0;
      const l = Number(det.lineman) || 0;
      const sh = Number(det.shopee) || 0;
      const reg = Number(det.registerTotal) || c + s + k;
      cash += c;
      scan += s;
      card += k;
      lineman += l;
      shopee += sh;
      registerTotal += reg;
      if (reg > 0 || l > 0 || sh > 0) daysCount += 1;
    } else if (hs > 0) {
      registerTotal += hs;
      daysCount += 1;
    }
  }

  return {
    daysCount,
    cash: round2(cash),
    scan: round2(scan),
    card: round2(card),
    registerTotal: round2(registerTotal),
    lineman: round2(lineman),
    shopee: round2(shopee),
  };
}

async function saveMergedPizzaMonth(
  sb: ReturnType<typeof getSupabaseAdmin>,
  merged: ReturnType<typeof mergeMonth>,
  existingRow: Record<string, any> | null,
  parallelTask?: Promise<unknown>
) {
  const { error } = await sb.from("acc_pizza_months").upsert(
    {
      period: merged.period,
      year: merged.year,
      month: merged.month,
      costs: merged.costs,
      daily_hot_spring: merged.dailyHotSpring,
      daily_breakdown: merged.dailyBreakdown,
      lineman: merged.lineman,
      shopee: merged.shopee,
      salaries: merged.salaries,
      notes: merged.notes,
      ...(existingRow?.loyverse_import ? { loyverse_import: existingRow.loyverse_import } : {}),
      ...(existingRow?.historical_costs_by_method
        ? { historical_costs_by_method: existingRow.historical_costs_by_method }
        : {}),
      ...(existingRow?.historical_walking_street_total != null
        ? { historical_walking_street_total: existingRow.historical_walking_street_total }
        : {}),
      ...(existingRow?.historical_salary_total != null
        ? { historical_salary_total: existingRow.historical_salary_total }
        : {}),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Failed saving acc_pizza_months: ${error.message}`);

  const flatSalaryPayments: Array<Record<string, unknown>> = [];
  for (const s of merged.salaries) {
    const payments = Array.isArray(s.payments) ? s.payments : [];
    for (const p of payments) {
      flatSalaryPayments.push({
        id: String(p.id || ""),
        staffId: String(s.staffId || ""),
        staffName: String(s.staffName || ""),
        date: String(p.date || `${merged.period}-01`),
        type: String(p.type || "").toLowerCase() === "salary" ? "salary" : "advance",
        amount: round2(Number(p.amount) || 0),
        note: String(p.note || ""),
      });
    }
  }

  const historical = buildHistoricalPayload(existingRow, null, merged.notes);
  void flatSalaryPayments;
  void historical;

  if (parallelTask) {
    await parallelTask.catch(() => {});
  }
  return { sheetSynced: false };
}

export async function handleAccountingMobileApi(req: VercelRequest, res: VercelResponse) {
  try {
    const sb = getSupabaseAdmin();

    // Mandatory Supabase Auth verification
    const authHeader = String(req.headers.authorization || "");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return res.status(401).json({ ok: false, error: "Authentication required." });
    }
    const { data: userData, error: authErr } = await sb.auth.getUser(token);
    if (authErr || !userData?.user) {
      return res.status(401).json({ ok: false, error: "Invalid or expired session." });
    }
    const userEmail = String(userData.user.email || "user");
    const actorName = userEmail.split("@")[0];

    const body =
      req.method === "POST"
        ? (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {})
        : {};

    // Lightweight Telegram notification relay for Village saves from /fp-accounting
    if (req.method === "POST" && body.action === "notify-village") {
      const kind = String(body.kind || "expense");
      if (kind === "expense") {
        const text = [
          `🏝️ <b>New Village Expense</b>`,
          `📅 Date: <b>${escHtml(body.date)}</b>`,
          `🏷️ Code: <b>${escHtml(body.code)}</b>`,
          `📝 Item: <b>${escHtml(body.description)}</b>`,
          `💰 Amount: <b>${escHtml(fmtThb(Number(body.amount) || 0))}</b>`,
          `👤 By: ${escHtml(actorName)}`,
        ].join("\n");
        const sent = await notifyAccountingTelegram("village", text);
        return res.status(200).json({ ok: true, telegramSent: sent });
      }
      if (kind === "daily") {
        const text = [
          `🏝️ <b>Village Daily Closing</b>`,
          `📅 Date: <b>${escHtml(body.date)}</b>`,
          `🍽️ Restaurant FP: <b>${escHtml(fmtThb(Number(body.restaurantIncome) || 0))}</b>`,
          `👤 By: ${escHtml(actorName)}`,
        ].join("\n");
        const sent = await notifyAccountingTelegram("village", text);
        return res.status(200).json({ ok: true, telegramSent: sent });
      }
      return res.status(200).json({ ok: true, telegramSent: false });
    }

    // Stats endpoint (Month / Last 12M / Full Year / All Time / Custom From-To)
    if (req.method === "GET" && String(req.query?.action || "") === "stats") {
      const modeRaw = String(req.query?.mode || "last12");
      const refRaw = String(req.query?.ref || req.query?.period || "");
      const fromRaw = String(req.query?.from || "");
      const toRaw = String(req.query?.to || "");
      const stats = await computePizzaStats(sb, modeRaw, refRaw, fromRaw, toRaw);
      return res.status(200).json(stats);
    }

    const { period, year, month } = parsePeriod(
      req.method === "GET" ? req.query?.period : body.period
    );

    const [{ data: localRow }, { data: staffRows }, { data: baseSalRow }] = await Promise.all([
      sb.from("acc_pizza_months").select("*").eq("period", period).maybeSingle(),
      sb
        .from("acc_pizza_staff")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
      sb
        .from("acc_village_history")
        .select("payload")
        .eq("id", "pizza_staff_base_salaries")
        .maybeSingle(),
    ]);
    const sheetPull = { month: null as RemotePizzaMonth | null, staff: null as Array<Record<string, unknown>> | null, ok: false };
    const baseSalaries: Record<string, number> =
      baseSalRow?.payload && typeof baseSalRow.payload === "object"
        ? (baseSalRow.payload as Record<string, number>)
        : {};

    const merged = mergeMonth(
      period,
      year,
      month,
      (localRow as Record<string, any>) || null,
      sheetPull.month
    );
    const historical = buildHistoricalPayload(
      (localRow as Record<string, any>) || null,
      sheetPull.month,
      merged.notes
    );

    let staff = (Array.isArray(staffRows) ? staffRows : []).map((s: any) => ({
      id: String(s.id),
      name: String(s.name),
      role: s.role ? String(s.role) : "",
      active: Boolean(s.active),
      joinedDate: s.joined_date ? String(s.joined_date) : "",
      joinedPeriod: s.joined_period ? String(s.joined_period) : "",
      exitedDate: s.exited_date ? String(s.exited_date) : "",
      exitedPeriod: s.exited_period ? String(s.exited_period) : "",
    }));

    // Best-effort sync of new staff added from the old Google Sheet Mini App
    if (sheetPull.ok && Array.isArray(sheetPull.staff) && sheetPull.staff.length > 0) {
      const existingIds = new Set(staff.map((s) => s.id));
      const newFromSheet = sheetPull.staff.filter((rs: any) => {
        const rid = String(rs?.id || "").trim();
        return rid && !existingIds.has(rid);
      });
      if (newFromSheet.length > 0) {
        const upsertRows = newFromSheet.map((rs: any, idx: number) => ({
          id: String(rs.id),
          name: String(rs.name || rs.id).toUpperCase(),
          role: String(rs.role || ""),
          active: rs.active !== false && String(rs.active).toLowerCase() !== "false",
          joined_date: String(rs.joinedDate || ""),
          joined_period: String(rs.joinedPeriod || ""),
          exited_date: String(rs.exitedDate || ""),
          exited_period: String(rs.exitedPeriod || ""),
          sort_order: staff.length + idx,
          updated_at: new Date().toISOString(),
        }));
        const { error: staffSyncErr } = await sb
          .from("acc_pizza_staff")
          .upsert(upsertRows, { onConflict: "id" });
        if (!staffSyncErr) {
          staff = [
            ...staff,
            ...upsertRows.map((s) => ({
              id: s.id,
              name: s.name,
              role: s.role,
              active: s.active,
              joinedDate: s.joined_date,
              joinedPeriod: s.joined_period,
              exitedDate: s.exited_date,
              exitedPeriod: s.exited_period,
            })),
          ];
        }
      }
    }

    if (req.method === "GET") {
      // Keep Supabase updated if Sheet had newer entries
      if (sheetPull.ok && sheetPull.month) {
        const { error: syncErr } = await sb.from("acc_pizza_months").upsert(
          {
            period: merged.period,
            year: merged.year,
            month: merged.month,
            costs: merged.costs,
            daily_hot_spring: merged.dailyHotSpring,
            daily_breakdown: merged.dailyBreakdown,
            lineman: merged.lineman,
            shopee: merged.shopee,
            salaries: merged.salaries,
            notes: merged.notes,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "period" }
        );
        if (syncErr) {
          console.warn("[accounting-mobile-api] GET sync warning:", syncErr.message);
        }
      }

      return res.status(200).json({
        ok: true,
        ...merged,
        historical,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        baseSalaries,
        sheetSynced: sheetPull.ok,
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ ok: false, error: "Method not allowed" });
    }

    const action = String(body.action || "");

    if (action === "upsert-cost") {
      const c = body.cost || {};
      const date = String(c.date || "").slice(0, 10);
      const description = String(c.description || "").trim();
      const amount = round2(Number(c.amount) || 0);
      const method = String(c.method || "CASH").trim();
      const note = String(c.note || "").trim();

      if (!date || !description || !Number.isFinite(amount) || amount === 0) {
        return res.status(400).json({ ok: false, error: "Date, description and non-zero amount are required." });
      }

      const isEdit = Boolean(c.id && merged.costs.some((x) => x.id === c.id));
      const costId = c.id ? String(c.id) : `pwa-${date}-${Date.now().toString(36)}`;
      const entry = {
        id: costId,
        date,
        description,
        amount,
        method,
        source: String(c.source || "mobile_pwa"),
        note,
      };

      const nextCosts = isEdit
        ? merged.costs.map((x) => (x.id === costId ? entry : x))
        : [...merged.costs, entry];
      nextCosts.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
      merged.costs = nextCosts;

      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);

      await notifyAccountingTelegram(
        "pizza",
        [
          isEdit ? `✏️ <b>Updated Expense</b>` : `🧾 <b>New Expense</b>`,
          `📅 Date: <b>${escHtml(date)}</b>`,
          `🏷️ Item: <b>${escHtml(description)}</b>`,
          `💳 Method: <b>${escHtml(method)}</b>`,
          `💰 Amount: <b>${escHtml(fmtThb(amount))}</b>`,
          note ? `📝 Note: ${escHtml(note)}` : "",
          `👤 By: ${escHtml(actorName)}`,
        ]
          .filter(Boolean)
          .join("\n")
      );

      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "delete-cost") {
      const id = String(body.id || "").trim();
      if (!id) return res.status(400).json({ ok: false, error: "Missing cost id." });
      merged.costs = merged.costs.filter((c) => String(c.id) !== id);
      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);
      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "save-daily-income") {
      const inc = body.income || {};
      const date = String(inc.date || "").slice(0, 10);
      if (!date || !date.startsWith(period)) {
        return res.status(400).json({ ok: false, error: "Invalid date for selected period." });
      }
      const dayNum = String(Number.parseInt(date.slice(8, 10), 10));
      const rawReg = round2(Number(inc.registerTotal) || 0);
      const cash = round2(Number(inc.cash) || 0);
      const scan = round2(Number(inc.scan) || 0);
      const card = round2(Number(inc.card) || 0);
      const lineman = round2(Number(inc.lineman) || 0);
      const shopee = round2(Number(inc.shopee) || 0);
      const counted = round2(cash + scan + card);
      const registerTotal = rawReg > 0 ? rawReg : counted;
      const diff = rawReg > 0 && counted > 0 ? round2(counted - rawReg) : 0;
      const note = String(inc.note || "").trim();

      merged.dailyBreakdown[dayNum] = {
        registerTotal,
        cash,
        scan,
        card,
        lineman,
        shopee,
        note,
        updatedAt: new Date().toISOString(),
      };
      // HotSpring register sales exclude LINE MAN & ShopeeFood
      merged.dailyHotSpring[dayNum] = registerTotal;

      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);

      await notifyAccountingTelegram(
        "pizza",
        [
          `💰 <b>Evening Closing</b>`,
          `📅 Date: <b>${escHtml(date)}</b>`,
          `🏪 Register Total: <b>${escHtml(fmtThb(registerTotal))}</b>`,
          `💵 Cash: ${escHtml(fmtThb(cash))} · QR: ${escHtml(fmtThb(scan))} · Card: ${escHtml(fmtThb(card))}`,
          Math.abs(diff) >= 0.01
            ? `⚖️ Diff: <b>${diff > 0 ? "+" : ""}${escHtml(fmtThb(diff))}</b>`
            : "",
          lineman > 0 || shopee > 0
            ? `🛵 LINE MAN: ${escHtml(fmtThb(lineman))} · Shopee: ${escHtml(fmtThb(shopee))}`
            : "",
          note ? `📝 Note: ${escHtml(note)}` : "",
          `👤 By: ${escHtml(actorName)}`,
        ]
          .filter(Boolean)
          .join("\n")
      );

      return res.status(200).json({
        ok: true,
        ...merged,
        historical,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "save-salaries") {
      const salaries = Array.isArray(body.salaries) ? body.salaries : [];
      const existingById = new Map<string, any>(
        merged.salaries.map((s: any) => [String(s.staffId || ""), s])
      );
      merged.salaries = salaries.map((s: any) => {
        const sid = String(s.staffId || "");
        const prev = existingById.get(sid);
        return {
          staffId: sid,
          staffName: String(s.staffName || ""),
          amount: round2(Number(s.amount) || 0),
          note: String(s.note || ""),
          ...(Array.isArray(s.payments)
            ? { payments: s.payments }
            : Array.isArray(prev?.payments)
            ? { payments: prev.payments }
            : {}),
        };
      });
      const totalSal = round2(
        merged.salaries.reduce((sum: number, s: any) => sum + (Number(s.amount) || 0), 0)
      );

      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);

      await notifyAccountingTelegram(
        "pizza",
        [
          `👥 <b>Salaries Saved (${escHtml(period)})</b>`,
          `💰 Total: <b>${escHtml(fmtThb(totalSal))}</b>`,
          `👤 By: ${escHtml(actorName)}`,
        ].join("\n")
      );

      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "add-salary-payment") {
      const p = body.payment || {};
      const staffId = String(p.staffId || "").trim();
      const staffName = String(p.staffName || "").trim();
      const date = String(p.date || "").slice(0, 10) || `${period}-01`;
      const amount = round2(Number(p.amount) || 0);
      const payType: "salary" | "advance" =
        String(p.type || "").toLowerCase() === "salary" ? "salary" : "advance";
      const note = String(p.note || "").trim();
      if (!staffId || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ ok: false, error: "Staff and positive amount are required." });
      }
      const payId = `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const newPayment = { id: payId, date, type: payType, amount, note };
      const existingIdx = merged.salaries.findIndex((s: any) => String(s.staffId) === staffId);
      if (existingIdx >= 0) {
        const cur = merged.salaries[existingIdx] as any;
        const prevPayments = Array.isArray(cur.payments) ? [...cur.payments] : [];
        const nextPayments = [...prevPayments, newPayment];
        const nextTotal =
          prevPayments.length > 0
            ? round2(nextPayments.reduce((acc, x) => acc + (Number(x.amount) || 0), 0))
            : round2((Number(cur.amount) || 0) + amount);
        merged.salaries[existingIdx] = {
          ...cur,
          staffName: staffName || cur.staffName,
          amount: nextTotal,
          payments: nextPayments,
        };
      } else {
        merged.salaries.push({
          staffId,
          staffName,
          amount,
          note: "",
          payments: [newPayment],
        });
      }

      const typeLabel = payType === "salary" ? "Salary (Month-end)" : "Advance";
      const { sheetSynced } = await saveMergedPizzaMonth(
        sb,
        merged,
        localRow as any,
        notifyAccountingTelegram(
          "pizza",
          [
            `💵 <b>${typeLabel} Recorded</b>`,
            `👤 Staff: <b>${escHtml(staffName || staffId)}</b>`,
            `📅 Date: <b>${escHtml(date)}</b>`,
            `💰 Amount: <b>${escHtml(fmtThb(amount))}</b>`,
            note ? `📝 Note: ${escHtml(note)}` : "",
            `👤 By: ${escHtml(actorName)}`,
          ]
            .filter(Boolean)
            .join("\n")
        )
      );

      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "delete-salary-payment") {
      const staffId = String(body.staffId || "").trim();
      const paymentId = String(body.paymentId || "").trim();
      if (!staffId || !paymentId) {
        return res.status(400).json({ ok: false, error: "staffId and paymentId are required." });
      }
      const idx = merged.salaries.findIndex((s: any) => String(s.staffId) === staffId);
      if (idx >= 0) {
        const cur = merged.salaries[idx] as any;
        const prevPayments = Array.isArray(cur.payments) ? cur.payments : [];
        const nextPayments = prevPayments.filter((x: any) => String(x.id) !== paymentId);
        merged.salaries[idx] = {
          ...cur,
          amount: round2(nextPayments.reduce((acc: number, x: any) => acc + (Number(x.amount) || 0), 0)),
          payments: nextPayments,
        };
      }
      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);
      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "add-day-off") {
      const staffId = String(body.staffId || "").trim();
      const staffName = String(body.staffName || "").trim();
      const date = String(body.date || "").slice(0, 10) || `${period}-01`;
      const fraction: 0.5 | 1 = Number(body.fraction) === 0.5 ? 0.5 : 1;
      if (!staffId) {
        return res.status(400).json({ ok: false, error: "staffId is required." });
      }
      const offItem = {
        id: `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        date,
        fraction,
      };
      const idx = merged.salaries.findIndex((s: any) => String(s.staffId) === staffId);
      if (idx >= 0) {
        const cur = merged.salaries[idx] as any;
        const prevOff = Array.isArray(cur.daysOff) ? [...cur.daysOff] : [];
        merged.salaries[idx] = { ...cur, daysOff: [...prevOff, offItem] };
      } else {
        merged.salaries.push({
          staffId,
          staffName,
          amount: 0,
          note: "",
          payments: [],
          daysOff: [offItem],
        } as any);
      }
      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);
      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "delete-day-off") {
      const staffId = String(body.staffId || "").trim();
      const dayOffId = String(body.dayOffId || "").trim();
      if (!staffId || !dayOffId) {
        return res.status(400).json({ ok: false, error: "staffId and dayOffId are required." });
      }
      const idx = merged.salaries.findIndex((s: any) => String(s.staffId) === staffId);
      if (idx >= 0) {
        const cur = merged.salaries[idx] as any;
        const prevOff = Array.isArray(cur.daysOff) ? cur.daysOff : [];
        merged.salaries[idx] = {
          ...cur,
          daysOff: prevOff.filter((x: any) => String(x.id) !== dayOffId),
        };
      }
      const { sheetSynced } = await saveMergedPizzaMonth(sb, merged, localRow as any);
      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        sheetSynced,
      });
    }

    if (action === "set-staff-base-salary") {
      const staffId = String(body.staffId || "").trim();
      const amount = round2(Math.max(0, Number(body.amount) || 0));
      if (!staffId) {
        return res.status(400).json({ ok: false, error: "staffId is required." });
      }
      const existing = (baseSalaries as Record<string, any>)[staffId];
      let history: Array<{ fromPeriod: string; amount: number }> = [];
      if (typeof existing === "number" && existing > 0) {
        if (period > "2000-01") {
          history.push({ fromPeriod: "2000-01", amount: existing });
        }
      } else if (Array.isArray(existing)) {
        history = existing
          .filter((it: any) => it && /^\d{4}-\d{2}$/.test(String(it.fromPeriod || "")))
          .map((it: any) => ({
            fromPeriod: String(it.fromPeriod),
            amount: round2(Math.max(0, Number(it.amount) || 0)),
          }));
      }
      const hIdx = history.findIndex((it) => it.fromPeriod === period);
      if (hIdx >= 0) {
        history[hIdx] = { fromPeriod: period, amount };
      } else {
        history.push({ fromPeriod: period, amount });
      }
      history.sort((a, b) => a.fromPeriod.localeCompare(b.fromPeriod));

      const nextBase = { ...baseSalaries, [staffId]: history };
      await sb.from("acc_village_history").upsert(
        {
          id: "pizza_staff_base_salaries",
          dataset: "pizza_staff_base_salaries",
          season: "global",
          period: "all",
          payload: nextBase,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      return res.status(200).json({
        ok: true,
        ...merged,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff,
        baseSalaries: nextBase,
        sheetSynced: false,
      });
    }

    if (action === "add-staff") {
      const st = body.staffMember || {};
      const name = String(st.name || "").trim().toUpperCase();
      const role = String(st.role || "").trim();
      const joinedDate = String(st.joinedDate || "").slice(0, 10) || `${period}-01`;
      if (!name) {
        return res.status(400).json({ ok: false, error: "Staff name is required." });
      }
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const newMember = {
        id: `stf-${slug || "member"}-${Date.now().toString(36)}`,
        name,
        role,
        active: true,
        joined_date: joinedDate,
        joined_period: joinedDate.slice(0, 7),
        exited_date: "",
        exited_period: "",
        sort_order: staff.length,
        updated_at: new Date().toISOString(),
      };
      const { error: stErr } = await sb.from("acc_pizza_staff").upsert(newMember, { onConflict: "id" });
      if (stErr) throw new Error(`Failed saving staff member: ${stErr.message}`);

      const nextStaff = [
        ...staff,
        {
          id: newMember.id,
          name: newMember.name,
          role: newMember.role,
          active: true,
          joinedDate: newMember.joined_date,
          joinedPeriod: newMember.joined_period,
          exitedDate: "",
          exitedPeriod: "",
        },
      ];

      let sheetSynced = false;
      const sheetCfg = getSheetConfig();
      if (sheetCfg) {
        try {
          const pushRes = await fetch(sheetCfg.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "push_staff",
              secret: sheetCfg.secret,
              staff: nextStaff,
            }),
          });
          sheetSynced = pushRes.ok;
        } catch {
          sheetSynced = false;
        }
      }

      await notifyAccountingTelegram(
        "pizza",
        `🆕 <b>New Staff Added</b>\n👤 Name: <b>${escHtml(newMember.name)}</b>${
          newMember.role ? ` (${escHtml(newMember.role)})` : ""
        }\n📅 Start Date: <code>${escHtml(joinedDate)}</code>\n👤 By: ${escHtml(actorName)}`
      );

      return res.status(200).json({
        ok: true,
        ...merged,
        historical,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff: nextStaff,
        sheetSynced,
      });
    }

    if (action === "update-staff-status") {
      const staffId = String(body.staffId || "").trim();
      const subAction = String(body.subAction || "").trim(); // "end" | "reactivate" | "delete"
      const exitedDate = String(body.exitedDate || "").slice(0, 10);
      if (!staffId || !["end", "reactivate", "delete"].includes(subAction)) {
        return res.status(400).json({ ok: false, error: "Invalid staffId or subAction." });
      }
      const target = staff.find((s) => s.id === staffId);
      const staffName = target?.name || staffId;
      let nextStaff = [...staff];

      if (subAction === "delete") {
        const { error: delErr } = await sb.from("acc_pizza_staff").delete().eq("id", staffId);
        if (delErr) throw new Error(`Failed deleting staff: ${delErr.message}`);
        nextStaff = staff.filter((s) => s.id !== staffId);
        await notifyAccountingTelegram(
          "pizza",
          `🗑️ <b>Staff Removed</b>\n👤 Name: <b>${escHtml(staffName)}</b>\n👤 By: ${escHtml(actorName)}`
        );
      } else if (subAction === "end") {
        const finalExitDate = /^\d{4}-\d{2}-\d{2}$/.test(exitedDate)
          ? exitedDate
          : `${period}-01`;
        const finalExitPeriod = finalExitDate.slice(0, 7);
        const { error: endErr } = await sb
          .from("acc_pizza_staff")
          .update({
            active: false,
            exited_date: finalExitDate,
            exited_period: finalExitPeriod,
            updated_at: new Date().toISOString(),
          })
          .eq("id", staffId);
        if (endErr) throw new Error(`Failed ending staff: ${endErr.message}`);
        nextStaff = staff.map((s) =>
          s.id === staffId
            ? { ...s, active: false, exitedDate: finalExitDate, exitedPeriod: finalExitPeriod }
            : s
        );
        await notifyAccountingTelegram(
          "pizza",
          `👋 <b>Staff Ended</b>\n👤 Name: <b>${escHtml(staffName)}</b>\n📅 End Date: <code>${escHtml(finalExitDate)}</code>\n👤 By: ${escHtml(actorName)}`
        );
      } else {
        const { error: actErr } = await sb
          .from("acc_pizza_staff")
          .update({
            active: true,
            exited_date: "",
            exited_period: "",
            updated_at: new Date().toISOString(),
          })
          .eq("id", staffId);
        if (actErr) throw new Error(`Failed restoring staff: ${actErr.message}`);
        nextStaff = staff.map((s) =>
          s.id === staffId ? { ...s, active: true, exitedDate: "", exitedPeriod: "" } : s
        );
        await notifyAccountingTelegram(
          "pizza",
          `🔄 <b>Staff Restored</b>\n👤 Name: <b>${escHtml(staffName)}</b>\n👤 By: ${escHtml(actorName)}`
        );
      }

      let sheetSynced = false;
      const sheetCfg = getSheetConfig();
      if (sheetCfg) {
        try {
          const pushRes = await fetch(sheetCfg.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "push_staff",
              secret: sheetCfg.secret,
              staff: nextStaff,
            }),
          });
          sheetSynced = pushRes.ok;
        } catch {
          sheetSynced = false;
        }
      }

      return res.status(200).json({
        ok: true,
        ...merged,
        historical,
        dailySummary: computeSumFromDailyBreakdown(merged.dailyBreakdown, merged.dailyHotSpring),
        staff: nextStaff,
        sheetSynced,
      });
    }

    return res.status(400).json({ ok: false, error: `Unknown action: ${action}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ ok: false, error: message });
  }
}
