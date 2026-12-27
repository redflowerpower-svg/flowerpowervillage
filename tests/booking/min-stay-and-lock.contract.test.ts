import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  calculateServerDynamicMinStay,
  getCanonicalAccommodation,
} from "../../api/_handlers/octorate-webhook.js";
import { isCustomerOrManualOctorateCaller } from "../../api/_helpers/octorate-fetch.js";
import {
  getActiveLocksForRoom,
  isDateLockedForRoom,
  resolveLockableRoom,
  type ClosedRoomLock,
} from "../../api/_helpers/octorate-closed-room-lock.js";
import { patchCalendarItemsForFreedTwinDates } from "../../api/_helpers/octorate-jungle-mirror.js";
import {
  getHubitatCompanionRateId,
  MOTHER_ACCOMMODATION_IDS,
} from "../../api/_helpers/octorate-catalog.js";
import { evaluateCalendarAvailabilityPure } from "../../api/_helpers/octorate-availability-guard.js";

describe("Notti Minime Dinamiche & Gap-Fill", () => {
  it("risolve gli alloggi canonici per Product ID e per keyword nome", () => {
    assert.equal(getCanonicalAccommodation({ product: "421511" })?.motherId, 421511);
    assert.equal(getCanonicalAccommodation({ product: "960385" })?.motherId, 495795);
    assert.equal(getCanonicalAccommodation({ roomName: "Jungle Villa Left" })?.motherId, 495795);
    assert.equal(getCanonicalAccommodation({ roomName: "Jungle Villa Right" })?.motherId, 495796);
    assert.equal(getCanonicalAccommodation({ roomName: "Red Bungalow - Special" })?.motherId, 293954);
  });

  it("riduce il minStay sul gap di 1 notte in alta stagione (baseline=2) e ignora i MIRROR", () => {
    const bookings = [
      {
        product: "293954", // Red Bungalow
        status: "CONFIRMED",
        checkin: "2026-12-16",
        checkout: "2026-12-20",
      },
      {
        product: "293954",
        status: "CONFIRMED",
        checkin: "2026-12-21",
        checkout: "2026-12-27",
      },
      // Prenotazione mirror su Red Bungalow fittizia nella data del gap: deve essere ignorata
      {
        product: "293954",
        status: "CONFIRMED",
        refer: "MIRROR-999999",
        checkin: "2026-12-20",
        checkout: "2026-12-21",
      },
    ];

    const updates = calculateServerDynamicMinStay(bookings, {
      start: "2026-12-16",
      end: "2026-12-26",
    });

    const redUpdates = updates.filter((u) => u.roomTypeId === "293954");
    const gapUpdate = redUpdates.find((u) => u.dateFrom === "2026-12-20" && u.dateTo === "2026-12-20");
    assert.ok(gapUpdate, "Deve generare aggiornamento per il gap del 20 dicembre");
    assert.equal(gapUpdate.minStay, 1);

    const occupiedUpdate = redUpdates.find((u) => u.dateFrom === "2026-12-16" && u.dateTo === "2026-12-19");
    assert.ok(occupiedUpdate, "Deve ripristinare il baseline sulle notti occupate");
    assert.equal(occupiedUpdate.minStay, 2);
  });

  it("non chiude falsamente un giorno se solo la Madre ha stopSells ma la BE è aperta", () => {
    const calendarItems = [
      {
        id: 293954, // Madre Red Bungalow
        days: [
          { date: "2026-12-20", availability: 1, stopSells: true },
        ],
      },
      {
        id: 449422, // BE Red Bungalow reale (aperta)
        days: [
          { date: "2026-12-20", availability: 1, stopSells: false, closed: false },
        ],
      },
    ];

    const updates = calculateServerDynamicMinStay(
      [],
      { start: "2026-12-18", end: "2026-12-22" },
      calendarItems
    );

    const redUpdates = updates.filter((u) => u.roomTypeId === "293954");
    assert.equal(redUpdates.length, 1);
    assert.equal(redUpdates[0].dateFrom, "2026-12-18");
    assert.equal(redUpdates[0].dateTo, "2026-12-22");
    assert.equal(redUpdates[0].minStay, 2);
  });

  it("riapre le date liberate su villa gemella attiva, rispetta JVL occupata su Suite e ricalcola minStay=2 sul 29 nov", () => {
    const freedDates = [
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03",
      "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07",
    ];
    const makeClosedDays = (dates: string[]) =>
      dates.map((date) => ({ date, availability: 1, stopSells: true, closed: true }));

    const calendarItems = [
      { id: 960387, days: makeClosedDays(freedDates) }, // JVR Mother (366879)
      { id: 960427, days: makeClosedDays(freedDates) }, // JVR BE
      { id: 960428, days: makeClosedDays(freedDates) }, // JVR 7d
      { id: 960429, days: makeClosedDays(freedDates) }, // JVR Main bnb-7d
      { id: 960430, days: makeClosedDays(freedDates) }, // JVR Main bnb-14d
      { id: 960433, days: makeClosedDays(freedDates) }, // JVR AirBnB
      { id: 960435, days: makeClosedDays(freedDates) }, // JVR AC7d (must stay closed)
      { id: 960389, days: makeClosedDays(freedDates) }, // JV Suite Mother (366879)
      { id: 960403, days: makeClosedDays(freedDates) }, // JV BE
    ];

    const nonMirrorBookings = [
      // JVR occupata fino al 29 nov (check-out 29) -> lascia 1 notte libera il 29 prima del 30 nov!
      { product: "495796", status: "CONFIRMED", checkin: "2026-11-25", checkout: "2026-11-29" },
      // JVL occupata 30 nov -> 05 dic -> impedisce apertura JV Suite su 30 nov..04 dic
      { product: "495803", status: "CONFIRMED", checkin: "2026-11-30", checkout: "2026-12-05" },
    ];

    // Prima della patch: il blocco 30 nov..07 dic è in stopSells=true quindi 29 nov risulta gap da 1 notte!
    const beforeUpdates = calculateServerDynamicMinStay(
      nonMirrorBookings,
      { start: "2026-11-25", end: "2026-12-10" },
      calendarItems,
      "366879"
    );
    const nov29Before = beforeUpdates.find(
      (u) => u.roomTypeId === "495796" && u.dateFrom <= "2026-11-29" && u.dateTo >= "2026-11-29"
    );
    assert.equal(nov29Before?.minStay, 1);

    const blocks = patchCalendarItemsForFreedTwinDates({
      activeJungleSource: "366879",
      twinKey: "jvr",
      checkInDate: "2026-11-30",
      checkOutDate: "2026-12-08",
      nonMirrorBookings,
      calendarItems,
      closedLocks: [],
    });

    // Verifica: JVR riaperta su 2026-11-30..2026-12-07 per le tariffe non-AC
    assert.equal(
      blocks.some((b) => b.room === 960387 && b.dateFrom === "2026-11-30" && b.dateTo === "2026-12-07" && b.values.stopSells === false),
      true
    );
    // Verifica: tariffa AC (960435) NON deve mai essere riaperta
    assert.equal(blocks.some((b) => b.room === 960435), false);
    // Verifica: JV Suite (960389) riaperta solo dal 2026-12-05 al 2026-12-07 (non 30 nov..04 dic dove JVL è occupata)
    const jvSuiteBlock = blocks.find((b) => b.room === 960389);
    assert.equal(jvSuiteBlock?.dateFrom, "2026-12-05");
    assert.equal(jvSuiteBlock?.dateTo, "2026-12-07");
    assert.equal(jvSuiteBlock?.values.availability, undefined);

    // Dopo la patch in memoria: 29 nov ha minStay=2!
    const afterUpdates = calculateServerDynamicMinStay(
      nonMirrorBookings,
      { start: "2026-11-25", end: "2026-12-10" },
      calendarItems,
      "366879"
    );
    const nov29After = afterUpdates.find(
      (u) => u.roomTypeId === "495796" && u.dateFrom <= "2026-11-29" && u.dateTo >= "2026-11-29"
    );
    assert.equal(nov29After?.minStay, 2);
  });

  it("mantiene minStay=2 su tutte le notti dei buchi di 2+ notti (Room 2 25-27 gen) e mette 1 solo sui buchi isolati da 1 notte (Room 3 27 gen)", () => {
    const bookings = [
      // Room 2 (293959): occupata fino al 25 gen (check-out 25) e poi check-in 28 gen -> buco di 3 notti (25, 26, 27)
      { product: "293959", status: "CONFIRMED", checkin: "2027-01-22", checkout: "2027-01-25" },
      { product: "293959", status: "CONFIRMED", checkin: "2027-01-28", checkout: "2027-01-31" },
      // Room 3 (293948): occupata fino al 27 gen (check-out 27) e poi check-in 28 gen -> buco isolato di 1 notte (27 gen)
      { product: "293948", status: "CONFIRMED", checkin: "2027-01-18", checkout: "2027-01-27" },
      { product: "293948", status: "CONFIRMED", checkin: "2027-01-28", checkout: "2027-01-31" },
    ];

    const updates = calculateServerDynamicMinStay(bookings, {
      start: "2027-01-25",
      end: "2027-02-05",
    });

    const r2Updates = updates.filter((u) => u.roomTypeId === "293959");
    const r2Gap = r2Updates.find((u) => u.dateFrom === "2027-01-25" && u.dateTo === "2027-01-27");
    const r2Tail = r2Updates.find((u) => u.dateFrom === "2027-01-31" && u.dateTo === "2027-02-05");
    assert.equal(r2Gap?.minStay, 2, "Tutte e 3 le notti del buco 25-27 gen devono restare a minStay=2");
    assert.equal(r2Tail?.minStay, 2);

    const r3Updates = updates.filter((u) => u.roomTypeId === "293948");
    const r3SoloGap = r3Updates.find((u) => u.dateFrom === "2027-01-27" && u.dateTo === "2027-01-27");
    const r3Tail = r3Updates.find((u) => u.dateFrom === "2027-01-31" && u.dateTo === "2027-02-05");
    assert.equal(r3SoloGap?.minStay, 1, "Il buco isolato di 1 notte (27 gen) deve scendere a minStay=1");
    assert.ok(r3SoloGap?.reason.includes("Gap-Fill"), "Room 3 27 gen deve risultare Gap-Fill");
    assert.equal(r3Tail?.minStay, 2);
  });

  it("include tutti i 7 cloni Hubitat attivi su FPV (366879) in MOTHER_ACCOMMODATION_IDS e risolve i companion ID", () => {
    const fpvHubitatMothers = [971315, 971317, 971319, 971321, 971323, 971325, 971327];
    for (const id of fpvHubitatMothers) {
      assert.equal(
        MOTHER_ACCOMMODATION_IDS.real.includes(id),
        true,
        `Manca ID clone Hubitat FPV ${id} in MOTHER_ACCOMMODATION_IDS.real`
      );
    }
    assert.equal(getHubitatCompanionRateId(293959), 971317);
    assert.equal(getHubitatCompanionRateId(293948), 971319);
    assert.equal(getHubitatCompanionRateId(971317), 293959);
    assert.equal(getHubitatCompanionRateId(971319), 293948);
  });

  it("esenta i caller critici MinStay di webhook/sentinel dal muro budget, ma blocca ancora gli scan completi", () => {
    for (const caller of [
      "OCTORATE WEBHOOK 24/7",
      "octorate-webhook:targeted-cal",
      "octorate-webhook:single-res",
      "OCTORATE WEBHOOK HARD-LOCK",
      "Resort SentinelWave 1",
    ]) {
      assert.equal(
        isCustomerOrManualOctorateCaller(caller),
        true,
        `Caller '${caller}' deve essere esente dal blocco budget automazioni`
      );
    }

    for (const cappedCaller of [
      "resort-sentinel:cal-full",
      "cascade-sync:live-prices",
    ]) {
      assert.equal(
        isCustomerOrManualOctorateCaller(cappedCaller),
        false,
        `Caller '${cappedCaller}' deve rimanere soggetto al tetto budget automazioni`
      );
    }
  });

  it("impedisce l'avvelenamento cache nel webhook e usa la domenica Thailandia nel Sentinel", () => {
    const webhookSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_handlers/octorate-webhook.ts"),
      "utf8"
    );
    assert.ok(
      webhookSrc.includes("const bulkSucceeded = succeededItems > 0 && lastStatus >= 200 && lastStatus < 300;") &&
        webhookSrc.includes("if (bulkSucceeded)") &&
        webhookSrc.includes("applyBulkPatchToGridCache(supabaseAdmin, roomsPayload, 'webhook-gap-fill')"),
      "La patch cache 'webhook-gap-fill' deve essere eseguita solo se succeededItems > 0 && HTTP 2xx"
    );

    const sentinelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_handlers/resort-sentinel.ts"),
      "utf8"
    );
    assert.ok(
      sentinelSrc.includes("new Date(`${todayStr}T12:00:00Z`).getUTCDay() === 0") &&
        sentinelSrc.includes("!options?.alertOnly"),
      "isWeeklyFullAudit deve usare todayStr (ora Thailandia) ed escludere options?.alertOnly"
    );
  });
});

