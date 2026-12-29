/**
 * Accounting Flower Power Pizza — Google Apps Script Backend (English)
 *
 * Required Script Properties:
 * - BOT_TOKEN: Telegram Bot token from @BotFather
 * - API_SECRET: Shared secret with local Next.js app
 * - ALLOWED_USER_IDS: Comma-separated Telegram user IDs allowed
 * - ALLOWED_CHAT_ID: Supergroup chat ID
 * - BOT_USERNAME: Bot username without @
 * - MINI_APP_SHORTNAME: Mini App shortname
 * - NOTIFY_THREAD_ID: Topic thread ID inside Supergroup
 */

var SHEET_NAMES = {
  COSTS: "Costs",
  INCOMES: "DailyIncomes",
  AGENCIES: "Agencies",
  SALARIES: "Salaries",
  SALARY_PAYMENTS: "SalaryPayments",
  STAFF: "Staff",
  HISTORICAL: "HistoricalSummaries",
};

var COST_METHODS = [
  "CASH",
  "BANK KIT",
  "BANK BSS",
  "RED",
  "SIMO",
  "PON",
  "ANDX/RED",
  "VALE",
];

// Active methods shown for new cost entries (ANDX/RED & VALE kept only for historical months)
var ACTIVE_COST_METHODS = [
  "CASH",
  "BANK KIT",
  "BANK BSS",
  "RED",
  "SIMO",
  "PON",
];

// Official delivery agency commission rates (aligned with 2026 Excel invoices):
// - LINE MAN: 30.00% GP (incl. VAT) + ~16.30% Ads & delivery fee discounts = 46.30% (2026 avg: 45.66%)
// - ShopeeFood: real weighted average across Jan-Aug 2026 invoices = 39.60% (38.79%-41.04%)
var LINEMAN_COMMISSION_RATE = 0.463;
var SHOPEE_COMMISSION_RATE = 0.396;

function resolveAgencyInvoice_(gross, commission, net, defaultRate, isSeededHistorical) {
  var g = round2_(gross);
  var c = round2_(commission);
  var n = round2_(net);
  if (g <= 0) return { gross: 0, commission: 0, net: 0 };
  if (isSeededHistorical && c === 0) {
    return { gross: g, commission: 0, net: n || g };
  }
  if (c === 0 && (n === 0 || Math.abs(n - g) < 0.01)) {
    var estComm = round2_(g * defaultRate);
    return { gross: g, commission: estComm, net: round2_(Math.max(0, g - estComm)) };
  }
  return { gross: g, commission: c, net: n > 0 || c > 0 ? round2_(n || Math.max(0, g - c)) : g };
}

function getProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || "";
}

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function setupSheets() {
  var ss = getSpreadsheet_();
  var defs = [
    {
      name: SHEET_NAMES.COSTS,
      headers: ["id", "period", "date", "description", "amount", "method", "source", "note", "updatedAt"],
      textCols: [1, 2, 3],
    },
    {
      name: SHEET_NAMES.INCOMES,
      headers: [
        "key",
        "period",
        "day",
        "date",
        "amount",
        "registerTotal",
        "cash",
        "scan",
        "card",
        "lineman",
        "shopee",
        "note",
        "updatedAt",
      ],
      textCols: [1, 2, 4],
    },
    {
      name: SHEET_NAMES.AGENCIES,
      headers: [
        "period",
        "linemanGross",
        "linemanCommission",
        "linemanNet",
        "shopeeGross",
        "shopeeCommission",
        "shopeeNet",
        "updatedAt",
      ],
      textCols: [1],
    },
    {
      name: SHEET_NAMES.SALARIES,
      headers: ["key", "period", "staffId", "staffName", "amount", "paidDate", "note", "updatedAt"],
      textCols: [1, 2, 3, 6],
    },
    {
      name: SHEET_NAMES.SALARY_PAYMENTS,
      headers: ["id", "period", "staffId", "staffName", "date", "type", "amount", "note", "updatedAt"],
      textCols: [1, 2, 3, 5],
    },
    {
      name: SHEET_NAMES.STAFF,
      headers: ["id", "name", "role", "active", "joinedPeriod", "exitedPeriod", "joinedDate", "exitedDate"],
      textCols: [1, 5, 6, 7, 8],
    },
    {
      name: SHEET_NAMES.HISTORICAL,
      headers: [
        "period",
        "year",
        "month",
        "isSeededHistorical",
        "historicalWalkingStreetTotal",
        "historicalSalaryTotal",
        "historicalCostsCash",
        "notes",
        "updatedAt",
      ],
      textCols: [1],
    },
  ];

  defs.forEach(function (def) {
    var sheet = ss.getSheetByName(def.name);
    if (!sheet) {
      sheet = ss.insertSheet(def.name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(def.headers);
      sheet.getRange(1, 1, 1, def.headers.length).setFontWeight("bold").setBackground("#f3f4f6");
      sheet.setFrozenRows(1);
    } else {
      // Safely upgrade header columns if sheet was created with an older schema
      var curLastCol = sheet.getLastColumn();
      if (curLastCol < def.headers.length) {
        sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
        sheet.getRange(1, 1, 1, def.headers.length).setFontWeight("bold").setBackground("#f3f4f6");
      }
    }
    def.textCols.forEach(function (colIdx) {
      sheet.getRange(2, colIdx, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat("@");
    });
  });

  return "Setup complete: all 6 sheets are ready.";
}

function round2_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtBaht_(n) {
  return (
    Number(n || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " ฿"
  );
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function verifyApiSecret_(secret) {
  var expected = getProp_("API_SECRET");
  if (!expected) throw new Error("API_SECRET is not configured in Script Properties.");
  if (!secret || secret !== expected) throw new Error("Access denied: invalid API_SECRET.");
}

function isUserAllowed_(userId) {
  var raw = getProp_("ALLOWED_USER_IDS").trim();
  if (!raw) return true;
  var allowed = raw.split(",").map(function (s) {
    return s.trim();
  });
  return allowed.indexOf(String(userId)) !== -1;
}

function bytesToHex_(bytes) {
  return bytes
    .map(function (b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? "0" + v : v;
    })
    .join("");
}

function verifyTelegramInitData_(authPayload) {
  // Support both signed Telegram initData string and { initData, pin, userName }
  var initDataRaw = "";
  var pin = "";
  var userName = "";

  if (typeof authPayload === "string") {
    initDataRaw = authPayload;
  } else if (authPayload && typeof authPayload === "object") {
    initDataRaw = String(authPayload.initData || "");
    pin = String(authPayload.pin || "").trim();
    userName = String(authPayload.userName || "").trim();
  }

  if (!initDataRaw) {
    var expectedPin = String(getProp_("APP_PIN") || "").trim();
    if (!expectedPin) throw new Error("APP_PIN / API_SECRET is not configured.");
    if (!pin || pin !== expectedPin) {
      throw new Error("PIN_REQUIRED");
    }
    return {
      id: userName || "User",
      first_name: userName || "User",
    };
  }

  var botToken = getProp_("BOT_TOKEN");
  if (!botToken) throw new Error("BOT_TOKEN is not configured.");

  var pairs = String(initDataRaw).split("&");
  var dataMap = {};
  var receivedHash = "";

  pairs.forEach(function (pair) {
    var eqIdx = pair.indexOf("=");
    if (eqIdx === -1) return;
    var k = decodeURIComponent(pair.slice(0, eqIdx));
    var v = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, " "));
    if (k === "hash") {
      receivedHash = v;
    } else {
      dataMap[k] = v;
    }
  });

  if (!receivedHash) throw new Error("Missing Telegram signature.");

  var keys = Object.keys(dataMap).sort();
  var checkString = keys
    .map(function (k) {
      return k + "=" + dataMap[k];
    })
    .join("\n");

  var secretKey = Utilities.computeHmacSha256Signature(botToken, "WebAppData");
  var computedBytes = Utilities.computeHmacSha256Signature(
    Utilities.newBlob(checkString).getBytes(),
    secretKey
  );
  var computedHash = bytesToHex_(computedBytes);

  if (computedHash !== receivedHash) {
    throw new Error("Invalid Telegram signature.");
  }

  var authDate = Number(dataMap.auth_date || 0);
  var nowSec = Math.floor(Date.now() / 1000);
  if (authDate && nowSec - authDate > 86400) {
    throw new Error("Telegram session expired. Please reopen the Mini App.");
  }

  var user = dataMap.user ? JSON.parse(dataMap.user) : null;
  if (!user || !user.id) throw new Error("Telegram user not recognized.");
  if (!isUserAllowed_(user.id)) {
    throw new Error("User ID " + user.id + " is not authorized.");
  }
  return user;
}

function getRows_(sheetName) {
  var sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var rowObj = {};
    for (var c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = values[i][c];
    }
    rowObj._rowIndex = i + 1;
    out.push(rowObj);
  }
  return out;
}

function normalizeStr_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return String(v === undefined || v === null ? "" : v).trim();
}

