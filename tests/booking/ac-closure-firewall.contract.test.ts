import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  AGODA_BUNGALOW_AC_IDS,
  AGODA_HUBITAT_R1_R4_AC_IDS,
  PERMANENTLY_CLOSED_AC_RATE_IDS,
  REAL_AIRBNB_AC_RATE_IDS,
  REAL_PRODUCTS_BY_PLAN,
  TEST_PRODUCTS_BY_PLAN,
  buildAcHardCloseValues,
  isRateIdForbiddenToOpenOnDate,
  splitPayloadIntoAcWaves,
  validateRestrictionWritePayload,
} from "../../api/_helpers/octorate-catalog.js";
import { ACCOMMODATION_DISABLED_DERIVED_RATES } from "../../api/_helpers/octorate-auto-shield.js";
import { ALL_OCTORATE_PRODUCT_IDS, LOCKABLE_ROOMS } from "../../api/_helpers/octorate-closed-room-lock.js";
import { getOctorateStructureByRoomId } from "../../api/_helpers/octorate-structures.js";

describe("Firewall & Blindatura Permanente Pacchetti AC (FPV / Jungle / Hubitat)", () => {
  const HUBITAT_35_NON_AGODA_AC_IDS = [
    // Room 1
    331976, 331977, 916818, 916402, 421505,
    // Room 2
    331966, 331967, 332119, 332134, 421506,
    // Room 3
    331968, 331969, 332121, 332136, 421507,
    // Room 4
    331970, 331971, 332123, 332138, 421508,
    // Room 5
    331972, 331973, 332125, 332140, 421509,
    // Lodge 1
    331974, 422157, 332129, 332142, 421510,
    // Lodge 2
    916114, 916105, 916829, 916830, 916104,
  ];

  it("include tutti i 35 AC di Hubitat + tutti gli AC di FPV e Jungle Villas in PERMANENTLY_CLOSED_AC_RATE_IDS", () => {
    for (const id of HUBITAT_35_NON_AGODA_AC_IDS) {
      assert.ok(
        PERMANENTLY_CLOSED_AC_RATE_IDS.has(id),
        `Hubitat AC ID ${id} deve essere presente in PERMANENTLY_CLOSED_AC_RATE_IDS`
      );
    }

    for (const plan of ["ac_7d", "ac_14d", "ac_bnb_7d", "ac_bnb_14d", "airbnb_ac"] as const) {
      for (const id of REAL_PRODUCTS_BY_PLAN[plan] || []) {
        assert.ok(
          PERMANENTLY_CLOSED_AC_RATE_IDS.has(id),
          `Piano ${plan} ID ${id} deve essere presente in PERMANENTLY_CLOSED_AC_RATE_IDS`
        );
      }
    }

    // I 6 Agoda Bungalow AC stagionali NON devono finire nella lista permanente
    for (const id of AGODA_BUNGALOW_AC_IDS) {
      assert.equal(
        PERMANENTLY_CLOSED_AC_RATE_IDS.has(id),
        false,
        `Agoda Bungalow AC ${id} è ammesso in High Season e non deve essere in PERMANENTLY_CLOSED_AC_RATE_IDS`
      );
    }
  });

  it("blocca apertura su piani AC permanenti (inclusi Bungalow Agoda) e autorizza solo Room 1-5 AGD AC fino al 31 Maggio", () => {
    // Permanenti sempre vietati
    assert.equal(isRateIdForbiddenToOpenOnDate(916818, "2026-12-02"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(916402, "2027-01-15"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(916114, "2027-04-10"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(421505, "2027-02-01"), true);

    // Bungalow Agoda AC (921878, 921880, 921882): ora sempre vietati su qualsiasi data
    assert.equal(isRateIdForbiddenToOpenOnDate(921878, "2026-12-15"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(921878, "2026-12-16"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(921880, "2027-02-15"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(921882, "2027-03-31"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(921882, "2027-04-01"), true);

    // Uniche 10 tariffe Agoda AC autorizzate: Room 1-5 (fino al 2027-05-31)
    assert.equal(AGODA_HUBITAT_R1_R4_AC_IDS.has(971333), true);
    assert.equal(AGODA_HUBITAT_R1_R4_AC_IDS.has(971369), true);
    assert.equal(AGODA_HUBITAT_R1_R4_AC_IDS.has(971370), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(971333, "2026-12-16"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(971342, "2027-02-15"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(971333, "2027-05-31"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(971333, "2027-06-01"), true);
    assert.equal(isRateIdForbiddenToOpenOnDate(971369, "2026-12-16"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(971369, "2027-05-31"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(971369, "2027-06-01"), true);

    // Piani Fan normali e Fake Bungalows di test restano liberi
    assert.equal(isRateIdForbiddenToOpenOnDate(REAL_PRODUCTS_BY_PLAN.be[0], "2027-01-15"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(REAL_PRODUCTS_BY_PLAN.airbnb[0], "2027-01-15"), false);
    assert.equal(isRateIdForbiddenToOpenOnDate(TEST_PRODUCTS_BY_PLAN.ac_7d[0], "2027-01-15"), false);
  });

  it("validateRestrictionWritePayload blocca qualsiasi tentativo di stopSells: false su tariffe AC protette", () => {
    const blockedRes = validateRestrictionWritePayload([
      {
        room: 916818,
        dateFrom: "2026-12-02",
        dateTo: "2027-10-31",
        values: { stopSells: false, closed: false },
      },
    ]);
    assert.equal(blockedRes.ok, false);
    if (!blockedRes.ok) {
      assert.equal(blockedRes.violations.length, 1);
      assert.equal(blockedRes.violations[0].room, 916818);
    }

    const blockedAgodaOutOfSeason = validateRestrictionWritePayload([
      {
        room: 921880,
        dateFrom: "2026-12-10",
        dateTo: "2027-01-10",
        values: { stopSells: false, closed: false },
      },
    ]);
    assert.equal(blockedAgodaOutOfSeason.ok, false);

    const blockedR1PostMay = validateRestrictionWritePayload([
      {
        room: 971333,
        dateFrom: "2027-06-01",
        dateTo: "2027-06-10",
        values: { stopSells: false, closed: false },
      },
    ]);
    assert.equal(blockedR1PostMay.ok, false);

    // Consentiti: chiusura totale su AC e apertura su piani Fan / Room 1-4 AGD AC fino al 31 Maggio
    const allowedRes = validateRestrictionWritePayload([
      {
        room: 916818,
        dateFrom: "2026-12-02",
        dateTo: "2027-10-31",
        values: buildAcHardCloseValues(),
      },
      {
        room: 971333,
        dateFrom: "2026-12-16",
        dateTo: "2027-05-31",
        values: { stopSells: false, closed: false },
      },
      {
        room: 449678,
        dateFrom: "2026-12-02",
        dateTo: "2027-04-30",
        values: { stopSells: false, closed: false },
      },
    ]);
    assert.equal(allowedRes.ok, true);
  });

  it("ordina sempre Wave 1 (Livello 1) prima di Wave 2 (Livello 2 AMR) e copre tutti gli AirBnB AC reali", () => {
    const { wave1, wave2 } = splitPayloadIntoAcWaves([
      { room: 916818, label: "R1 AC bnb-7d" },
      { room: 916114, label: "Lodge 2 AC7d" },
      { room: 916104, label: "Lodge 2 AC AirBnB" },
      { room: 331976, label: "R1 AC7d" },
      { room: 916830, label: "Lodge 2 AC bnb-14d" },
    ]);

    assert.deepEqual(
      wave1.map((x) => x.room),
      [916114, 331976]
    );
    assert.deepEqual(
      wave2.map((x) => x.room),
      [916818, 916104, 916830]
    );

    assert.ok(REAL_AIRBNB_AC_RATE_IDS.includes(916104));
    assert.ok(REAL_AIRBNB_AC_RATE_IDS.includes(421505));
    assert.ok(REAL_AIRBNB_AC_RATE_IDS.includes(960410));
  });

  it("completa Auto-Shield, Blindatura Perpetua e Routing Struttura per tutto Hubitat (619403)", () => {
    // Lodge 1 & Lodge 2 completi in Auto-Shield
    assert.ok(ACCOMMODATION_DISABLED_DERIVED_RATES.lodge1.includes(332129));
    assert.ok(ACCOMMODATION_DISABLED_DERIVED_RATES.lodge1.includes(421510));
    assert.ok(ACCOMMODATION_DISABLED_DERIVED_RATES.lodge2.includes(916104));

    // Nessuno dei 6 Agoda Bungalow AC stagionali dentro ACCOMMODATION_DISABLED_DERIVED_RATES
    const allShielded = new Set(Object.values(ACCOMMODATION_DISABLED_DERIVED_RATES).flat());
    for (const id of AGODA_BUNGALOW_AC_IDS) {
      assert.equal(allShielded.has(id), false);
    }

    // Tutti i 182 prodotti Hubitat (91 su 619403 + 91 gemelli clonati su 366879) inclusi nella chiusura perpetua post-stagione
    const hubitatLockRooms = LOCKABLE_ROOMS.filter((r) =>
      ["r1", "r2", "r3", "r4", "r5", "lodge1", "lodge2"].includes(r.roomKey)
    );
    const hubitatProductIds = hubitatLockRooms.flatMap((r) => r.productIds);
    assert.equal(hubitatProductIds.length, 182);
    const perpetualSet = new Set(ALL_OCTORATE_PRODUCT_IDS);
    for (const id of hubitatProductIds) {
      assert.ok(perpetualSet.has(id), `Hubitat product ID ${id} mancante in ALL_OCTORATE_PRODUCT_IDS`);
    }

    // Room 1 ID reali su Hubitat (619403) e Internal Room AirBnB (297027) su FPV (366879)
    for (const r1Id of [331976, 916818, 331977, 916402, 297033]) {
      assert.equal(getOctorateStructureByRoomId(r1Id).id, "619403");
    }
    assert.equal(getOctorateStructureByRoomId(297027).id, "366879");
  });
});
