#!/usr/bin/env node
/**
 * Idempotent read-only migration script:
 * Reads data from red-utilities-apps/data/ (NEVER modifies source)
 * and upserts into isolated Supabase tables (acc_*).
 *
 * Security: reads Supabase credentials in-memory from .env.local without ever logging them.
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const PROJECT_ROOT = process.cwd();
const SOURCE_DATA_ROOT = path.resolve(PROJECT_ROOT, "..", "red-utilities-apps", "data");

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function getSupabaseCreds() {
  const env = parseEnvFile(path.join(PROJECT_ROOT, ".env.local"));
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, key };
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function main() {
  const { url, key } = getSupabaseCreds();
  if (!url || !key) {
    console.error("ERRORE: Credenziali Supabase mancanti (VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local).");
    process.exit(1);
  }
  if (!fs.existsSync(SOURCE_DATA_ROOT)) {
    console.error(`ERRORE: Cartella sorgente non trovata: ${SOURCE_DATA_ROOT}`);
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Check tables exist
  const { error: probeErr } = await supabase.from("acc_village_menu_dishes").select("id").limit(1);
  if (probeErr) {
    console.error("TABLES_MISSING:", probeErr.message);
    console.error("Esegui prima supabase/migrations/20261226000000_create_accounting_tables.sql nel SQL Editor di Supabase.");
    process.exit(2);
  }

  // 2. Village Menu Dishes
  const menuPath = path.join(SOURCE_DATA_ROOT, "menu_database.json");
  const menuDishes = JSON.parse(fs.readFileSync(menuPath, "utf8"));
  const menuRows = menuDishes.map((d) => ({
    id: Number(d.id),
    name: String(d.name),
    price: Number(d.price),
    category: String(d.category),
    tier: String(d.tier),
    updated_at: new Date().toISOString(),
  }));
  const { error: menuErr } = await supabase
    .from("acc_village_menu_dishes")
    .upsert(menuRows, { onConflict: "id" });
  if (menuErr) throw new Error(`menu upsert failed: ${menuErr.message}`);

  // 3. Village Monthly Residuals
  const residualsPath = path.join(SOURCE_DATA_ROOT, "monthly_residuals.json");
  const residualsObj = fs.existsSync(residualsPath)
    ? JSON.parse(fs.readFileSync(residualsPath, "utf8"))
    : {};
  const residualRows = Object.values(residualsObj).map((r) => ({
    period: String(r.period),
    taxable_total: Number(r.taxableTotal) || 0,
    applied_percent: Number(r.appliedPercent) || 0,
    applied_supplier_value: Number(r.appliedSupplierValue) || 0,
    residual_for_next_month: Number(r.residualForNextMonth) || 0,
    updated_at: r.updatedAt || new Date().toISOString(),
  }));
  if (residualRows.length > 0) {
    const { error: resErr } = await supabase
      .from("acc_village_monthly_residuals")
      .upsert(residualRows, { onConflict: "period" });
    if (resErr) throw new Error(`residuals upsert failed: ${resErr.message}`);
  }

  // 4. Accounting Pizza Staff
  const staffPath = path.join(SOURCE_DATA_ROOT, "accounting-pizza", "staff.json");
  const staffList = fs.existsSync(staffPath)
    ? JSON.parse(fs.readFileSync(staffPath, "utf8"))
    : [];
  const staffRows = staffList.map((s, idx) => ({
    id: String(s.id),
    name: String(s.name),
    role: String(s.role || ""),
    active: Boolean(s.active),
    joined_period: String(s.joinedPeriod || ""),
    exited_period: String(s.exitedPeriod || ""),
    joined_date: String(s.joinedDate || ""),
    exited_date: String(s.exitedDate || ""),
    sort_order: idx,
    updated_at: new Date().toISOString(),
  }));
  if (staffRows.length > 0) {
    const { error: staffErr } = await supabase
      .from("acc_pizza_staff")
      .upsert(staffRows, { onConflict: "id" });
    if (staffErr) throw new Error(`staff upsert failed: ${staffErr.message}`);
  }

  // 5. Accounting Pizza Months
  const monthsDir = path.join(SOURCE_DATA_ROOT, "accounting-pizza", "months");
  const monthFiles = fs.existsSync(monthsDir)
    ? fs.readdirSync(monthsDir).filter((f) => f.endsWith(".json")).sort()
    : [];
  const monthRows = monthFiles.map((f) => {
    const rec = JSON.parse(fs.readFileSync(path.join(monthsDir, f), "utf8"));
    return {
      period: String(rec.period),
      year: Number(rec.year),
      month: Number(rec.month),
      is_seeded_historical: Boolean(rec.isSeededHistorical),
      costs: Array.isArray(rec.costs) ? rec.costs : [],
      historical_costs_by_method: rec.historicalCostsByMethod ?? null,
      daily_hot_spring: rec.dailyHotSpring || {},
      daily_breakdown: rec.dailyBreakdown ?? null,
      historical_walking_street_total: Number(rec.historicalWalkingStreetTotal) || 0,
      lineman: rec.lineman || { gross: 0, commission: 0, net: 0 },
      shopee: rec.shopee || { gross: 0, commission: 0, net: 0 },
      loyverse_import: rec.loyverseImport ?? null,
      salaries: Array.isArray(rec.salaries) ? rec.salaries : [],
      historical_salary_total:
        rec.historicalSalaryTotal !== undefined && rec.historicalSalaryTotal !== null
          ? Number(rec.historicalSalaryTotal)
          : null,
      notes: String(rec.notes || ""),
      updated_at: rec.updatedAt || new Date().toISOString(),
    };
  });
  if (monthRows.length > 0) {
    const { error: monthsErr } = await supabase
      .from("acc_pizza_months")
      .upsert(monthRows, { onConflict: "period" });
    if (monthsErr) throw new Error(`months upsert failed: ${monthsErr.message}`);
  }

  // Sanity verification readback
  const [{ count: cMenu }, { count: cRes }, { count: cStaff }, { count: cMonths }] =
    await Promise.all([
      supabase.from("acc_village_menu_dishes").select("*", { count: "exact", head: true }),
      supabase.from("acc_village_monthly_residuals").select("*", { count: "exact", head: true }),
      supabase.from("acc_pizza_staff").select("*", { count: "exact", head: true }),
      supabase.from("acc_pizza_months").select("*", { count: "exact", head: true }),
    ]);

  const totalCostsCount = monthRows.reduce((acc, m) => acc + m.costs.length, 0);
  const totalMenuSum = round2(menuRows.reduce((acc, d) => acc + d.price, 0));

  console.log("=== MIGRAZIONE SUPABASE COMPLETATA ===");
  console.log(`acc_village_menu_dishes:       ${cMenu} (sorgente: ${menuRows.length}, somma prezzi: ${totalMenuSum} THB)`);
  console.log(`acc_village_monthly_residuals: ${cRes} (sorgente: ${residualRows.length})`);
  console.log(`acc_pizza_staff:               ${cStaff} (sorgente: ${staffRows.length}, attivi: ${staffRows.filter((s) => s.active).length})`);
  console.log(`acc_pizza_months:              ${cMonths} (sorgente: ${monthRows.length}, righe costi totali: ${totalCostsCount})`);
}

main().catch((err) => {
  console.error("MIGRAZIONE FALLITA:", err);
  process.exit(1);
});