describe("Closed-Room Hard Lock", () => {
  const sampleLocks: ClosedRoomLock[] = [
    {
      id: "lock-1",
      roomKey: "r1",
      motherId: 293963,
      roomName: "Room 1",
      dateFrom: "2026-11-20",
      dateTo: "2026-11-25",
      enabled: true,
      updatedAt: "2026-11-16T00:00:00.000Z",
    },
    {
      id: "lock-disabled",
      roomKey: "r2",
      motherId: 293959,
      roomName: "Room 2",
      dateFrom: "2026-11-20",
      dateTo: "2026-11-25",
      enabled: false,
      updatedAt: "2026-11-16T00:00:00.000Z",
    },
  ];

  it("risolve stanze per chiave, alias o product ID derivato", () => {
    assert.equal(resolveLockableRoom("r1")?.motherId, 293963);
    assert.equal(resolveLockableRoom("Penthouse Villa")?.roomKey, "pent");
    assert.equal(resolveLockableRoom(449678)?.roomKey, "r1");
    assert.equal(resolveLockableRoom("unknown-room"), null);
  });

  it("verifica correttamente gli intervalli bloccati ed esclude i lock disabilitati", () => {
    assert.equal(isDateLockedForRoom(sampleLocks, "r1", "2026-11-19"), false);
    assert.equal(isDateLockedForRoom(sampleLocks, "r1", "2026-11-20"), true);
    assert.equal(isDateLockedForRoom(sampleLocks, 449678, "2026-11-25"), true);
    assert.equal(isDateLockedForRoom(sampleLocks, "r1", "2026-11-26"), false);
    assert.equal(isDateLockedForRoom(sampleLocks, "r2", "2026-11-22"), false);
    assert.equal(getActiveLocksForRoom(sampleLocks, "r1").length, 1);
    assert.equal(getActiveLocksForRoom(sampleLocks, "r2").length, 0);
  });
});

