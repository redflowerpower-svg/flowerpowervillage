import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  AGODA_BUNGALOW_AC_IDS,
  JUNGLE_RATE_PAIRS,
  PERMANENTLY_CLOSED_AC_RATE_IDS,
  isTestProduct,
  validateRestrictionWritePayload
} from "../../api/_helpers/octorate-catalog.ts";
import {
  buildPeakMinStayOverride,
  buildStandard7dBulkPayload,
  computeStandardOtaRanges,
  getActiveStandard7dRooms,
  getStandard7dDateMode,
  isDateAllowedNotStopSellForStandard7d
} from "../../api/_helpers/octorate-standard-ota-window.ts";
import { calculateServerDynamicMinStay } from "../../api/_helpers/octorate-minstay.ts";
import {
  patchCalendarItemsForFreedTwinDates,
  shouldTwinRateStayClosedOnDate
} from "../../api/_helpers/octorate-jungle-mirror.ts";

describe("Standard 7d OTA Rolling Window & Peak MinStay 5->3 Contract", () => {
  it("calcola esattamente le 3 fasce (15gg aperti + 10gg Only Check-Out + Chiuso) su date di Dicembre, Capodanno e Marzo", () => {
    const enabledCfg = {
      enabled: true,
      seasonStartDate: "2026-12-16",
      seasonEndDate: "2027-03-31",
      openDays: 15,
      onlyCheckOutDays: 10,
      reducePeakMinStay5to3: true,
      reducedPeakMinStayNights: 3
    };

    // Caso 1: Oggi 2 Dicembre 2026 -> openUntil 17 Dic, Only Check-Out 18..27 Dic (10gg esatti), Chiuso 28 Dic..31 Mar
    const dec2 = computeStandardOtaRanges("2026-12-02", enabledCfg);
    assert.deepEqual(dec2.openRange, { dateFrom: "2026-12-16", dateTo: "2026-12-17" });
    assert.deepEqual(dec2.onlyCheckOutRange, { dateFrom: "2026-12-18", dateTo: "2026-12-27" });
    assert.deepEqual(dec2.closedRange, { dateFrom: "2026-12-28", dateTo: "2027-03-31" });
    assert.deepEqual(dec2.minStayReducedRange, { dateFrom: "2026-12-16", dateTo: "2026-12-17" });

    // Caso 2: 20 Dicembre 2026 -> openUntil 4 Gen, Only Check-Out 5..14 Gen, Chiuso 15 Gen..31 Mar
    const dec20 = computeStandardOtaRanges("2026-12-20", enabledCfg);
    assert.deepEqual(dec20.openRange, { dateFrom: "2026-12-20", dateTo: "2027-01-04" });
    assert.deepEqual(dec20.onlyCheckOutRange, { dateFrom: "2027-01-05", dateTo: "2027-01-14" });
    assert.deepEqual(dec20.closedRange, { dateFrom: "2027-01-15", dateTo: "2027-03-31" });
    assert.deepEqual(dec20.minStayReducedRange, { dateFrom: "2026-12-20", dateTo: "2027-01-04" });

    // Caso 3: 20 Marzo 2027 -> apre fino al 31 Marzo senza mai applicare CTA su Aprile
    const mar20 = computeStandardOtaRanges("2027-03-20", enabledCfg);
    assert.deepEqual(mar20.openRange, { dateFrom: "2027-03-20", dateTo: "2027-03-31" });
    assert.equal(mar20.onlyCheckOutRange, null);
    assert.equal(mar20.closedRange, null);
    assert.equal(getStandard7dDateMode("2027-04-01", "2027-03-20", enabledCfg), "outside");

    // Caso 4: Spento (OFF) -> Sacro Graal canonico (16..25 Dic Only Check-Out, 26 Dic..31 Mar Chiuso)
    const offCfg = { ...enabledCfg, enabled: false, reducePeakMinStay5to3: false };
    const dec2Off = computeStandardOtaRanges("2026-12-02", offCfg);
    assert.equal(dec2Off.openRange, null);
    assert.deepEqual(dec2Off.onlyCheckOutRange, { dateFrom: "2026-12-16", dateTo: "2026-12-25" });
    assert.deepEqual(dec2Off.closedRange, { dateFrom: "2026-12-26", dateTo: "2027-03-31" });
    assert.equal(dec2Off.minStayReducedRange, null);
  });

  it("seleziona esattamente i 18 ID Standard 7d della struttura attiva (mai standby, mai AC, mai Fake Bungalow)", () => {
    const rooms807324 = getActiveStandard7dRooms("807324");
    const rooms366879 = getActiveStandard7dRooms("366879");

    assert.equal(rooms807324.length, 18, "Devono esserci esattamente 18 alloggi Standard 7d con 807324 attiva");
    assert.equal(rooms366879.length, 18, "Devono esserci esattamente 18 alloggi Standard 7d con 366879 attiva");

    const ids807324 = new Set(rooms807324.map(r => r.rateId));
    const ids366879 = new Set(rooms366879.map(r => r.rateId));

    // Gemelle 807324 presenti solo quando 807324 è attiva, gemelle 366879 solo quando 366879 è attiva
    for (const id of [495549, 529778, 495803, 495976]) {
      assert.equal(ids807324.has(id), true);
      assert.equal(ids366879.has(id), false);
    }
    for (const id of [960392, 960404, 960416, 960428]) {
      assert.equal(ids366879.has(id), true);
      assert.equal(ids807324.has(id), false);
    }

    // Zero ID AC e zero Fake Bungalow in entrambi i casi
    for (const id of [...ids807324, ...ids366879]) {
      assert.equal(PERMANENTLY_CLOSED_AC_RATE_IDS.has(id), false, `ID ${id} non deve essere AC chiuso`);
      assert.equal(AGODA_BUNGALOW_AC_IDS.has(id), false, `ID ${id} non deve essere Agoda AC`);
      assert.equal(isTestProduct(id), false, `ID ${id} non deve essere Fake Bungalow`);
    }
  });

  it("rispetta Hard-Lock stanze chiuse, passa il Firewall AC e supporta diffOnly senza scritture superflue", () => {
    const cfg = {
      enabled: true,
      seasonStartDate: "2026-12-16",
      seasonEndDate: "2027-03-31",
      openDays: 15,
      onlyCheckOutDays: 10
    };

    const built = buildStandard7dBulkPayload({
      todayStr: "2026-12-02",
      config: cfg,
      activeJungleSource: "807324",
      closedLocks: [
        {
          id: "lock_red_1",
          roomKey: "red",
          motherId: 293954,
          roomName: "Red Bungalow",
          dateFrom: "2026-12-16",
          dateTo: "2026-12-20",
          enabled: true,
          reason: "Maintenance",
          updatedAt: "2026-12-01T00:00:00Z"
        }
      ],
      diffOnly: false
    });

    assert.equal(validateRestrictionWritePayload(built.payload).ok, true);

    // Red Bungalow (7d ID 422131): nessuna scrittura su 16..20 Dic perché protetta da Hard-Lock
    const redBlocks = built.payload.filter(b => b.room === 422131);
    assert.equal(
      redBlocks.some(b => b.dateFrom <= "2026-12-20" && b.dateTo >= "2026-12-16"),
      false,
      "Red Bungalow non deve ricevere aperture sulle date in Hard-Lock"
    );
    // Primo blocco Red Bungalow parte dal 21 Dic in Only Check-Out
    assert.equal(redBlocks[0].dateFrom, "2026-12-21");
    assert.equal(redBlocks[0].dateTo, "2026-12-27");
    assert.equal(redBlocks[0].values.stopSells, false);
    assert.equal(redBlocks[0].values.closedArrival, true);
    assert.equal(redBlocks[0].values.closeToArrival, true);

    // Green Bungalow (7d ID 422402, non bloccato): 3 blocchi esatti (Aperto, Only Check-Out, Chiuso)
    const greenBlocks = built.payload.filter(b => b.room === 422402);
    assert.equal(greenBlocks.length, 3);
    assert.deepEqual(
      { from: greenBlocks[0].dateFrom, to: greenBlocks[0].dateTo, stop: greenBlocks[0].values.stopSells, cta: greenBlocks[0].values.closedArrival },
      { from: "2026-12-16", to: "2026-12-17", stop: false, cta: false }
    );
    assert.deepEqual(
      { from: greenBlocks[1].dateFrom, to: greenBlocks[1].dateTo, stop: greenBlocks[1].values.stopSells, cta: greenBlocks[1].values.closedArrival },
      { from: "2026-12-18", to: "2026-12-27", stop: false, cta: true }
    );
    assert.deepEqual(
      { from: greenBlocks[2].dateFrom, to: greenBlocks[2].dateTo, stop: greenBlocks[2].values.stopSells, cta: greenBlocks[2].values.closedArrival },
      { from: "2026-12-28", to: "2027-03-31", stop: true, cta: true }
    );

    // Verifica diffOnly: se il calendario live di Green Bungalow è già conforme tranne il 17 Dic (scatto mezzanotte),
    // diffOnly deve emettere SOLO il blocco del 17 Dic!
    const greenLiveMap = new Map<string, any>();
    greenLiveMap.set("2026-12-16", { stopSells: false, closed: false, closedArrival: false });
    greenLiveMap.set("2026-12-17", { stopSells: false, closed: false, closedArrival: true }); // era CTA ieri, oggi deve diventare OPEN
    for (let d = 18; d <= 27; d++) {
      greenLiveMap.set(`2026-12-${String(d).padStart(2, "0")}`, { stopSells: false, closed: false, closedArrival: true });
    }
    const calMap = new Map<number, Map<string, any>>([[422402, greenLiveMap]]);
    const diffBuilt = buildStandard7dBulkPayload({
      todayStr: "2026-12-02",
      config: { ...cfg, seasonEndDate: "2026-12-27" },
      activeJungleSource: "807324",
      calDayMapById: calMap,
      diffOnly: true
    });
    const greenDiffBlocks = diffBuilt.payload.filter(b => b.room === 422402);
    assert.equal(greenDiffBlocks.length, 1);
    assert.equal(greenDiffBlocks[0].dateFrom, "2026-12-17");
    assert.equal(greenDiffBlocks[0].dateTo, "2026-12-17");
    assert.equal(greenDiffBlocks[0].values.stopSells, false);
    assert.equal(greenDiffBlocks[0].values.closedArrival, false);
  });

  it("riduce il MinStay Peak da 5 a 3 SOLO dentro i 15gg, lascia 5 nei 10gg Only Check-Out e preserva il Gap-Fill a 2 notti", () => {
    const cfgOn = {
      enabled: true,
      seasonStartDate: "2026-12-16",
      seasonEndDate: "2027-03-31",
      openDays: 15,
      onlyCheckOutDays: 10,
      reducePeakMinStay5to3: true,
      reducedPeakMinStayNights: 3
    };

    // Oggi 5 Dicembre -> openUntil = 20 Dicembre.
    // Su Red Bungalow (motherId 293954): prenotazione 15..17 Dic e 19..21 Dic -> buco di 2 notti (17..19 Dic)!
    const bookings = [
      { id: "b1", product: "293954", roomName: "Red Bungalow", checkin: "2026-12-15", checkout: "2026-12-17", status: "CONFIRMED" },
      { id: "b2", product: "293954", roomName: "Red Bungalow", checkin: "2026-12-19", checkout: "2026-12-21", status: "CONFIRMED" }
    ];

    const updatesOn = calculateServerDynamicMinStay(
      bookings,
      { start: "2026-12-16", end: "2027-01-20" },
      undefined,
      "807324",
      buildPeakMinStayOverride("2026-12-05", cfgOn)
    );

    // Green Bungalow (293962, totalmente libero):
    // - 16..20 Dic (dentro i 15gg): 3 notti
    // - 21 Dic..15 Gen (inclusi i 10gg Only Check-Out 21..30 Dic!): 5 notti
    // - 16..20 Gen (Alta stagione invernale canonica): 3 notti
    const greenUpdates = updatesOn.filter(u => u.roomTypeId === "293962");
    assert.ok(
      greenUpdates.some(u => u.dateFrom === "2026-12-16" && u.dateTo === "2026-12-20" && u.minStay === 3),
      "16..20 Dic deve scendere a 3 notti dentro i 15gg"
    );
    assert.ok(
      greenUpdates.some(u => u.dateFrom === "2026-12-21" && u.dateTo === "2027-01-15" && u.minStay === 5),
      "21 Dic..15 Gen (inclusi i 10gg Only Check-Out) deve restare protetto a 5 notti"
    );
    assert.ok(
      greenUpdates.some(u => u.dateFrom === "2027-01-16" && u.dateTo === "2027-01-20" && u.minStay === 3),
      "Dal 16 Gennaio in poi resta la baseline canonica di 3 notti"
    );

    // Red Bungalow (293954): il buco di 2 notti (17..18 Dic) DEVE restare a 2 notti (Gap-Fill mai sovrascritto a 3!)
    const redGap = updatesOn.find(u => u.roomTypeId === "293954" && u.dateFrom === "2026-12-17" && u.dateTo === "2026-12-18");
    assert.ok(redGap, "Deve esistere il blocco Gap-Fill su Red Bungalow 17..18 Dic");
    assert.equal(redGap.minStay, 2);

    // Con reducePeakMinStay5to3 = false: Green Bungalow resta 5 notti su tutto 16 Dic..15 Gen
    const updatesOff = calculateServerDynamicMinStay(
      bookings,
      { start: "2026-12-16", end: "2027-01-20" },
      undefined,
      "807324",
      buildPeakMinStayOverride("2026-12-05", { ...cfgOn, reducePeakMinStay5to3: false })
    );
    assert.ok(
      updatesOff.some(u => u.roomTypeId === "293962" && u.dateFrom === "2026-12-16" && u.dateTo === "2027-01-15" && u.minStay === 5),
      "Con riduzione spenta il Peak resta interamente a 5 notti"
    );
  });

  it("coordina Sentinel e Mirror delle Jungle Villas preservando Only Check-Out sulle cancellazioni", () => {
    const cfg = {
      enabled: true,
      seasonStartDate: "2026-12-16",
      seasonEndDate: "2027-03-31",
      openDays: 15,
      onlyCheckOutDays: 10
    };
    const ctx = { todayStr: "2026-12-02", config: cfg };
    const pl7dPair = JUNGLE_RATE_PAIRS.find(p => p.key === "pl" && p.isStandard7d)!;

    // 17 Dic (open) -> non chiusa; 20 Dic (only_checkout) -> non Stop-Sell; 29 Dic (closed) -> chiusa
    assert.equal(shouldTwinRateStayClosedOnDate(pl7dPair, "2026-12-17", ctx), false);
    assert.equal(shouldTwinRateStayClosedOnDate(pl7dPair, "2026-12-20", ctx), false);
    assert.equal(shouldTwinRateStayClosedOnDate(pl7dPair, "2026-12-29", ctx), true);
    assert.equal(isDateAllowedNotStopSellForStandard7d("2026-12-17", "2026-12-02", cfg), true);
    assert.equal(isDateAllowedNotStopSellForStandard7d("2026-12-29", "2026-12-02", cfg), false);

    // Cancellazione su Peace & Love Villa dal 17 al 20 Dic:
    // - 17 Dic riapre Standard 7d con closedArrival: false
    // - 18..19 Dic riapre Standard 7d con closedArrival: true (Only Check-Out!)
    const calItems = [
      {
        id: 494840,
        days: [
          { date: "2026-12-17", availability: 0, stopSells: true, closed: true },
          { date: "2026-12-18", availability: 0, stopSells: true, closed: true },
          { date: "2026-12-19", availability: 0, stopSells: true, closed: true }
        ]
      },
      {
        id: 495549,
        days: [
          { date: "2026-12-17", stopSells: true, closed: true },
          { date: "2026-12-18", stopSells: true, closed: true },
          { date: "2026-12-19", stopSells: true, closed: true }
        ]
      }
    ];

    const blocks = patchCalendarItemsForFreedTwinDates({
      activeJungleSource: "807324",
      twinKey: "pl",
      checkInDate: "2026-12-17",
      checkOutDate: "2026-12-20",
      nonMirrorBookings: [],
      calendarItems: calItems,
      standardOtaContext: ctx
    });

    const pl7dBlocks = blocks.filter(b => b.room === 495549);
    const openBlock = pl7dBlocks.find(b => b.dateFrom === "2026-12-17" && b.dateTo === "2026-12-17");
    const ctaBlock = pl7dBlocks.find(b => b.dateFrom === "2026-12-18" && b.dateTo === "2026-12-19");
    assert.ok(openBlock, "17 Dic deve riaprirsi su P&L 7d");
    assert.equal(openBlock.values.closedArrival, false);
    assert.ok(ctaBlock, "18..19 Dic deve riaprirsi su P&L 7d come Only Check-Out");
    assert.equal(ctaBlock.values.stopSells, false);
    assert.equal(ctaBlock.values.closedArrival, true);
  });
});
