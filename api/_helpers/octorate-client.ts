/**
 * 🔌 Layer Base Octorate: Client Trasporto HTTP & Timestamp Utilities
 *
 * Modulo 100% puro e privo di logica di dominio (niente mirror, niente minStay, niente cascade).
 */

import { createClient } from '@supabase/supabase-js';
import {
  assertWithinOctorateBudget,
  OctorateBudgetExceededError,
  recordOctorateApiCall
} from './octorate-fetch.js';

function getFallbackSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://gjqevgkbjkharczhikcl.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && key ? createClient(url, key) : null;
}

/**
 * Invia in sequenza chunk verso /calendar/bulk con pausa inter-batch e retry
 * automatico su risposte HTTP 403/429 / API_QUOTA_EXCEEDED di Octorate.
 */
export async function postOctorateCalendarBulkWithRetry(
  headers: Record<string, string>,
  chunks: any[][],
  options?: {
    interBatchDelayMs?: number;
    quotaRetryDelayMs?: number;
    maxQuotaRetries?: number;
    logPrefix?: string;
    supabaseAdmin?: any;
  }
): Promise<{ lastStatus: number; succeededItems: number }> {
  const interBatchDelayMs = options?.interBatchDelayMs ?? 1200;
  const quotaRetryDelayMs = options?.quotaRetryDelayMs ?? 2500;
  const maxQuotaRetries = options?.maxQuotaRetries ?? 2;
  const logPrefix = options?.logPrefix || '[OCTORATE BULK]';
  const sbAdmin = options?.supabaseAdmin || getFallbackSupabaseAdmin();
  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  let lastStatus = 200;
  let succeededItems = 0;

  const callerLabel = logPrefix.replace(/[\[\]]/g, '').trim() || 'calendar-bulk';

  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx];
    if (idx > 0 && interBatchDelayMs > 0) {
      await sleep(interBatchDelayMs);
    }

    // 🧱 Muro Invalicabile Automazioni (50 call/giorno, 1200 call/mese = €12,00) prima di ogni POST /calendar/bulk
    try {
      await assertWithinOctorateBudget(sbAdmin, callerLabel, 'critical');
    } catch (budgetErr) {
      if (budgetErr instanceof OctorateBudgetExceededError) {
        console.warn(`${logPrefix} 🧱 Muro Invalicabile attivo: blocco batch ${idx + 1}/${chunks.length} (${budgetErr.message})`);
        return { lastStatus: 429, succeededItems };
      }
      throw budgetErr;
    }

    for (let attempt = 0; attempt <= maxQuotaRetries; attempt++) {
      const bulkUrl = 'https://api.octorate.com/connect/rest/v1/calendar/bulk';
      const bulkRes = await fetch(bulkUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(chunk)
      });
      await recordOctorateApiCall(sbAdmin, callerLabel, bulkUrl, !bulkRes.ok);
      lastStatus = bulkRes.status;
      const bulkText = await bulkRes.text().catch(() => '');
      let bulkJson: any = null;
      try {
        bulkJson = bulkText ? JSON.parse(bulkText) : null;
      } catch {
        // risposta non JSON
      }

      if (bulkRes.ok && bulkJson?.success !== false) {
        succeededItems += chunk.length;
        console.log(`${logPrefix} Bulk batch ${idx + 1}/${chunks.length} sent (${chunk.length} items, HTTP ${bulkRes.status}).`);
        break;
      }

      const isQuotaError =
        bulkRes.status === 403 ||
        bulkRes.status === 429 ||
        bulkText.includes('API_QUOTA_EXCEEDED');

      if (isQuotaError && attempt < maxQuotaRetries) {
        console.warn(`${logPrefix} Quota Octorate (HTTP ${bulkRes.status}) su batch ${idx + 1}/${chunks.length}, attendo ${quotaRetryDelayMs}ms e riprovo (${attempt + 1}/${maxQuotaRetries})...`);
        await sleep(quotaRetryDelayMs);
        continue;
      }

      console.error(`${logPrefix} Errore batch ${idx + 1}/${chunks.length} (HTTP ${bulkRes.status}): ${bulkText.slice(0, 200)}`);
      break;
    }
  }

  return { lastStatus, succeededItems };
}

/**
 * Converte timestamp Octorate con eventuale suffisso timezone tra parentesi quadre
 * (es. "2026-11-18T10:15:30Z[UTC]") in millisecondi epoch.
 */
export function parseOctorateTimestampMs(raw?: string | null): number {
  if (!raw) return 0;
  const cleaned = String(raw).trim().replace(/\[[^\]]+\]$/, '');
  const ms = Date.parse(cleaned);
  return Number.isNaN(ms) ? 0 : ms;
}
