import {
  scanPonMonthStatus,
  syncKsherToPon,
  syncTicketsToPon,
} from "../pon/accountingPon";
import {
  fetchLoyverseMonthData,
  isLoyverseConfigured,
} from "../loyverse/loyverseApi";
import {
  getOrCreateMonthRecord,
  saveMonthRecord,
} from "../accounting-pizza/supabaseStore";
import { buildLoyverseImportSnapshot } from "../accounting-pizza/parseLoyverseCsv";
import {
  isGoogleSheetSyncEnabled,
  pushMonthToSheet,
} from "../accounting-pizza/googleSheetSync";
import {
  fetchGmailBridgeMonth,
  importAgenciesFromGmail,
  importKbankFromGmail,
  importKshopFromGmail,
  isGmailBridgeConfigured,
  isKbankGmailBridgeConfigured,
} from "../gmail/pizzeriaGmailBridge";

export type AutopilotStepStatus = "done" | "skipped" | "needs_setup" | "error";

export interface AutopilotStepResult {
  id: string;
  label: string;
  status: AutopilotStepStatus;
  detail: string;
}

export interface AutopilotReport {
  period: string;
  year: number;
  month: number;
  force: boolean;
  ranAt: string;
  steps: AutopilotStepResult[];
}

/**
 * Non-destructive Monthly Auto-Pilot:
 * - When `force === false` (automatic on open): fills ONLY missing items, never overwrites saved data.
 * - When `force === true` (manual override button): refreshes all connected sources for the selected month.
 */