function normalizePeriod_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM");
  }
  return String(v === undefined || v === null ? "" : v).trim().slice(0, 7);
}

function readMonthData_(period) {
  var costs = getRows_(SHEET_NAMES.COSTS)
    .filter(function (r) {
      var rp = normalizePeriod_(r.period);
      var dp = normalizeStr_(r.date).slice(0, 7);
      return rp === period || dp === period;
    })
    .map(function (r) {
      return {
        id: normalizeStr_(r.id),
        date: normalizeStr_(r.date),
        description: normalizeStr_(r.description),
        amount: round2_(r.amount),
        method: normalizeStr_(r.method) || "CASH",
        source: normalizeStr_(r.source) || "telegram",
        note: normalizeStr_(r.note) || "",
      };
    });

  var dailyHotSpring = {};
  var dailyBreakdown = {};
  for (var d = 1; d <= 31; d++) dailyHotSpring[String(d)] = 0;

  getRows_(SHEET_NAMES.INCOMES)
    .filter(function (r) {
      return normalizePeriod_(r.period) === period;
    })
    .forEach(function (r) {
      var day = String(Number(r.day) || 0);
      if (Number(day) >= 1 && Number(day) <= 31) {
        dailyHotSpring[day] = round2_(r.amount);
        dailyBreakdown[day] = {
          registerTotal: round2_(r.registerTotal !== undefined && r.registerTotal !== "" ? r.registerTotal : r.amount),
          cash: round2_(r.cash),
          scan: round2_(r.scan),
          card: round2_(r.card),
          lineman: round2_(r.lineman),
          shopee: round2_(r.shopee),
          note: normalizeStr_(r.note) || "",
          updatedAt: normalizeStr_(r.updatedAt) || "",
        };
      }
    });

  var agRow = getRows_(SHEET_NAMES.AGENCIES).filter(function (r) {
    return normalizePeriod_(r.period) === period;
  })[0];

  var histRow = getRows_(SHEET_NAMES.HISTORICAL).filter(function (r) {
    return normalizePeriod_(r.period) === period;
  })[0];
  var isSeededHist = histRow
    ? String(histRow.isSeededHistorical).toLowerCase() === "true" || histRow.isSeededHistorical === true
    : false;

  var lineman = agRow
    ? resolveAgencyInvoice_(
        agRow.linemanGross,
        agRow.linemanCommission,
        agRow.linemanNet,
        LINEMAN_COMMISSION_RATE,
        isSeededHist
      )
    : { gross: 0, commission: 0, net: 0 };

  var shopee = agRow
    ? resolveAgencyInvoice_(
        agRow.shopeeGross,
        agRow.shopeeCommission,
        agRow.shopeeNet,
        SHOPEE_COMMISSION_RATE,
        isSeededHist
      )
    : { gross: 0, commission: 0, net: 0 };

  var salaries = getRows_(SHEET_NAMES.SALARIES)
    .filter(function (r) {
      return normalizePeriod_(r.period) === period;
    })
    .map(function (r) {
      return {
        staffId: normalizeStr_(r.staffId),
        staffName: normalizeStr_(r.staffName),
        amount: round2_(r.amount),
        note: normalizeStr_(r.note) || "",
      };
    });

  var salaryPayments = getRows_(SHEET_NAMES.SALARY_PAYMENTS)
    .filter(function (r) {
      return normalizePeriod_(r.period) === period;
    })
    .map(function (r) {
      return {
        id: normalizeStr_(r.id),
        period: normalizePeriod_(r.period),
        staffId: normalizeStr_(r.staffId),
        staffName: normalizeStr_(r.staffName),
        date: normalizeStr_(r.date),
        type: normalizeStr_(r.type) || "advance",
        amount: round2_(r.amount),
        note: normalizeStr_(r.note) || "",
      };
    })
    .sort(function (a, b) {
      return b.date.localeCompare(a.date);
    });

  var hist = getRows_(SHEET_NAMES.HISTORICAL).filter(function (r) {
    return normalizePeriod_(r.period) === period;
  })[0];

  return {
    period: period,
    costs: costs,
    dailyHotSpring: dailyHotSpring,
    dailyBreakdown: dailyBreakdown,
    lineman: lineman,
    shopee: shopee,
    salaries: salaries,
    salaryPayments: salaryPayments,
    historical: hist
      ? {
          isSeededHistorical: String(hist.isSeededHistorical) === "true",
          historicalWalkingStreetTotal: round2_(hist.historicalWalkingStreetTotal),
          historicalSalaryTotal:
            hist.historicalSalaryTotal !== "" ? round2_(hist.historicalSalaryTotal) : undefined,
          historicalCostsCash:
            hist.historicalCostsCash !== "" ? round2_(hist.historicalCostsCash) : undefined,
          notes: normalizeStr_(hist.notes),
        }
      : null,
  };
}