describe("Guardia Suite Jungle Villa (JVL cancellata con JVR non libera)", () => {
  it("non riapre JV Suite e la chiude con stopSells (senza availability=0) quando JVL è cancellata ma JVR è chiusa a calendario", () => {
    const dates = ["2026-12-30", "2026-12-31", "2027-01-01"];
    const calendarItems = [
      {
        id: 960385, // JVL Mother (FPV active)
        days: dates.map((date) => ({ date, availability: 0, stopSells: true, closed: true })),
      },
      {
        id: 960387, // JVR Mother (FPV active) — chiusa a calendario anche senza prenotazione in cache
        days: dates.map((date) => ({ date, availability: 0, stopSells: true, closed: true })),
      },
      {
        id: 960389, // JV Suite Mother (FPV active) — rimasta erroneamente aperta
        days: dates.map((date) => ({ date, availability: 1, stopSells: false, closed: false })),
      },
      {
        id: 960403, // JV BE (FPV active) — rimasta erroneamente aperta
        days: dates.map((date) => ({ date, availability: 1, stopSells: false, closed: false })),
      },
    ];

    const blocks = patchCalendarItemsForFreedTwinDates({
      activeJungleSource: "366879",
      twinKey: "jvl",
      checkInDate: "2026-12-30",
      checkOutDate: "2027-01-02",
      nonMirrorBookings: [],
      calendarItems,
      closedLocks: [],
    });

    // JVL riaperta normalmente su 2026-12-30..2027-01-01
    const jvlOpen = blocks.find((b) => b.room === 960385);
    assert.equal(jvlOpen?.values.stopSells, false);
    assert.equal(jvlOpen?.values.availability, 1);

    // JV Suite Mother e BE devono essere CHIUSE con stopSells:true, closed:true e SENZA availability:0
    for (const jvId of [960389, 960403]) {
      const jvClose = blocks.find((b) => b.room === jvId);
      assert.ok(jvClose, `JV rate ${jvId} deve essere richiusa`);
      assert.equal(jvClose?.dateFrom, "2026-12-30");
      assert.equal(jvClose?.dateTo, "2027-01-01");
      assert.equal(jvClose?.values.stopSells, true);
      assert.equal(jvClose?.values.closed, true);
      assert.equal(jvClose?.values.availability, undefined);
    }
  });

  it("non riapre JV Suite se JVR BE è chiusa (av=0) o Madre ha bookable:false anche con Madre av=1", () => {
    const dates = ["2027-01-14", "2027-01-15"];
    const calendarItems = [
      {
        id: 960385, // JVL Mother (FPV active)
        days: dates.map((date) => ({ date, availability: 0, stopSells: true, closed: true })),
      },
      {
        id: 960387, // JVR Mother con av=1 ma bookable:false
        days: dates.map((date) => ({ date, availability: 1, stopSells: false, bookable: false })),
      },
      {
        id: 960427, // JVR BE chiusa (av=0, bookable:false)
        days: dates.map((date) => ({ date, availability: 0, bookable: false })),
      },
      {
        id: 960389, // JV Suite Mother rimasta aperta
        days: dates.map((date) => ({ date, availability: 1, stopSells: false, closed: false })),
      },
      {
        id: 960403, // JV BE rimasta aperta
        days: dates.map((date) => ({ date, availability: 1, stopSells: false, closed: false })),
      },
    ];

    const blocks = patchCalendarItemsForFreedTwinDates({
      activeJungleSource: "366879",
      twinKey: "jvl",
      checkInDate: "2027-01-14",
      checkOutDate: "2027-01-16",
      nonMirrorBookings: [],
      calendarItems,
      closedLocks: [],
    });

    for (const jvId of [960389, 960403]) {
      const jvClose = blocks.find((b) => b.room === jvId);
      assert.ok(jvClose, `JV rate ${jvId} deve essere richiusa se JVR BE è chiusa`);
      assert.equal(jvClose?.values.stopSells, true);
      assert.equal(jvClose?.values.closed, true);
    }
  });
});

