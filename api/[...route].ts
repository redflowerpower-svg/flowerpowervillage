import { VercelRequest, VercelResponse } from "@vercel/node";
import { handleCreateCheckoutSession } from "./_handlers/checkout.js";
import { handleVerifyCheckoutSession } from "./_handlers/verify.js";
import { handleDownloadConfirmation } from "./_handlers/download.js";
import {
  handleTelegramNotify,
  handleTelegramUpdateStatus,
  handleTelegramWebhook,
  handleSyncTelegramWebhook
} from "./_handlers/telegram.js";
import {
  handleOctorateExchange,
  handleOctorateRefresh,
  handleOctorateTokens,
  handleOctorateClientGet,
  handleOctorateClientClear,
  handleOctorateBookings,
  handleOctorateGrid,
  handleOctorateMinStay,
  handleOctorateEnrichEmails,
  handleOctorateMoveReservation,
  handleOctorateJungleMirror,
  handleOctorateHubitatMirror,
  handleOctorateClosedRoomLocks,
  handleOctorateUsage,
  handleOctorateDailyUsageReport
} from "./_handlers/octorate.js";
import { handleOctorateWebhook } from "./_handlers/octorate-webhook.js";
import { handleEmailAlerts } from "./_handlers/email-alerts.js";
import { handleSendNewsletter } from "./_handlers/send-newsletter.js";
import { handleOctorateImport } from "./_handlers/octorate-import.js";
import { handleUpdateAccommodationFeatures } from "./_handlers/accommodations.js";
import { handleVerifyWritability } from "./_handlers/verify-writability.js";
import { handleUpdateRestriction } from "./_handlers/update-restriction.js";
import { handleUpdateRateplanRestrictionsBulk } from "./_handlers/update-rateplan-restrictions-bulk.js";
import { handleUpdatePricesStagionale } from "./_handlers/api-update-prices-stagionale.js";
import { handleOctorateRestrictionsGrid } from "./_handlers/octorate-restrictions-grid.js";
import { handleWineTranslate } from "./_handlers/wine-translate.js";
import { handleDishTranslate } from "./_handlers/dish-translate.js";
import { handleCampaignTranslate } from "./_handlers/campaign-translate.js";
import { handleWineCollection } from "./_handlers/wine-collection.js";
import { handleDocumentReader } from "./_handlers/reader.js";
import { handleDocumentsApi } from "./_handlers/documents-api.js";
import { handlePaymentsAdmin, handleKsherWebhook } from "./_handlers/payments-admin.js";
import { handlePizzaServiceStatus } from "./_handlers/pizza-service-status.js";
import {
  handleOmiseCharge,
  handleOmiseCheckStatus,
  handleOmiseWebhook
} from "./_handlers/omise-payment.js";
import { handlePizzaFirstOrderCheck } from "./_handlers/pizza-first-order.js";
import { handleTableReservation } from "./_handlers/table-reservation.js";
import { handlePizzaMenuSync } from "./_handlers/pizza-menu-sync.js";
import { handlePizzaOrderSubmit } from "./_handlers/pizza-order-submit.js";
import { handleNetworkAuth } from "./_handlers/network-auth.js";
import { handlePromoCodes } from "./_handlers/promo-codes.js";
import { handleResortSentinel } from "./_handlers/resort-sentinel.js";
import { handleSocialCallback } from "./_handlers/social-callback.js";
import { handleSocialPublisher } from "./_handlers/social-publisher.js";
import { handleRanongFlights } from "./_handlers/ranong-flights.js";
import { handleBookingConcierge } from "./_handlers/booking-concierge.js";
import { handleSyncKnowledgeFromSheet } from "./_handlers/sync-sheet.js";
import { handleMetaWebhook } from "./_handlers/meta-webhook.js";
import { handlePrivateOffer } from "./_handlers/private-offer.js";
import { handleAccountingLocalGuard } from "./_handlers/accounting-local-guard.js";
import { handleMarketingAttribution } from "./_handlers/marketing-attribution.js";
import { handleMarketingApi } from "./_handlers/marketing-api.js";
import { handleLineWebhook } from "./_handlers/line-webhook.js";