function readStaffData_() {
  return getRows_(SHEET_NAMES.STAFF).map(function (r) {
    return {
      id: normalizeStr_(r.id),
      name: normalizeStr_(r.name),
      role: normalizeStr_(r.role) || "",
      active: String(r.active).toLowerCase() === "true" || r.active === true,
      joinedPeriod: normalizeStr_(r.joinedPeriod) || "",
      exitedPeriod: normalizeStr_(r.exitedPeriod) || "",
      joinedDate: normalizeStr_(r.joinedDate) || "",
      exitedDate: normalizeStr_(r.exitedDate) || "",
    };
  });
}

function computeBalanceSummary_(monthData) {
  var hsTotal = 0;
  Object.keys(monthData.dailyHotSpring).forEach(function (k) {
    hsTotal += Number(monthData.dailyHotSpring[k]) || 0;
  });
  hsTotal = round2_(hsTotal);

  var wsTotal = monthData.historical ? round2_(monthData.historical.historicalWalkingStreetTotal) : 0;
  var lmNet = round2_(monthData.lineman.net);
  var spNet = round2_(monthData.shopee.net);
  var totalIncomes = round2_(hsTotal + wsTotal + lmNet + spNet);

  var costsByMethod = {};
  COST_METHODS.forEach(function (m) {
    costsByMethod[m] = 0;
  });
  var totalCosts = 0;
  if (monthData.costs.length > 0) {
    monthData.costs.forEach(function (c) {
      var m = COST_METHODS.indexOf(c.method) !== -1 ? c.method : "CASH";
      costsByMethod[m] = round2_(costsByMethod[m] + Number(c.amount || 0));
      totalCosts = round2_(totalCosts + Number(c.amount || 0));
    });
  } else if (monthData.historical && monthData.historical.historicalCostsCash) {
    costsByMethod["CASH"] = round2_(monthData.historical.historicalCostsCash);
    totalCosts = round2_(monthData.historical.historicalCostsCash);
  }

  var totalSalary = 0;
  var salariesSum = 0;
  if (monthData.salaries.length > 0) {
    monthData.salaries.forEach(function (s) {
      salariesSum = round2_(salariesSum + Number(s.amount || 0));
    });
  }
  if (salariesSum > 0) {
    totalSalary = salariesSum;
  } else if (monthData.historical && monthData.historical.historicalSalaryTotal) {
    totalSalary = round2_(monthData.historical.historicalSalaryTotal);
  }

  return {
    period: monthData.period,
    incomesHotSpring: hsTotal,
    incomesWalkingStreet: wsTotal,
    linemanNet: lmNet,
    shopeeNet: spNet,
    totalIncomes: totalIncomes,
    totalSalary: totalSalary,
    totalCosts: totalCosts,
    gain: round2_(totalIncomes - totalSalary - totalCosts),
    costsByMethod: costsByMethod,
  };
}

function upsertByKey_(sheetName, keyColIndex, keyValue, rowValues) {
  var sheet = getSpreadsheet_().getSheetByName(sheetName);
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (normalizeStr_(values[i][keyColIndex]) === String(keyValue)) {
      sheet.getRange(i + 1, 1, 1, rowValues.length).setValues([rowValues]);
      return;
    }
  }
  sheet.appendRow(rowValues);
}

function upsertStaffRoster_(staffList) {
  var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.STAFF);
  setupSheets();
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).clearContent();
  }
  if (!staffList || staffList.length === 0) return;
  var rows = staffList.map(function (s) {
    return [
      s.id,
      s.name,
      s.role || "",
      s.active ? "true" : "false",
      s.joinedPeriod || "",
      s.exitedPeriod || "",
      s.joinedDate || "",
      s.exitedDate || "",
    ];
  });
  sheet.getRange(2, 1, rows.length, 8).setValues(rows);
}

function upsertMonthRecord_(rec) {
  setupSheets();
  var nowIso = new Date().toISOString();
  var period = normalizePeriod_(rec.period);

  // 1. Costs: replace rows for this period with rec.costs
  var costsSheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.COSTS);
  var allCostValues = costsSheet.getDataRange().getValues();
  var keptCostRows = [];
  for (var i = 1; i < allCostValues.length; i++) {
    if (normalizePeriod_(allCostValues[i][1]) !== period) {
      keptCostRows.push(allCostValues[i]);
    }
  }
  var newCostRows = (rec.costs || []).map(function (c) {
    return [
      c.id,
      period,
      c.date,
      c.description,
      round2_(c.amount),
      c.method || "CASH",
      c.source || "manual",
      c.note || "",
      nowIso,
    ];
  });
  var mergedCosts = keptCostRows.concat(newCostRows);
  if (costsSheet.getLastRow() > 1) {
    costsSheet.getRange(2, 1, costsSheet.getLastRow() - 1, 9).clearContent();
  }
  if (mergedCosts.length > 0) {
    costsSheet.getRange(2, 1, mergedCosts.length, 9).setValues(mergedCosts);
  }

  // 2. Daily incomes
  if (rec.dailyHotSpring) {
    Object.keys(rec.dailyHotSpring).forEach(function (dKey) {
      var amt = round2_(rec.dailyHotSpring[dKey]);
      var det = rec.dailyBreakdown && rec.dailyBreakdown[dKey];
      if (amt === 0 && !det) return;
      var dayNum = Number(dKey);
      var key = period + "-" + String(dayNum).padStart(2, "0");
      upsertByKey_(SHEET_NAMES.INCOMES, 0, key, [
        key,
        period,
        dayNum,
        key,
        amt,
        det ? round2_(det.registerTotal) : amt,
        det ? round2_(det.cash) : 0,
        det ? round2_(det.scan) : 0,
        det ? round2_(det.card) : 0,
        det ? round2_(det.lineman) : 0,
        det ? round2_(det.shopee) : 0,
        det && det.note ? det.note : "",
        nowIso,
      ]);
    });
  }

  // 3. Agencies
  if (rec.lineman || rec.shopee) {
    var lm = rec.lineman || { gross: 0, commission: 0, net: 0 };
    var sp = rec.shopee || { gross: 0, commission: 0, net: 0 };
    upsertByKey_(SHEET_NAMES.AGENCIES, 0, period, [
      period,
      round2_(lm.gross),
      round2_(lm.commission),
      round2_(lm.net),
      round2_(sp.gross),
      round2_(sp.commission),
      round2_(sp.net),
      nowIso,
    ]);
  }

  // 4. Salaries
  if (Array.isArray(rec.salaries)) {
    rec.salaries.forEach(function (s) {
      var key = period + "::" + s.staffId;
      upsertByKey_(SHEET_NAMES.SALARIES, 0, key, [
        key,
        period,
        s.staffId,
        s.staffName,
        round2_(s.amount),
        "",
        s.note || "",
        nowIso,
      ]);
    });
  }

  // 4b. Salary payments (individual Advance / Salary entries synced from Vercel)
  if (Array.isArray(rec.salaryPayments)) {
    var paySheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.SALARY_PAYMENTS);
    if (paySheet) {
      var allPayValues = paySheet.getDataRange().getValues();
      var keptPayRows = [];
      for (var pIdx = 1; pIdx < allPayValues.length; pIdx++) {
        if (normalizePeriod_(allPayValues[pIdx][1]) !== period) {
          keptPayRows.push(allPayValues[pIdx]);
        }
      }
      var newPayRows = rec.salaryPayments.map(function (p) {
        return [
          normalizeStr_(p.id),
          period,
          normalizeStr_(p.staffId),
          normalizeStr_(p.staffName),
          normalizeStr_(p.date) || (period + "-01"),
          normalizeStr_(p.type) === "salary" ? "salary" : "advance",
          round2_(p.amount),
          normalizeStr_(p.note) || "",
          nowIso,
        ];
      });
      var mergedPays = keptPayRows.concat(newPayRows);
      if (paySheet.getLastRow() > 1) {
        paySheet.getRange(2, 1, paySheet.getLastRow() - 1, 9).clearContent();
      }
      if (mergedPays.length > 0) {
        paySheet.getRange(2, 1, mergedPays.length, 9).setValues(mergedPays);
      }
    }
  }

  // 5. Historical / notes
  var yearNum = Number(period.slice(0, 4));
  var monthNum = Number(period.slice(5, 7));
  var histCash =
    rec.historicalCostsByMethod && rec.historicalCostsByMethod.CASH
      ? round2_(rec.historicalCostsByMethod.CASH)
      : "";
  var histSal =
    rec.historicalSalaryTotal !== undefined ? round2_(rec.historicalSalaryTotal) : "";
  upsertByKey_(SHEET_NAMES.HISTORICAL, 0, period, [
    period,
    yearNum,
    monthNum,
    rec.isSeededHistorical ? "true" : "false",
    round2_(rec.historicalWalkingStreetTotal || 0),
    histSal,
    histCash,
    rec.notes || "",
    nowIso,
  ]);
}