describe("Frontend Octorate Grid — bookable=false e priorità BE", () => {
  it("contratto sorgente: octorate.ts rispetta bookable=false e non lascia che Madre aperta mascheri BE chiusa", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/booking/lib/octorate.ts"),
      "utf8"
    );
    assert.ok(
      src.includes("day.bookable === false"),
      "octorate.ts deve trattare bookable === false come non disponibile"
    );
    assert.ok(
      !src.includes("if (existing && isPrimaryBEItem(item) && existing.stopSell === false && isStopSell)"),
      "octorate.ts non deve impedire a Primary BE chiusa di sovrascrivere una Madre aperta"
    );
  });
});

describe("Blindatura radice anti-overbooking (7 falle backend/cache/sentinel/checkout)", () => {
  it("evaluateCalendarAvailabilityPure blocca un giorno con availability=1 ma bookable:false", () => {
    const res = evaluateCalendarAvailabilityPure({
      nights: ["2027-01-14", "2027-01-15"],
      motherItem: {
        id: 960387,
        days: [
          { date: "2027-01-14", availability: 1, price: 2690, bookable: false },
          { date: "2027-01-15", availability: 1, price: 2690 },
        ],
      },
      beItem: {
        id: 960427,
        days: [
          { date: "2027-01-14", availability: 1, price: 2690 },
          { date: "2027-01-15", availability: 1, price: 2690 },
        ],
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, "DATES_UNAVAILABLE");
    assert.deepEqual(res.unavailableDates, ["2027-01-14"]);
  });

  it("contratto sorgente: live-checker, jungle-mirror, cache, webhook, verify e sentinel sono blindati", () => {
    const liveCheckerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_helpers/octorate-live-checker.ts"),
      "utf8"
    );
    assert.ok(
      liveCheckerSrc.includes("day.bookable !== false") && liveCheckerSrc.includes("candidateMaps"),
      "octorate-live-checker.ts deve verificare bookable !== false e incrociare tutti i rate plan Madre+BE"
    );

    const mirrorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_helpers/octorate-jungle-mirror.ts"),
      "utf8"
    );
    assert.ok(
      mirrorSrc.includes("const succeeded = postRes.succeededItems > 0 && postRes.lastStatus >= 200 && postRes.lastStatus < 300;"),
      "reopenFreedTwinDatesOnActiveStructure deve verificare postRes.succeededItems > 0 e HTTP 2xx prima di patchare la cache"
    );

    const cacheSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_helpers/octorate-cache.ts"),
      "utf8"
    );
    assert.ok(
      cacheSrc.includes("options?: { replaceDay?: boolean }") &&
        cacheSrc.includes("resolveMotherRateIdForBe") &&
        cacheSrc.includes("resolveJungleSuitePeerIdsSameStructure"),
      "octorate-cache.ts deve supportare replaceDay e propagare disponibilità/chiusure Madre<->BE e JVL/JVR<->JV"
    );

    const webhookSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_handlers/octorate-webhook.ts"),
      "utf8"
    );
    assert.ok(
      webhookSrc.includes("const affectedTwinPair = getJungleTwinPairByRateId(affectedMotherId);") &&
        webhookSrc.includes("{ replaceDay: true }"),
      "octorate-webhook.ts deve rinfrescare le Jungle collegate in targeted-cal e usare replaceDay: true"
    );

    const verifySrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_handlers/verify.ts"),
      "utf8"
    );
    assert.ok(
      verifySrc.includes("getJungleTwinPairByRateId") && verifySrc.includes("JUNGLE_RATE_PAIRS"),
      "verify.ts deve espandere patchBookedRoomsInGridCache a Madre+BE e Suite JV/JVL/JVR"
    );

    const sentinelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "api/_handlers/resort-sentinel.ts"),
      "utf8"
    );
    assert.ok(
      sentinelSrc.includes("isDayOpenForHeal") &&
        sentinelSrc.includes("jvlBeDays") &&
        sentinelSrc.includes("beDay.bookable !== false"),
      "resort-sentinel.ts deve verificare bookable !== false e beDay prima di ogni auto-heal"
    );
  });
});