export async function runMonthlyAutopilot(params: {
  year: number;
  month: number;
  force?: boolean;
}): Promise<AutopilotReport> {
  const { year, month } = params;
  const force = Boolean(params.force);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const steps: AutopilotStepResult[] = [];

  const initialPon = await scanPonMonthStatus(year, month);
  const slotById = (id: string) => initialPon.slots.find((s) => s.id === id);

  // 1. Pon Slot 3: Ksher PDF from Village Drive (cron del 1° del mese)
  try {
    const ksherSlot = slotById("ksher");
    if (ksherSlot?.ready && !force) {
      steps.push({
        id: "ksher_pon",
        label: "Ksher PDF → Pon (Slot 3)",
        status: "skipped",
        detail: "Già presente nella cartella di Pon.",
      });
    } else if (ksherSlot?.sourceSyncExists) {
      const res = syncKsherToPon({ year, month });
      steps.push({
        id: "ksher_pon",
        label: "Ksher PDF → Pon (Slot 3)",
        status: res.copied.length > 0 ? "done" : "skipped",
        detail:
          res.copied.length > 0
            ? `Sincronizzato: ${res.copied.join(", ")}`
            : "PDF origine non trovato.",
      });
    } else {
      steps.push({
        id: "ksher_pon",
        label: "Ksher PDF → Pon (Slot 3)",
        status: "skipped",
        detail: "In attesa del PDF cron del 1° del mese in Village Drive.",
      });
    }
  } catch (err) {
    steps.push({
      id: "ksher_pon",
      label: "Ksher PDF → Pon (Slot 3)",
      status: "error",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // 2. Loyverse API -> Accounting Pizza (Supabase + Google Sheet)
  try {
    if (!isLoyverseConfigured()) {
      steps.push({
        id: "loyverse_api",
        label: "Loyverse API → Accounting Pizza",
        status: "needs_setup",
        detail: "LOYVERSE_API_TOKEN non configurato.",
      });
    } else {
      const record = await getOrCreateMonthRecord(year, month);
      const alreadyImported = Boolean(record.loyverseImport && record.loyverseImport.dishes.length > 0);
      if (alreadyImported && !force) {
        steps.push({
          id: "loyverse_api",
          label: "Loyverse API → Accounting Pizza",
          status: "skipped",
          detail: `Già importato (${record.loyverseImport!.dishes.length} piatti).`,
        });
      } else {
        const apiData = await fetchLoyverseMonthData(year, month);
        record.dailyHotSpring = apiData.accountingItems.dailyHotSpring;
        record.loyverseImport = buildLoyverseImportSnapshot(
          apiData.accountingItems,
          apiData.paymentBreakdown,
          record.loyverseImport,
          "Loyverse API (Auto-Pilot)",
          "Loyverse API (Auto-Pilot)"
        );
        record.isSeededHistorical = false;
        const saved = await saveMonthRecord(record);
        if (isGoogleSheetSyncEnabled()) await pushMonthToSheet(saved);
        steps.push({
          id: "loyverse_api",
          label: "Loyverse API → Accounting Pizza",
          status: "done",
          detail: `Scaricati ${apiData.receiptCount} scontrini · HotSpring ${apiData.accountingItems.hotSpringTotal.toLocaleString("en-US")} THB.`,
        });
      }
    }
  } catch (err) {
    steps.push({
      id: "loyverse_api",
      label: "Loyverse API → Accounting Pizza",
      status: "error",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // 3. Pizzeria Gmail Bridge: K-Shop (CSV + PDF 7820) + LINE MAN + ShopeeFood
  if (!isGmailBridgeConfigured()) {
    steps.push({
      id: "gmail_kshop",
      label: "K-Shop QR (CSV + PDF 7820) da Gmail",
      status: "needs_setup",
      detail: "Configura PIZZERIA_GMAIL_BRIDGE_URL/SECRET (guida README_SETUP.md).",
    });
    steps.push({
      id: "gmail_agencies",
      label: "LINE MAN & ShopeeFood da Gmail",
      status: "needs_setup",
      detail: "Configura PIZZERIA_GMAIL_BRIDGE_URL/SECRET (guida README_SETUP.md).",
    });
  } else {
    let preloaded = null;
    try {
      preloaded = await fetchGmailBridgeMonth(year, month);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({
        id: "gmail_kshop",
        label: "K-Shop QR (CSV + PDF 7820) da Gmail",
        status: "error",
        detail: msg,
      });
      steps.push({
        id: "gmail_agencies",
        label: "LINE MAN & ShopeeFood da Gmail",
        status: "error",
        detail: msg,
      });
    }

    if (preloaded) {
      // 3a. K-Shop
      try {
        const kpsrSlot = slotById("kpsr");
        if (kpsrSlot?.ready && !force) {
          steps.push({
            id: "gmail_kshop",
            label: "K-Shop QR (CSV + PDF 7820) da Gmail",
            status: "skipped",
            detail: "Slot 4 Pon già pronto e sbloccato.",
          });
        } else {
          const kRes = await importKshopFromGmail(year, month, { preloaded });
          if (kRes.found) {
            steps.push({
              id: "gmail_kshop",
              label: "K-Shop QR (CSV + PDF 7820) da Gmail",
              status: "done",
              detail: [
                kRes.csvSavedPath ? `CSV ${kRes.csvFileName}` : null,
                kRes.pdfSavedPath
                  ? `PDF sbloccato → Pon`
                  : null,
              ]
                .filter(Boolean)
                .join(" + ") || "Trovato in Gmail.",
            });
          } else {
            steps.push({
              id: "gmail_kshop",
              label: "K-Shop QR (CSV + PDF 7820) da Gmail",
              status: "skipped",
              detail: "Nessuna email K-Shop trovata per questo mese.",
            });
          }
        }
      } catch (err) {
        steps.push({
          id: "gmail_kshop",
          label: "K-Shop QR (CSV + PDF 7820) da Gmail",
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }

      // 3b. LINE MAN & ShopeeFood
      try {
        const aRes = await importAgenciesFromGmail(year, month, { force, preloaded });
        const parts: string[] = [];
        if (aRes.updatedLineman && aRes.lineman) {
          parts.push(`LINE MAN ${aRes.lineman.gross} → netto ${aRes.lineman.net} THB (${aRes.lineman.mode})`);
        }
        if (aRes.updatedShopee && aRes.shopee) {
          parts.push(`Shopee ${aRes.shopee.gross} → netto ${aRes.shopee.net} THB`);
        }
        steps.push({
          id: "gmail_agencies",
          label: "LINE MAN & ShopeeFood da Gmail",
          status: parts.length > 0 ? "done" : "skipped",
          detail:
            parts.length > 0
              ? parts.join(" · ")
              : "Nessun aggiornamento necessario (già compilati o email non ancora arrivate).",
        });
      } catch (err) {
        steps.push({
          id: "gmail_agencies",
          label: "LINE MAN & ShopeeFood da Gmail",
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // 3c. KBank E-Statements (FPP 782-0 & FPV 786-7) -> Pon Slots 1 & 2
  try {
    if (!isKbankGmailBridgeConfigured()) {
      steps.push({
        id: "gmail_kbank",
        label: "Estratti Conto KBank (FPP & FPV) da Gmail",
        status: "needs_setup",
        detail: "Configura Gmail Bridge (o KBANK_GMAIL_BRIDGE_URL/SECRET).",
      });
    } else {
      const fppReady = Boolean(slotById("fpp_bank")?.ready);
      const fpvReady = Boolean(slotById("fpv_bank")?.ready);
      if (fppReady && fpvReady && !force) {
        steps.push({
          id: "gmail_kbank",
          label: "Estratti Conto KBank (FPP & FPV) da Gmail",
          status: "skipped",
          detail: "Slot 1 & 2 Pon già pronti e sbloccati.",
        });
      } else {
        const slot: "fpp_bank" | "fpv_bank" | "both" =
          force || (!fppReady && !fpvReady)
            ? "both"
            : !fppReady
            ? "fpp_bank"
            : "fpv_bank";
        const kbRes = await importKbankFromGmail(year, month, {
          slot,
          preloaded: preloaded ?? undefined,
        });
        if (kbRes.savedFiles.length > 0) {
          steps.push({
            id: "gmail_kbank",
            label: "Estratti Conto KBank (FPP & FPV) da Gmail",
            status: "done",
            detail: `Salvati: ${kbRes.savedFiles.join(", ")}${
              kbRes.unlockedFiles.length > 0 ? " (sbloccati 09083)" : ""
            }`,
          });
        } else {
          steps.push({
            id: "gmail_kbank",
            label: "Estratti Conto KBank (FPP & FPV) da Gmail",
            status: "skipped",
            detail: "Nessun nuovo e-statement KBank trovato (clicca 'Send to Email' su K BIZ).",
          });
        }
      }
    }
  } catch (err) {
    steps.push({
      id: "gmail_kbank",
      label: "Estratti Conto KBank (FPP & FPV) da Gmail",
      status: "error",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // 4. Pon Slot 5 & 6: Sync already-generated Village/Pizza tickets into Pon
  try {
    const vReady = slotById("village_tickets")?.ready;
    const pReady = slotById("pizza_tickets")?.ready;
    const vSource = slotById("village_tickets")?.ticketFiles?.some((t) => t.existsInSource);
    const pSource = slotById("pizza_tickets")?.ticketFiles?.some((t) => t.existsInSource);

    const targets: Array<"village" | "pizza"> = [];
    if (vSource && (!vReady || force)) targets.push("village");
    if (pSource && (!pReady || force)) targets.push("pizza");

    if (targets.length === 0) {
      steps.push({
        id: "tickets_pon",
        label: "Tickets & Summary → Pon (Slot 5–6)",
        status: "skipped",
        detail: vReady && pReady ? "Già sincronizzati in Pon." : "In attesa generazione ticket.",
      });
    } else {
      const copied: string[] = [];
      for (const t of targets) {
        const res = syncTicketsToPon({ year, month, target: t });
        copied.push(...res.copied);
      }
      steps.push({
        id: "tickets_pon",
        label: "Tickets & Summary → Pon (Slot 5–6)",
        status: copied.length > 0 ? "done" : "skipped",
        detail: copied.length > 0 ? `Copiati ${copied.length} PDF in Pon.` : "Nessun file nuovo da copiare.",
      });
    }
  } catch (err) {
    steps.push({
      id: "tickets_pon",
      label: "Tickets & Summary → Pon (Slot 5–6)",
      status: "error",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    period,
    year,
    month,
    force,
    ranAt: new Date().toISOString(),
    steps,
  };
}