function sendTelegramMessage_(chatId, text, replyMarkup, threadId) {
  var token = getProp_("BOT_TOKEN");
  if (!token || !chatId) return;
  var payload = {
    chat_id: String(chatId),
    text: text,
    parse_mode: "HTML",
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  if (threadId) payload.message_thread_id = Number(threadId);

  UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
}

function notifyGroup_(text) {
  var chatId = getProp_("ALLOWED_CHAT_ID").trim();
  if (!chatId) return;
  var threadId = getProp_("NOTIFY_THREAD_ID").trim();
  sendTelegramMessage_(chatId, text, null, threadId || null);
}

// ---------- Mini App Server Handlers ----------

function miniAppBootstrap(initData, requestedPeriod) {
  var user = verifyTelegramInitData_(initData);
  var now = new Date();
  var defaultPeriod = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM");
  var period = requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod) ? requestedPeriod : defaultPeriod;

  var monthData = readMonthData_(period);
  var summary = computeBalanceSummary_(monthData);
  var staff = readStaffData_();
  var recentCosts = monthData.costs
    .slice()
    .sort(function (a, b) {
      var byDate = String(b.date || "").localeCompare(String(a.date || ""));
      if (byDate !== 0) return byDate;
      return String(b.id || "").localeCompare(String(a.id || ""));
    })
    .slice(0, 60);

  return {
    user: { id: user.id, firstName: user.first_name || "User" },
    period: period,
    staff: staff,
    summary: summary,
    recentCosts: recentCosts,
    dailyHotSpring: monthData.dailyHotSpring,
    dailyBreakdown: monthData.dailyBreakdown,
    agencies: { lineman: monthData.lineman, shopee: monthData.shopee },
    historical: monthData.historical || null,
    salaries: monthData.salaries,
    salaryPayments: monthData.salaryPayments || [],
    methods: ACTIVE_COST_METHODS,
    allMethods: COST_METHODS,
  };
}

