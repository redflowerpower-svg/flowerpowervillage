/**
 * Flower Power Pizza — Gmail Bridge (Google Apps Script)
 * Deploy as Web App inside `flowerpowerpizzaranong.th@gmail.com`.
 *
 * Strictly READ-ONLY on Gmail: never deletes, trashes, modifies, or sends emails.
 * Serves monthly attachments for:
 *   1. LINE MAN Wongnai (REPORT_<MMM><YY>.csv or fallback daily Balance-Report-YYYY-MM-DD.csv)
 *   2. ShopeeFood (03_รายงานยอดขายสะสมประจำเดือน_*_<DD><Mmm><YY>.xlsx)
 *   3. K-Shop QR (KPSR_*.csv + KPSR_*.pdf, unlocked locally by mupdf via KSHOP_PDF_PASSWORD)
 *   4. KBank E-Statements (FPP 782-0 & FPV 786-7, unlocked locally by mupdf via KBANK_PDF_PASSWORD)
 *      — works both with direct KBank emails and forwarded emails from redflowerpower@gmail.com
 */

var MONTH_ABBR_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
var MONTH_ABBR_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Run ONCE manually from Apps Script editor to store your secret safely.
 * Replace the placeholder string below with a random 24+ char secret before running.
 */
function setupBridgeSecret() {
  var secret = 'CHANGE_ME_TO_YOUR_RANDOM_SECRET_24PLUS_CHARS';
  if (secret.indexOf('CHANGE_ME') === 0) {
    throw new Error('Sostituisci CHANGE_ME_... con una password segreta casuale prima di eseguire setupBridgeSecret().');
  }
  PropertiesService.getScriptProperties().setProperty('BRIDGE_SECRET', secret);
  Logger.log('BRIDGE_SECRET salvato correttamente nelle Script Properties.');
}

/**
 * Optional: install a daily background trigger at 06:00 Bangkok time
 * that archives newly arrived KPSR_*.csv files directly into Google Drive
 * (Red-Utilities-Apps/Tickets Flower Power Pizza/YYYY-MM/) without overwriting existing files.
 */
function installDailyTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'autoArchiveLatestToDrive') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('autoArchiveLatestToDrive')
    .timeBased()
    .everyDays(1)
    .atHour(6)
    .create();
  Logger.log('Trigger giornaliero autoArchiveLatestToDrive installato alle 06:00.');
}

function getSecret_() {
  return (PropertiesService.getScriptProperties().getProperty('BRIDGE_SECRET') || '').trim();
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function formatQueryDate_(dateObj) {
  return dateObj.getUTCFullYear() + '/' + pad2_(dateObj.getUTCMonth() + 1) + '/' + pad2_(dateObj.getUTCDate());
}

function fetchLineman_(year, month) {
  var mm = pad2_(month);
  var yy = String(year).slice(-2);
  var mAbbr = MONTH_ABBR_UPPER[month - 1];
  var monthlyRegex = new RegExp('^REPORT_' + mAbbr + yy + '\\.csv$', 'i');
  var dailyRegex = new RegExp('^Balance-Report-' + year + '-' + mm + '-\\d{2}\\.csv$', 'i');

  var afterDate = new Date(Date.UTC(year, month - 1, 1));
  var beforeDate = new Date(Date.UTC(year, month, 10));
  var q = 'from:wongnai OR "LINE MAN Wongnai" has:attachment after:' +
    formatQueryDate_(afterDate) + ' before:' + formatQueryDate_(beforeDate);

  var threads = GmailApp.search(q, 0, 60);
  var monthlyFound = null;
  var dailyMap = {};

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var atts = msg.getAttachments({ includeInlineImages: false });
      for (var a = 0; a < atts.length; a++) {
        var name = atts[a].getName() || '';
        if (monthlyRegex.test(name)) {
          monthlyFound = {
            mode: 'monthly',
            fileName: name,
            emailDate: msg.getDate().toISOString(),
            csvText: atts[a].getDataAsString('UTF-8'),
          };
        } else if (dailyRegex.test(name) && !dailyMap[name]) {
          dailyMap[name] = {
            fileName: name,
            emailDate: msg.getDate().toISOString(),
            csvText: atts[a].getDataAsString('UTF-8'),
          };
        }
      }
    }
  }

  if (monthlyFound) return monthlyFound;

  var dailyNames = Object.keys(dailyMap).sort();
  if (dailyNames.length > 0) {
    return {
      mode: 'daily',
      files: dailyNames.map(function (k) { return dailyMap[k]; }),
    };
  }
  return null;
}

