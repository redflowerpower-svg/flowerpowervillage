import fs from "fs";
import path from "path";

const MANAGED_KEYS = [
  "VITE_SUPABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GOOGLE_SHEET_SYNC_URL",
  "GOOGLE_SHEET_SYNC_SECRET",
  "DRIVE_ACCOUNTING_ROOT",
  "DRIVE_PIZZA_ROOT",
  "DRIVE_PON_ROOT",
  "OMISE_SECRET_KEY",
  "OMISE_LIVE_SECRET_KEY",
  "LOYVERSE_API_TOKEN",
  "PIZZERIA_GMAIL_BRIDGE_URL",
  "PIZZERIA_GMAIL_BRIDGE_SECRET",
  "KBANK_GMAIL_BRIDGE_URL",
  "KBANK_GMAIL_BRIDGE_SECRET",
  "TELEGRAM_VILLAGE_BOT_TOKEN",
  "TELEGRAM_VILLAGE_CHAT_ID",
  "KBANK_PDF_PASSWORD",
  "KSHOP_PDF_PASSWORD",
] as const;

const FALLBACK_FROM_RED_UTILITIES = new Set<string>([
  "GOOGLE_SHEET_SYNC_URL",
  "GOOGLE_SHEET_SYNC_SECRET",
  "DRIVE_ACCOUNTING_ROOT",
  "DRIVE_PIZZA_ROOT",
  "DRIVE_PON_ROOT",
]);

let cachedEnv: Record<string, string> | null = null;

function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

/**
 * Loads required local accounting env vars strictly in memory.
 * Never prints or writes any secret value.
 * Falls back read-only to ../red-utilities-apps/.env.local ONLY for Google Sheet / Drive keys.
 */
export function loadAccountingEnv(): Record<string, string> {
  if (cachedEnv) return cachedEnv;

  const projectEnvPath = path.join(process.cwd(), ".env.local");
  const fallbackEnvPath = path.resolve(process.cwd(), "..", "red-utilities-apps", ".env.local");

  const localParsed = parseEnvFile(projectEnvPath);
  const fallbackParsed = parseEnvFile(fallbackEnvPath);

  const resolved: Record<string, string> = {};
  for (const key of MANAGED_KEYS) {
    const fromProcess = (process.env[key] || "").trim();
    const fromLocal = (localParsed[key] || "").trim();
    const fromFallback = FALLBACK_FROM_RED_UTILITIES.has(key)
      ? (fallbackParsed[key] || "").trim()
      : "";
    resolved[key] = fromProcess || fromLocal || fromFallback;
  }

  cachedEnv = resolved;
  return resolved;
}

export function getAccountingEnv(key: (typeof MANAGED_KEYS)[number]): string {
  return loadAccountingEnv()[key] || "";
}
