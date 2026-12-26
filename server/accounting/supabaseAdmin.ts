import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Dish, MonthlyResidualRecord } from "../../src/admin/accounting/lib/accounting/types";
import { getAccountingEnv } from "./envLoader";

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  const url = getAccountingEnv("VITE_SUPABASE_URL") || getAccountingEnv("SUPABASE_URL");
  const key = getAccountingEnv("SUPABASE_SERVICE_ROLE_KEY");
  return Boolean(url && key);
}

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = getAccountingEnv("VITE_SUPABASE_URL") || getAccountingEnv("SUPABASE_URL");
  const key = getAccountingEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error(
      "Credenziali Supabase mancanti per il modulo Contabilità locale (VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)."
    );
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

export async function getVillageMenuDishes(): Promise<Dish[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("acc_village_menu_dishes")
    .select("id, name, price, category, tier")
    .order("id", { ascending: true });
  if (error) throw new Error(`Impossibile leggere acc_village_menu_dishes: ${error.message}`);
  return (data || []).map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    price: Number(row.price),
    category: String(row.category),
    tier: String(row.tier),
  }));
}

export async function replaceVillageMenuDishes(dishes: Dish[]): Promise<number> {
  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const normalized = dishes.map((d, idx) => ({
    id: Number(d.id) || idx + 1,
    name: String(d.name || "").trim(),
    price: Number(d.price) || 0,
    category: String(d.category || "PIZZA"),
    tier: String(d.tier || "Tutti"),
    updated_at: now,
  }));

  const keepIds = new Set(normalized.map((d) => d.id));
  const { data: existing, error: listErr } = await sb
    .from("acc_village_menu_dishes")
    .select("id");
  if (listErr) throw new Error(`Impossibile verificare piatti esistenti: ${listErr.message}`);

  if (normalized.length > 0) {
    const { error: upErr } = await sb
      .from("acc_village_menu_dishes")
      .upsert(normalized, { onConflict: "id" });
    if (upErr) throw new Error(`Impossibile salvare listino piatti: ${upErr.message}`);
  }

  const removedIds = (existing || [])
    .map((r) => Number(r.id))
    .filter((id) => !keepIds.has(id));
  if (removedIds.length > 0) {
    const { error: delErr } = await sb
      .from("acc_village_menu_dishes")
      .delete()
      .in("id", removedIds);
    if (delErr) throw new Error(`Impossibile rimuovere piatti eliminati: ${delErr.message}`);
  }

  return normalized.length;
}

export async function getVillageResiduals(
  period?: string | null
): Promise<{ record?: MonthlyResidualRecord | null; residuals?: Record<string, MonthlyResidualRecord> }> {
  const sb = getSupabaseAdmin();
  if (period) {
    const { data, error } = await sb
      .from("acc_village_monthly_residuals")
      .select("*")
      .eq("period", period)
      .maybeSingle();
    if (error) throw new Error(`Impossibile leggere residuo ${period}: ${error.message}`);
    if (!data) return { record: null };
    return {
      record: {
        period: String(data.period),
        taxableTotal: Number(data.taxable_total) || 0,
        appliedPercent: Number(data.applied_percent) || 0,
        appliedSupplierValue: Number(data.applied_supplier_value) || 0,
        residualForNextMonth: Number(data.residual_for_next_month) || 0,
        updatedAt: String(data.updated_at || new Date().toISOString()),
      },
    };
  }

  const { data, error } = await sb
    .from("acc_village_monthly_residuals")
    .select("*")
    .order("period", { ascending: true });
  if (error) throw new Error(`Impossibile leggere residui mensili: ${error.message}`);
  const residuals: Record<string, MonthlyResidualRecord> = {};
  for (const row of data || []) {
    residuals[String(row.period)] = {
      period: String(row.period),
      taxableTotal: Number(row.taxable_total) || 0,
      appliedPercent: Number(row.applied_percent) || 0,
      appliedSupplierValue: Number(row.applied_supplier_value) || 0,
      residualForNextMonth: Number(row.residual_for_next_month) || 0,
      updatedAt: String(row.updated_at || new Date().toISOString()),
    };
  }
  return { residuals };
}

export async function upsertVillageResidual(
  body: Partial<MonthlyResidualRecord> & { period: string }
): Promise<MonthlyResidualRecord> {
  const sb = getSupabaseAdmin();
  const updatedAt = new Date().toISOString();
  const record: MonthlyResidualRecord = {
    period: body.period,
    taxableTotal: Number(body.taxableTotal) || 0,
    appliedPercent: Number(body.appliedPercent) || 0,
    appliedSupplierValue: Number(body.appliedSupplierValue) || 0,
    residualForNextMonth: Number(body.residualForNextMonth) || 0,
    updatedAt,
  };

  const { error } = await sb.from("acc_village_monthly_residuals").upsert(
    {
      period: record.period,
      taxable_total: record.taxableTotal,
      applied_percent: record.appliedPercent,
      applied_supplier_value: record.appliedSupplierValue,
      residual_for_next_month: record.residualForNextMonth,
      updated_at: updatedAt,
    },
    { onConflict: "period" }
  );
  if (error) throw new Error(`Impossibile salvare residuo mensile: ${error.message}`);
  return record;
}