function fetchShopee_(year, month) {
  var yy = String(year).slice(-2);
  var mTitle = MONTH_ABBR_TITLE[month - 1];
  var targetRegex = new RegExp('^03_.*' + mTitle + yy + '\\.xlsx$', 'i');
  var fallbackRegex = /^03_.*\.xlsx$/i;

  var afterDate = new Date(Date.UTC(year, month - 1, 1));
  var beforeDate = new Date(Date.UTC(year, month, 7));
  var q = '(from:shopeefood.com OR from:shopee.co.th OR "ShopeeFood") has:attachment after:' +
    formatQueryDate_(afterDate) + ' before:' + formatQueryDate_(beforeDate);

  var threads = GmailApp.search(q, 0, 40);
  var best = null;
  var bestTs = 0;

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var ts = msg.getDate().getTime();
      var atts = msg.getAttachments({ includeInlineImages: false });
      for (var a = 0; a < atts.length; a++) {
        var name = atts[a].getName() || '';
        if (targetRegex.test(name) || fallbackRegex.test(name)) {
          if (ts >= bestTs) {
            bestTs = ts;
            best = {
              fileName: name,
              emailDate: msg.getDate().toISOString(),
              base64: Utilities.base64Encode(atts[a].getBytes()),
            };
          }
        }
      }
    }
  }

  return best;
}

function fetchKshop_(year, month) {
  var afterDate = new Date(Date.UTC(year, month - 1, 1));
  var beforeDate = new Date(Date.UTC(year, month, 20));
  var q = 'from:KPLUSSHOP@kasikornbank.com has:attachment after:' +
    formatQueryDate_(afterDate) + ' before:' + formatQueryDate_(beforeDate);

  var threads = GmailApp.search(q, 0, 30);
  var best = null;
  var bestTs = 0;

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var ts = msg.getDate().getTime();
      var atts = msg.getAttachments({ includeInlineImages: false });
      var csvFileName = null;
      var csvText = null;
      var pdfFileName = null;
      var pdfBase64 = null;

      for (var a = 0; a < atts.length; a++) {
        var name = atts[a].getName() || '';
        if (/^KPSR_.*\.csv$/i.test(name)) {
          csvFileName = name;
          csvText = atts[a].getDataAsString('UTF-8');
        } else if (/^KPSR_.*\.pdf$/i.test(name)) {
          pdfFileName = name;
          pdfBase64 = Utilities.base64Encode(atts[a].getBytes());
        }
      }

      if ((csvFileName || pdfFileName) && ts >= bestTs) {
        bestTs = ts;
        best = {
          csvFileName: csvFileName,
          csvText: csvText,
          pdfFileName: pdfFileName,
          pdfBase64: pdfBase64,
          emailDate: msg.getDate().toISOString(),
        };
      }
    }
  }

  return best;
}

