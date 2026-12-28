#!/usr/bin/env node
/**
 * Unit tests for Accounting Flower Power Village pure calculation engine.
 * Bundles src/admin/accounting/lib/accounting-village/engine.ts in memory with esbuild.
 */
import assert from "node:assert/strict";
import esbuild from "esbuild";

const bundle = await esbuild.build({
  entryPoints: ["src/admin/accounting/lib/accounting-village/engine.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const code = bundle.outputFiles[0].text;
const engine = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

const constBundle = await esbuild.build({
  entryPoints: ["src/admin/accounting/lib/accounting-village/constants.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const constants = await import(`data:text/javascript;base64,${Buffer.from(constBundle.outputFiles[0].text).toString("base64")}`);

const config = constants.createDefaultSeasonConfig("2025-26");

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

// 1. Season helpers
test("season boundaries NOV..OCT", () => {
  assert.equal(constants.getSeasonForDate("2025-11-01"), "2025-26");
  assert.equal(constants.getSeasonForDate("2025-12-31"), "2025-26");
  assert.equal(constants.getSeasonForDate("2026-01-01"), "2025-26");
  assert.equal(constants.getSeasonForDate("2026-10-31"), "2025-26");
  assert.equal(constants.getSeasonForDate("2026-11-01"), "2026-27");
  assert.equal(constants.getSeasonMonths("2025-26").length, 12);
  assert.equal(constants.getSeasonMonths("2025-26")[0].period, "2025-11");
  assert.equal(constants.getSeasonMonths("2025-26")[11].period, "2026-10");
  assert.equal(constants.formatInvoiceNumber("2026-10"), "0010/26");
  assert.equal(constants.getBuddhistYear("2026-10"), 2569);
});

// 2. Room parsing & channel normalization
test("parseOctorateRoomInfo recognizes all 3 structures + AC + bnb + 14d", () => {
  const red = engine.parseOctorateRoomInfo("Red Bungalow AC bnb 14d", 3);
  assert.deepEqual(red, {
    structure: "FP",
    roomCode: "RED",
    ratePlan: "14d",
    hasAc: true,
    breakfastPax: 3,
    recognized: true,
  });

  const jvr = engine.parseOctorateRoomInfo("Jungle Villa Right", 4);
  assert.equal(jvr.structure, "JV");
  assert.equal(jvr.roomCode, "JVR");
  assert.equal(jvr.recognized, true);

  const jvl = engine.parseOctorateRoomInfo("Jungle Villa Left", 2);
  assert.equal(jvl.roomCode, "JVL");

  const r3 = engine.parseOctorateRoomInfo("Room 3 AC", 2);
  assert.equal(r3.structure, "GH");
  assert.equal(r3.roomCode, "ROOM 3");
  assert.equal(r3.hasAc, true);

  const l1 = engine.parseOctorateRoomInfo("Lodge 1", 2);
  assert.equal(l1.structure, "GH");
  assert.equal(l1.roomCode, "LODGE 1");

  const pl = engine.parseOctorateRoomInfo("Peace & Love Villa", 2);
  assert.equal(pl.structure, "JV");
  assert.equal(pl.roomCode, "P&L");

  assert.equal(engine.normalizeOctorateChannel("autosubmit_manual"), "private");
  assert.equal(engine.normalizeOctorateChannel("octoevo"), "website");
  assert.equal(engine.normalizeOctorateChannel("booking_xml"), "booking");
  assert.equal(engine.normalizeOctorateChannel("agoda_ycs5"), "agoda");
  assert.equal(engine.normalizeOctorateChannel("Airbnb"), "airbnb");
  assert.equal(engine.normalizeOctorateChannel("C-Trip"), "ctrip");
});

// 3. OTA financials — all 7 channels & Excel bugs fixed
test("computeBookingFinancials fixes AC sign bug and channel-specific commissions", () => {
  // Booking.com: gross=8750, 5 nights, 2 bkf pax, AC=true, comm=17.2%
  // grsGain = 8750 * 0.828 = 7245
  // bkfGross = 5 * 2 * 180 = 1800, acGross = 5 * 1 * 180 = 900 -> extras = 2700
  // netGain = 7245 - 2700 * 0.828 = 7245 - 2235.6 = 5009.4 (old Excel buggy AC gave 4699.8!)
  const b = engine.computeBookingFinancials(
    {
      structure: "FP",
      channel: "booking",
      checkIn: "2025-11-01",
      checkOut: "2025-11-06",
      octorateAmount: 8750,
      breakfastPax: 2,
      hasAc: true,
    },
    config
  );
  assert.equal(b.nights, 5);
  assert.equal(b.grsGain, 7245);
  assert.equal(b.netGain, 5009.4);
  assert.equal(b.roomDailyRate, 1210);

  // Agoda: uses 18% own commission (not Booking 17.2%!)
  const g = engine.computeBookingFinancials(
    {
      structure: "FP",
      channel: "agoda",
      checkIn: "2025-11-01",
      checkOut: "2025-11-03",
      octorateAmount: 2000,
      breakfastPax: 2,
      hasAc: false,
    },
    config
  );
  assert.equal(g.commissionPct, 18);
  assert.equal(g.grossAmount, 2360); // 2000 * 1.18
  // bkf = 2 * 2 * 180 = 720, net = 2000 - 720 * 0.82 = 1409.6
  assert.equal(g.netGain, 1409.6);

  // Airbnb: uses 15% own commission (not Agoda 18%!)
  const a = engine.computeBookingFinancials(
    {
      structure: "JV",
      channel: "airbnb",
      checkIn: "2025-11-01",
      checkOut: "2025-11-03",
      octorateAmount: 4000,
      breakfastPax: 0,
      hasAc: false,
    },
    config
  );
  assert.equal(a.grossAmount, 4600); // 4000 * 1.15
  assert.equal(a.netGain, 4000);

  // Website with AC: preserves AC deduction with 0% commission!
  const w = engine.computeBookingFinancials(
    {
      structure: "FP",
      channel: "website",
      checkIn: "2025-11-01",
      checkOut: "2025-11-03",
      octorateAmount: 3000,
      breakfastPax: 0,
      hasAc: true,
    },
    config
  );
  assert.equal(w.acGross, 360);
  assert.equal(w.netGain, 2640); // 3000 - 360 * 1.0

  // Private JV with FPV note -> excluded from Wee
  const p = engine.computeBookingFinancials(
    {
      structure: "JV",
      channel: "private",
      checkIn: "2025-11-01",
      checkOut: "2025-11-05",
      octorateAmount: 10000,
      breakfastPax: 0,
      hasAc: false,
      notes: "FPV owner stay",
    },
    config
  );
  assert.equal(p.excludeFromWee, true);
  assert.equal(p.netGain, 10000);
});

// 4. Multi-month pro-rata split ("cavalli") — 2 months and >2 months cross-year
test("splitBookingAcrossMonths handles 3+ months cross-year with exact penny sum", () => {
  const b = {
    id: "test-long",
    season: "2025-26",
    structure: "FP",
    roomCode: "PEN",
    checkIn: "2025-12-28",
    checkOut: "2026-03-05", // 4 (Dec) + 31 (Jan) + 28 (Feb) + 4 (Mar) = 67 nights
    nights: 67,
    channel: "private",
    ratePlan: "",
    breakfastPax: 0,
    hasAc: false,
    extraBed: 0,
    pax: 2,
    octorateAmount: 100000,
    grossAmount: 100000,
    netGain: 100000,
    commissionPct: 0,
    bookingCode: "LONG1",
    guestName: "Test Guest",
    country: "IT",
    notes: "",
    excludeFromWee: false,
    source: "test",
    manualOverride: false,
  };
  const allocs = engine.splitBookingAcrossMonths(b);
  assert.equal(allocs.length, 4);
  assert.deepEqual(
    allocs.map((x) => [x.period, x.nightsInMonth]),
    [
      ["2025-12", 4],
      ["2026-01", 31],
      ["2026-02", 28],
      ["2026-03", 4],
    ]
  );
  const sumNights = allocs.reduce((s, x) => s + x.nightsInMonth, 0);
  const sumNet = engine.round2(allocs.reduce((s, x) => s + x.proRataNetGain, 0));
  assert.equal(sumNights, 67);
  assert.equal(sumNet, 100000);
});

// 5. Energy 17 meters — fixes Pool Baht-vs-kWh bug & detects drops
test("computeEnergyMonth sums JV + Garden + Pool in kWh (never Baht!)", () => {
  const prev = {
    period: "2025-11",
    season: "2025-26",
    readingDate: "2025-11-01",
    isBaseline: true,
    meters: {
      ...constants.createEmptyEnergyMeters(),
      energyJv: 7344,
      gardenJv: 630,
      pool: 2095,
      ice: 1621,
      shop: 703,
      shopFridge: 8628,
      public1: 44978,
      public2: 5007,
      yoga: 110,
      inverter1: 711,
      inverter2: 4576,
      inverter3: 1810,
      inverter4: 1405,
      inputInverter: 582,
    },
  };
  const curr = {
    period: "2025-12",
    season: "2025-26",
    readingDate: "2025-12-01",
    isBaseline: false,
    meters: {
      ...constants.createEmptyEnergyMeters(),
      energyJv: 7647, // +303 kWh
      gardenJv: 641, // +11 kWh
      pool: 2170, // +75 kWh
      ice: 1626, // +5 kWh
      shop: 771, // +68 kWh
      shopFridge: 8830, // +202 kWh
      public1: 46201, // +1223 kWh
      public2: 5317, // +310 kWh
      yoga: 120, // +10 kWh
      inverter1: 775,
      inverter2: 4610,
      inverter3: 1948,
      inverter4: 1551, // +382 total solar
      inputInverter: 600, // +18 kWh
    },
  };
  const e = engine.computeEnergyMonth(curr, prev, config);
  assert.equal(e.jvBaseUnits, 303);
  assert.equal(e.gardenJvUnits, 11);
  assert.equal(e.poolUnits, 75);
  assert.equal(e.jvTotalUnits, 389); // NOT 1919 like buggy Excel!
  assert.equal(e.jvTotalCost, engine.round2(389 * 21.4)); // 8324.60 NOT 41066.60!
  assert.equal(e.realSolarUnits, 162); // 382 - 202 - 18
  assert.equal(e.iceUnits, 5);
  assert.equal(e.warnings.length, 0);

  // Drop detection warning
  const dropped = { ...curr, meters: { ...curr.meters, public1: 100 } };
  const eWarn = engine.computeEnergyMonth(dropped, prev, config);
  assert.equal(eWarn.public1Units, 0);
  assert.equal(eWarn.warnings.length, 1);
});

// 6. Partner invoices (PON, WEE, SPA) & balance integrity
test("PON, WEE, SPA invoices and SeasonBalance fix all legacy bugs", () => {
  const daily = [
    {
      entryDate: "2025-11-10",
      season: "2025-26",
      period: "2025-11",
      restaurant: { incomeFp: 10000, nBnbFp: 2, costs: 1000, outCosts: 2000, help: 0, nFoodStaff: 5, foodShop: 500 },
      extra: { laundry: 1000, motorbike: 500, tickets: 300, ganjaIn: 400, ganjaOut: 100, tukTuk: 0, ac: 400 },
      activities: { massage: 2000 },
      market: { income: 0, costs: 0, outCost: 0 },
    },
    {
      entryDate: "2026-06-10",
      season: "2025-26",
      period: "2026-06",
      restaurant: { incomeFp: 5000 },
      extra: {},
      activities: {},
      market: {},
    },
  ];
  const costs = [
    { id: "c1", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "ORDINARY", description: "Parcels", amount: 500 },
    { id: "c2", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "COSTS-JV", description: "JV fix", amount: 2000 },
    { id: "c3", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "COSTS-SPA", description: "SPA fix", amount: 1000 },
    { id: "c4", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "WATER", description: "Public Water", amount: 2000 }, // 100 units @ 20
    { id: "c5", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "TRSFR-OUT-WEE", description: "Bank", amount: 1000 },
    { id: "c6", season: "2025-26", period: "2025-11", entryDate: "2025-11-05", code: "TRSFR-IN-SPA", description: "SPA", amount: 3000 },
  ];
  const salaries = [
    { period: "2025-11", staffId: "s1", season: "2025-26", staffName: "A", department: "FP", amount: 10000, loan: 0, statusNote: "" },
    { period: "2025-11", staffId: "s2", season: "2025-26", staffName: "YANPHAY", department: "JV", amount: 10000, loan: 0, statusNote: "" },
    { period: "2025-11", staffId: "s3", season: "2025-26", staffName: "VAL", department: "SPA", amount: 4000, loan: 0, statusNote: "" },
    { period: "2026-06", staffId: "s1", season: "2025-26", staffName: "A", department: "FP", amount: 5000, loan: 0, statusNote: "" },
  ];
  const bookings = [
    {
      id: "b1", season: "2025-26", structure: "FP", roomCode: "RED", checkIn: "2025-11-01", checkOut: "2025-11-05",
      nights: 4, channel: "private", ratePlan: "", breakfastPax: 0, hasAc: false, extraBed: 0, pax: 2,
      octorateAmount: 10000, grossAmount: 10000, netGain: 10000, commissionPct: 0, bookingCode: "FP1",
      guestName: "G1", country: "IT", notes: "", excludeFromWee: false, source: "test", manualOverride: false,
    },
    {
      id: "b2", season: "2025-26", structure: "JV", roomCode: "JV", checkIn: "2025-11-01", checkOut: "2025-11-05",
      nights: 4, channel: "private", ratePlan: "", breakfastPax: 0, hasAc: false, extraBed: 0, pax: 2,
      octorateAmount: 20000, grossAmount: 20000, netGain: 20000, commissionPct: 0, bookingCode: "JV1",
      guestName: "G2", country: "DE", notes: "", excludeFromWee: false, source: "test", manualOverride: false,
    },
    {
      id: "b3", season: "2025-26", structure: "JV", roomCode: "P&L", checkIn: "2025-11-02", checkOut: "2025-11-04",
      nights: 2, channel: "private", ratePlan: "", breakfastPax: 0, hasAc: false, extraBed: 0, pax: 2,
      octorateAmount: 5000, grossAmount: 5000, netGain: 5000, commissionPct: 0, bookingCode: "JV2",
      guestName: "Owner", country: "IT", notes: "FPV private", excludeFromWee: true, source: "test", manualOverride: false,
    },
  ];
  const novTotals = engine.computeMonthlySectionTotals("2025-11", daily, costs, salaries, config);
  const fakeEnergy = {
    period: "2025-11", kwhCost: 21.4, totSolarCurrent: 0, genUnits: 0, genCost: 0, solarUnits: 0,
    shopFridgeUnits: 100, shopUnits: 20, inputInverterUnits: 0, realSolarUnits: 0, solarSavedBaht: 0,
    public1Units: 100, public1Cost: 2140, ghSolarPublicUnits: 0, jvBaseUnits: 50, gardenJvUnits: 10,
    poolUnits: 40, jvTotalUnits: 100, jvTotalCost: 2140, iceUnits: 10, iceCost: 214, public2Units: 0,
    public2Cost: 0, yogaUnits: 0, yogaCost: 0, saunaUnits: 0, saunaCost: 0, houseSpaUnits: 0,
    houseSpaCost: 0, public2FpNetCost: 0, totalUnitsForPon: 200, totalCostForPon: 4280, warnings: [],
  };

  // PON: extra = laundry(1000)+moto(500)+tickets(300)+ganjaGain(300) = 2100 (NO double tickets!)
  const pon = engine.computePonInvoice({
    period: "2025-11", season: "2025-26", sectionTotals: novTotals, fpRoomNetGain: 10000, energy: fakeEnergy, config,
  });
  assert.equal(pon.incomes.extra, 2100);
  assert.equal(pon.incomes.restaurant, 7000); // 10000 - 1000 - 2000
  assert.equal(pon.costs.salaryNet, 19680); // 24000 * 0.82
  assert.equal(pon.costs.ordinaryPlusFoodStaff, 1000); // 500 + 5*100

  // WEE: excludes b3 (FPV note) -> roomsRentalFull = 20000, 50% = 10000
  const wee = engine.computeWeeInvoice({
    period: "2025-11", season: "2025-26", bookings, sectionTotals: novTotals, energy: fakeEnergy, config, openingCashBalance: -10000,
  });
  assert.equal(wee.details.length, 1);
  assert.equal(wee.roomsRentalShare, 10000);
  assert.equal(wee.costs.salaryShare, 5000);
  assert.equal(wee.costs.electricityUnitsShare, 50);
  assert.equal(wee.costs.waterUnitsShare, 20); // 100 * 20%
  assert.equal(wee.costs.waterCost, 400);
  assert.equal(wee.costs.ordinaryShare, 1000);
  assert.equal(wee.closingCashBalance, engine.round2(-10000 + wee.totalNetGain - 1000));

  // SPA: water 10% uses WATER (100 units -> 10 units -> 200 ฿), NOT Shop kWh (20 units)!
  const spa = engine.computeSpaInvoice({
    period: "2025-11", season: "2025-26", sectionTotals: novTotals, energy: fakeEnergy, config, openingCashBalance: -5000,
  });
  assert.equal(spa.costs.waterUnitsFull, 100);
  assert.equal(spa.costs.waterCost, 200);
  assert.equal(spa.costs.salaryShare, 1000); // 4000 * 25%
  assert.equal(spa.costs.iceCost50, 107); // 5 * 21.4
  assert.equal(spa.costs.fridgeNetCost, 2033); // 100*21.4 - 107
  assert.equal(spa.costs.shopCost50, 214); // 10 * 21.4
  assert.equal(spa.costs.foodShare, 500);
  assert.equal(spa.costs.ordinaryShare, 500);
  assert.equal(spa.costs.total, 4447); // 1000 + 200 + 214 + 2033 + 500 + 500
  assert.equal(spa.closingCashBalance, engine.round2(-5000 - 4447 + 3000));

  // BALANCE: Salary High=24000, Low=5000, Year=29000 (NOT 34000!) & COSTS-JV counted ONCE at 50% (1000)!
  const bal = engine.computeSeasonBalance("2025-26", bookings, daily, costs, salaries, config);
  assert.equal(bal.high.costs.salaryTotal, 24000);
  assert.equal(bal.low.costs.salaryTotal, 5000);
  assert.equal(bal.year.costs.salaryTotal, 29000);
  assert.equal(bal.year.costs.costsJvHalf, 1000);
  assert.equal(bal.year.accommodations.fp, 10000);
  assert.equal(bal.year.accommodations.jvHalf, 12500); // (20000+5000)/2

  // Sheet b detail lists (costItems & transferItems) + SPA legacy items mode
  const weeWithDetail = engine.computeWeeInvoice({
    period: "2025-11",
    season: "2025-26",
    bookings,
    sectionTotals: novTotals,
    energy: fakeEnergy,
    config,
    openingCashBalance: -10000,
    monthlyCosts: costs,
    monthlySalaries: salaries,
  });
  assert.equal(weeWithDetail.costItems.length, 2); // COSTS-JV + salary YANPHAY
  assert.equal(weeWithDetail.costItems[0].date, "05/11/2025");
  assert.equal(weeWithDetail.costItems[1].description, "Salary 100% YANPHAY");
  assert.equal(weeWithDetail.transferItems.length, 1);
  assert.equal(weeWithDetail.transferItems[0].direction, "out");
  assert.equal(weeWithDetail.transferItems[0].amount, -1000);

  const legacyConfig = {
    ...config,
    partnerRules: { ...config.partnerRules, spaIncludeLegacyItems: true },
  };
  const legacyEnergy = { ...fakeEnergy, yogaUnits: 20, saunaUnits: 10 };
  const legacyCosts = [
    ...costs,
    { id: "c7", season: "2025-26", period: "2025-11", entryDate: "2025-11-12", code: "DEV-SPA", description: "Deck repair", amount: 2000 },
  ];
  const legacyTotals = engine.computeMonthlySectionTotals("2025-11", daily, legacyCosts, salaries, legacyConfig);
  const spaLegacy = engine.computeSpaInvoice({
    period: "2025-11",
    season: "2025-26",
    sectionTotals: legacyTotals,
    energy: legacyEnergy,
    config: legacyConfig,
    openingCashBalance: -5000,
    monthlyCosts: legacyCosts,
    monthlySalaries: salaries,
  });
  assert.equal(spaLegacy.incomes.activities, 2000);
  assert.equal(spaLegacy.incomes.total, 2000);
  assert.equal(spaLegacy.costs.yogaSaunaUnitsShare, 15); // (20+10)*0.5
  assert.equal(spaLegacy.costs.yogaSaunaCost50, 321); // 15 * 21.4
  assert.equal(spaLegacy.costs.constructionShare, 1000); // 2000 * 0.5
  assert.equal(spaLegacy.gainWithoutConstructions, engine.round2(spaLegacy.totalNetGain + 1000));
  assert.equal(spaLegacy.costItems.length, 4); // COSTS-SPA + DEV-SPA + Salary VAL + ENERGY ICE 50%
  assert.equal(spaLegacy.transferItems.length, 1);
  assert.equal(spaLegacy.transferItems[0].direction, "in");
  assert.equal(spaLegacy.transferItems[0].amount, 3000);

  // Red-cells monthly adjustments (PON & WEE)
  const ponAdj = engine.computePonInvoice({
    period: "2025-11",
    season: "2025-26",
    sectionTotals: novTotals,
    fpRoomNetGain: 10000,
    energy: fakeEnergy,
    config,
    adjustments: {
      bungalowsCutPct: 50,
      restaurantCutPct: 20,
      extraCostAmount: 1000,
    },
  });
  assert.equal(ponAdj.rawIncomes.bungalowsFp, 10000);
  assert.equal(ponAdj.incomes.bungalowsFp, 5000);
  assert.equal(ponAdj.incomes.restaurant, 5600); // 7000 * 0.8
  assert.equal(ponAdj.costs.ordinaryPlusFoodStaff, 2000); // 500 + 500 + 1000

  const weeAdj = engine.computeWeeInvoice({
    period: "2025-11",
    season: "2025-26",
    bookings,
    sectionTotals: novTotals,
    energy: fakeEnergy,
    config,
    openingCashBalance: 0,
    adjustments: { roomsDiscountPct: 25 },
  });
  assert.equal(weeAdj.invoiceDiscountPct, 25);
  assert.equal(weeAdj.roomsRentalFull, 15000); // 20000 * 0.75
  assert.equal(weeAdj.roomsRentalShare, 7500);
});

console.log(`\nALL ${passed} TESTS PASSED.`);
