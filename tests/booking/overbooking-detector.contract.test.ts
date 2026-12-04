import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkAndNotifyOverbookings } from "../../api/_helpers/overbooking-detector.js";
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
});