function miniAppGetStats(initData, mode, refPeriod) {
  verifyTelegramInitData_(initData);
  var now = new Date();
  var defaultPeriod = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM");
  var ref = refPeriod && /^\d{4}-\d{2}$/.test(refPeriod) ? refPeriod : defaultPeriod;
  var refYear = Number(ref.slice(0, 4));
  var refMonth = Number(ref.slice(5, 7));

  var periodsMap = {};
  function ensure_(p) {
    if (!periodsMap[p]) {
      var cbm = {};
      COST_METHODS.forEach(function (m) { cbm[m] = 0; });
      periodsMap[p] = {
        period: p,
        hasCostRows: false,
        hasSalRows: false,
        hsTotal: 0,
        wsTotal: 0,
        linemanNet: 0,
        shopeeNet: 0,
        totalCosts: 0,
        totalSalary: 0,
        costsByMethod: cbm,
        histCostsCash: 0,
        histSalaryTotal: 0,
        isSeededHistorical: false,
      };
    }
    return periodsMap[p];
  }

  getRows_(SHEET_NAMES.HISTORICAL).forEach(function (r) {
    var p = normalizePeriod_(r.period);
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    var bucket = ensure_(p);
    bucket.isSeededHistorical =
      String(r.isSeededHistorical).toLowerCase() === "true" || r.isSeededHistorical === true;
    bucket.wsTotal = round2_(r.historicalWalkingStreetTotal || 0);
    bucket.histCostsCash = r.historicalCostsCash !== "" ? round2_(r.historicalCostsCash) : 0;
    bucket.histSalaryTotal = r.historicalSalaryTotal !== "" ? round2_(r.historicalSalaryTotal) : 0;
  });

  getRows_(SHEET_NAMES.INCOMES).forEach(function (r) {
    var p = normalizePeriod_(r.period) || normalizeStr_(r.date).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    var bucket = ensure_(p);
    bucket.hsTotal = round2_(bucket.hsTotal + (Number(r.amount) || 0));
  });

  getRows_(SHEET_NAMES.AGENCIES).forEach(function (r) {
    var p = normalizePeriod_(r.period);
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    var bucket = ensure_(p);
    var lm = resolveAgencyInvoice_(
      r.linemanGross,
      r.linemanCommission,
      r.linemanNet,
      LINEMAN_COMMISSION_RATE,
      bucket.isSeededHistorical
    );
    var sp = resolveAgencyInvoice_(
      r.shopeeGross,
      r.shopeeCommission,
      r.shopeeNet,
      SHOPEE_COMMISSION_RATE,
      bucket.isSeededHistorical
    );
    bucket.linemanNet = round2_(lm.net);
    bucket.shopeeNet = round2_(sp.net);
  });

  getRows_(SHEET_NAMES.COSTS).forEach(function (r) {
    var p = normalizePeriod_(r.period) || normalizeStr_(r.date).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    var bucket = ensure_(p);
    var amt = Number(r.amount) || 0;
    var m = COST_METHODS.indexOf(normalizeStr_(r.method)) !== -1 ? normalizeStr_(r.method) : "CASH";
    bucket.hasCostRows = true;
    bucket.costsByMethod[m] = round2_(bucket.costsByMethod[m] + amt);
    bucket.totalCosts = round2_(bucket.totalCosts + amt);
  });

  getRows_(SHEET_NAMES.SALARIES).forEach(function (r) {
    var p = normalizePeriod_(r.period);
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    var bucket = ensure_(p);
    var amt = Number(r.amount) || 0;
    bucket.hasSalRows = true;
    bucket.totalSalary = round2_(bucket.totalSalary + amt);
  });

  // Finalize all period summaries
  var allKeys = Object.keys(periodsMap).sort();
  var yearsSet = {};
  var finalized = allKeys.map(function (p) {
    var b = periodsMap[p];
    yearsSet[p.slice(0, 4)] = true;
    var costs = b.hasCostRows ? b.totalCosts : b.histCostsCash;
    var cbm = b.costsByMethod;
    if (!b.hasCostRows && b.histCostsCash > 0) {
      cbm["CASH"] = round2_(b.histCostsCash);
    }
    var sal = b.totalSalary > 0 ? b.totalSalary : b.histSalaryTotal;
    var inc = round2_(b.hsTotal + b.wsTotal + b.linemanNet + b.shopeeNet);
    var gain = round2_(inc - costs - sal);
    return {
      period: p,
      hsTotal: b.hsTotal,
      wsTotal: b.wsTotal,
      linemanNet: b.linemanNet,
      shopeeNet: b.shopeeNet,
      totalIncomes: inc,
      totalCosts: round2_(costs),
      totalSalary: round2_(sal),
      gain: gain,
      costsByMethod: cbm,
    };
  });

  // Build filter window
  var targetMode = mode === "year" || mode === "all" ? mode : "last12";
  var label = "";
  var filtered = [];

  if (targetMode === "year") {
    var yrStr = String(refYear);
    label = "Full Year " + yrStr;
    filtered = finalized.filter(function (m) {
      return m.period.slice(0, 4) === yrStr;
    });
  } else if (targetMode === "last12") {
    var allowed = {};
    var startLabel = "";
    for (var i = 11; i >= 0; i--) {
      var dt = new Date(refYear, refMonth - 1 - i, 1);
      var key = Utilities.formatDate(dt, Session.getScriptTimeZone(), "yyyy-MM");
      allowed[key] = true;
      if (i === 11) startLabel = key;
    }
    label = "Last 12 Months (" + startLabel + " → " + ref + ")";
    filtered = finalized.filter(function (m) {
      return allowed[m.period];
    });
  } else {
    label = "All Recorded Months";
    filtered = finalized;
  }

  // Only count months with real activity for averages / best / worst
  var activeMonths = filtered.filter(function (m) {
    return m.totalIncomes > 0 || m.totalCosts > 0 || m.totalSalary > 0;
  });

  var totals = {
    hsTotal: 0,
    wsTotal: 0,
    linemanNet: 0,
    shopeeNet: 0,
    totalIncomes: 0,
    totalCosts: 0,
    totalSalary: 0,
    gain: 0,
    marginPct: 0,
    costsByMethod: {},
  };
  COST_METHODS.forEach(function (m) { totals.costsByMethod[m] = 0; });

  var bestMonth = null;
  var worstMonth = null;

  activeMonths.forEach(function (m) {
    totals.hsTotal = round2_(totals.hsTotal + m.hsTotal);
    totals.wsTotal = round2_(totals.wsTotal + m.wsTotal);
    totals.linemanNet = round2_(totals.linemanNet + m.linemanNet);
    totals.shopeeNet = round2_(totals.shopeeNet + m.shopeeNet);
    totals.totalIncomes = round2_(totals.totalIncomes + m.totalIncomes);
    totals.totalCosts = round2_(totals.totalCosts + m.totalCosts);
    totals.totalSalary = round2_(totals.totalSalary + m.totalSalary);
    totals.gain = round2_(totals.gain + m.gain);
    COST_METHODS.forEach(function (cm) {
      totals.costsByMethod[cm] = round2_(totals.costsByMethod[cm] + (Number(m.costsByMethod[cm]) || 0));
    });
    if (!bestMonth || m.gain > bestMonth.gain) bestMonth = m;
    if (!worstMonth || m.gain < worstMonth.gain) worstMonth = m;
  });

  totals.marginPct =
    totals.totalIncomes > 0 ? round2_((totals.gain / totals.totalIncomes) * 100) : 0;

  var cnt = activeMonths.length || 1;
  var averages = {
    activeMonths: activeMonths.length,
    incomes: activeMonths.length > 0 ? round2_(totals.totalIncomes / cnt) : 0,
    costs: activeMonths.length > 0 ? round2_(totals.totalCosts / cnt) : 0,
    salaries: activeMonths.length > 0 ? round2_(totals.totalSalary / cnt) : 0,
    gain: activeMonths.length > 0 ? round2_(totals.gain / cnt) : 0,
  };

  return {
    mode: targetMode,
    refPeriod: ref,
    label: label,
    totals: totals,
    averages: averages,
    bestMonth: bestMonth,
    worstMonth: worstMonth,
    months: activeMonths.slice().reverse(),
    availableYears: Object.keys(yearsSet).sort().reverse(),
    methods: ACTIVE_COST_METHODS,
  };
}