function fetchKbankStatements_(year, month) {
  var afterDate = new Date(Date.UTC(year, month - 1, 28));
  var beforeDate = new Date(Date.UTC(year, month, 25));
  var q = '("E-statement for saving account" OR subject:"E-statement") has:attachment -from:KPLUSSHOP@kasikornbank.com after:' +
    formatQueryDate_(afterDate) + ' before:' + formatQueryDate_(beforeDate);

  var threads = GmailApp.search(q, 0, 40);
  var fpp = null;
  var fppTs = 0;
  var fpv = null;
  var fpvTs = 0;

  var fppRegex = /782-0|217-3-83782-0|flower\s*power\s*pizza/i;
  var fpvRegex = /786-7|182-3-50786-7|flower\s*power\s*village/i;

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var ts = msg.getDate().getTime();
      var subject = msg.getSubject() || '';
      var haystack = subject + '\n' + (msg.getPlainBody() || '');
      var isFpp = fppRegex.test(haystack);
      var isFpv = fpvRegex.test(haystack);
      if (!isFpp && !isFpv) continue;

      var atts = msg.getAttachments({ includeInlineImages: false });
      for (var a = 0; a < atts.length; a++) {
        var name = atts[a].getName() || '';
        if (!/\.pdf$/i.test(name)) continue;
        if (/^KPSR_/i.test(name)) continue;
        var entry = {
          fileName: name,
          emailDate: msg.getDate().toISOString(),
          subject: subject,
          base64: Utilities.base64Encode(atts[a].getBytes()),
        };
        if (isFpp && ts >= fppTs) {
          fppTs = ts;
          fpp = entry;
        }
        if (isFpv && ts >= fpvTs) {
          fpvTs = ts;
          fpv = entry;
        }
        break;
      }
    }
  }

  return { fpp: fpp, fpv: fpv };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var expected = getSecret_();
    if (!expected || params.secret !== expected) {
      return jsonOut_({ ok: false, error: 'Unauthorized' });
    }

    var action = String(params.action || 'ping');
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        service: 'flower-power-pizza-gmail-bridge',
        account: Session.getActiveUser().getEmail() || 'ok',
      });
    }

    if (action === 'fetch_month') {
      var now = new Date();
      var year = parseInt(params.year, 10) || now.getUTCFullYear();
      var month = parseInt(params.month, 10) || (now.getUTCMonth() + 1);
      if (month < 1 || month > 12) {
        return jsonOut_({ ok: false, error: 'Invalid month' });
      }
      var period = year + '-' + pad2_(month);
      return jsonOut_({
        ok: true,
        period: period,
        fetchedAt: new Date().toISOString(),
        lineman: fetchLineman_(year, month),
        shopee: fetchShopee_(year, month),
        kshop: fetchKshop_(year, month),
        kbank: fetchKbankStatements_(year, month),
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * Background daily helper: saves any newly arrived KPSR_*.csv for the previous month
 * into Red-Utilities-Apps/Tickets Flower Power Pizza/YYYY-MM/ if accessible on Google Drive
 * (never overwrites existing files).
 */
function autoArchiveLatestToDrive() {
  var now = new Date();
  var prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  var year = prev.getUTCFullYear();
  var month = prev.getUTCMonth() + 1;
  var period = year + '-' + pad2_(month);

  var kshop = fetchKshop_(year, month);
  if (!kshop || !kshop.csvFileName || !kshop.csvText) {
    Logger.log('Nessun KPSR CSV trovato per ' + period);
    return;
  }

  var roots = DriveApp.getFoldersByName('Red-Utilities-Apps');
  if (!roots.hasNext()) {
    Logger.log('Cartella Red-Utilities-Apps non accessibile su Drive.');
    return;
  }
  var root = roots.next();
  var pizzaFolders = root.getFoldersByName('Tickets Flower Power Pizza');
  var pizzaRoot = pizzaFolders.hasNext() ? pizzaFolders.next() : root.createFolder('Tickets Flower Power Pizza');
  var periodFolders = pizzaRoot.getFoldersByName(period);
  var periodDir = periodFolders.hasNext() ? periodFolders.next() : pizzaRoot.createFolder(period);

  var existing = periodDir.getFilesByName(kshop.csvFileName);
  if (existing.hasNext()) {
    Logger.log('File già archiviato: ' + kshop.csvFileName);
    return;
  }

  periodDir.createFile(kshop.csvFileName, kshop.csvText, MimeType.CSV);
  Logger.log('Archiviato automaticamente: ' + kshop.csvFileName + ' in ' + period);
}
