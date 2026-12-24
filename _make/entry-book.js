/* Scénář „Rezervace · vytvoření“ – 2. modul Make Code: ověření volna a příprava události a e-mailů.
   input: busy, duration, distance, name, email, phone, address, note, slots, origin, regions */
if (!inServiceArea(input.regions)) {
  return { ok: false, cors: corsOrigin(input.origin), status: 422, body: JSON.stringify({ ok: false, code: "out_of_area", error: OUT_OF_AREA }) };
}
// adresa musí být konkrétní dům (typ regional.address z geokódování Mapy.com), ne jen ulice/obec
if (input.geotype && input.geotype !== "regional.address") {
  return { ok: false, cors: corsOrigin(input.origin), status: 422, body: JSON.stringify({ ok: false, code: "no_house_number", error: NO_NUMBER }) };
}
const now = Date.now();
const travel = travelMinutes(input.duration);
const km = Math.round((+input.distance || 0) / 100) / 10;
const busy = busyList(input.busy).concat(allDayBusy(input.allday1, input.allday2));
const free = new Set(freeSlots(busy, travel, now));
const starts = parseSlots(input.slots);
const cors = corsOrigin(input.origin);

const taken = starts.filter((s) => !free.has(s));
if (!starts.length || taken.length) {
  return {
    ok: false, cors, status: 409,
    body: JSON.stringify({
      ok: false,
      code: "slot_taken",
      error: taken.length
        ? `Termín ${taken.map((s) => `${dateCz(s)} v ${hm(s)}`).join(" a ")} už není volný (nebo se do něj kvůli dojezdu na vaši adresu nevejdeme). Vyberte prosím jiný.`
        : "Vybrané termíny se nepodařilo ověřit. Zkuste to prosím znovu.",
    }),
  };
}

const name = input.name, address = input.address, phone = input.phone, email = input.email, note = input.note || "";
const blocks = blocksFor(starts, travel);
const slotEnd = (s) => s + CFG.slotMin * 60000;
const slotText = (s) => `${dateCz(s)}, ${hm(s)}–${hm(slotEnd(s))}`;
const visitLines = blocks.map((b) => {
  const first = b.slots[0], last = b.slots[b.slots.length - 1];
  return { date: dateCz(first), arrival: hm(first), from: hm(first), to: hm(slotEnd(last)), b };
});

const events = blocks.map((b, i) => {
  const first = b.slots[0], last = b.slots[b.slots.length - 1];
  return {
    start: isoLocal(b.start),
    end: isoLocal(b.end),
    summary: `${name} – ${address}`,
    description: [
      `Rezervace z webu duoalarm.cz${blocks.length > 1 ? ` (návštěva ${i + 1} z ${blocks.length})` : ""}`,
      "",
      `Předpokládaný příjezd technika: ${hm(first)}`,
      `Práce: ${hm(first)}–${hm(slotEnd(last))}`,
      `Dojezd: ${travel} min tam + ${travel} min zpět (${km} km jedna cesta z ${CFG.base})`,
      `Rezerva: ${CFG.bufferMin} min před i po`,
      `Blok v kalendáři: ${hm(b.start)}–${hm(b.end)} (odjezd nejpozději ${hm(first - travel * 60000)})`,
      "",
      `Zákazník: ${name}`,
      `Telefon: ${phone}`,
      `E-mail: ${email}`,
      `Adresa: ${address}`,
      "",
      `Poznámka: ${note || "–"}`,
      "",
      `Vybrané sloty: ${starts.map(slotText).join("; ")}`,
    ].join("\n"),
  };
});