async function dispatchRoute(req: VercelRequest, res: VercelResponse) {
  if (req.url?.includes('line/webhook') || req.url?.includes('line-webhook') || req.url?.includes('webhooks/line')) {
    return handleLineWebhook(req, res);
  }
  if (req.url?.includes('meta-webhook') || req.url?.includes('webhook/whatsapp')) {
    return handleMetaWebhook(req, res);
  }

  if (req.url?.includes('webhooks/octorate') || req.url?.includes('octorate-webhook')) {
    if (req.method === 'GET' || req.method === 'HEAD') {
      return res.status(200).json({ status: "Webhook Ready" });
    }
    return handleOctorateWebhook(req, res);
  }

  if (req.url?.includes('webhooks/ksher') || req.url?.includes('ksher-webhook')) {
    if (req.method === 'GET' || req.method === 'HEAD') {
      return res.status(200).json({ status: "Ksher Webhook Ready" });
    }
    return handleKsherWebhook(req, res);
  }

  // Extract path from req.url or req.query.route with failsafe decoding and normalization
  const rawUrl = req.url || '';
  let pathname = '';
  try {
    pathname = decodeURIComponent(rawUrl).split('?')[0].replace(/^\/+/, '');
  } catch {
    pathname = rawUrl.split('?')[0].replace(/^\/+/, '');
  }

  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Normalize path string (lowercase, remove leading 'api/' and trailing slashes)
  const queryRoute = Array.isArray(req.query?.route) ? req.query.route.join('/') : String(req.query?.route || '');
  const cleanPath = (pathname || queryRoute || '').replace(/^api\//i, '').replace(/\/$/, '').toLowerCase();

  if (cleanPath.startsWith('meta-webhook') || cleanPath.startsWith('webhook/whatsapp') || cleanPath.startsWith('whatsapp-webhook') || cleanPath === 'webhook') {
    return handleMetaWebhook(req, res);
  }

  if (cleanPath === 'acc' || cleanPath.startsWith('acc/') || cleanPath.startsWith('acc-')) {
    return handleAccountingLocalGuard(req, res);
  }

  if (cleanPath.startsWith('social-callback') || cleanPath.startsWith('social/callback') || cleanPath.startsWith('tiktok-callback')) {
    return handleSocialCallback(req, res);
  }

  if (cleanPath === 'marketing-api' || cleanPath === 'marketing-oauth-callback') {
    return handleMarketingApi(req, res);
  }

  if (cleanPath.startsWith('ranong-flights') || cleanPath.startsWith('flights')) {
    return handleRanongFlights(req, res);
  }

  if (cleanPath.startsWith('booking-concierge') || cleanPath.startsWith('resort/booking-concierge') || cleanPath.includes('ai-concierge')) {
    return handleBookingConcierge(req, res);
  }

  if (cleanPath.startsWith('sync-knowledge-from-sheet') || cleanPath.startsWith('sync-sheet')) {
    return handleSyncKnowledgeFromSheet(req, res);
  }

  if (cleanPath.startsWith('social-publisher') || cleanPath.startsWith('social/publisher') || cleanPath.startsWith('social-publish') || cleanPath.startsWith('tiktok-publish')) {
    return handleSocialPublisher(req, res);
  }

  if (cleanPath.startsWith('documents-api') || cleanPath.startsWith('documents')) {
    return handleDocumentsApi(req, res);
  }

  if (cleanPath.includes('payments-admin') || cleanPath.includes('payment-settings') || cleanPath.includes('payment_settings')) {
    return handlePaymentsAdmin(req, res);
  }

  if (cleanPath.includes('omise-webhook') || cleanPath.includes('webhooks/omise')) {
    return handleOmiseWebhook(req, res);
  }

  if (cleanPath.includes('omise-charge') || cleanPath.includes('omise-payment') || cleanPath.includes('pizza-payment')) {
    return handleOmiseCharge(req, res);
  }

  if (cleanPath.includes('omise-status') || cleanPath.includes('omise-check-status')) {
    return handleOmiseCheckStatus(req, res);
  }

  if (cleanPath.startsWith('read') || cleanPath.includes('document-reader')) {
    return handleDocumentReader(req, res);
  }

  if (cleanPath.includes('wine-translate') || cleanPath.includes('wine_translate')) {
    return handleWineTranslate(req, res);
  }

  if (cleanPath.includes('dish-translate') || cleanPath.includes('dish_translate') || cleanPath.includes('food-translate')) {
    return handleDishTranslate(req, res);
  }

  if (cleanPath.includes('campaign-translate') || cleanPath.includes('campaign_translate') || cleanPath.includes('newsletter-translate')) {
    return handleCampaignTranslate(req, res);
  }

  if (cleanPath.includes('wine-collection') || cleanPath.includes('wine_collection')) {
    return handleWineCollection(req, res);
  }

  if (cleanPath.includes('promo-codes') || cleanPath.includes('promo_codes') || cleanPath.includes('resort-promos') || cleanPath.includes('pizza-promos')) {
    return handlePromoCodes(req, res);
  }

  if (cleanPath.includes('network-auth') || cleanPath.includes('network_auth') || cleanPath.includes('wifi-auth')) {
    return handleNetworkAuth(req, res);
  }

  if (cleanPath.includes('pizza-service-status') || cleanPath.includes('pizza_service_status')) {
    return handlePizzaServiceStatus(req, res);
  }

  if (cleanPath.includes('pizza-menu-sync') || cleanPath.includes('pizza_menu_sync') || cleanPath.includes('menu-sync')) {
    return handlePizzaMenuSync(req, res);
  }

  if (cleanPath.includes('pizza-first-order') || cleanPath.includes('check-first-order') || cleanPath.includes('first-order-check')) {
    return handlePizzaFirstOrderCheck(req, res);
  }

  if (cleanPath.includes('update-rateplan-restrictions-bulk') || cleanPath.includes('update_rateplan_restrictions_bulk')) {
    return handleUpdateRateplanRestrictionsBulk(req, res);
  }

  if (cleanPath.includes('resort-sentinel') || cleanPath.includes('sentinel')) {
    return handleResortSentinel(req, res);
  }

  if (cleanPath.includes('update-prices-stagionale') || cleanPath.includes('update_prices_stagionale')) {
    return handleUpdatePricesStagionale(req, res);
  }

  if (cleanPath.includes('octorate-restrictions-grid') || cleanPath.includes('octorate_restrictions_grid')) {
    return handleOctorateRestrictionsGrid(req, res);
  }

  if (cleanPath.includes('update-restriction') || cleanPath.includes('update_restriction')) {
    return handleUpdateRestriction(req, res);
  }

  if (cleanPath.includes('verify-writability') || cleanPath.includes('verify_writability')) {
    return handleVerifyWritability(req, res);
  }

  if (cleanPath.includes('min-stay') || cleanPath.includes('minstay')) {
    return handleOctorateMinStay(req, res);
  }

  if (cleanPath.includes('octorate-jungle-mirror') || cleanPath.includes('octorate_jungle_mirror')) {
    return handleOctorateJungleMirror(req, res);
  }

  if (cleanPath.includes('octorate-hubitat-mirror') || cleanPath.includes('octorate_hubitat_mirror')) {
    return handleOctorateHubitatMirror(req, res);
  }

  if (cleanPath.includes('octorate-closed-room-locks') || cleanPath.includes('octorate_closed_room_locks')) {
    return handleOctorateClosedRoomLocks(req, res);
  }

  if (cleanPath.includes('octorate-move-reservation') || cleanPath.includes('octorate_move_reservation')) {
    return handleOctorateMoveReservation(req, res);
  }

  if (cleanPath.includes('octorate-enrich-emails') || cleanPath.includes('octorate_enrich_emails')) {
    return handleOctorateEnrichEmails(req, res);
  }

  if (cleanPath.includes('octorate-bookings') || cleanPath.includes('octorate_bookings')) {
    return handleOctorateBookings(req, res);
  }

  if (cleanPath.includes('octorate-daily-report') || cleanPath.includes('octorate_daily_report')) {
    return handleOctorateDailyUsageReport(req, res);
  }

  if (cleanPath.includes('octorate-usage') || cleanPath.includes('octorate_usage')) {
    return handleOctorateUsage(req, res);
  }

  if (cleanPath.includes('octorate-grid') || cleanPath.includes('octorate_grid')) {
    return handleOctorateGrid(req, res);
  }

  if (cleanPath.includes('octorate-import') || cleanPath.includes('octorate_import')) {
    return handleOctorateImport(req, res);
  }

  if (cleanPath.includes('send-newsletter')) {
    return handleSendNewsletter(req, res);
  }

  switch (cleanPath) {
    case 'create-checkout-session':
      return handleCreateCheckoutSession(req, res);

    case 'verify-checkout-session':
      return handleVerifyCheckoutSession(req, res);

    case 'download-confirmation':
      return handleDownloadConfirmation(req, res);

    case 'telegram-notify':
      return handleTelegramNotify(req, res);

    case 'pizza-order-submit':
    case 'submit-pizza-order':
    case 'pizza-submit':
      return handlePizzaOrderSubmit(req, res);

    case 'pizza-order-status':
    case 'telegram-update-status':
      return handleTelegramUpdateStatus(req, res);

    case 'booking-concierge':
      return handleBookingConcierge(req, res);
    case 'sync-knowledge-from-sheet':
    case 'sync-sheet':
      return handleSyncKnowledgeFromSheet(req, res);

    case 'telegram-webhook':
      return handleTelegramWebhook(req, res);

    case 'admin/sync-telegram-webhook':
      return handleSyncTelegramWebhook(req, res);

    case 'octorate-exchange':
      return handleOctorateExchange(req, res);

    case 'octorate-refresh':
      return handleOctorateRefresh(req, res);

    case 'octorate-tokens':
      return handleOctorateTokens(req, res);

    case 'octorate-client-get':
      return handleOctorateClientGet(req, res);

    case 'octorate-client-clear':
      return handleOctorateClientClear(req, res);

    case 'resort/octorate-bookings':
      return handleOctorateBookings(req, res);

    case 'resort/octorate-move-reservation':
    case 'octorate-move-reservation':
      return handleOctorateMoveReservation(req, res);

    case 'resort/octorate-grid':
      return handleOctorateGrid(req, res);

    case 'resort/octorate-restrictions-grid':
    case 'octorate-restrictions-grid':
      return handleOctorateRestrictionsGrid(req, res);

    case 'resort/octorate/min-stay':
    case 'resort/octorate-min-stay':
    case 'octorate-min-stay':
      return handleOctorateMinStay(req, res);

    case 'resort/email-alerts':
      return handleEmailAlerts(req, res);

    case 'resort/send-newsletter':
      return handleSendNewsletter(req, res);

    case 'update-accommodation-features':
    case 'resort/update-accommodation-features':
      return handleUpdateAccommodationFeatures(req, res);

    case 'webhooks/octorate':
    case 'octorate-webhook':
    case 'webhooks/octoraate':
      return handleOctorateWebhook(req, res);

    case 'omise-charge':
    case 'omise-payment':
    case 'pizza-payment':
      return handleOmiseCharge(req, res);

    case 'omise-check-status':
    case 'omise-status':
      return handleOmiseCheckStatus(req, res);

    case 'webhooks/omise':
    case 'omise-webhook':
      return handleOmiseWebhook(req, res);

    case 'table-reservation':
    case 'table-reservations':
    case 'pizza-table-reservation':
      return handleTableReservation(req, res);

    case 'social-callback':
    case 'social/callback':
    case 'tiktok-callback':
      return handleSocialCallback(req, res);

    case 'private-offer':
    case 'resort/private-offer':
      return handlePrivateOffer(req, res);

    case 'marketing-attribution':
      return handleMarketingAttribution(req, res);

    case 'marketing-api':
    case 'marketing-oauth-callback':
      return handleMarketingApi(req, res);

    case 'line/webhook':
    case 'line-webhook':
    case 'webhooks/line':
      return handleLineWebhook(req, res);

    default:
      return res.status(404).json({ error: `Route not found: /api/${cleanPath}` });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    return await dispatchRoute(req, res);
  } catch (err: any) {
    console.error(`[API GATEWAY FAULT BARRIER] Unhandled error on ${req.method} ${req.url}:`, err);
    if (!res.headersSent) {
      return res.status(500).json({
        error: "Internal Server Error",
        isolatedByFaultBarrier: true,
        message: err?.message || "Unexpected compartment error"
      });
    }
  }
}
