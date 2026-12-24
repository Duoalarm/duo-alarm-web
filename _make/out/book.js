/* Rezervace Duo alarm – sdílená logika pro moduly Make Code.
   ZDROJ: repozitář duo-alarm-web, _make/core.js + _make/entry-*.js → node _make/build-make-code.js → _make/out/*.js
   Neupravuj kód přímo v Make – uprav zdroj, sestav a vlož celý _make/out/<scénář>.js do modulu. */
// ===== PARAMETRY (provozní pravidla) =====
const CFG = {
  tz: "Europe/Prague",
  hours: { 1: [8, 17], 2: [8, 17], 3: [8, 17], 4: [8, 17], 5: [8, 18] }, // 1 = pondělí … 5 = pátek, [od, do] v hodinách
  slotMin: 60,       // délka slotu (min)
  slotsToPick: 1,    // kolik slotů zákazník vybírá
  bufferMin: 15,     // časová rezerva navíc před i po návštěvě (k dojezdu), min
  maxDaysAhead: 30,  // nejdál kolik dní dopředu (nejdřív je vždy následující pracovní den)
  travelFactor: 1.1, // navýšení času z Mapy.com (car_fast_traffic) – dodávka, parkování
  roundTo: 15,       // zaokrouhlení dojezdu nahoru (min)
  minTravel: 15,     // minimální dojezd (min)
  serviceRegions: ["Královéhradecký kraj", "Liberecký kraj"], // kam jezdíme – kontroluje se proti regionalStructure z geokódování Mapy.com
  allowedOrigins: ["https://www.duoalarm.cz", "https://duoalarm.cz", "https://duoalarm.github.io", "http://localhost:8077"],
  firm: { name: "Duo alarm, s.r.o.", address: "Komenského 264/5, 500 03 Hradec Králové", phone: "+420 775 687 877", phoneHref: "+420775687877", email: "info@duoalarm.cz", web: "https://www.duoalarm.cz", logo: "https://www.duoalarm.cz/assets/img/logo-email.png" },
  base: "Lužany 135, 507 06 Lužany", // výchozí místo pro výpočet dojezdu (souřadnice jsou v HTTP modulech Mapy.com: 15.46991,50.42977)
  transportNote: "Doprava na první konzultaci je zdarma.",
};
// ===== čas v Europe/Prague bez knihoven =====
const DTF = new Intl.DateTimeFormat("en-GB", { timeZone: CFG.tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
function parts(ms) { const o = {}; for (const p of DTF.formatToParts(new Date(ms))) o[p.type] = p.value; return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second }; }
function offsetMs(ms) { const p = parts(ms); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000; }
function zoned(y, m, d, minutesOfDay) { const guess = Date.UTC(y, m - 1, d, 0, minutesOfDay); const off1 = offsetMs(guess); let ms = guess - off1; const off2 = offsetMs(ms); if (off2 !== off1) ms = guess - off2; return ms; }
function isoLocal(ms) { const p = parts(ms), off = offsetMs(ms) / 60000; const pad = (n) => String(n).padStart(2, "0"); const sign = off >= 0 ? "+" : "-", a = Math.abs(off); return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`; }
const DNY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
function hm(ms) { const p = parts(ms); return `${p.h}:${String(p.mi).padStart(2, "0")}`; }
function dateCz(ms) { const p = parts(ms); const wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); return `${DNY[wd]} ${p.d}. ${p.m}. ${p.y}`; }
// ===== státní svátky ČR (pevné + Velký pátek a Velikonoční pondělí) =====
function easterSunday(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1; return Date.UTC(y, month - 1, day); }
const holidayCache = {};
function holidays(y) { if (holidayCache[y]) return holidayCache[y]; const fixed = ["01-01", "05-01", "05-08", "07-05", "07-06", "09-28", "10-28", "11-17", "12-24", "12-25", "12-26"]; const set = new Set(fixed.map((md) => `${y}-${md}`)); const e = easterSunday(y), day = 86400000; for (const ms of [e - 2 * day, e + day]) set.add(new Date(ms).toISOString().slice(0, 10)); return (holidayCache[y] = set); }
function ymd(y, m, d) { return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
function workHours(y, m, d) { const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7; const h = CFG.hours[wd]; if (!h || holidays(y).has(ymd(y, m, d))) return null; return [h[0] * 60, h[1] * 60]; }
function addDays(y, m, d, n) { const t = new Date(Date.UTC(y, m - 1, d + n)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; }
// ===== dojezd, obsazenost, sloty =====
function travelMinutes(durationSec) { const min = Math.max(CFG.minTravel, Math.ceil((+durationSec || 0) * CFG.travelFactor / 60)); return Math.ceil(min / CFG.roundTo) * CFG.roundTo; }
function busyList(fb) { if (typeof fb === "string") { try { fb = JSON.parse(fb); } catch (e) { fb = {}; } } const out = []; const walk = (x) => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach(walk); if (x.start && x.end && !x.busy) { const s = Date.parse(x.start), e = Date.parse(x.end); if (!isNaN(s) && !isNaN(e)) out.push([s, e]); return; } Object.values(x).forEach(walk); }; walk(fb); return out; }
/* celodenní akce (start.date) blokují celý den – Free/Busy je nevrací, protože Google je zakládá jako „Volno“ */
function allDayBusy(...srcs) { const out = []; const walk = (x) => { if (typeof x === "string") { const t = x.trim(); if (t[0] !== "{" && t[0] !== "[") return; try { x = JSON.parse(t); } catch (e) { return; } } if (!x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach(walk); if (x.start && typeof x.start === "object" && x.start.date) { if (x.status === "cancelled") return; const a = String(x.start.date).split("-").map(Number), b = String((x.end && x.end.date) || x.start.date).split("-").map(Number); const s = zoned(a[0], a[1], a[2], 0); let e = zoned(b[0], b[1], b[2], 0); if (e <= s) e = s + 86400000; out.push([s, e]); return; } Object.values(x).forEach(walk); }; srcs.forEach(walk); return out; }
function bookingWindow(nowMs) { const p = parts(nowMs); let day = addDays(p.y, p.m, p.d, 1); for (let i = 0; i < 14 && !workHours(...day); i++) day = addDays(...day, 1); const last = addDays(p.y, p.m, p.d, CFG.maxDaysAhead); return { first: day, last }; }
function cmpDay(a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }
function freeSlots(busy, travelMin, nowMs) { const win = bookingWindow(nowMs); const T = (travelMin + CFG.bufferMin) * 60000, slot = CFG.slotMin * 60000; const slots = []; for (let day = win.first; cmpDay(day, win.last) <= 0; day = addDays(...day, 1)) { const wh = workHours(...day); if (!wh) continue; const open = zoned(...day, wh[0]), close = zoned(...day, wh[1]); for (let m = wh[0]; m + CFG.slotMin <= wh[1]; m += CFG.slotMin) { const s = zoned(...day, m); const bs = s - T, be = s + slot + T; if (bs < open || be > close) continue; if (busy.some(([b0, b1]) => b0 < be && b1 > bs)) continue; slots.push(s); } } return slots; }
function blocksFor(startsMs, travelMin) { const T = (travelMin + CFG.bufferMin) * 60000, slot = CFG.slotMin * 60000; const sorted = [...startsMs].sort((a, b) => a - b); const blocks = []; for (const s of sorted) { const b = { start: s - T, end: s + slot + T, slots: [s] }; const prev = blocks[blocks.length - 1]; if (prev && b.start <= prev.end) { prev.end = Math.max(prev.end, b.end); prev.slots.push(s); } else blocks.push(b); } return blocks; }
// ===== pomocné =====
function inServiceArea(regions) { const s = String(regions || "").toLowerCase(); return CFG.serviceRegions.some((r) => s.includes(r.toLowerCase())); }
const OUT_OF_AREA = `Na tuto adresu bohužel nejezdíme – rezervace online je jen pro Královéhradecký a Liberecký kraj. Zavolejte nám prosím na ${CFG.firm.phone}, domluvíme se individuálně.`;
const NO_NUMBER = "Doplňte prosím číslo popisné – podle samotné ulice nebo obce nevíme, kam přesně přijet (např. Husova 125, Jičín).";
function corsOrigin(origin) { return CFG.allowedOrigins.includes(origin) ? origin : CFG.allowedOrigins[0]; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function clean(s, max) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, max); }
function cleanMultiline(s, max) { return String(s == null ? "" : s).replace(/\r/g, "").trim().slice(0, max); }
function parseSlots(raw) { let v = raw; if (typeof v === "string") { try { v = JSON.parse(v); } catch (e) { v = v.split(","); } } if (!Array.isArray(v)) return []; return v.map((x) => Date.parse(String(x).trim())).filter((x) => !isNaN(x)); }
function gcalStamp(ms) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
function gcalLink(o) { const q = { action: "TEMPLATE", text: o.text, dates: `${gcalStamp(o.start)}/${gcalStamp(o.end)}`, details: o.details || "", location: o.location || "", ctz: CFG.tz }; return "https://calendar.google.com/calendar/render?" + Object.keys(q).map((k) => `${k}=${encodeURIComponent(q[k])}`).join("&"); }

/* ===== book ===== */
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