function miniAppSaveIncome(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var date = normalizeStr_(payload.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid date.");
    var period = date.slice(0, 7);
    var day = Number(date.slice(8, 10));

    var registerTotal = round2_(payload.registerTotal);
    var cash = round2_(payload.cash);
    var scan = round2_(payload.scan);
    var card = round2_(payload.card);
    var linemanDay = round2_(payload.lineman);
    var shopeeDay = round2_(payload.shopee);
    var note = normalizeStr_(payload.note);

    var countedTotal = round2_(cash + scan + card);
    var hotSpringAmount = registerTotal > 0 ? registerTotal : countedTotal;
    var diff = round2_(countedTotal - hotSpringAmount);

    var key = period + "-" + String(day).padStart(2, "0");
    var nowIso = new Date().toISOString();

    upsertByKey_(SHEET_NAMES.INCOMES, 0, key, [
      key,
      period,
      day,
      date,
      hotSpringAmount,
      registerTotal,
      cash,
      scan,
      card,
      linemanDay,
      shopeeDay,
      note,
      nowIso,
    ]);

    // Recalculate monthly Lineman & Shopee gross from daily entries if any daily values exist
    var allMonthIncomes = getRows_(SHEET_NAMES.INCOMES).filter(function (r) {
      return normalizePeriod_(r.period) === period;
    });
    var sumLm = 0;
    var sumSp = 0;
    allMonthIncomes.forEach(function (r) {
      sumLm = round2_(sumLm + Number(r.lineman || 0));
      sumSp = round2_(sumSp + Number(r.shopee || 0));
    });

    if (sumLm > 0 || sumSp > 0) {
      var curAg = getRows_(SHEET_NAMES.AGENCIES).filter(function (r) {
        return normalizePeriod_(r.period) === period;
      })[0];
      var prevLmGross = curAg ? round2_(curAg.linemanGross) : 0;
      var prevLmComm = curAg ? round2_(curAg.linemanCommission) : 0;
      var lmWasAuto = prevLmComm === 0 || Math.abs(prevLmComm - round2_(prevLmGross * LINEMAN_COMMISSION_RATE)) <= 0.05;
      var lmComm = sumLm > 0 ? (lmWasAuto ? round2_(sumLm * LINEMAN_COMMISSION_RATE) : prevLmComm) : 0;

      var prevSpGross = curAg ? round2_(curAg.shopeeGross) : 0;
      var prevSpComm = curAg ? round2_(curAg.shopeeCommission) : 0;
      var spWasAuto = prevSpComm === 0 || Math.abs(prevSpComm - round2_(prevSpGross * SHOPEE_COMMISSION_RATE)) <= 0.05;
      var spComm = sumSp > 0 ? (spWasAuto ? round2_(sumSp * SHOPEE_COMMISSION_RATE) : prevSpComm) : 0;

      upsertByKey_(SHEET_NAMES.AGENCIES, 0, period, [
        period,
        sumLm,
        lmComm,
        round2_(Math.max(0, sumLm - lmComm)),
        sumSp,
        spComm,
        round2_(Math.max(0, sumSp - spComm)),
        nowIso,
      ]);
    }

    var diffLabel =
      diff === 0
        ? "✅ Balanced (0.00 ฿)"
        : (diff > 0 ? "⚠️ Over: +" : "⚠️ Short: ") + fmtBaht_(diff);

    notifyGroup_(
      "🌙 <b>Evening Closing Saved</b>\n" +
        "📅 Date: <code>" + date + "</code>\n" +
        "🧾 Register Total: <b>" + fmtBaht_(hotSpringAmount) + "</b>\n" +
        "💵 Cash: <b>" + fmtBaht_(cash) + "</b> · 📱 Scan: <b>" + fmtBaht_(scan) + "</b>" +
        (card > 0 ? " · 💳 Card: <b>" + fmtBaht_(card) + "</b>" : "") +
        "\n🔍 Cash Check: " + diffLabel +
        (linemanDay > 0 ? "\n🛵 Lineman: <b>" + fmtBaht_(linemanDay) + "</b>" : "") +
        (shopeeDay > 0 ? "\n🛍️ Shopee: <b>" + fmtBaht_(shopeeDay) + "</b>" : "") +
        (note ? "\n📝 Note: " + note : "") +
        "\n👤 By: " + (user.first_name || user.id)
    );

    return miniAppBootstrap(initData, period);
  } finally {
    lock.releaseLock();
  }
}

function miniAppAddCost(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var date = normalizeStr_(payload.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid date.");
    var period = date.slice(0, 7);
    var desc = normalizeStr_(payload.description);
    if (!desc) throw new Error("Please enter an expense description.");
    var amount = round2_(payload.amount);
    if (amount <= 0) throw new Error("Amount must be greater than 0.");
    var method = COST_METHODS.indexOf(payload.method) !== -1 ? payload.method : "CASH";
    var note = normalizeStr_(payload.note);
    var id = "tg-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
    var nowIso = new Date().toISOString();

    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.COSTS);
    var nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 1, 1, 3).setNumberFormat("@");
    sheet.getRange(nextRow, 1, 1, 9).setValues([
      [id, period, date, desc, amount, method, "telegram", note, nowIso],
    ]);
    SpreadsheetApp.flush();

    notifyGroup_(
      "🧾 <b>New Expense</b>\n" +
        "📅 Date: <code>" + date + "</code>\n" +
        "🏷️ Item: <b>" + desc + "</b>\n" +
        "💳 Method: <code>" + method + "</code>\n" +
        "💸 Amount: <b>" + fmtBaht_(amount) + "</b>" +
        (note ? "\n📝 Note: " + note : "") +
        "\n👤 By: " + (user.first_name || user.id)
    );

    return miniAppBootstrap(initData, period);
  } finally {
    lock.releaseLock();
  }
}

function miniAppUpdateCost(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var costId = normalizeStr_(payload.id);
    if (!costId) throw new Error("Missing expense ID.");
    var date = normalizeStr_(payload.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid date.");
    var period = date.slice(0, 7);
    var desc = normalizeStr_(payload.description);
    if (!desc) throw new Error("Please enter an expense description.");
    var amount = round2_(payload.amount);
    if (amount <= 0) throw new Error("Amount must be greater than 0.");
    var method = COST_METHODS.indexOf(payload.method) !== -1 ? payload.method : "CASH";
    var note = normalizeStr_(payload.note);
    var nowIso = new Date().toISOString();

    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.COSTS);
    var values = sheet.getDataRange().getValues();
    var found = false;
    for (var i = 1; i < values.length; i++) {
      if (normalizeStr_(values[i][0]) === costId) {
        var origSource = normalizeStr_(values[i][6]) || "telegram";
        sheet.getRange(i + 1, 1, 1, 3).setNumberFormat("@");
        sheet.getRange(i + 1, 1, 1, 9).setValues([
          [costId, period, date, desc, amount, method, origSource, note, nowIso],
        ]);
        found = true;
        break;
      }
    }
    if (!found) throw new Error("Expense not found.");
    SpreadsheetApp.flush();

    notifyGroup_(
      "✏️ <b>Expense Updated</b>\n" +
        "📅 Date: <code>" + date + "</code>\n" +
        "🏷️ Item: <b>" + desc + "</b>\n" +
        "💳 Method: <code>" + method + "</code>\n" +
        "💸 Amount: <b>" + fmtBaht_(amount) + "</b>" +
        (note ? "\n📝 Note: " + note : "") +
        "\n👤 By: " + (user.first_name || user.id)
    );

    return miniAppBootstrap(initData, period);
  } finally {
    lock.releaseLock();
  }
}

function miniAppDeleteCost(initData, costId, period) {
  verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.COSTS);
    var values = sheet.getDataRange().getValues();
    for (var i = 1; i < values.length; i++) {
      if (normalizeStr_(values[i][0]) === String(costId)) {
        sheet.deleteRow(i + 1);
        SpreadsheetApp.flush();
        break;
      }
    }
    return miniAppBootstrap(initData, period);
  } finally {
    lock.releaseLock();
  }
}

function recalcSalaryTotalFromPayments_(period, staffId, staffName, nowIso) {
  var rows = getRows_(SHEET_NAMES.SALARY_PAYMENTS).filter(function (r) {
    return normalizePeriod_(r.period) === period && normalizeStr_(r.staffId) === staffId;
  });
  var total = 0;
  var latestDate = "";
  rows.forEach(function (r) {
    total = round2_(total + Number(r.amount || 0));
    var d = normalizeStr_(r.date);
    if (d > latestDate) latestDate = d;
  });
  var key = period + "::" + staffId;
  upsertByKey_(SHEET_NAMES.SALARIES, 0, key, [
    key,
    period,
    staffId,
    staffName,
    total,
    latestDate,
    rows.length + " entries",
    nowIso,
  ]);
  return total;
}

