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

/* ===== validate ===== */
/* Scénář „Rezervace · vytvoření“ – 1. modul Make Code: kontrola vstupu.
   Běží hned po webhooku, aby se na nesmyslné požadavky neplýtvalo operacemi. */
const errors = [];
const name = clean(input.name, 120);
const email = clean(input.email, 160).toLowerCase();
const phone = clean(input.phone, 40);
const address = clean(input.address, 200);
const note = cleanMultiline(input.note, 2000);
const starts = parseSlots(input.slots);
const now = Date.now();

if (clean(input.website, 200)) errors.push("spam");
if (name.length < 2) errors.push("Vyplňte prosím jméno a příjmení.");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.push("Zadejte prosím platný e-mail.");
if (phone.replace(/[^\d]/g, "").length < 9) errors.push("Zadejte prosím telefon (alespoň 9 číslic).");
if (address.length < 5) errors.push("Vyplňte prosím adresu místa zakázky.");
if (!/^(1|true|on|ano)$/i.test(String(input.gdpr || ""))) errors.push("Je potřeba souhlas se zpracováním osobních údajů.");

const uniq = [...new Set(starts)];
if (uniq.length !== CFG.slotsToPick) errors.push(CFG.slotsToPick === 1 ? "Vyberte prosím jeden termín." : `Vyberte prosím přesně ${CFG.slotsToPick} časové sloty.`);
const win = bookingWindow(now);
const firstMs = zoned(...win.first, 0), lastMs = zoned(...addDays(...win.last, 1), 0);
if (uniq.some((s) => s < firstMs || s >= lastMs)) errors.push("Vybraný termín je mimo období, kdy lze rezervovat.");

const spam = errors[0] === "spam";
const ok = errors.length === 0;
return {
  ok,
  cors: corsOrigin(input.origin),
  // spam dostane „úspěch“, ať bot nic nepozná, ale nic se neprovede
  status: ok || spam ? 200 : 400,
  body: JSON.stringify(ok ? { ok: true } : spam ? { ok: true, message: "Děkujeme." } : { ok: false, error: errors.join(" ") }),
  name, email, phone, address, note,
  slots: JSON.stringify(uniq.sort((a, b) => a - b).map((s) => isoLocal(s))),
};
