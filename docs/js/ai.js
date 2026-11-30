/* Aasmaan AI copilot.
 * The model only sees the CONTEXT the app builds (live aircraft on the radar, the current search and its sample
 * schedule, the user's trips) and must answer from it. It can return an action: search a route, or focus a plane.
 * Engines, first available wins:
 *   1. Chrome built-in AI (Gemini Nano via the Prompt API): runs on the device, no key.
 *   2. Project AI proxy (Cloudflare Worker, Gemini key kept server-side), used only when it reports "flights" support.
 *   3. Gemini API with the visitor's own key from Settings (kept in this browser only).
 *   4. Offline parser: no AI, understands routes, dates and simple radar questions so the panel always works. */
(function (root) {
  'use strict';
  var D = root.Data, R = root.Radar, S = root.Store, B = root.Booking;
  var SYS = 'You are the assistant inside Aasmaan, a demo web app with a live flight radar over India and a seat booking system. ' +
    'You receive NOW (date and time, IST), CONTEXT (live aircraft from the radar, the current search and sample schedule, the user\'s bookings) and a QUESTION. ' +
    'Answer ONLY from CONTEXT. Never invent flights, fares, times, aircraft or positions that are not in CONTEXT. Schedules and fares in CONTEXT are sample data; say so if asked about real fares. ' +
    'Reply in the same language and script as the question (Hindi in Devanagari, Hinglish in Roman letters, or English). Be short: 1 to 3 sentences. ' +
    'If the user wants to search flights, set action to {"type":"search","from":IATA,"to":IATA,"date":"YYYY-MM-DD"} using Indian airport codes (' + D.AIRPORTS.map(function (a) { return a.code; }).join(', ') + '). ' +
    'If the user asks to show or find a specific aircraft from CONTEXT, set action to {"type":"focus","id":that aircraft id}. Otherwise action is null. ' +
    'Reply with ONLY one JSON object: {"answer": string, "action": object or null}.';
  var engine = null, proxyOk = null;

  function timeout(p, ms) { return Promise.race([p, new Promise(function (_, j) { setTimeout(function () { j(new Error('timeout')); }, ms); })]); }
  function proxyUrl() { return (root.AASMAAN_CONFIG || {}).aiProxyUrl || ''; }
  function builtinOk() {
    try { if (!('LanguageModel' in root)) return Promise.resolve(false); return root.LanguageModel.availability().then(function (a) { return a === 'available'; }).catch(function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }
  function checkProxy() {
    if (proxyOk !== null) return Promise.resolve(proxyOk);
    if (!proxyUrl()) return Promise.resolve(proxyOk = false);
    return timeout(fetch(proxyUrl()), 6000).then(function (r) { return r.text(); }).then(function (t) { return (proxyOk = /flights/i.test(t) && /Key configured: yes/i.test(t)); }).catch(function () { return (proxyOk = false); });
  }
  function pickEngine() {
    return builtinOk().then(function (ok) {
      if (ok) return 'builtin';
      return checkProxy().then(function (p) { if (p) return 'proxy'; return S.settings().geminiKey ? 'gemini' : 'offline'; });
    }).then(function (e) { engine = e; label(); return e; });
  }
  var NAMES = { builtin: 'Chrome on-device AI', proxy: 'Gemini (project proxy)', gemini: 'Gemini (your key)', offline: 'offline parser' };
  function label() { var el = document.getElementById('aiEngine'); if (el) el.textContent = NAMES[engine] || '…'; }

  function context() {
    var planes = R.inView(); if (!planes.length) planes = R.all();
    var total = R.all().length;
    var top = planes.slice().sort(function (a, b) { return (b.alt || 0) - (a.alt || 0); }).slice(0, 40);
    var src = R.source() || {};
    var lines = top.map(function (p) {
      return 'id=' + p.id + ' callsign=' + p.cs + (p.country ? ' origin=' + p.country : '') + (p.type ? ' type=' + p.type : '') +
        ' alt_ft=' + (p.ground ? 'ground' : Math.round((p.alt || 0) / 0.3048)) + ' speed_kmh=' + Math.round(p.spd || 0) + ' heading=' + Math.round(p.hdg || 0) +
        ' lat=' + (p.curLat || p.lat).toFixed(2) + ' lon=' + (p.curLon || p.lon).toFixed(2);
    });
    var st = B.state, sched = (st.results || []).map(function (f) { return f.id + ' ' + f.from + '-' + f.to + ' ' + f.date + ' dep ' + f.dep + ' arr ' + f.arr + ' fare INR ' + f.fare + ' (sample)'; });
    var trips = S.mine().map(function (t) { return t.booking.flightNumber + ' seat ' + t.booking.seatNumber + ' ' + t.flight.from + '-' + t.flight.to + ' ' + t.flight.date + ' ' + t.booking.status; });
    return 'RADAR: source=' + (src.name || 'none') + (src.live === false ? ' (SIMULATED, not real)' : ' (live)') + ', aircraft in view=' + planes.length + ', total loaded=' + total + '\n' +
      lines.join('\n') + '\nSEARCH SCHEDULE:\n' + (sched.join('\n') || 'none') + '\nMY TRIPS:\n' + (trips.join('\n') || 'none');
  }
  function now() { return new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' }) + ' (today ' + B.today(0) + ')'; }

  function parse(out) {
    var t = String(out || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '');
    var i = t.indexOf('{'), j = t.lastIndexOf('}');
    var o = JSON.parse(t.slice(i, j + 1));
    return { answer: String(o.answer || ''), action: o.action || null };
  }
  function viaBuiltin(text) {
    return root.LanguageModel.create({ initialPrompts: [{ role: 'system', content: SYS }], expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] }).then(function (s) {
      return s.prompt(text).then(function (o) { try { s.destroy(); } catch (e) { } return o; });
    });
  }
  function viaProxy(text) {
    return fetch(proxyUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app: 'flights', text: text }) })
      .then(function (r) { if (!r.ok) throw new Error('proxy ' + r.status); return r.json(); }).then(function (j) { return j.text; });
  }
  function viaGemini(text) {
    return fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings().geminiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: 'user', parts: [{ text: text }] }], generationConfig: { temperature: 0.3, responseMimeType: 'application/json' } })
    }).then(function (r) { if (!r.ok) throw new Error('gemini ' + r.status); return r.json(); })
      .then(function (j) { return (((j.candidates || [])[0] || {}).content || {}).parts.map(function (p) { return p.text || ''; }).join(''); });
  }

  /* ---------- offline parser ---------- */
  function lang(q) { if (/[ऀ-ॿ]/.test(q)) return 'hi'; if (/\b(se|ka|ki|ke|kal|aaj|kitne|kitna|hai|hain|dikhao|chahiye|kaun|sabse|mujhe|jana|parso)\b/i.test(q)) return 'hinglish'; return 'en'; }
  function T(l, en, hl, hi) { return l === 'hi' ? hi : l === 'hinglish' ? hl : en; }
  function dateFrom(q) {
    var s = q.toLowerCase();
    if (/parso|परसों|day after/.test(s)) return B.today(2);
    if (/\bkal\b|कल|tomorrow/.test(s)) return B.today(1);
    if (/\baaj\b|आज|today|tonight/.test(s)) return B.today(0);
    var M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    var m = s.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
    if (m) { var d = new Date(); var t = new Date(d.getFullYear(), M.indexOf(m[2]), +m[1]); if (t < new Date(d.toDateString())) t.setFullYear(t.getFullYear() + 1); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
    return null;
  }
  function offline(q) {
    var l = lang(q), s = q.toLowerCase(), planes = R.inView().length ? R.inView() : R.all(), src = R.source() || {};
    var cs = q.toUpperCase().match(/\b([A-Z]{2,3}\d{1,4}[A-Z]?)\b/);
    if (cs) {
      var p = R.all().find(function (x) { return x.cs.toUpperCase() === cs[1]; });
      if (p) return { answer: T(l, p.cs + ' is at ' + Math.round(p.alt / 0.3048).toLocaleString('en-IN') + ' ft, ' + Math.round(p.spd || 0) + ' km/h. Showing it on the map.', p.cs + ' abhi ' + Math.round(p.alt / 0.3048).toLocaleString('en-IN') + ' ft par ' + Math.round(p.spd || 0) + ' km/h se ud raha hai. Map par dikha raha hoon.', p.cs + ' अभी ' + Math.round(p.alt / 0.3048).toLocaleString('en-IN') + ' फ़ीट पर ' + Math.round(p.spd || 0) + ' km/h से उड़ रहा है। मैप पर दिखा रहा हूं।'), action: { type: 'focus', id: p.id } };
    }
    var ap = D.findAirport(q);
    if (ap.length >= 2) {
      var date = dateFrom(q) || B.today(1);
      return { answer: T(l, 'Searching ' + ap[0].city + ' to ' + ap[1].city + ' on ' + date + '. Fares are sample data.', ap[0].city + ' se ' + ap[1].city + ' ki flights ' + date + ' ke liye dhoondh raha hoon. Fares sample data hain.', ap[0].city + ' से ' + ap[1].city + ' की फ़्लाइट ' + date + ' के लिए खोज रहा हूं। किराए सैंपल डेटा हैं।'), action: { type: 'search', from: ap[0].code, to: ap[1].code, date: date } };
    }
    var live = src.live === false ? T(l, ' (simulated traffic)', ' (simulated traffic)', ' (सिम्युलेटेड)') : '';
    if (/how many|kitne|kitna|count|कितने|कितना/.test(s)) return { answer: T(l, planes.length + ' aircraft are in the map view right now' + live + '.', 'Abhi map view mein ' + planes.length + ' planes ud rahe hain' + live + '.', 'अभी मैप में ' + planes.length + ' विमान दिख रहे हैं' + live + '।'), action: null };
    if (/highest|unch|ooncha|ऊंच|ऊँच|altitude/.test(s) && planes.length) { var h = planes.slice().sort(function (a, b) { return (b.alt || 0) - (a.alt || 0); })[0]; return { answer: T(l, 'Highest in view: ' + h.cs + ' at ' + Math.round(h.alt / 0.3048).toLocaleString('en-IN') + ' ft.', 'Sabse uncha: ' + h.cs + ', ' + Math.round(h.alt / 0.3048).toLocaleString('en-IN') + ' ft par.', 'सबसे ऊंचा: ' + h.cs + ', ' + Math.round(h.alt / 0.3048).toLocaleString('en-IN') + ' फ़ीट पर।'), action: { type: 'focus', id: h.id } }; }
    if (/fastest|tez|speed|तेज़|तेज/.test(s) && planes.length) { var f = planes.slice().sort(function (a, b) { return (b.spd || 0) - (a.spd || 0); })[0]; return { answer: T(l, 'Fastest in view: ' + f.cs + ' at ' + Math.round(f.spd) + ' km/h.', 'Sabse tez: ' + f.cs + ', ' + Math.round(f.spd) + ' km/h.', 'सबसे तेज़: ' + f.cs + ', ' + Math.round(f.spd) + ' km/h।'), action: { type: 'focus', id: f.id } }; }
    if (ap.length === 1) return { answer: T(l, 'Where are you flying to from ' + ap[0].city + '? Say e.g. "' + ap[0].city + ' to Delhi tomorrow".', ap[0].city + ' se kahan jaana hai? Jaise "' + ap[0].city + ' se Delhi kal".', ap[0].city + ' से कहां जाना है? जैसे "' + ap[0].city + ' से दिल्ली कल"।'), action: null };
    return { answer: T(l, 'I can search a route ("Indore to Mumbai tomorrow"), count planes, find the highest or fastest one, or show a callsign.', 'Main route dhoondh sakta hoon ("Indore se Mumbai kal"), planes gin sakta hoon, sabse uncha/tez plane bata sakta hoon, ya callsign dikha sakta hoon.', 'मैं रूट खोज सकता हूं ("इंदौर से मुंबई कल"), विमान गिन सकता हूं, सबसे ऊंचा/तेज़ विमान बता सकता हूं या कॉलसाइन दिखा सकता हूं।'), action: null };
  }

  function ask(q) {
    var prompt = 'NOW: ' + now() + '\nCONTEXT:\n' + context() + '\nQUESTION: ' + q;
    var run = engine === 'builtin' ? viaBuiltin : engine === 'proxy' ? viaProxy : engine === 'gemini' ? viaGemini : null;
    if (!run) return Promise.resolve(Object.assign(offline(q), { via: NAMES.offline }));
    return timeout(run(prompt), 25000).then(parse).then(function (r) { r.via = NAMES[engine]; return r; })
      .catch(function () { return Object.assign(offline(q), { via: NAMES.offline + ' (AI did not answer)' }); });
  }
  function act(a) {
    if (!a) return;
    if (a.type === 'search' && D.BY[a.from] && D.BY[a.to]) { B.search(a.from, a.to, /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : B.today(1)); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }); }
    if (a.type === 'focus' && R.get(a.id)) { document.getElementById('radar').scrollIntoView({ behavior: 'smooth' }); setTimeout(function () { R.highlight(a.id, true); }, 400); }
  }

  function add(cls, html) { var log = document.getElementById('aiLog'), d = document.createElement('div'); d.className = 'msg ' + cls; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function send(q) {
    q = String(q || '').trim(); if (!q) return;
    add('me', R.esc(q));
    var th = add('bot thinking', '');
    (engine ? Promise.resolve() : pickEngine()).then(function () { return ask(q); }).then(function (r) {
      th.classList.remove('thinking');
      th.innerHTML = R.esc(r.answer || '…') + '<span class="via">via ' + R.esc(r.via) + '</span>';
      act(r.action);
    });
  }
  function open(v) {
    var p = document.getElementById('aiPanel'), fab = document.getElementById('aiFab');
    p.hidden = !v; fab.setAttribute('aria-expanded', String(v));
    if (v) { if (!engine) pickEngine(); document.getElementById('aiInput').focus(); }
  }
  function init() {
    document.getElementById('aiFab').addEventListener('click', function () { open(document.getElementById('aiPanel').hidden); });
    document.getElementById('aiClose').addEventListener('click', function () { open(false); });
    document.getElementById('aiForm').addEventListener('submit', function (e) { e.preventDefault(); var i = document.getElementById('aiInput'); send(i.value); i.value = ''; });
    document.getElementById('aiChips').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) send(b.textContent); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !document.getElementById('aiPanel').hidden) open(false); });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ask]'); if (!b) return;
      var p = R.get(b.dataset.ask); if (!p) return;
      open(true); send('Tell me about ' + p.cs);
    });
  }
  root.AI = { init: init, send: send, open: open, reset: function () { engine = null; proxyOk = null; }, offline: offline };
})(self);