function miniAppSaveSalary(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var paidDate = normalizeStr_(payload.paidDate);
    var period = normalizePeriod_(payload.period) ||
      (paidDate && /^\d{4}-\d{2}-\d{2}$/.test(paidDate) ? paidDate.slice(0, 7) : "");
    if (!paidDate && period) {
      var pParts = period.split("-");
      var lastDay = new Date(Number(pParts[0]), Number(pParts[1]), 0).getDate();
      paidDate = period + "-" + String(lastDay).padStart(2, "0");
    }
    var staffId = normalizeStr_(payload.staffId);
    var staffName = normalizeStr_(payload.staffName);
    var inputAmount = round2_(payload.amount);
    var payType = payload.payType === "salary" ? "salary" : "advance";
    var mode = payload.mode === "set" ? "set" : "add";
    var note = normalizeStr_(payload.note);
    if (!period || !staffId) throw new Error("Invalid staff or month.");
    if (inputAmount <= 0 && mode === "add") throw new Error("Amount must be greater than 0.");

    var key = period + "::" + staffId;
    var nowIso = new Date().toISOString();
    var finalAmount = inputAmount;

    if (mode === "add") {
      var paySheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.SALARY_PAYMENTS);
      var existingPayments = getRows_(SHEET_NAMES.SALARY_PAYMENTS).filter(function (r) {
        return normalizePeriod_(r.period) === period && normalizeStr_(r.staffId) === staffId;
      });
      // If Salaries already had a legacy total before SalaryPayments existed, preserve it as an initial entry
      if (existingPayments.length === 0) {
        var curSal = getRows_(SHEET_NAMES.SALARIES).filter(function (r) {
          return normalizeStr_(r.key) === key;
        })[0];
        if (curSal && round2_(curSal.amount) > 0) {
          paySheet.appendRow([
            "sal-init-" + Date.now(),
            period,
            staffId,
            staffName,
            normalizeStr_(curSal.paidDate) || (period + "-01"),
            "salary",
            round2_(curSal.amount),
            "Previous total",
            nowIso,
          ]);
        }
      }

      var payId = "sal-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
      paySheet.appendRow([
        payId,
        period,
        staffId,
        staffName,
        paidDate || (period + "-01"),
        payType,
        inputAmount,
        note,
        nowIso,
      ]);
      SpreadsheetApp.flush();

      finalAmount = recalcSalaryTotalFromPayments_(period, staffId, staffName, nowIso);
    } else {
      upsertByKey_(SHEET_NAMES.SALARIES, 0, key, [
        key,
        period,
        staffId,
        staffName,
        finalAmount,
        paidDate,
        note,
        nowIso,
      ]);
    }

    var typeLabel = payType === "advance" ? "Advance" : "Salary";
    notifyGroup_(
      "👷 <b>" + typeLabel + " Recorded</b>\n" +
        "📆 Month: <code>" + period + "</code>\n" +
        (paidDate ? "📅 Date: <code>" + paidDate + "</code>\n" : "") +
        "👤 Staff: <b>" + staffName + "</b>\n" +
        "💵 Added: <b>" + fmtBaht_(inputAmount) + "</b>\n" +
        "📊 Month Total: <b>" + fmtBaht_(finalAmount) + "</b>\n" +
        "✍️ By: " + (user.first_name || user.id)
    );

    return miniAppBootstrap(initData, period);
  } finally {
    lock.releaseLock();
  }
}

function miniAppDeleteSalaryPayment(initData, paymentId, period) {
  verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.SALARY_PAYMENTS);
    var values = sheet.getDataRange().getValues();
    var targetPeriod = normalizePeriod_(period);
    var targetStaffId = "";
    var targetStaffName = "";

    for (var i = 1; i < values.length; i++) {
      if (normalizeStr_(values[i][0]) === String(paymentId)) {
        targetPeriod = normalizePeriod_(values[i][1]);
        targetStaffId = normalizeStr_(values[i][2]);
        targetStaffName = normalizeStr_(values[i][3]);
        sheet.deleteRow(i + 1);
        SpreadsheetApp.flush();
        break;
      }
    }

    if (targetStaffId) {
      recalcSalaryTotalFromPayments_(targetPeriod, targetStaffId, targetStaffName, new Date().toISOString());
    }
    return miniAppBootstrap(initData, targetPeriod);
  } finally {
    lock.releaseLock();
  }
}

function miniAppAddStaff(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var name = normalizeStr_(payload.name).toUpperCase();
    if (!name) throw new Error("Please enter staff name.");
    var role = normalizeStr_(payload.role);
    var joinedDate = normalizeStr_(payload.joinedDate);
    var joinedPeriod = joinedDate && /^\d{4}-\d{2}-\d{2}$/.test(joinedDate) ? joinedDate.slice(0, 7) : normalizePeriod_(payload.period);
    var id = "staff-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString().slice(-4);

    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.STAFF);
    sheet.appendRow([id, name, role, "true", joinedPeriod, "", joinedDate, ""]);

    notifyGroup_(
      "🆕 <b>New Staff Added</b>\n" +
        "👤 Name: <b>" + name + "</b>" +
        (role ? " (" + role + ")" : "") +
        (joinedDate ? "\n📅 Start Date: <code>" + joinedDate + "</code>" : "") +
        "\n✍️ By: " + (user.first_name || user.id)
    );

    return miniAppBootstrap(initData, payload.period);
  } finally {
    lock.releaseLock();
  }
}

function miniAppUpdateStaffStatus(initData, payload) {
  var user = verifyTelegramInitData_(initData);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupSheets();
    var staffId = normalizeStr_(payload.staffId);
    var action = payload.action; // "end" | "reactivate" | "delete"
    var exitedDate = normalizeStr_(payload.exitedDate);
    var sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.STAFF);
    var values = sheet.getDataRange().getValues();

    for (var i = 1; i < values.length; i++) {
      if (normalizeStr_(values[i][0]) !== staffId) continue;
      var staffName = normalizeStr_(values[i][1]);

      if (action === "delete") {
        sheet.deleteRow(i + 1);
        notifyGroup_(
          "🗑️ <b>Staff Removed</b>\n👤 Name: <b>" + staffName + "</b>\n✍️ By: " + (user.first_name || user.id)
        );
        break;
      }

      if (action === "end") {
        var exitedPeriod =
          exitedDate && /^\d{4}-\d{2}-\d{2}$/.test(exitedDate)
            ? exitedDate.slice(0, 7)
            : normalizePeriod_(payload.period);
        sheet.getRange(i + 1, 4).setValue("false");
        sheet.getRange(i + 1, 6).setValue(exitedPeriod);
        sheet.getRange(i + 1, 8).setValue(exitedDate);
        notifyGroup_(
          "👋 <b>Staff Ended / Left</b>\n" +
            "👤 Name: <b>" + staffName + "</b>\n" +
            (exitedDate ? "📅 End Date: <code>" + exitedDate + "</code>\n" : "") +
            "✍️ By: " + (user.first_name || user.id)
        );
        break;
      }

      if (action === "reactivate") {
        sheet.getRange(i + 1, 4).setValue("true");
        sheet.getRange(i + 1, 6).setValue("");
        sheet.getRange(i + 1, 8).setValue("");
        notifyGroup_(
          "🔄 <b>Staff Reactivated</b>\n👤 Name: <b>" + staffName + "</b>\n✍️ By: " + (user.first_name || user.id)
        );
        break;
      }
    }

    return miniAppBootstrap(initData, payload.period);
  } finally {
    lock.releaseLock();
  }
}