/* ---------- e-mail zákazníkovi ---------- */
const F = CFG.firm;
const row = (k, v) => `<tr><td style="padding:6px 0;color:#8794a3;font-size:14px;width:150px;vertical-align:top">${k}</td><td style="padding:6px 0;color:#0a0e14;font-size:15px;font-weight:600">${v}</td></tr>`;
const visitsHtml = visitLines.map((v) => row(
  "Termín",
  `${esc(v.date)}<br><span style="font-weight:400">práce ${v.from}–${v.to}, příjezd technika kolem <b>${v.arrival}</b></span>`
)).join("");
const first0 = starts[0];
const calUrl = gcalLink({
  text: "Návštěva technika Duo alarm",
  start: first0, end: slotEnd(starts[starts.length - 1]),
  location: address,
  details: `Rezervace návštěvy technika Duo alarm.\nPříjezd technika kolem ${hm(first0)} (orientačně, podle dopravy).\n${CFG.transportNote}\n\nZměna nebo zrušení: ${F.phone}, ${F.email}`,
});
const customerHtml = `<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#eef1f5;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0a0e14;padding:24px 28px;border-bottom:4px solid #f5b700"><img src="${F.logo}" alt="Duo alarm" width="120" style="display:block;border:0;height:auto"></td></tr>
<tr><td style="padding:32px 28px 8px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:#0a0e14">Děkujeme, termín máme zapsaný</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#3b4654">Dobrý den, ${esc(name.split(" ")[0])},<br>potvrzujeme rezervaci návštěvy našeho technika. Shrnutí najdete níže.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3e7ed;border-bottom:1px solid #e3e7ed;margin-bottom:20px">
${visitsHtml}
${row("Adresa", esc(address))}
${row("Doprava", esc(CFG.transportNote))}
${note ? row("Vaše poznámka", esc(note).replace(/\n/g, "<br>")) : ""}
</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr><td style="border:2px solid #0a0e14;border-radius:999px"><a href="${esc(calUrl)}" style="display:inline-block;padding:10px 22px;color:#0a0e14;font-weight:700;font-size:15px;text-decoration:none">&#128197; Přidat do Google Kalendáře</a></td></tr></table>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#3b4654">Čas příjezdu je orientační, záleží na dopravě. Pokud se zdržíme, zavoláme vám. Potřebujete termín změnit nebo zrušit? Stačí odpovědět na tento e-mail nebo zavolat.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr><td style="background:#f5b700;border-radius:999px"><a href="tel:${F.phoneHref}" style="display:inline-block;padding:12px 24px;color:#0a0e14;font-weight:700;font-size:15px;text-decoration:none">Zavolat ${F.phone}</a></td></tr></table>
</td></tr>
<tr><td style="background:#f6f8fa;padding:20px 28px;font-size:13px;line-height:1.6;color:#5b6675">
<b style="color:#0a0e14">${F.name}</b><br>${F.address}<br>
<a href="tel:${F.phoneHref}" style="color:#0a0e14">${F.phone}</a> · <a href="mailto:${F.email}" style="color:#0a0e14">${F.email}</a> · <a href="${F.web}" style="color:#0a0e14">www.duoalarm.cz</a>
</td></tr></table>
</td></tr></table></body></html>`;

/* ---------- notifikace pro firmu ---------- */
const notifyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#0a0e14">
<h2 style="margin:0 0 10px">Nová rezervace z webu</h2>
<p><b>${esc(name)}</b><br>${esc(address)}<br>
<a href="tel:${esc(phone.replace(/\s/g, ""))}">${esc(phone)}</a> · <a href="mailto:${esc(email)}">${esc(email)}</a></p>
${visitLines.map((v) => `<p><b>${esc(v.date)}</b>: práce ${v.from}–${v.to} (příjezd ${v.arrival})<br>
blok v kalendáři ${hm(v.b.start)}–${hm(v.b.end)} (dojezd ${travel} min / ${km} km z Lužan + rezerva ${CFG.bufferMin} min před i po)</p>`).join("")}
<p><b>Poznámka:</b> ${note ? esc(note).replace(/\n/g, "<br>") : "–"}</p>
<p style="color:#8794a3">Událost${events.length > 1 ? "i jsou" : " je"} zapsan${events.length > 1 ? "é" : "á"} ve firemním kalendáři. Zákazník dostal potvrzení e-mailem.</p></div>`;

const summary = visitLines.map((v) => `${v.date}, ${v.from}–${v.to} (příjezd technika kolem ${v.arrival})`);
return {
  ok: true, cors, status: 200,
  eventCount: events.length,
  event1: events[0], event2: events[1] || null,
  customerSubject: `Potvrzení rezervace – ${visitLines[0].date}, ${visitLines[0].arrival} | Duo alarm`,
  customerHtml,
  notifySubject: `Nová rezervace: ${name} – ${visitLines[0].date} ${visitLines[0].arrival}`,
  notifyHtml,
  body: JSON.stringify({
    ok: true,
    name, address, email,
    travelMinutes: travel,
    visits: summary,
    transport: CFG.transportNote,
    calendarUrl: calUrl,
    message: `Hotovo! Potvrzení jsme poslali na ${email}.`,
  }),
};
