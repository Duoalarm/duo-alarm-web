/* Scénář „Rezervace · volné sloty“ – modul Make Code.
   input: busy (výstup Free/Busy), duration (sekundy z Mapy.com routingu), origin, address, place, regions (názvy z regionalStructure oddělené |) */
if (!inServiceArea(input.regions)) {
  return { cors: corsOrigin(input.origin), status: 422, busyCount: 0, body: JSON.stringify({ ok: false, code: "out_of_area", place: String(input.place || "").replace(/^[,\s]+|[,\s]+$/g, ""), error: OUT_OF_AREA }) };
}
const now = Date.now();
const travel = travelMinutes(input.duration);
const busy = busyList(input.busy).concat(allDayBusy(input.allday1, input.allday2));
const slots = freeSlots(busy, travel, now);
const win = bookingWindow(now);
return {
  cors: corsOrigin(input.origin),
  status: 200,
  busyCount: busy.length,
  body: JSON.stringify({
    ok: true,
    travelMinutes: travel,
    place: String(input.place || "").replace(/^[,\s]+|[,\s]+$/g, ""), // adresa, kterou skutečně našel geokodér
    slotMinutes: CFG.slotMin,
    pick: CFG.slotsToPick,
    from: ymd(...win.first),
    to: ymd(...win.last),
    slots: slots.map((s) => isoLocal(s)),
  }),
};
