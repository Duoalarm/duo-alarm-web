/* ==========================================================================
   Duo alarm – rezervační widget
   Vložení:  <div data-rezervace></div>
             <script src="js/rezervace-config.js"></script>
             <script src="js/rezervace.js" defer></script>
             (+ css/rezervace.css)
   Kroky: 1) adresa → 2) výběr slotů v týdenním kalendáři → 3) kontakt → 4) potvrzení
   ========================================================================== */
(function () {
  "use strict";
  var CFG = window.DUO_REZERVACE || {};
  var PICK = CFG.pick || 1;
  var TZ = "Europe/Prague";
  var DOW = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];
  var DOW_LONG = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];

  /* ---------- pomocné funkce ---------- */
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    (children || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  var fmtParts = new Intl.DateTimeFormat("cs-CZ", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  function pr(ms) {
    var o = {};
    fmtParts.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    var wd = new Date(Date.UTC(+o.year, +o.month - 1, +o.day)).getUTCDay();
    return { y: +o.year, m: +o.month, d: +o.day, hh: o.hour, mm: o.minute, wd: wd, key: o.year + "-" + pad(o.month) + "-" + pad(o.day) };
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function timeOf(ms) { var p = pr(ms); return +p.hh + ":" + p.mm; }
  function dayLong(ms) { var p = pr(ms); return DOW_LONG[p.wd] + " " + p.d + ". " + p.m + "."; }
  function keyToUTC(key) { var a = key.split("-"); return Date.UTC(+a[0], +a[1] - 1, +a[2]); }
  function utcToKey(ms) { var d = new Date(ms); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function mondayOf(key) { var ms = keyToUTC(key), wd = new Date(ms).getUTCDay() || 7; return utcToKey(ms - (wd - 1) * 864e5); }
  function addDaysKey(key, n) { return utcToKey(keyToUTC(key) + n * 864e5); }

  function cacheGet(k) {
    try { var v = JSON.parse(sessionStorage.getItem(k)); if (v && v.exp > Date.now()) return v.data; } catch (e) {}
    return null;
  }
  function cacheSet(k, data) {
    try { sessionStorage.setItem(k, JSON.stringify({ exp: Date.now() + (CFG.cacheMinutes || 5) * 60000, data: data })); } catch (e) {}
  }
  function cacheDrop(k) { try { sessionStorage.removeItem(k); } catch (e) {} }

  /* ---------- komunikace s Make ---------- */
  function readJson(res) {
    return res.text().then(function (t) {
      var data;
      try { data = JSON.parse(t); } catch (e) { data = null; }
      if (!data) throw new Error("Rezervační systém teď neodpovídá. Zkuste to prosím za chvíli, nebo nám zavolejte.");
      data.httpStatus = res.status;
      return data;
    });
  }
  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, rej) {
      setTimeout(function () { rej(new Error("Načítání trvá příliš dlouho. Zkontrolujte připojení a zkuste to znovu.")); }, ms);
    })]);
  }
  function fetchSlots(address) {
    if (!CFG.slotsUrl) return mockSlots(address);
    var url = CFG.slotsUrl + (CFG.slotsUrl.indexOf("?") > -1 ? "&" : "?") +
      "address=" + encodeURIComponent(address) + "&origin=" + encodeURIComponent(location.origin);
    return withTimeout(fetch(url, { method: "GET" }), 45000).then(readJson);
  }
  function postBooking(payload) {
    if (!CFG.bookUrl) return mockBook(payload);
    var body = new URLSearchParams();
    Object.keys(payload).forEach(function (k) { body.append(k, payload[k]); });
    body.append("origin", location.origin);
    return withTimeout(fetch(CFG.bookUrl, { method: "POST", body: body }), 60000).then(readJson);
  }

  /* ---------- ukázkový režim (bez Make) ---------- */
  function mockSlots(address) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (/xxx/i.test(address)) return resolve({ ok: false, httpStatus: 422, error: "Adresu se nepodařilo najít. Zkontrolujte ji prosím." });
        var slots = [], now = Date.now(), start = utcToKey(now + 864e5);
        for (var i = 0; i < 30; i++) {
          var key = addDaysKey(start, i), wd = new Date(keyToUTC(key)).getUTCDay();
          if (wd === 0 || wd === 6) continue;
          var close = wd === 5 ? 17 : 16;
          for (var hr = 9; hr <= close - 1; hr++) {
            if ((i * 7 + hr * 3) % 5 === 0) continue;
            slots.push(key + "T" + pad(hr) + ":00:00+01:00");
          }
        }
        resolve({ ok: true, httpStatus: 200, travelMinutes: 30, slotMinutes: 60, pick: PICK, slots: slots });
      }, 700);
    });
  }
  function mockBook(p) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        var s = JSON.parse(p.slots).map(Date.parse).sort();
        resolve({ ok: true, httpStatus: 200, email: p.email, address: p.address, travelMinutes: 30,
          transport: "Doprava na první konzultaci je zdarma.",
          visits: s.map(function (x) { return dayLong(x) + ", " + timeOf(x) + "–" + timeOf(x + 36e5) + " (příjezd technika kolem " + timeOf(x) + ")"; }),
          message: "Hotovo! Potvrzení jsme poslali na " + p.email + " (ukázkový režim, nic se neodeslalo)." });
      }, 900);
    });
  }

  /* ---------- našeptávač adres (Mapy.com Suggest API, volá se přímo z prohlížeče) ----------
     Klíč: CFG.suggestKey – samostatný klíč omezený na domény webu (ne ten z Make).
     Ukazuje jen adresy v krajích CFG.regions; ostatní schová a napíše, že tam nejezdíme. */
  var SUGGEST_URL = "https://api.mapy.com/v1/suggest";
  var REGIONS = CFG.regions || ["Královéhradecký kraj", "Liberecký kraj"];
  var BASE_LONLAT = "15.46991,50.42977"; // Lužany 135 – výsledky z okolí mají přednost
  function regionOk(item) {
    var names = (item.regionalStructure || []).map(function (r) { return String(r.name || "").toLowerCase(); }).join("|");
    return REGIONS.some(function (r) { return names.indexOf(r.toLowerCase()) > -1; });
  }
  function suggestText(item) {
    var loc = String(item.location || "").replace(/,\s*Česko$/, "");
    return loc ? item.name + ", " + loc : item.name;
  }
  function attachSuggest(input, field, form, onAddress) {
    var listId = input.id + "-list", timer = null, ctrl = null, items = [], active = -1, lastQ = "";
    var box = h("div", { class: "rz-suggest", hidden: true });
    var list = h("ul", { class: "rz-suggest-list", id: listId, role: "listbox", "aria-label": "Návrhy adres" });
    var foot = h("div", { class: "rz-suggest-foot" });
    box.appendChild(list); box.appendChild(foot);
    field.appendChild(box);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", listId);
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("autocomplete", "off");

    function close() { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); active = -1; }
    function mark(i) {
      active = i;
      [].forEach.call(list.children, function (li, n) { li.classList.toggle("is-active", n === i); li.setAttribute("aria-selected", n === i ? "true" : "false"); });
      if (i > -1 && list.children[i]) { input.setAttribute("aria-activedescendant", list.children[i].id); list.children[i].scrollIntoView({ block: "nearest" }); }
      else input.removeAttribute("aria-activedescendant");
    }
    function choose(i) {
      var it = items[i]; if (!it) return;
      input.value = suggestText(it);
      lastQ = input.value;
      close();
      if (it.type === "regional.address") onAddress(input.value); // celá adresa s číslem → rovnou hledáme termíny
      else { input.focus(); var pos = it.name.length; try { input.setSelectionRange(pos, pos); } catch (e) {} } // ulice/obec → doplňte číslo
    }
    function show(all) {
      items = all.filter(regionOk);
      var hidden = all.length - items.length;
      list.innerHTML = "";
      items.forEach(function (it, i) {
        list.appendChild(h("li", { id: listId + "-" + i, class: "rz-suggest-item", role: "option", "aria-selected": "false",
          onmousedown: function (e) { e.preventDefault(); choose(i); }, onmousemove: function () { if (active !== i) mark(i); } }, [
          h("span", { class: "rz-suggest-name", text: it.name }),
          h("span", { class: "rz-suggest-loc", text: String(it.location || "").replace(/,\s*Česko$/, "") + (it.type === "regional.address" ? "" : " · doplňte číslo popisné") })
        ]));
      });
      foot.innerHTML = "";
      if (hidden && !items.length) foot.appendChild(h("span", { class: "rz-suggest-out", text: "Tato adresa je mimo Královéhradecký a Liberecký kraj – tam online rezervaci nenabízíme." }));
      else if (hidden) foot.appendChild(h("span", { class: "rz-suggest-out", text: "Adresy mimo Královéhradecký a Liberecký kraj nezobrazujeme." }));
      foot.appendChild(h("a", { class: "rz-suggest-brand", href: "https://mapy.com/", target: "_blank", rel: "noopener", text: "Našeptává Mapy.com" }));
      if (!all.length) { close(); return; }
      box.hidden = false; input.setAttribute("aria-expanded", "true"); mark(-1);
    }
    function query(q) {
      if (ctrl) ctrl.abort();
      ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var url = SUGGEST_URL + "?lang=cs&limit=15&query=" + encodeURIComponent(q) + "&preferNear=" + BASE_LONLAT + "&preferNearPrecision=50000" +
        "&type=regional.address&type=regional.street&type=regional.municipality&type=regional.municipality_part" +
        "&apikey=" + encodeURIComponent(CFG.suggestKey);
      fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) { return r.ok ? r.json() : { items: [] }; })
        .then(function (d) { if (input.value.trim() === q && document.activeElement === input) show((d && d.items) || []); })
        .catch(function () {}); // našeptávač je jen pomocník – při chybě prostě nic neukáže
    }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 3 || q === lastQ) { close(); return; }
      timer = setTimeout(function () { query(q); }, 220);
    });
    input.addEventListener("keydown", function (e) {
      if (box.hidden || !items.length) return;
      if (e.key === "ArrowDown") { e.preventDefault(); mark((active + 1) % items.length); }
      else if (e.key === "ArrowUp") { e.preventDefault(); mark(active <= 0 ? items.length - 1 : active - 1); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
    });
    input.addEventListener("blur", function () { setTimeout(close, 120); });
    form.__suggestPick = function () { if (!box.hidden && active > -1) { choose(active); return true; } return false; };
  }

  /* ---------- widget ---------- */
  function Widget(root, opts) {
    this.root = root;
    this.opts = opts || {};
    this.state = { step: 1, address: "", data: null, selected: [], week: null, busy: false, error: "", form: this.opts.prefill || null };
    this.uid = "rz" + Math.random().toString(36).slice(2, 7);
    root.classList.add("rz");
    this.render();
  }

  Widget.prototype.set = function (patch) {
    Object.assign(this.state, patch);
    this.render();
  };

  Widget.prototype.steps = function () {
    var s = this.state.step, labels = ["Adresa", "Termín", "Kontakt", "Hotovo"];
    return h("ol", { class: "rz-steps", "aria-label": "Postup rezervace" }, labels.map(function (l, i) {
      var n = i + 1;
      return h("li", { class: "rz-step" + (n === s ? " is-current" : "") + (n < s ? " is-done" : ""), "aria-current": n === s ? "step" : null },
        [h("span", { class: "rz-step-num", text: n < s ? "✓" : String(n) }), h("span", { class: "rz-step-label", text: l })]);
    }));
  };

  Widget.prototype.alert = function () {
    if (!this.state.error) return null;
    return h("div", { class: "rz-alert", role: "alert" }, [
      h("p", { text: this.state.error }),
      h("p", { class: "rz-alert-help", html: 'Nedaří se? Zavolejte nám na <a href="tel:' + (CFG.phoneHref || "") + '">' + (CFG.phone || "") + "</a>." })
    ]);
  };

  Widget.prototype.render = function () {
    var st = this.state, body;
    if (st.step === 1) body = this.viewAddress();
    else if (st.step === 2) body = this.viewSlots();
    else if (st.step === 3) body = this.viewContact();
    else body = this.viewDone();
    this.root.innerHTML = "";
    this.root.appendChild(this.steps());
    this.root.appendChild(body);
    var focus = this.root.querySelector("[data-autofocus]");
    if (focus && this._focusNext) { focus.focus({ preventScroll: true }); }
    this._focusNext = false;
  };

  Widget.prototype.go = function (step, patch) {
    this._focusNext = true;
    this.set(Object.assign({ step: step, error: "" }, patch || {}));
    var top = this.root.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) this.root.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---- krok 1: adresa ---- */
  Widget.prototype.viewAddress = function () {
    var self = this, st = this.state, id = this.uid + "-addr";
    var input = h("input", { id: id, name: "address", type: "text", required: true, autocomplete: "street-address",
      placeholder: "ulice a číslo popisné, obec – např. Gočárova třída 1620, Hradec Králové", value: st.address, minlength: "5", "data-autofocus": true });
    var btn = h("button", { class: "btn btn-gold rz-primary", type: "submit", disabled: st.busy },
      [st.busy ? h("span", { class: "rz-spinner", "aria-hidden": "true" }) : null, st.busy ? "Hledám volné termíny…" : "Zobrazit volné termíny"]);
    var field = h("div", { class: "field rz-field-addr" }, [h("label", { for: id, html: 'Adresa místa zakázky <span class="req">*</span>' }), input]);
    var form = h("form", { class: "rz-panel", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (form.__suggestPick && form.__suggestPick()) return; // Enter vybral položku z našeptávače
      var v = input.value.replace(/\s+/g, " ").trim();
      if (v.length < 5) { self.set({ address: v, error: "Napište prosím celou adresu – ulici, číslo popisné a obec." }); return; }
      if (!/\d/.test(v)) { self.set({ address: v, error: "Doplňte prosím číslo popisné – bez něj nevíme, kam přesně přijet (např. Husova 125, Jičín)." }); return; }
      self.loadSlots(v);
    } }, [
      h("h3", { class: "rz-title", text: "Kam za vámi pojedeme?" }),
      h("p", { class: "rz-lead", text: "Podle adresy spočítáme dojezd a ukážeme jen termíny, které stihneme." }),
      field,
      this.alert(),
      btn
    ]);
    if (CFG.suggestKey && !st.busy) attachSuggest(input, field, form, function (address) { self.loadSlots(address); });
    return form;
  };

  Widget.prototype.loadSlots = function (address, keepSelection, message) {
    var self = this, key = "rz-slots:" + address.toLowerCase();
    var cached = cacheGet(key);
    var done = function (data) {
      if (!data.ok) { self.set({ busy: false, error: data.error || "Termíny se nepodařilo načíst." }); return; }
      cacheSet(key, data);
      var slots = data.slots.map(Date.parse).filter(function (x) { return !isNaN(x); }).sort(function (a, b) { return a - b; });
      data.ms = slots;
      var selected = keepSelection ? self.state.selected.filter(function (s) { return slots.indexOf(s) > -1; }) : [];
      var week = slots.length ? mondayOf(pr(slots[0]).key) : null;
      if (keepSelection && self.state.week) week = self.state.week;
      self.go(2, { busy: false, address: address, data: data, selected: selected, week: week, error: message || "" });
    };
    if (cached) return done(cached);
    this.set({ busy: true, address: address, error: "" });
    fetchSlots(address).then(done).catch(function (err) { self.set({ busy: false, error: err.message }); });
  };

  /* ---- krok 2: týdenní kalendář ---- */
  Widget.prototype.viewSlots = function () {
    var self = this, st = this.state, data = st.data, slots = data.ms;
    var wrap = h("div", { class: "rz-panel" });
    wrap.appendChild(h("div", { class: "rz-head" }, [
      h("div", null, [
        h("h3", { class: "rz-title", text: PICK === 1 ? "Vyberte termín" : "Vyberte " + PICK + " časové sloty" }),
        h("p", { class: "rz-lead", html: "Jeden slot = " + (data.slotMinutes || 60) + " minut práce. Dojezd na adresu <b>" + escapeHtml(st.address) + "</b> je zhruba <b>" + data.travelMinutes + " min</b>." +
          (data.place ? '<br><span class="rz-place">Našli jsme: ' + escapeHtml(data.place) + " – pokud to nesedí, upřesněte adresu (obec, PSČ).</span>" : "") })
      ]),
      h("button", { class: "rz-link", type: "button", text: "Změnit adresu", onclick: function () { self.go(1); } })
    ]));
    var alertBox = this.alert();
    if (alertBox) wrap.appendChild(alertBox);

    if (!slots.length) {
      wrap.appendChild(h("div", { class: "rz-empty" }, [
        h("p", { text: "V příštích 30 dnech bohužel nemáme na tuto adresu volný termín." }),
        h("p", { html: 'Zavolejte nám na <a href="tel:' + CFG.phoneHref + '">' + CFG.phone + "</a> a domluvíme se." })
      ]));
      return wrap;
    }

    // seskupení podle dne
    var byDay = {};
    slots.forEach(function (s) { var k = pr(s).key; (byDay[k] = byDay[k] || []).push(s); });
    var firstWeek = mondayOf(pr(slots[0]).key), lastWeek = mondayOf(pr(slots[slots.length - 1]).key);
    var week = st.week || firstWeek;
    var days = [0, 1, 2, 3, 4].map(function (i) { return addDaysKey(week, i); });
    var fri = new Date(keyToUTC(days[4]));
    var mon = new Date(keyToUTC(days[0]));
    var label = mon.getUTCDate() + ". " + (mon.getUTCMonth() + 1) + ". – " + fri.getUTCDate() + ". " + (fri.getUTCMonth() + 1) + ". " + fri.getUTCFullYear();

    wrap.appendChild(h("div", { class: "rz-weeknav" }, [
      h("button", { class: "rz-navbtn", type: "button", "aria-label": "Předchozí týden", disabled: week <= firstWeek, html: "&larr;",
        onclick: function () { self.set({ week: addDaysKey(week, -7) }); } }),
      h("span", { class: "rz-weeklabel", "aria-live": "polite", text: label }),
      h("button", { class: "rz-navbtn", type: "button", "aria-label": "Další týden", disabled: week >= lastWeek, html: "&rarr;",
        onclick: function () { self.set({ week: addDaysKey(week, 7) }); } })
    ]));

    var full = st.selected.length >= PICK, single = PICK === 1;
    var grid = h("div", { class: "rz-week" }, days.map(function (key) {
      var d = new Date(keyToUTC(key)), list = byDay[key] || [];
      return h("div", { class: "rz-day" + (list.length ? "" : " is-empty") }, [
        h("div", { class: "rz-dayhead" }, [
          h("span", { class: "rz-dow", text: DOW[d.getUTCDay()] }),
          h("span", { class: "rz-date", text: d.getUTCDate() + ". " + (d.getUTCMonth() + 1) + "." })
        ]),
        h("div", { class: "rz-times" }, list.length ? list.map(function (s) {
          var on = st.selected.indexOf(s) > -1;
          return h("button", { type: "button", class: "rz-slot" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
            disabled: !on && full && !single, "aria-label": dayLong(s) + " " + timeOf(s),
            onclick: function () { self.toggle(s); } }, [timeOf(s)]);
        }) : [h("span", { class: "rz-none", text: "není volno" })])
      ]);
    }));
    wrap.appendChild(grid);

    // vybrané sloty
    var chosen = h("div", { class: "rz-chosen", "aria-live": "polite" }, [
      h("p", { class: "rz-count", html: single ? (full ? "Vybraný termín:" : "Klepněte na čas v kalendáři.") : "Vybráno <b>" + st.selected.length + " / " + PICK + "</b>" + (full ? "" : " – klepněte na čas v kalendáři") })
    ]);
    st.selected.slice().sort(function (a, b) { return a - b; }).forEach(function (s) {
      chosen.appendChild(h("span", { class: "rz-chip" }, [
        dayLong(s) + " " + timeOf(s) + "–" + timeOf(s + (data.slotMinutes || 60) * 60000),
        h("button", { type: "button", class: "rz-chip-x", "aria-label": "Odebrat " + dayLong(s) + " " + timeOf(s), html: "&times;", onclick: function () { self.toggle(s); } })
      ]));
    });
    wrap.appendChild(chosen);
    wrap.appendChild(h("div", { class: "rz-actions" }, [
      h("button", { class: "btn btn-gold rz-primary", type: "button", disabled: !full, text: "Pokračovat k údajům",
        onclick: function () { self.go(3); } })
    ]));
    return wrap;
  };

  Widget.prototype.toggle = function (s) {
    var sel = this.state.selected.slice(), i = sel.indexOf(s);
    if (i > -1) sel.splice(i, 1); else if (PICK === 1) sel = [s]; else if (sel.length < PICK) sel.push(s);
    this.set({ selected: sel, error: "" });
  };

  /* ---- krok 3: kontakt ---- */
  Widget.prototype.viewContact = function () {
    var self = this, st = this.state, u = this.uid, v = st.form || {};
    function field(name, label, type, req, attrs) {
      var id = u + "-" + name;
      var input = type === "textarea"
        ? h("textarea", Object.assign({ id: id, name: name, rows: "3" }, attrs || {}))
        : h("input", Object.assign({ id: id, name: name, type: type, required: req }, attrs || {}));
      if (v[name]) input.value = v[name];
      return h("div", { class: "field" }, [h("label", { for: id, html: label + (req ? ' <span class="req">*</span>' : "") }), input]);
    }
    var summary = h("div", { class: "rz-summary" }, [
      h("p", { class: "rz-summary-title", text: "Vaše rezervace" }),
      h("ul", null, st.selected.slice().sort(function (a, b) { return a - b; }).map(function (s) {
        return h("li", { text: dayLong(s) + ", " + timeOf(s) + "–" + timeOf(s + (st.data.slotMinutes || 60) * 60000) });
      })),
      h("p", { class: "rz-summary-addr", text: st.address }),
      h("button", { class: "rz-link", type: "button", text: "Změnit termín", onclick: function () { self.go(2, { form: collect() }); } })
    ]);
    var form = h("form", { class: "rz-panel rz-form", novalidate: true });
    var gdprId = u + "-gdpr";
    var submit = h("button", { class: "btn btn-gold rz-primary", type: "submit", disabled: st.busy },
      [st.busy ? h("span", { class: "rz-spinner", "aria-hidden": "true" }) : null, st.busy ? "Odesílám rezervaci…" : "Závazně rezervovat"]);
    function collect() {
      var f = form.elements;
      return { name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), note: f.note.value.trim(), gdpr: f.gdpr.checked, website: f.website.value };
    }
    [
      h("h3", { class: "rz-title", text: "Kontaktní údaje" }),
      summary,
      h("input", { type: "text", name: "website", class: "hp", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" }),
      field("name", "Jméno a příjmení", "text", true, { autocomplete: "name", "data-autofocus": true }),
      h("div", { class: "form-row" }, [
        field("email", "E-mail", "email", true, { autocomplete: "email", inputmode: "email" }),
        field("phone", "Telefon", "tel", true, { autocomplete: "tel", inputmode: "tel", placeholder: "+420 …" })
      ]),
      field("note", "Poznámka pro technika", "textarea", false, { placeholder: "Co potřebujete? Např. alarm do rodinného domu, kamery, zásuvky…" }),
      h("label", { class: "consent", for: gdprId }, [
        h("input", { id: gdprId, type: "checkbox", name: "gdpr", required: true, checked: v.gdpr ? true : null }),
        h("span", { class: "rz-consent-text", html: 'Souhlasím se <a href="' + (CFG.gdprUrl || "gdpr") + '" target="_blank" rel="noopener">zpracováním osobních údajů</a> pro vyřízení rezervace. <span class="req">*</span>' })
      ]),
      this.alert(),
      submit
    ].forEach(function (c) { if (c) form.appendChild(c); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (st.busy) return;
      var data = collect();
      var problems = [];
      if (data.name.length < 2) problems.push("jméno");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) problems.push("platný e-mail");
      if (data.phone.replace(/\D/g, "").length < 9) problems.push("telefon");
      if (problems.length) { self.set({ form: data, error: "Doplňte prosím: " + problems.join(", ") + "." }); return; }
      if (!data.gdpr) { self.set({ form: data, error: "Pro odeslání potřebujeme váš souhlas se zpracováním osobních údajů." }); return; }
      self.book(data);
    });
    return form;
  };

  Widget.prototype.book = function (data) {
    var self = this, st = this.state;
    this.set({ busy: true, form: data, error: "" });
    postBooking({
      name: data.name, email: data.email, phone: data.phone, note: data.note, address: st.address,
      slots: JSON.stringify(st.selected.slice().sort(function (a, b) { return a - b; }).map(function (s) { return new Date(s).toISOString(); })),
      website: data.website || "", gdpr: data.gdpr ? "1" : ""
    }).then(function (res) {
      if (res.ok) { res.contact = { name: data.name, email: data.email, phone: data.phone, note: data.note }; cacheDrop("rz-slots:" + st.address.toLowerCase()); self.go(4, { busy: false, result: res }); if (self.opts.onBooked) self.opts.onBooked(res); return; }
      if (res.code === "slot_taken") {
        // někdo byl rychlejší – načteme sloty znovu a necháme vybrat jiný termín
        cacheDrop("rz-slots:" + st.address.toLowerCase());
        self.state.busy = false;
        self.loadSlots(st.address, true, res.error);
        return;
      }
      self.set({ busy: false, error: res.error || "Rezervaci se nepodařilo dokončit." });
    }).catch(function (err) { self.set({ busy: false, error: err.message }); });
  };

  /* ---- krok 4: potvrzení ---- */
  Widget.prototype.viewDone = function () {
    var r = this.state.result || {};
    return h("div", { class: "rz-panel rz-done", tabindex: "-1", "data-autofocus": true }, [
      h("div", { class: "rz-done-icon", "aria-hidden": "true", html: '<svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="24" fill="currentColor"/><path d="M14 25l7 7 13-15" fill="none" stroke="#15130b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
      h("h3", { class: "rz-title", text: "Rezervace je hotová" }),
      h("p", { class: "rz-lead", text: r.message || "Potvrzení jsme vám poslali e-mailem." }),
      h("ul", { class: "rz-done-list" }, (r.visits || []).map(function (v) { return h("li", { text: v }); })),
      h("p", { class: "rz-summary-addr", text: r.address || this.state.address }),
      r.transport ? h("p", { class: "rz-note", text: r.transport }) : null,
      /^https:\/\/calendar\.google\.com\//.test(r.calendarUrl || "")
        ? h("p", null, [h("a", { class: "btn btn-gold", href: r.calendarUrl, target: "_blank", rel: "noopener", text: "Přidat do Google Kalendáře" })])
        : null,
      h("p", { class: "rz-note", html: 'Potřebujete termín změnit? Zavolejte na <a href="tel:' + CFG.phoneHref + '">' + CFG.phone + '</a> nebo napište na <a href="mailto:' + CFG.email + '">' + CFG.email + "</a>." }),
      this.opts.onFinish ? h("p", null, [h("button", { class: "btn btn-ghost", type: "button", text: this.opts.finishLabel || "Hotovo", onclick: this.opts.onFinish })]) : null
    ]);
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  /* ---------- otevření v okně (z formulářů na webu) ----------
     window.DuoRezervace.open({ prefill: {name, email, phone, note, gdpr}, onClose: fn })
     onClose(booked, result) – zavolá se po zavření okna; booked = true a result = odpověď serveru, když rezervace proběhla. */
  function openModal(o) {
    o = o || {};
    var booked = false, bookedRes = null, prevFocus = document.activeElement;
    var host = h("div", { class: "rz" });
    var closeBtn = h("button", { class: "rz-modal-close", type: "button", "aria-label": "Zavřít rezervaci", html: "&times;" });
    var dialog = h("div", { class: "rz-modal-dialog", role: "dialog", "aria-modal": "true", "aria-label": "Rezervace termínu návštěvy" }, [
      closeBtn,
      h("p", { class: "rz-modal-kicker", text: o.kicker || "Poptávku jsme přijali. Teď si vyberte termín návštěvy technika." }),
      host
    ]);
    var overlay = h("div", { class: "rz-modal" }, [dialog]);
    function close() {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      document.documentElement.classList.remove("rz-modal-open");
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
      if (o.onClose) o.onClose(booked, bookedRes);
    }
    function onKey(e) { if (e.key === "Escape" && !w.state.busy) close(); }
    closeBtn.addEventListener("click", function () { if (!w.state.busy) close(); });
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay && !w.state.busy && w.state.step === 1) close(); });
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("rz-modal-open");
    document.body.appendChild(overlay);
    var w = new Widget(host, { prefill: o.prefill, onBooked: function (r) { booked = true; bookedRes = r; }, onFinish: close, finishLabel: o.finishLabel || "Zavřít" });
    w._focusNext = true; w.render();
    return { close: close, widget: w };
  }
  window.DuoRezervace = { open: openModal };

  function init() {
    document.querySelectorAll("[data-rezervace]").forEach(function (el) { if (!el.__rz) el.__rz = new Widget(el); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
