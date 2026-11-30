/* Airports and the sample schedule generator. Schedules and fares are generated for the demo, not real. */
(function (root) {
  'use strict';
  var AIRPORTS = [
    ['DEL', 'Delhi', 28.5562, 77.1000, ['dilli', 'दिल्ली', 'delhi', 'new delhi']],
    ['BOM', 'Mumbai', 19.0896, 72.8656, ['mumbai', 'bombay', 'मुंबई', 'bambai']],
    ['BLR', 'Bengaluru', 13.1986, 77.7066, ['bengaluru', 'bangalore', 'बेंगलुरु', 'banglore']],
    ['MAA', 'Chennai', 12.9941, 80.1709, ['chennai', 'madras', 'चेन्नई']],
    ['CCU', 'Kolkata', 22.6547, 88.4467, ['kolkata', 'calcutta', 'कोलकाता']],
    ['HYD', 'Hyderabad', 17.2403, 78.4294, ['hyderabad', 'हैदराबाद']],
    ['IDR', 'Indore', 22.7218, 75.8011, ['indore', 'इंदौर']],
    ['BHO', 'Bhopal', 23.2875, 77.3374, ['bhopal', 'भोपाल']],
    ['GOI', 'Goa', 15.3808, 73.8314, ['goa', 'गोवा']],
    ['AMD', 'Ahmedabad', 23.0772, 72.6347, ['ahmedabad', 'अहमदाबाद']],
    ['PNQ', 'Pune', 18.5821, 73.9197, ['pune', 'पुणे']],
    ['COK', 'Kochi', 10.1520, 76.4019, ['kochi', 'cochin', 'कोच्चि']],
    ['JAI', 'Jaipur', 26.8242, 75.8122, ['jaipur', 'जयपुर']],
    ['LKO', 'Lucknow', 26.7606, 80.8893, ['lucknow', 'लखनऊ']],
    ['GAU', 'Guwahati', 26.1061, 91.5859, ['guwahati', 'गुवाहाटी']],
    ['PAT', 'Patna', 25.5913, 85.0880, ['patna', 'पटना']],
    ['ATQ', 'Amritsar', 31.7096, 74.7973, ['amritsar', 'अमृतसर']],
    ['SXR', 'Srinagar', 33.9871, 74.7742, ['srinagar', 'श्रीनगर']],
    ['VNS', 'Varanasi', 25.4524, 82.8593, ['varanasi', 'banaras', 'वाराणसी']],
    ['NAG', 'Nagpur', 21.0922, 79.0472, ['nagpur', 'नागपुर']]
  ].map(function (a) { return { code: a[0], city: a[1], lat: a[2], lon: a[3], names: a[4] }; });
  var BY = {}; AIRPORTS.forEach(function (a) { BY[a.code] = a; });

  function rng(seedStr) { // mulberry32 seeded from a string, so the same route+date gives the same schedule
    var h = 1779033703 ^ seedStr.length;
    for (var i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return function () { h += 0x6D2B79F5; var t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function km(a, b) {
    var R = 6371, toR = Math.PI / 180, dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    var x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(min) { min = ((min % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  function schedule(from, to, date) {
    var A = BY[from], B = BY[to]; if (!A || !B || from === to) return [];
    var r = rng(from + to + date), dist = km(A, B);
    var dur = Math.round(35 + dist / 12.5);            // ~750 km/h cruise + taxi/climb
    var n = 4 + Math.floor(r() * 4), out = [], used = {};
    for (var i = 0; i < n; i++) {
      var dep = 330 + Math.floor(r() * 64) * 15;        // 05:30 to ~21:15, 15-minute slots
      if (used[dep]) continue; used[dep] = 1;
      var num = 100 + Math.floor(r() * 900);
      var fare = Math.round((1800 + dist * 3.6) * (0.8 + r() * 0.7) / 50) * 50;
      out.push({ id: 'AS' + num, from: from, to: to, date: date, dep: hhmm(dep), arr: hhmm(dep + dur), dur: dur, arrNextDay: dep + dur >= 1440, fare: fare, km: Math.round(dist), nonstop: dist < 1500 || r() > .3 });
    }
    return out.sort(function (a, b) { return a.dep < b.dep ? -1 : 1; });
  }
  // Seats already sold on a sample flight (so the cabin doesn't look empty). Deterministic per flight+date.
  function presold(flightId, date) {
    var r = rng(flightId + date + 'seats'), taken = {};
    var count = 40 + Math.floor(r() * 70);
    for (var i = 0; i < count; i++) taken[(1 + Math.floor(r() * 30)) + 'ABCDEF'[Math.floor(r() * 6)]] = 1;
    return taken;
  }
  function findAirport(text) {
    text = String(text || '').toLowerCase();
    var hits = [];
    AIRPORTS.forEach(function (a) {
      var idx = -1;
      a.names.concat([a.code.toLowerCase()]).forEach(function (n) {
        var re = n.length === 3 && /^[a-z]+$/.test(n) ? new RegExp('\\b' + n + '\\b') : null;
        var i = re ? text.search(re) : text.indexOf(n);
        if (i >= 0 && (idx < 0 || i < idx)) idx = i;
      });
      if (idx >= 0) hits.push({ a: a, i: idx });
    });
    return hits.sort(function (x, y) { return x.i - y.i; }).map(function (h) { return h.a; });
  }
  root.Data = { AIRPORTS: AIRPORTS, BY: BY, schedule: schedule, presold: presold, findAirport: findAirport, km: km, rng: rng };
})(self);
