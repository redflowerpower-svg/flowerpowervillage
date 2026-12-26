import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  checkAndNotifyOverbookings,
  findOrphanActiveMirrors,
  isDirectBookingChannel,
  isSameGuestName,
} from "../../api/_helpers/overbooking-detector.js";
import { ALL_ACCOMMODATIONS_MAP } from "../../api/_helpers/octorate-catalog.js";

function createDedupMockSupabase() {
  return {
    from() {
      return {
        select() {
          return {
            eq(_col: string, key: string) {
              return {
                async maybeSingle() {
                  return { data: { id: key }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };
}

describe("Overbooking Detector (Anti Self-Collision & Filtri Stato)", () => {
  it("ignora oggetti prenotazione duplicati con lo stesso ID (zero auto-collisioni)", async () => {
    const duplicateBooking = {
      id: 124230946,
      status: "CONFIRMED",
      product: "421511",
      roomName: "Villa Penthouse",
      checkin: "2026-12-10T14:00:00Z",
      checkout: "2026-12-15T11:00:00Z",
      guestName: "Mario Rossi",
      channelName: "Booking.com",
    };

    const result = await checkAndNotifyOverbookings(
      [duplicateBooking, { ...duplicateBooking }],
      null,
      ALL_ACCOMMODATIONS_MAP
    );

    assert.equal(result.detected, 0);
    assert.equal(result.notified, 0);
  });

  it("esclude prenotazioni CANCELLED, NO_SHOW, EXPIRED e specchi [MIRROR_SYNC]", async () => {
    const active = {
      id: 800001,
      status: "CONFIRMED",
      product: "421511",
      roomName: "Villa Penthouse",
      checkin: "2026-12-10",
      checkout: "2026-12-15",
      guestName: "Active Guest",
    };

    const inactiveOrMirror = [
      { ...active, id: 800002, status: "CANCELLED" },
      { ...active, id: 800003, status: "NO_SHOW" },
      { ...active, id: 800004, status: "EXPIRED" },
      { ...active, id: 800005, status: "CONFIRMED", privateNotes: "[MIRROR_SYNC] Mirror block" },
    ];

    const result = await checkAndNotifyOverbookings(
      [active, ...inactiveOrMirror],
      null,
      ALL_ACCOMMODATIONS_MAP
    );

    assert.equal(result.detected, 0);
    assert.equal(result.notified, 0);
  });

  it("rileva correttamente un vero overbooking tra due prenotazioni attive distinte sullo stesso alloggio o su unità collegate", async () => {
    const mockSb = createDedupMockSupabase();

    const sameRoomRes = await checkAndNotifyOverbookings(
      [
        {
          id: 900001,
          status: "CONFIRMED",
          product: "421511",
          roomName: "Villa Penthouse",
          checkin: "2026-12-20",
          checkout: "2026-12-24",
          guestName: "Guest A",
        },
        {
          id: 900002,
          status: "CONFIRMED",
          product: "421511",
          roomName: "Villa Penthouse",
          checkin: "2026-12-22",
          checkout: "2026-12-26",
          guestName: "Guest B",
        },
      ],
      mockSb,
      ALL_ACCOMMODATIONS_MAP
    );

    assert.equal(sameRoomRes.detected, 1);
    assert.equal(sameRoomRes.notified, 0);

    const linkedRoomRes = await checkAndNotifyOverbookings(
      [
        {
          id: 900003,
          status: "CONFIRMED",
          product: "529773",
          roomName: "Jungle Villa",
          checkin: "2026-12-20",
          checkout: "2026-12-24",
          guestName: "Guest C",
        },
        {
          id: 900004,
          status: "CONFIRMED",
          product: "495795",
          roomName: "Jungle Villa Left",
          checkin: "2026-12-23",
          checkout: "2026-12-27",
          guestName: "Guest D",
        },
      ],
      mockSb,
      ALL_ACCOMMODATIONS_MAP
    );

    assert.equal(linkedRoomRes.detected, 1);
    assert.equal(linkedRoomRes.notified, 0);
  });

  it("isSameGuestName confronta nomi in ordine indipendente e ignora placeholder", () => {
    assert.equal(isSameGuestName("Dana Korandova", "Korandova Dana"), true);
    assert.equal(isSameGuestName("Dana Korandova", "Mario Rossi"), false);
    assert.equal(isSameGuestName("Ospite OTA", "Ospite OTA"), false);
    assert.equal(isSameGuestName("Guest", "Dana Korandova"), false);
  });

  it("isDirectBookingChannel distingue canali diretti (Octorate/Ksher) da Booking.com", () => {
    assert.equal(
      isDirectBookingChannel({ channelId: 142, channelName: "Booking" }),
      false
    );
    assert.equal(
      isDirectBookingChannel({
        channelId: 233,
        channelName: "Octorate",
        privateNotes: "Gateway & Session: Ksher - FPBK61906956",
      }),
      true
    );
  });

  it("findOrphanActiveMirrors rileva orig_cancelled e orig_missing ignorando specchi validi o cancellati", () => {
    const orphans = findOrphanActiveMirrors([
      {
        id: 1001,
        status: "CANCELLED",
        roomName: "JVR Main bnb-7d",
        checkin: "2027-02-05",
        checkout: "2027-02-17",
      },
      {
        id: 2001,
        status: "CONFIRMED",
        refer: "MIRROR-1001-abc",
        roomName: "JVR Main bnb-7d",
        guestName: "Dana Korandova",
        checkin: "2027-02-05",
        checkout: "2027-02-17",
        privateNotes: "[MIRROR_SYNC] Agency: Booking | Orig: 807324 #1001 (JVR Main bnb-7d)",
      },
      {
        id: 2002,
        status: "CONFIRMED",
        refer: "MIRROR-1002-xyz",
        roomName: "JVL Main",
        guestName: "Jane Doe",
        checkin: "2027-03-01",
        checkout: "2027-03-05",
        privateNotes: "[MIRROR_SYNC] Agency: Booking | Orig: 807324 #1002 (JVL Main)",
      },
      {
        id: 1003,
        status: "CONFIRMED",
        roomName: "JVR Main",
        checkin: "2027-03-10",
        checkout: "2027-03-12",
      },
      {
        id: 2003,
        status: "CONFIRMED",
        refer: "MIRROR-1003",
        roomName: "JVR Main",
        checkin: "2027-03-10",
        checkout: "2027-03-12",
        privateNotes: "[MIRROR_SYNC] Agency: Booking | Orig: 807324 #1003 (JVR Main)",
      },
      {
        id: 2004,
        status: "CANCELLED",
        refer: "MIRROR-1004",
        roomName: "JVR Main",
        checkin: "2027-03-15",
        checkout: "2027-03-18",
        privateNotes: "[MIRROR_SYNC] Agency: Booking | Orig: 807324 #1004 (JVR Main)",
      },
    ]);

    assert.equal(orphans.length, 2);
    const byId = new Map(orphans.map((o) => [o.mirrorId, o]));
    assert.equal(byId.get("2001")?.reason, "orig_cancelled");
    assert.equal(byId.get("2001")?.origId, "1001");
    assert.equal(byId.get("2002")?.reason, "orig_missing");
    assert.equal(byId.get("2002")?.origId, "1002");
  });

  it("checkAndNotifyOverbookings rileva collisione diretta vs OTA dello stesso ospite su JVR", async () => {
    const mockSb = createDedupMockSupabase();
    const res = await checkAndNotifyOverbookings(
      [
        {
          id: 125367120,
          status: "CONFIRMED",
          product: "496002",
          roomName: "JVR Main bnb-7d",
          channelId: 142,
          channelName: "Booking",
          checkin: "2027-02-05",
          checkout: "2027-02-17",
          guestName: "Dana Korandova",
          createTime: "2026-08-10T08:23:45Z",
        },
        {
          id: 131070344,
          status: "CONFIRMED",
          product: "960427",
          roomName: "JVR BE",
          channelId: 233,
          channelName: "Octorate",
          checkin: "2027-02-05",
          checkout: "2027-02-17",
          guestName: "Korandova Dana",
          createTime: "2026-12-21T14:35:25Z",
          privateNotes: "Gateway & Session: Ksher - FPBK61906956",
        },
      ],
      mockSb,
      ALL_ACCOMMODATIONS_MAP
    );

    assert.equal(res.detected, 1);
    assert.equal(res.notified, 0);
  });
});
