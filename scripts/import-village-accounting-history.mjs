#!/usr/bin/env node
/**
 * Idempotent read-only Excel -> Supabase historical importer (2016-2026)
 * for Accounting Flower Power Village (acc_village_*).
 *
 * SECURITY:
 * - NEVER modifies any source Excel file on Dropbox (read-only).
 * - NEVER contains hardcoded passwords! Passwords for encrypted workbooks
 *   (02 - FULL BALANCE, 00 - FP-SMARTPHONE) are read ONLY from:
 *     - env var FP_XLSM_PASSWORDS (comma-separated), or
 *     - CLI flag --passwords="pwd1,pwd2"
 * - Decrypts exclusively in RAM (zero temp files on disk).
 *
 * Usage:
 *   node scripts/import-village-accounting-history.mjs --dry-run
 *   node scripts/import-village-accounting-history.mjs --apply
 *   FP_XLSM_PASSWORDS="p1,p2" node scripts/import-village-accounting-history.mjs --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
const CFB = require("cfb");
const XLSX = require("xlsx");

const PROJECT_ROOT = process.cwd();
const DEFAULT_BASE_DIR = "d:/00 - CLOUDS/Dropbox/00 - FLOWER POWER ACCOUNTING/01 - FLOWER POWER VILLAGE";
const FILE_01 = path.join(DEFAULT_BASE_DIR, "2025-2026 FLOWER POWER BALANCE", "01 - BOOKINGS FLOWER POWER VILLAGE 25-26.xlsm");
const FILE_02 = path.join(DEFAULT_BASE_DIR, "2025-2026 FLOWER POWER BALANCE", "02 - FULL BALANCE25-26.xlsm");
const FILE_00 = path.join(DEFAULT_BASE_DIR, "SMARTPHONE", "00 - FP-SMARTPHONE.xlsm");

const APPLY = process.argv.includes("--apply");
const DRY_RUN = !APPLY || process.argv.includes("--dry-run");

function getArgValue(prefix) {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length).replace(/^["']|["']$/g, "") : "";
}

function getPasswords() {
  const raw = getArgValue("--passwords=") || process.env.FP_XLSM_PASSWORDS || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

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
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Math.sign(num) * Number.EPSILON) * 100) / 100;
}

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function excelDateToIso(v) {
  if (!v) return "";
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    const d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    return excelDateToIso(new Date(ms));
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return "";
}

function seasonFromIso(iso) {
  const y = Number.parseInt(iso.slice(0, 4), 10);
  const m = Number.parseInt(iso.slice(5, 7), 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return "2025-26";
  const sy = m >= 11 ? y : y - 1;
  return `${sy}-${String(sy + 1).slice(-2)}`;
}

// ============================================================
// In-memory MS-OFFCRYPTO Agile decryptor (zero temp files)
// ============================================================

function hashAlgoName(alg) {
  const a = String(alg || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return a === "SHA512" ? "sha512" : a === "SHA384" ? "sha384" : a === "SHA256" ? "sha256" : "sha1";
}
function hash(alg, ...bufs) {
  const h = crypto.createHash(alg);
  for (const b of bufs) h.update(b);
  return h.digest();
}
function padKey(buf, len) {
  if (buf.length >= len) return buf.subarray(0, len);
  const out = Buffer.alloc(len, 0x36);
  buf.copy(out);
  return out;
}
function aesDecrypt(key, iv, data) {
  const d = crypto.createDecipheriv(`aes-${key.length * 8}-cbc`, key, iv);
  d.setAutoPadding(false);
  return Buffer.concat([d.update(data), d.final()]);
}
function parseAttr(xml, tag, attr) {
  const m = xml.match(new RegExp(`<${tag}[^>]*>`, "i"));
  const am = m?.[0].match(new RegExp(`${attr}="([^"]+)"`, "i"));
  return am ? am[1] : null;
}

function readWorkbookSafe(filePath, passwords) {
  const raw = fs.readFileSync(filePath);
  if (raw[0] === 0x50 && raw[1] === 0x4b) {
    return XLSX.read(raw, { type: "buffer", cellDates: true });
  }
  if (raw[0] !== 0xd0 || raw[1] !== 0xcf) {
    throw new Error(`Formato non supportato per ${path.basename(filePath)}`);
  }
  if (passwords.length === 0) return null; // Encrypted, no password supplied

  const cfb = CFB.read(raw, { type: "buffer" });
  const encInfo = Buffer.from(CFB.find(cfb, "/EncryptionInfo").content);
  const encPkg = Buffer.from(CFB.find(cfb, "/EncryptedPackage").content);
  const xml = encInfo.subarray(8).toString("utf8");
  const kdSalt = Buffer.from(parseAttr(xml, "keyData", "saltValue"), "base64");
  const kdHash = hashAlgoName(parseAttr(xml, "keyData", "hashAlgorithm"));
  const kdKeyBits = Number(parseAttr(xml, "keyData", "keyBits"));
  const kdBlockSize = Number(parseAttr(xml, "keyData", "blockSize"));
  const ekSalt = Buffer.from(parseAttr(xml, "p:encryptedKey", "saltValue"), "base64");
  const ekHash = hashAlgoName(parseAttr(xml, "p:encryptedKey", "hashAlgorithm"));
  const ekSpin = Number(parseAttr(xml, "p:encryptedKey", "spinCount"));
  const ekKeyBits = Number(parseAttr(xml, "p:encryptedKey", "keyBits"));
  const ekBlockSize = Number(parseAttr(xml, "p:encryptedKey", "blockSize"));
  const encKeyVal = Buffer.from(parseAttr(xml, "p:encryptedKey", "encryptedKeyValue"), "base64");
  const encVerInput = Buffer.from(parseAttr(xml, "p:encryptedKey", "encryptedVerifierHashInput"), "base64");
  const encVerHash = Buffer.from(parseAttr(xml, "p:encryptedKey", "encryptedVerifierHashValue"), "base64");
  const BK_VER_IN = Buffer.from([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]);
  const BK_VER_HASH = Buffer.from([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]);
  const BK_KEY_VAL = Buffer.from([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);

  let secretKey = null;
  for (const pwd of passwords) {
    let h = hash(ekHash, ekSalt, Buffer.from(pwd, "utf16le"));
    const iterBuf = Buffer.alloc(4);
    for (let i = 0; i < ekSpin; i++) {
      iterBuf.writeUInt32LE(i, 0);
      h = hash(ekHash, iterBuf, h);
    }
    const iv = padKey(ekSalt, ekBlockSize);
    const verIn = aesDecrypt(padKey(hash(ekHash, h, BK_VER_IN), ekKeyBits / 8), iv, encVerInput);
    const verHash = aesDecrypt(padKey(hash(ekHash, h, BK_VER_HASH), ekKeyBits / 8), iv, encVerHash);
    const calc = hash(ekHash, verIn);
    if (calc.equals(verHash.subarray(0, calc.length))) {
      secretKey = aesDecrypt(padKey(hash(ekHash, h, BK_KEY_VAL), ekKeyBits / 8), iv, encKeyVal).subarray(0, kdKeyBits / 8);
      break;
    }
  }
  if (!secretKey) throw new Error(`Nessuna password fornita apre ${path.basename(filePath)}`);

  const totalSize = Number(encPkg.readBigUInt64LE(0));
  const payload = encPkg.subarray(8);
  const chunks = [];
  const segBuf = Buffer.alloc(4);
  for (let seg = 0, off = 0; off < payload.length; seg++, off += 4096) {
    segBuf.writeUInt32LE(seg, 0);
    const iv = padKey(hash(kdHash, kdSalt, segBuf), kdBlockSize);
    chunks.push(aesDecrypt(secretKey, iv, payload.subarray(off, Math.min(off + 4096, payload.length))));
  }
  const zipBuf = Buffer.concat(chunks).subarray(0, totalSize);
  return XLSX.read(zipBuf, { type: "buffer", cellDates: true });
}

// ============================================================
// Extractors
// ============================================================

const ROOM_COL_MAPS = {
  FP: [
    [3, "RED"], [4, "YEL"], [5, "GRE"], [6, "LAG"],
    [7, "CAM"], [8, "PEN"], [9, "INT"], [10, "EXT"],
  ],
  GH: [
    [3, "ROOM 1"], [4, "ROOM 2"], [5, "ROOM 3"], [6, "ROOM 4"],
    [7, "ROOM 5"], [8, "LODGE 1"], [9, "LODGE 2"],
  ],
  JV: [
    [3, "JV"], [4, "JVL"], [5, "JVR"], [6, "P&L"],
  ],
};

const CHANNEL_BLOCKS = [
  { id: "private", dayCol: 17, bkfCol: 18, acCol: 19, grossCol: 20, grsGainCol: 21, gainCol: 23, octSource: "net", pct: 0 },
  { id: "booking", dayCol: 24, bkfCol: 25, acCol: 26, grossCol: 27, grsGainCol: 28, gainCol: 30, octSource: "gross", pct: 17.2 },
  { id: "agoda", dayCol: 31, bkfCol: 32, acCol: 33, grossCol: 34, grsGainCol: 35, gainCol: 37, octSource: "net", pct: 18 },
  { id: "airbnb", dayCol: 38, bkfCol: 39, acCol: 40, grossCol: 41, grsGainCol: 42, gainCol: 44, octSource: "net", pct: 15 },
  { id: "expedia", dayCol: 45, bkfCol: 46, acCol: 47, grossCol: 48, grsGainCol: 49, gainCol: 51, octSource: "net", pct: 15 },
  { id: "ctrip", dayCol: 52, bkfCol: 53, acCol: 54, grossCol: 55, grsGainCol: 56, gainCol: 58, octSource: "net", pct: 15 },
  { id: "website", dayCol: 59, bkfCol: 60, acCol: 61, grossCol: 62, grsGainCol: 63, gainCol: 65, octSource: "net", pct: 0 },
];

function extractBookingsFromSheet(ws, structure, season) {
  const bookings = [];
  if (!ws || !ws["!ref"]) return bookings;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const cellVal = (r, c) => ws[XLSX.utils.encode_cell({ r, c })]?.v;

  const roomCols = ROOM_COL_MAPS[structure];
  let idx = 0;

  for (let r = 18; r <= range.e.r; r++) {
    const aVal = cellVal(r, 0);
    if (String(aVal || "").trim().toUpperCase() === "END MACRO") break;
    const checkIn = excelDateToIso(aVal);
    const checkOut = excelDateToIso(cellVal(r, 1));
    if (!checkIn || !checkOut) continue;

    // Room code
    let roomCode = "";
    let nights = 0;
    for (const [col, code] of roomCols) {
      const n = toNum(cellVal(r, col));
      if (n > 0) {
        roomCode = code;
        nights = n;
        break;
      }
    }
    if (!roomCode) continue;

    // Channel
    let channel = "private";
    let breakfastPax = 0;
    let hasAc = false;
    let octorateAmount = 0;
    let grossAmount = 0;
    let netGain = 0;
    let commissionPct = 0;

    for (const ch of CHANNEL_BLOCKS) {
      const d = toNum(cellVal(r, ch.dayCol));
      if (d > 0) {
        channel = ch.id;
        breakfastPax = toNum(cellVal(r, ch.bkfCol));
        hasAc = toNum(cellVal(r, ch.acCol)) > 0;
        const gVal = toNum(cellVal(r, ch.grossCol));
        const ggVal = toNum(cellVal(r, ch.grsGainCol));
        const gainVal = toNum(cellVal(r, ch.gainCol));
        grossAmount = round2(gVal || gainVal);
        netGain = round2(gainVal);
        commissionPct = ch.pct;
        if (ch.id === "private") octorateAmount = round2(gainVal);
        else if (ch.octSource === "gross") octorateAmount = round2(gVal);
        else octorateAmount = round2(ggVal || gainVal);
        if (!nights) nights = d;
        break;
      }
    }

    const ratePlan = String(cellVal(r, 2) || "").trim();
    const extraBed = toNum(cellVal(r, 80)); // CC
    const pax = toNum(cellVal(r, 81)) || 2; // CD
    const bookingCode = String(cellVal(r, 82) || "").trim(); // CE
    const guestName = String(cellVal(r, 83) || "").trim(); // CF
    const country = String(cellVal(r, 84) || "").trim(); // CG
    const notes = String(cellVal(r, 85) || "").trim(); // CH
    const excludeFromWee = structure === "JV" && channel === "private" && notes.toUpperCase().startsWith("FPV");

    idx += 1;
    const stableId = bookingCode
      ? `${season}-${structure}-${roomCode}-${checkIn}-${bookingCode}`.replace(/[^a-zA-Z0-9_-]/g, "_")
      : `${season}-${structure}-${roomCode}-${checkIn}-r${r}-${idx}`;

    bookings.push({
      id: stableId,
      season,
      structure,
      room_code: roomCode,
      check_in: checkIn,
      check_out: checkOut,
      nights: Math.max(1, Math.round(nights)),
      channel,
      rate_plan: ratePlan,
      breakfast_pax: Math.round(breakfastPax),
      has_ac: hasAc,
      extra_bed: Math.round(extraBed),
      pax: Math.round(pax),
      octorate_amount: octorateAmount,
      gross_amount: grossAmount,
      net_gain: netGain,
      commission_pct: commissionPct,
      booking_code: bookingCode,
      guest_name: guestName,
      country,
      notes,
      exclude_from_wee: excludeFromWee,
      source: "excel_import_01",
      manual_override: false,
    });
  }

  return bookings;
}

function extractRoomHistory(ws) {
  const rows = [];
  if (!ws || !ws["!ref"]) return rows;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const cellVal = (r, c) => ws[XLSX.utils.encode_cell({ r, c })]?.v;

  // Header row 3 (index 2) lists room names every 3 columns starting at E (col 4)
  const roomCols = [];
  for (let c = 4; c <= 137; c += 3) {
    const label = String(cellVal(2, c) || "").trim();
    if (!label || /^X+$/i.test(label)) continue;
    let structure = "FP";
    if (c >= 49 && c <= 92) structure = "GH";
    if (c >= 94) structure = "JV";
    roomCols.push({ col: c, label, structure });
  }

  for (let r = 4; r <= range.e.r; r++) {
    const endYear = toNum(cellVal(r, 1));
    const mNum = toNum(cellVal(r, 2));
    const mAbbr = String(cellVal(r, 3) || "").trim().toUpperCase();
    if (!endYear || !mAbbr || endYear < 2015 || endYear > 2040) continue;
    const season = `${endYear - 1}-${String(endYear).slice(-2)}`;

    const rooms = {};
    let hasData = false;
    for (const rc of roomCols) {
      const days = toNum(cellVal(r, rc.col));
      const gain = round2(toNum(cellVal(r, rc.col + 1)));
      if (days !== 0 || gain !== 0) hasData = true;
      rooms[rc.label] = { structure: rc.structure, days, gain };
    }
    if (!hasData) continue;

    rows.push({
      id: `room_monthly-${season}-${String(mNum).padStart(2, "0")}-${mAbbr}`,
      dataset: "room_monthly",
      season,
      period: `${mNum <= 2 ? endYear - 1 : endYear}-${String(((mNum + 9) % 12) + 1).padStart(2, "0")}`,
      payload: { monthOrder: mNum, monthAbbr: mAbbr, endYear, rooms },
    });
  }
  return rows;
}

function extractFile02(wb) {
  const dailyMap = new Map();
  const getDaily = (iso) => {
    let rec = dailyMap.get(iso);
    if (!rec) {
      rec = {
        entry_date: iso,
        season: seasonFromIso(iso),
        period: iso.slice(0, 7),
        restaurant: {},
        extra: {},
        activities: {},
        market: {},
        notes: "",
        source: "excel_import_02",
      };
      dailyMap.set(iso, rec);
    }
    return rec;
  };

  // RESTAURANT
  const wsRest = wb.Sheets["RESTAURANT"];
  if (wsRest?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsRest["!ref"]);
    for (let r = 12; r <= range.e.r; r++) {
      const iso = excelDateToIso(wsRest[XLSX.utils.encode_cell({ r, c: 0 })]?.v);
      if (!iso) continue;
      const g = (c) => toNum(wsRest[XLSX.utils.encode_cell({ r, c })]?.v);
      const rec = getDaily(iso);
      rec.restaurant = {
        incomeFp: round2(g(2)),
        nBnbFp: g(3),
        costs: round2(g(8)),
        outCosts: round2(g(9)),
        help: round2(g(10)),
        nFoodStaff: g(11),
        cash: round2(g(14)),
        wholesale: round2(g(15)),
        foodShop: round2(g(16)),
      };
    }
  }

  // EXTRA + ACTIVITIES
  const wsExtra = wb.Sheets["EXTRA"];
  if (wsExtra?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsExtra["!ref"]);
    for (let r = 11; r <= range.e.r; r++) {
      const iso = excelDateToIso(wsExtra[XLSX.utils.encode_cell({ r, c: 0 })]?.v);
      if (!iso) continue;
      const g = (c) => toNum(wsExtra[XLSX.utils.encode_cell({ r, c })]?.v);
      const rec = getDaily(iso);
      rec.extra = {
        ac: round2(g(1)),
        laundry: round2(g(2)),
        motorbike: round2(g(3)),
        tukTuk: round2(g(4)),
        tickets: round2(g(5)),
        ganjaIn: round2(Math.max(0, g(6))),
        ganjaOut: round2(Math.max(0, -g(6))),
      };
      rec.activities = {
        massage: round2(g(8)),
        sauna: round2(g(9)),
        iceBath: round2(g(10)),
        gym: round2(g(11)),
        yoga: round2(g(12)),
        pilates: round2(g(13)),
        qiGong: round2(g(14)),
        x1: round2(g(15)),
        x2: round2(g(16)),
        x3: round2(g(17)),
      };
    }
  }

  // MARKET
  const wsMkt = wb.Sheets["MARKET"];
  if (wsMkt?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsMkt["!ref"]);
    for (let r = 13; r <= range.e.r; r++) {
      const iso = excelDateToIso(wsMkt[XLSX.utils.encode_cell({ r, c: 0 })]?.v);
      if (!iso) continue;
      const g = (c) => toNum(wsMkt[XLSX.utils.encode_cell({ r, c })]?.v);
      if (g(2) === 0 && g(7) === 0 && g(8) === 0) continue;
      const rec = getDaily(iso);
      rec.market = {
        income: round2(g(2)),
        home: round2(g(3)),
        tickets: round2(g(4)),
        rents: round2(g(5)),
        xtr20: round2(g(6)),
        costs: round2(g(7)),
        outCost: round2(g(8)),
        cash: round2(g(9)),
      };
    }
  }

  // COSTS
  const costs = [];
  const wsCosts = wb.Sheets["COSTS"];
  if (wsCosts?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsCosts["!ref"]);
    const colToCode = [
      [2, "ORDINARY", "PON"], [3, "MAINT-FP", "PON"], [4, "DEV-FP", null],
      [5, "MAINT-GH", null], [6, "DEV-GH", null], [8, "DIESEL", null],
      [11, "ENERGY-FP", "PON"], [12, "COSTS-JV", "WEE"], [13, "DEV-JV", "WEE"],
      [14, "WATER", null], [15, "ACCOUNT", "PON"], [16, "COSTS-SPA", "SPA"],
      [17, "DEV-SPA", "SPA"], [18, "NOMINEE-FP", "PON"], [20, "ENERGY-JV", "WEE"],
      [21, "PUBLIC-2", null],
    ];
    for (let r = 10; r <= range.e.r; r++) {
      const iso = excelDateToIso(wsCosts[XLSX.utils.encode_cell({ r, c: 0 })]?.v);
      const desc = String(wsCosts[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      if (!iso || iso.startsWith("190") || desc.toUpperCase().includes("TOTAL")) continue;
      for (const [c, code, partnerTag] of colToCode) {
        const amt = round2(toNum(wsCosts[XLSX.utils.encode_cell({ r, c })]?.v));
        if (amt === 0) continue;
        costs.push({
          id: `imp02-${iso}-${code}-r${r}`,
          season: seasonFromIso(iso),
          period: iso.slice(0, 7),
          entry_date: iso,
          code,
          description: desc,
          amount: amt,
          quantity: code === "DIESEL" ? toNum(wsCosts[XLSX.utils.encode_cell({ r, c: 7 })]?.v) || null : null,
          partner_tag: partnerTag,
          source: "excel_import_02",
          notes: "",
        });
      }
    }
  }

  // ENERGY (baseline OCT 2024/25 + 12 months 2025-26)
  const energyRows = [];
  const wsEnergy = wb.Sheets["ENERGY"];
  if (wsEnergy) {
    const readMeterRow = (r, period, season, isBaseline) => {
      const g = (c) => toNum(wsEnergy[XLSX.utils.encode_cell({ r, c })]?.v);
      return {
        period,
        season,
        reading_date: excelDateToIso(wsEnergy[XLSX.utils.encode_cell({ r, c: 1 })]?.v) || null,
        is_baseline: isBaseline,
        source: "excel_import_02",
        notes: isBaseline ? "Ultima lettura 2024/25 (baseline)" : "",
        meters: {
          generator: g(2), inverter1: g(3), inverter2: g(4), inverter3: g(5), inverter4: g(6),
          public1: g(8), shopFridge: g(9), shop: g(10), ghSolar: g(11), ghPublic: g(12),
          inputInverter: g(13), energyJv: g(14), gardenJv: g(15), pool: g(16), ice: g(17),
          public2: g(18), yoga: g(19), sauna: g(20), houseSpa: g(21), extra: g(22),
        },
      };
    };
    energyRows.push(readMeterRow(31, "2025-10", "2024-25", true));
    const mapRows = [
      [5, "2025-11"], [6, "2025-12"], [7, "2026-01"], [8, "2026-02"], [9, "2026-03"], [10, "2026-04"],
      [16, "2026-05"], [17, "2026-06"], [18, "2026-07"], [19, "2026-08"], [20, "2026-09"], [21, "2026-10"],
    ];
    for (const [r, period] of mapRows) energyRows.push(readMeterRow(r, period, "2025-26", false));
  }

  // STAFF & SALARIES
  const staffRows = [];
  const salaryRows = [];
  const wsSal = wb.Sheets["SALARY"];
  if (wsSal) {
    const periods = [
      "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04",
      "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10",
    ];
    for (let r = 3; r <= 20; r++) {
      const rawName = String(wsSal[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "").trim();
      if (!rawName || rawName.toUpperCase().startsWith("NB:")) continue;
      let department = "FP";
      let cleanName = rawName;
      if (/^jv\s+/i.test(rawName)) { department = "JV"; cleanName = rawName.replace(/^jv\s+/i, "").trim(); }
      else if (/^spa\s+/i.test(rawName)) { department = "SPA"; cleanName = rawName.replace(/^spa\s+/i, "").trim(); }
      const staffId = `fpv-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      staffRows.push({
        id: staffId, name: cleanName, department, role: "", active: true, sort_order: r - 3,
      });
      periods.forEach((period, i) => {
        const val = wsSal[XLSX.utils.encode_cell({ r, c: 1 + i })]?.v;
        if (val === undefined || val === "") return;
        const isNum = typeof val === "number";
        salaryRows.push({
          period, staff_id: staffId, season: "2025-26", staff_name: cleanName, department,
          amount: isNum ? round2(val) : 0, loan: 0, status_note: isNum ? "" : String(val).trim(),
        });
      });
    }
  }

  // Partner closing cash balances (carry-over into 2026-27!)
  const historyRows = [];
  const wsWee = wb.Sheets["STORAGE WEE"];
  if (wsWee) {
    const closingWee = round2(toNum(wsWee["AK2"]?.v));
    historyRows.push({
      id: "partner_opening_balance-2026-27-WEE",
      dataset: "partner_opening_balance",
      season: "2026-27",
      period: "2026-10",
      payload: { partner: "WEE", closingCashBalance: closingWee, sourceSheet: "STORAGE WEE!AK2" },
    });
  }
  const wsSpa = wb.Sheets["STORAGE SPA"];
  if (wsSpa) {
    const closingSpa = round2(toNum(wsSpa["AK2"]?.v));
    historyRows.push({
      id: "partner_opening_balance-2026-27-SPA",
      dataset: "partner_opening_balance",
      season: "2026-27",
      period: "2026-10",
      payload: { partner: "SPA", closingCashBalance: closingSpa, sourceSheet: "STORAGE SPA!AK2" },
    });
  }

  return {
    dailyRows: Array.from(dailyMap.values()),
    costs,
    energyRows,
    staffRows,
    salaryRows,
    historyRows,
  };
}

function extractFile00(wb) {
  const shortcuts = [];
  const suppliers = [];
  const wsShorts = wb.Sheets["SHORTS"];
  if (wsShorts?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsShorts["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const code = String(wsShorts[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "").trim();
      const desc = String(wsShorts[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      const amt = wsShorts[XLSX.utils.encode_cell({ r, c: 2 })]?.v;
      if (!code || !desc) continue;
      shortcuts.push({ code, description: desc, ...(Number(amt) > 0 ? { defaultAmount: Number(amt) } : {}) });
    }
  }
  const wsKbank = wb.Sheets["KBANK"];
  if (wsKbank?.["!ref"]) {
    const range = XLSX.utils.decode_range(wsKbank["!ref"]);
    for (let r = 1; r <= range.e.r; r++) {
      const bankName = String(wsKbank[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "").trim();
      const label = String(wsKbank[XLSX.utils.encode_cell({ r, c: 1 })]?.v || "").trim();
      if (!bankName || !label || /dipendenti/i.test(bankName)) continue;
      suppliers.push({ bankName, label });
    }
  }
  return { shortcuts, suppliers };
}

async function main() {
  const passwords = getPasswords();
  console.log(`Modalità: ${DRY_RUN ? "DRY-RUN (sola lettura, nessuna scrittura su Supabase)" : "APPLY (scrittura su Supabase)"}`);

  const summary = {
    bookings: [],
    history: [],
    daily: [],
    costs: [],
    energy: [],
    staff: [],
    salaries: [],
    shortcuts: [],
    suppliers: [],
  };

  // File 01 (unencrypted)
  if (fs.existsSync(FILE_01)) {
    const wb01 = readWorkbookSafe(FILE_01, passwords);
    summary.bookings.push(
      ...extractBookingsFromSheet(wb01.Sheets["FP 25-26"], "FP", "2025-26"),
      ...extractBookingsFromSheet(wb01.Sheets["GH 25-26"], "GH", "2025-26"),
      ...extractBookingsFromSheet(wb01.Sheets["JV 25-26"], "JV", "2025-26")
    );
    summary.history.push(...extractRoomHistory(wb01.Sheets["ROOM"]));
    console.log(`[File 01] Prenotazioni 2025-26: ${summary.bookings.length} | Righe storiche ROOM: ${summary.history.length}`);
    for (const st of ["FP", "GH", "JV"]) {
      const sub = summary.bookings.filter((b) => b.structure === st);
      const totNet = round2(sub.reduce((s, b) => s + b.net_gain, 0));
      console.log(`   - ${st}: ${sub.length} prenotazioni, somma net_gain = ${totNet.toLocaleString("en-US")} THB`);
    }
  } else {
    console.log(`[File 01] Non trovato: ${FILE_01}`);
  }

  // File 02 (encrypted)
  if (fs.existsSync(FILE_02)) {
    const wb02 = readWorkbookSafe(FILE_02, passwords);
    if (!wb02) {
      console.log(`[File 02] Saltato (file cifrato; passa FP_XLSM_PASSWORDS o --passwords per includerlo).`);
    } else {
      const d02 = extractFile02(wb02);
      summary.daily.push(...d02.dailyRows);
      summary.costs.push(...d02.costs);
      summary.energy.push(...d02.energyRows);
      summary.staff.push(...d02.staffRows);
      summary.salaries.push(...d02.salaryRows);
      summary.history.push(...d02.historyRows);
      console.log(`[File 02] Daily: ${d02.dailyRows.length} | Costs: ${d02.costs.length} | Energy: ${d02.energyRows.length} | Staff: ${d02.staffRows.length} | Salaries: ${d02.salaryRows.length} | OpeningBalances: ${d02.historyRows.length}`);
    }
  }

  // File 00 (encrypted)
  if (fs.existsSync(FILE_00)) {
    const wb00 = readWorkbookSafe(FILE_00, passwords);
    if (!wb00) {
      console.log(`[File 00] Saltato (file cifrato; passa FP_XLSM_PASSWORDS o --passwords per includerlo).`);
    } else {
      const d00 = extractFile00(wb00);
      summary.shortcuts.push(...d00.shortcuts);
      summary.suppliers.push(...d00.suppliers);
      console.log(`[File 00] Scorciatoie SHORTS: ${d00.shortcuts.length} | Fornitori KBANK: ${d00.suppliers.length}`);
    }
  }

  if (DRY_RUN) {
    console.log("\nDRY-RUN completato senza modifiche su Supabase.");
    return;
  }

  const { url, key } = getSupabaseCreds();
  if (!url || !key) {
    console.error("ERRORE: Credenziali Supabase mancanti in .env.local.");
    process.exit(1);
  }
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // Probe migration
  const { error: probeErr } = await sb.from("acc_village_config").select("season").limit(1);
  if (probeErr) {
    console.error("TABLES_MISSING:", probeErr.message);
    console.error("Esegui prima supabase/migrations/20261227000000_create_village_accounting_tables.sql nel SQL Editor di Supabase.");
    process.exit(2);
  }

  const upsertBatch = async (table, rows, conflict) => {
    if (rows.length === 0) return;
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await sb.from(table).upsert(chunk, { onConflict: conflict });
      if (error) throw new Error(`Upsert ${table} fallito: ${error.message}`);
    }
    console.log(`Upsert ${table}: ${rows.length} righe.`);
  };

  if (summary.shortcuts.length || summary.suppliers.length) {
    await upsertBatch(
      "acc_village_config",
      ["2025-26", "2026-27"].map((season) => ({
        season,
        cost_shortcuts: summary.shortcuts,
        kbank_suppliers: summary.suppliers,
        updated_at: new Date().toISOString(),
      })),
      "season"
    );
  }
  await upsertBatch("acc_village_bookings", summary.bookings, "id");
  await upsertBatch("acc_village_daily", summary.daily, "entry_date");
  await upsertBatch("acc_village_costs", summary.costs, "id");
  await upsertBatch("acc_village_energy", summary.energy, "period");
  await upsertBatch("acc_village_staff", summary.staff, "id");
  await upsertBatch("acc_village_salaries", summary.salaries, "period,staff_id");
  await upsertBatch("acc_village_history", summary.history, "id");
  console.log("\nIMPORT COMPLETATO.");
}

main().catch((err) => {
  console.error("ERRORE IMPORT:", err.message);
  process.exit(1);
});
