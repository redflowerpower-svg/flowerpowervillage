import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import fs from 'fs';
import path from 'path';
import {
  getCompanionRateId,
  getJungleTwinPairByRateId,
  isTestProduct,
  REAL_PRODUCTS_BY_PLAN,
  REAL_PRODUCT_IDS,
  TEST_PRODUCTS_BY_PLAN,
  TEST_PRODUCT_IDS,
  MOTHER_ACCOMMODATION_IDS,
  PERMANENTLY_CLOSED_AC_RATE_IDS,
  REAL_AIRBNB_AC_RATE_IDS,
  REAL_AIRBNB_FAN_RATE_IDS,
  buildAcHardCloseValues,
  splitPayloadIntoAcWaves,
  validateRestrictionWritePayload
} from "../_helpers/octorate-catalog.js";
export {
  isTestProduct,
  REAL_PRODUCTS_BY_PLAN,
  REAL_PRODUCT_IDS,
  TEST_PRODUCTS_BY_PLAN,
  TEST_PRODUCT_IDS,
  MOTHER_ACCOMMODATION_IDS
};
import {
  expandMinStayEntryWithStandbyKeepAlive,
  getActiveJungleSource
} from "../_helpers/octorate-jungle-mirror.js";
import {
  expandHubitatMinStayEntryWithStandbyKeepAlive,
  getActiveHubitatSource,
  getHubitatTwinPairByRateId
} from "../_helpers/octorate-hubitat-mirror.js";
import { postOctorateCalendarBulkWithRetry } from "../_helpers/octorate-client.js";

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabaseAdmin = (supabaseUrl && serviceRoleKey) ? createClient(supabaseUrl, serviceRoleKey) : (null as any);

/**
 * Endpoint Serverless per aggiornare direttamente la restrizione Stop Sell di una tariffa su Octorate API.
 */
