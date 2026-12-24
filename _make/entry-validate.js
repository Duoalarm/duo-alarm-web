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