// ---------- HTTP Endpoints ----------

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || "";
    if (!action) {
      return HtmlService.createHtmlOutputFromFile("MiniApp")
        .setTitle("Flower Power Pizza — Accounting")
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    verifyApiSecret_(e.parameter.secret);

    if (action === "ping") {
      return jsonOut_({ ok: true, time: new Date().toISOString() });
    }

    if (action === "pull_month") {
      var period = normalizePeriod_(e.parameter.period);
      if (!/^\d{4}-\d{2}$/.test(period)) throw new Error("Invalid period parameter.");
      return jsonOut_({
        ok: true,
        month: readMonthData_(period),
        staff: readStaffData_(),
      });
    }

    if (action === "pull_all") {
      var periodsMap = {};
      [SHEET_NAMES.COSTS, SHEET_NAMES.INCOMES, SHEET_NAMES.AGENCIES, SHEET_NAMES.SALARIES, SHEET_NAMES.HISTORICAL].forEach(
        function (sn) {
          getRows_(sn).forEach(function (r) {
            var p = normalizePeriod_(r.period);
            if (/^\d{4}-\d{2}$/.test(p)) periodsMap[p] = true;
          });
        }
      );
      var months = Object.keys(periodsMap).sort().map(function (p) {
        return readMonthData_(p);
      });
      return jsonOut_({ ok: true, months: months, staff: readStaffData_() });
    }

    return jsonOut_({ ok: false, error: "Unknown GET action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw) return jsonOut_({ ok: false, error: "Empty body." });
    var body = JSON.parse(raw);

    verifyApiSecret_(body.secret);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      if (body.action === "push_staff") {
        upsertStaffRoster_(body.staff || []);
        return jsonOut_({ ok: true });
      }
      if (body.action === "push_month") {
        upsertMonthRecord_(body.record);
        return jsonOut_({ ok: true });
      }
      if (body.action === "push_all") {
        if (Array.isArray(body.staff)) upsertStaffRoster_(body.staff);
        var list = Array.isArray(body.months) ? body.months : [];
        list.forEach(function (m) {
          upsertMonthRecord_(m);
        });
        return jsonOut_({ ok: true, count: list.length });
      }
      return jsonOut_({ ok: false, error: "Unknown POST action." });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * Automatic SINGLE-FILE backup of the active Google Sheet into Google Drive.
 * Reuses one fixed spreadsheet ("<name> - Backup") inside "Accounting Pizza Backups"
 * and overwrites the same tabs every night (zero file or tab accumulation).
 * Stores BACKUP_SPREADSHEET_ID, BACKUP_SPREADSHEET_URL, LAST_BACKUP_AT in Script Properties.
 */
function backupSpreadsheetNow() {
  var src = getSpreadsheet_();
  var props = PropertiesService.getScriptProperties();
  var folderName = "Accounting Pizza Backups";
  var backupName = src.getName() + " - Backup";

  var backupId = props.getProperty("BACKUP_SPREADSHEET_ID") || "";
  var dst = null;

  if (backupId) {
    try {
      var existingFile = DriveApp.getFileById(backupId);
      if (!existingFile.isTrashed()) {
        dst = SpreadsheetApp.openById(backupId);
      }
    } catch (e) {
      dst = null;
    }
  }

  if (!dst) {
    var folders = DriveApp.getFoldersByName(folderName);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
    var copyFile = DriveApp.getFileById(src.getId()).makeCopy(backupName, folder);
    backupId = copyFile.getId();
    dst = SpreadsheetApp.openById(backupId);
    props.setProperty("BACKUP_SPREADSHEET_ID", backupId);
    props.setProperty("BACKUP_SPREADSHEET_URL", copyFile.getUrl());
  } else {
    // Sync each tab's data in-place into the SAME single backup file
    var srcSheets = src.getSheets();
    var srcNames = {};
    srcSheets.forEach(function (srcSheet) {
      var name = srcSheet.getName();
      srcNames[name] = true;
      var dstSheet = dst.getSheetByName(name);
      if (!dstSheet) {
        dstSheet = dst.insertSheet(name);
      }
      var lastRow = srcSheet.getLastRow();
      var lastCol = srcSheet.getLastColumn();
      dstSheet.clearContents();
      if (lastRow > 0 && lastCol > 0) {
        var values = srcSheet.getRange(1, 1, lastRow, lastCol).getValues();
        dstSheet.getRange(1, 1, lastRow, lastCol).setValues(values);
      }
    });
    // Remove obsolete tabs only if removed from source (keep at least 1 sheet)
    dst.getSheets().forEach(function (s) {
      if (!srcNames[s.getName()] && dst.getSheets().length > 1) {
        dst.deleteSheet(s);
      }
    });
  }

  var tz = Session.getScriptTimeZone() || "Asia/Bangkok";
  var nowIso = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm:ss");
  props.setProperty("LAST_BACKUP_AT", nowIso);
  props.setProperty("LAST_BACKUP_STATUS", "OK");

  return {
    ok: true,
    name: dst.getName(),
    id: backupId,
    url: props.getProperty("BACKUP_SPREADSHEET_URL") || dst.getUrl(),
    lastBackupAt: nowIso,
  };
}

function getBackupStatus_() {
  var props = PropertiesService.getScriptProperties();
  return {
    backupId: props.getProperty("BACKUP_SPREADSHEET_ID") || "",
    backupUrl: props.getProperty("BACKUP_SPREADSHEET_URL") || "",
    lastBackupAt: props.getProperty("LAST_BACKUP_AT") || "",
    lastBackupStatus: props.getProperty("LAST_BACKUP_STATUS") || "",
  };
}

/**
 * Run ONCE from the Apps Script editor to enable daily single-file backup at ~03:00 AM Bangkok time.
 * Also executes an immediate first backup to verify Drive permissions.
 */
function setupDailyBackupTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  existing.forEach(function (t) {
    if (t.getHandlerFunction() === "backupSpreadsheetNow") {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger("backupSpreadsheetNow")
    .timeBased()
    .everyDays(1)
    .atHour(3)
    .create();
  var first = backupSpreadsheetNow();
  return (
    "Daily single-file backup trigger installed (03:00 Asia/Bangkok). File: " +
    first.name +
    " | URL: " +
    first.url
  );
}