export async function handleUpdateRestriction(req: VercelRequest, res: VercelResponse) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const testOnlyParam = req.body?.testOnly !== undefined ? req.body.testOnly : req.query?.testOnly;
  const testOnly = Boolean(testOnlyParam === true || testOnlyParam === 'true' || testOnlyParam === 1 || testOnlyParam === '1');

  const planKey = req.body?.planId || req.body?.ratePlanKey || req.body?.planKey || req.query?.planId;
  const activeProductIds = testOnly ? TEST_PRODUCT_IDS : REAL_PRODUCT_IDS;

  let rateId = req.body?.rateId || req.query?.rateId || req.query?.rate_id;
  if (!rateId && planKey) {
    rateId = activeProductIds[planKey];
  } else if (testOnly && planKey && activeProductIds[planKey]) {
    rateId = activeProductIds[planKey];
  }

  const targetRateIdNum = Number(rateId || 0);

  // 🛡️ SCUDO DI SICUREZZA TEST ONLY:
  if (testOnly && !isTestProduct(targetRateIdNum)) {
    console.info(`[update-restriction] [TEST MODE] Scrittura ignorata in modo sicuro per rateId ${rateId} (alloggio reale non-test)`);
    return res.status(200).json({
      success: true,
      testOnly: true,
      skipped: true,
      rateId: String(rateId),
      message: `[TEST MODE] Scrittura ignorata in modo sicuro per rateId ${rateId} (modifica limitata ai Fake Bungalows 1 & 2)`
    });
  }

    const strategy = req.body?.strategy || req.query?.strategy;
    const stopSellParam = req.body?.stopSell !== undefined ? req.body.stopSell : req.query?.stopSell;
    const stopSell = Boolean(stopSellParam === true || stopSellParam === 'true' || stopSellParam === 1 || stopSellParam === '1' || strategy === 'stopsell');

    const todayStr = new Date().toISOString().slice(0, 10);
    const rawDateFrom = req.body?.dateFrom || req.query?.dateFrom || todayStr;
    const dateFrom = rawDateFrom < todayStr ? todayStr : rawDateFrom;
    const dateTo = req.body?.dateTo || req.query?.dateTo || dateFrom;

    if (!rateId) {
      return res.status(400).json({ error: 'il parametro rateId è obbligatorio' });
    }

    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Configurazione Supabase mancante' });
    }

    try {
      const { data: tokenData, error: tokenError } = await supabaseAdmin
        .from('octorate_tokens')
        .select('access_token')
        .eq('id', 'singleton')
        .maybeSingle();

      if (tokenError || !tokenData?.access_token) {
        return res.status(400).json({ error: 'Nessun token Octorate disponibile nel database.' });
      }

      const accessToken = tokenData.access_token;
      const clientId = process.env.VITE_OCTORATE_CLIENT_ID || process.env.OCTORATE_CLIENT_ID || '';

      const headers: Record<string, string> = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      };
      if (clientId) {
        headers['Octorate-Api-Key'] = clientId;
      }

      const minStayParam = req.body?.minStay !== undefined ? req.body.minStay : req.query?.minStay;
      const minStayNum = minStayParam !== undefined ? Number(minStayParam) : null;
      const isMinStay = strategy === 'minstay' || (minStayNum !== null && minStayNum > 0);
      const isCta = strategy === 'failsafe_checkout' || req.body?.closedToArrival === true || req.body?.closedArrival === true;
      const rateIdFB1 = Number(targetRateIdNum || (planKey ? TEST_PRODUCT_IDS[planKey] : 0));
      const rateIdFB2 = rateIdFB1 + 13;
      const rateIdReal = Number(targetRateIdNum || (planKey ? REAL_PRODUCT_IDS[planKey] : 0));

      const activeJungleSource = await getActiveJungleSource(supabaseAdmin);
      const activeHubitatSource = await getActiveHubitatSource(supabaseAdmin);

      // 🌙 NOTTI MINIME (MinStay): Vengono scritte ESCLUSIVAMENTE sulle Camere Madri di Livello 0 (Alloggio Padre)
      // Octorate calcola ed eredita automaticamente il minstay a cascata su tutte le tariffe derivate (BE, 7d, 14d, Airbnb, ecc.)
      const rawRoomsToUpdate = isMinStay
        ? (testOnly ? MOTHER_ACCOMMODATION_IDS.test : MOTHER_ACCOMMODATION_IDS.real)
        : (testOnly
            ? (planKey && TEST_PRODUCTS_BY_PLAN[planKey] ? TEST_PRODUCTS_BY_PLAN[planKey] : [rateIdFB1, rateIdFB2])
            : (planKey && REAL_PRODUCTS_BY_PLAN[planKey] ? REAL_PRODUCTS_BY_PLAN[planKey] : (targetRateIdNum ? [targetRateIdNum] : [rateIdReal]))
          );

      // Per restrizioni Sacro Graal su piani globali (`planKey`), instrada le 4 ville sempre e solo sulla struttura attiva
      const roomsToUpdate = (!testOnly && !isMinStay && planKey)
        ? Array.from(new Set(rawRoomsToUpdate.map((id) => {
            const pair = getJungleTwinPairByRateId(id);
            if (!pair) return id;
            return activeJungleSource === '366879' ? pair.fpvId : pair.jungleId;
          })))
        : rawRoomsToUpdate;

      const onlyCheckoutDaysNum = Number(req.body?.onlyCheckoutDays || req.body?.onlyCheckOutDays || 0);

      const addDaysISO = (dateStr: string, days: number): string => {
        if (!dateStr || typeof dateStr !== 'string') return dateStr || '';
        try {
          const cleanDate = dateStr.slice(0, 10);
          const d = new Date(cleanDate + 'T00:00:00Z');
          if (isNaN(d.getTime())) return cleanDate;
          d.setUTCDate(d.getUTCDate() + days);
          return d.toISOString().slice(0, 10);
        } catch (e) {
          return dateStr;
        }
      };

      const isTabulaRasa = Boolean(req.body?.isTabulaRasa === true || req.body?.isResetOnly === true);
      const resetPreferences = req.body?.resetPreferences;

      const bulkPayload: any[] = [];

      for (const roomId of roomsToUpdate) {
        if (isTabulaRasa) {
          // 🧹 FASE 0: Tabula Rasa di reset stagionale esplicito (01/10/2026 - 31/10/2027)
          // NOTA: minStay è tassativamente escluso dal reset automatico perché gestito dalla corsia dedicata
          // Se il piano è stopsell o appartiene a una tariffa AC permanentemente chiusa, NON inviare mai stopSells: false prima della chiusura!
          const forceHardClose = strategy === 'stopsell' || stopSell || PERMANENTLY_CLOSED_AC_RATE_IDS.has(Number(roomId));
          if (forceHardClose) {
            bulkPayload.push({
              room: roomId,
              dateFrom: dateFrom || '2026-10-01',
              dateTo: dateTo || '2027-10-31',
              values: buildAcHardCloseValues()
            });
          } else {
            const resetValues: any = {};
            if (resetPreferences?.stopSells) resetValues.stopSells = false;
            if (resetPreferences?.closed) resetValues.closed = false;
            if (resetPreferences?.closedArrival) {
              resetValues.closedArrival = false;
              resetValues.closeToArrival = false;
            }
            if (resetPreferences?.closedDeparture) {
              resetValues.closedDeparture = false;
              resetValues.closeToDeparture = false;
            }

            if (Object.keys(resetValues).length > 0) {
              bulkPayload.push({
                room: roomId,
                dateFrom: dateFrom || '2026-10-01',
                dateTo: dateTo || '2027-10-31',
                values: resetValues
              });
            }
          }
        } else if (strategy === 'minstay' || (minStayNum !== null && minStayNum > 0)) {
          // 🌙 GESTIONE NOTTI MINIME (MIN STAY) SULLA TARIFFA MADRE
          // NOTA: Octorate /calendar/bulk richiede TASSATIVAMENTE il campo in tutto minuscolo "minstay"
          const targetMinStay = minStayNum || 1;
          if (!testOnly) {
            const segments = getHubitatTwinPairByRateId(roomId)
              ? expandHubitatMinStayEntryWithStandbyKeepAlive(roomId, dateFrom, dateTo, targetMinStay, activeHubitatSource)
              : expandMinStayEntryWithStandbyKeepAlive(roomId, dateFrom, dateTo, targetMinStay, activeJungleSource);
            for (const seg of segments) {
              bulkPayload.push(seg);
            }
          } else {
            bulkPayload.push({
              room: roomId,
              dateFrom,
              dateTo,
              values: {
                minstay: targetMinStay
              }
            });
          }
        } else {
          // 🎯 AGGIORNAMENTO SPECIFICO PERIODO (da dateFrom a dateTo)
          if (strategy === 'stopsell' || stopSell) {
            // 🔴 STOP SELL: singolo oggetto con chiusura totale
            bulkPayload.push({
              room: roomId,
              dateFrom,
              dateTo,
              values: buildAcHardCloseValues()
            });
          } else {
            // 🟢 APERTURA STANDARD (da dateFrom a dateTo)
            bulkPayload.push({
              room: roomId,
              dateFrom,
              dateTo,
              values: {
                stopSells: false,
                closed: false,
                closedArrival: false,
                closedDeparture: false,
                closeToArrival: false,
                closeToDeparture: false
              }
            });

            // 🟡 CUSCINETTO ONLY CHECK-OUT / CTA (da dateTo + 1 gg a dateTo + onlyCheckoutDays)
            if (onlyCheckoutDaysNum > 0) {
              const ctaFrom = addDaysISO(dateTo, 1);
              const ctaTo = addDaysISO(dateTo, onlyCheckoutDaysNum);
              bulkPayload.push({
                room: roomId,
                dateFrom: ctaFrom,
                dateTo: ctaTo,
                values: {
                  stopSells: false,
                  closed: false,
                  closedArrival: true,
                  closedDeparture: false,
                  closeToArrival: true,
                  closeToDeparture: false
                }
              });
            }
          }
        }
      }

      // 🛡️ FIREWALL SERVER-SIDE: blocca qualsiasi tentativo di aprire tariffe AC permanentemente chiuse
      const firewallCheck = validateRestrictionWritePayload(bulkPayload);
      if (!firewallCheck.ok) {
        console.warn('[update-restriction] 🛡️ AC_FIREWALL_BLOCKED:', JSON.stringify(firewallCheck.violations.slice(0, 5)));
        return res.status(403).json({
          success: false,
          error: 'AC_FIREWALL_BLOCKED: Impossibile aprire tariffe AC permanentemente chiuse.',
          violations: firewallCheck.violations
        });
      }

      const { wave1, wave2 } = splitPayloadIntoAcWaves(bulkPayload);
      const sendBulkChunk = async (payloadChunk: any[]) => {
        const { recordOctorateApiCall } = await import('../_helpers/octorate-fetch.js');
        const bulkUrl = 'https://api.octorate.com/connect/rest/v1/calendar/bulk';
        const bulkRes = await fetch(bulkUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payloadChunk)
        });
        await recordOctorateApiCall(supabaseAdmin, 'update-restriction', bulkUrl, !bulkRes.ok);
        const bulkText = await bulkRes.text();
        let bulkJson: any = null;
        try {
          bulkJson = JSON.parse(bulkText);
        } catch {
          // Ok if empty response
        }
        return { bulkRes, bulkText, bulkJson };
      };

      const orderedWaves = (strategy === 'stopsell' || stopSell)
        ? [wave1, wave2].filter(w => w.length > 0)
        : [bulkPayload];

      for (let wIdx = 0; wIdx < orderedWaves.length; wIdx++) {
        if (wIdx > 0) {
          await new Promise(resolve => setTimeout(resolve, 1200));
        }
        const { bulkRes, bulkText, bulkJson } = await sendBulkChunk(orderedWaves[wIdx]);

        if (!bulkRes.ok) {
          return res.status(bulkRes.status).json({
            error: `Octorate API call failed: ${bulkText.slice(0, 150)}`
          });
        }

        if (bulkJson && (bulkJson.error || bulkJson.success === false)) {
          return res.status(400).json({
            error: bulkJson.error || bulkJson.message || 'Aggiornamento restrizioni rifiutato da Octorate'
          });
        }
      }

      // 🔒 AUTO-RE-SEAL AIRBNB AC: dopo ogni aggiornamento su AirBnB Fan, risigilla AirBnB AC in Wave 2
      const touchesAirbnbFan =
        !testOnly &&
        !isMinStay &&
        !stopSell &&
        (planKey === 'airbnb' || roomsToUpdate.some((id) => REAL_AIRBNB_FAN_RATE_IDS.has(Number(id))));

      if (touchesAirbnbFan && REAL_AIRBNB_AC_RATE_IDS.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        const resealPayload = REAL_AIRBNB_AC_RATE_IDS.map((acId) => ({
          room: acId,
          dateFrom: todayStr,
          dateTo: '2027-10-31',
          values: buildAcHardCloseValues()
        }));
        await postOctorateCalendarBulkWithRetry(headers, [resealPayload], {
          interBatchDelayMs: 1200,
          quotaRetryDelayMs: 2500,
          maxQuotaRetries: 2,
          logPrefix: '[update-restriction][AIRBNB-AC-RESEAL]'
        });
      }

    // 🧪 Se testOnly è true, aggiorna la cache dei periodi test live
    if (testOnly) {
      try {
        const testCachePath = path.resolve(process.cwd(), 'scratch/octorate-test-live-cache.json');
        let testCache: Record<string, any[]> = {};
        if (fs.existsSync(testCachePath)) {
          try { testCache = JSON.parse(fs.readFileSync(testCachePath, 'utf8')); } catch (e) {}
        }

        if (strategy === 'minstay' || (minStayNum !== null && minStayNum > 0)) {
          // 🌙 Aggiorna la cache dei blocchi MinStay
          const msObj = {
            id: `minstay_live_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            name: `Soggiorno Minimo ${minStayNum || 1} Notti`,
            dateFrom,
            dateTo,
            minStay: minStayNum || 1
          };

          const existingMs = testCache['minStayPeriods'] || [];
          const filteredMs = existingMs.filter((p: any) => p.dateTo < dateFrom || p.dateFrom > dateTo);
          filteredMs.push(msObj);
          filteredMs.sort((a: any, b: any) => a.dateFrom.localeCompare(b.dateFrom));
          testCache['minStayPeriods'] = filteredMs;
        } else if (planKey) {
          const rawOnlyCheckout = req.body?.onlyCheckoutDays ?? req.body?.onlyCheckOutDays;
          const onlyCheckoutDaysVal = rawOnlyCheckout !== undefined && rawOnlyCheckout !== null && rawOnlyCheckout !== ''
            ? Number(rawOnlyCheckout)
            : (isCta ? 10 : 0);

          const periodObj = {
            id: `${planKey}_live_${Date.now()}`,
            name: strategy === 'stopsell' ? 'Stop Sell (Chiuso)' : (isCta ? `Only Check-out (${onlyCheckoutDaysVal || 10}gg)` : 'Apertura Standard (OK)'),
            dateFrom,
            dateTo,
            stopSell: strategy === 'stopsell',
            closedToArrival: isCta || strategy === 'stopsell',
            closedToDeparture: strategy === 'stopsell',
            onlyCheckoutDays: onlyCheckoutDaysVal,
            onlyCheckOutDays: onlyCheckoutDaysVal,
            strategy: strategy === 'stopsell' ? 'stopsell' : (isCta ? 'failsafe_checkout' : 'open')
          };

          const existing = testCache[planKey] || [];
          const filtered = existing.filter((p: any) => p.dateTo < dateFrom || p.dateFrom > dateTo);
          filtered.push(periodObj);
          filtered.sort((a: any, b: any) => a.dateFrom.localeCompare(b.dateFrom));

          testCache[planKey] = filtered;
        }

        fs.writeFileSync(testCachePath, JSON.stringify(testCache, null, 2));
      } catch (err) {
        console.warn('[update-restriction] Test cache save warning:', err);
      }
    }

    // 🧹 Eliminazione cache Octorate dopo scrittura riuscita
    const cachePath = path.resolve(process.cwd(), 'scratch/octorate-cache.json');
    if (fs.existsSync(cachePath)) {
      try {
        fs.unlinkSync(cachePath);
        console.log('🧹 Cache Octorate eliminata con successo a seguito di una riscrittura.');
      } catch (err) {
        console.error('⚠️ Impossibile eliminare la cache:', err);
      }
    }

    return res.status(200).json({
      success: true,
      testOnly,
      rateId: String(targetRateIdNum),
      stopSell,
      dateFrom,
      dateTo,
      message: `Stop Sell impostato a ${stopSell ? 'ATTIVO (Chiuso)' : 'DISATTIVATO (Aperto)'}`
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Errore interno server' });
  }
}
