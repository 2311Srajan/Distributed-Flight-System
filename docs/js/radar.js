/* Live radar. Real aircraft positions over India.
 * Sources, first that answers wins:
 *   1. OpenSky Network REST API (anonymous, India bounding box)
 *   2. adsb.lol (community ADS-B feed, 250 nm around the map centre)
 *   3. airplanes.live (same format as adsb.lol)
 *   4. Simulation on real Indian routes, clearly labelled SIMULATED when every live source fails.
 * Between refreshes each aircraft is moved forward along its heading at its ground speed (dead reckoning),
 * so the map moves smoothly instead of jumping every 30 seconds. */
(function (root) {
  'use strict';
  var REFRESH_MS = 30000, BBOX = { lamin: 5, lomin: 66, lamax: 37, lomax: 98 };
  var map, layer, markers = {}, planes = {}, source = '', lastFetch = 0, highlighted = null, listeners = [], timer;
  var PLANE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#EAF0FF" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';

  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (_, j) { setTimeout(function () { j(new Error('timeout')); }, ms); })]); }
  function getJSON(url) { return withTimeout(fetch(url, { cache: 'no-store' }), 12000).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }

  function parseOpenSky(j) {
    var t = j.time || Date.now() / 1000;
      return (j.states || []).filter(function (s) { return s[5] != null && s[6] != null; }).map(function (s) {
        return { id: s[0], cs: (s[1] || '').trim() || s[0].toUpperCase(), country: s[2], lon: s[5], lat: s[6], alt: s[7] != null ? s[7] : s[13], ground: s[8], spd: s[9] != null ? s[9] * 3.6 : null, hdg: s[10] || 0, vr: s[11], t: s[3] || t, type: '' };
      });
  }
  // OpenSky blocks direct browser calls from other sites (CORS), so the project's Cloudflare Worker relays it.
  function fromProxy() {
    var base = ((root.AASMAAN_CONFIG || {}).aiProxyUrl || '').replace(/\/+$/, '');
    if (!base) return Promise.reject(new Error('no proxy'));
    return getJSON(base + '/radar').then(parseOpenSky);
  }
  function fromOpenSky() {
    var q = Object.keys(BBOX).map(function (k) { return k + '=' + BBOX[k]; }).join('&');
    return getJSON('https://opensky-network.org/api/states/all?' + q).then(parseOpenSky);
  }
  function fromAdsb(host) {
    var c = map ? map.getCenter() : { lat: 22.5, lng: 79 };
    return getJSON('https://' + host + '/v2/point/' + c.lat.toFixed(2) + '/' + c.lng.toFixed(2) + '/250').then(function (j) {
      var now = (j.now || Date.now()) / 1000;
      return (j.ac || []).filter(function (a) { return a.lat != null && a.lon != null; }).map(function (a) {
        var ground = a.alt_baro === 'ground';
        return { id: a.hex, cs: (a.flight || '').trim() || (a.r || a.hex).toUpperCase(), country: '', lon: a.lon, lat: a.lat, alt: ground ? 0 : (a.alt_baro || a.alt_geom || 0) * 0.3048, ground: ground, spd: a.gs != null ? a.gs * 1.852 : null, hdg: a.track || a.true_heading || 0, vr: a.baro_rate != null ? a.baro_rate * 0.00508 : null, t: now - (a.seen_pos || 0), type: a.t || '', reg: a.r || '' };
      });
    });
  }
  var sim = null;
  function fromSim() {
    var D = root.Data, A = D.AIRPORTS, now = Date.now() / 1000;
    if (!sim) {
      var r = D.rng('sim' + new Date().toDateString()); sim = [];
      for (var i = 0; i < 42; i++) {
        var a = A[Math.floor(r() * A.length)], b = A[Math.floor(r() * A.length)]; if (a === b) continue;
        sim.push({ a: a, b: b, p: r(), cs: 'SIM' + (100 + i), alt: 9000 + Math.floor(r() * 30) * 100, spd: 760 + Math.floor(r() * 120) });
      }
    }
    return Promise.resolve(sim.map(function (s, i) {
      var len = D.km(s.a, s.b), p = (s.p + (now % 100000) * (s.spd / 3600) / len) % 1;
      var lat = s.a.lat + (s.b.lat - s.a.lat) * p, lon = s.a.lon + (s.b.lon - s.a.lon) * p;
      var hdg = (Math.atan2((s.b.lon - s.a.lon) * Math.cos(lat * Math.PI / 180), s.b.lat - s.a.lat) * 180 / Math.PI + 360) % 360;
      return { id: 'sim' + i, cs: s.cs, country: 'Simulated ' + s.a.code + '→' + s.b.code, lat: lat, lon: lon, alt: s.alt, ground: false, spd: s.spd, hdg: hdg, vr: 0, t: now, type: '' };
    }));
  }
  var SOURCES = [
    { name: 'OpenSky Network', live: true, fn: fromProxy },
    { name: 'OpenSky Network', live: true, fn: fromOpenSky },
    { name: 'adsb.lol', live: true, fn: function () { return fromAdsb('api.adsb.lol'); } },
    { name: 'airplanes.live', live: true, fn: function () { return fromAdsb('api.airplanes.live'); } },
    { name: 'Simulation', live: false, fn: fromSim }
  ];

  function fetchPlanes() {
    var i = 0;
    function next() {
      var s = SOURCES[i++];
      return s.fn().then(function (list) {
        if (s.live && !list.length) throw new Error('empty');
        return { src: s, list: list };
      }).catch(function (e) { if (i < SOURCES.length) return next(); throw e; });
    }
    return next();
  }

  function icon(p) {
    return L.divIcon({ className: 'ac' + (highlighted === p.id ? ' hi' : ''), html: PLANE_SVG.replace('<svg', '<svg style="transform:rotate(' + Math.round(p.hdg) + 'deg)"'), iconSize: [26, 26], iconAnchor: [13, 13] });
  }
  function fmt(n, d) { return n == null || isNaN(n) ? '–' : Math.round(n).toLocaleString('en-IN') + (d || ''); }
  function popupHtml(p) {
    var ft = p.alt != null ? p.alt / 0.3048 : null;
    var vr = p.vr == null ? '–' : (Math.abs(p.vr) < 1 ? 'level' : (p.vr > 0 ? '↗ climbing' : '↘ descending'));
    return '<div class="pop"><h4>✈️ ' + esc(p.cs) + '</h4><dl>' +
      (p.country ? '<dt>Origin</dt><dd>' + esc(p.country) + '</dd>' : '') +
      (p.type ? '<dt>Aircraft</dt><dd>' + esc(p.type) + (p.reg ? ' · ' + esc(p.reg) : '') + '</dd>' : '') +
      '<dt>Altitude</dt><dd>' + (p.ground ? 'on ground' : fmt(ft, ' ft') + ' (' + fmt(p.alt, ' m') + ')') + '</dd>' +
      '<dt>Speed</dt><dd>' + fmt(p.spd, ' km/h') + '</dd>' +
      '<dt>Heading</dt><dd>' + fmt(p.hdg, '°') + '</dd>' +
      '<dt>Vertical</dt><dd>' + vr + '</dd></dl>' +
      '<button class="btn primary small" data-ask="' + esc(p.id) + '" type="button">✨ Ask AI about ' + esc(p.cs) + '</button></div>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function apply(res) {
    source = res.src; lastFetch = Date.now();
    var seen = {};
    res.list.forEach(function (p) {
      seen[p.id] = 1; p.fetchedAt = Date.now();
      planes[p.id] = p;
      var m = markers[p.id];
      if (!m) {
        m = markers[p.id] = L.marker([p.lat, p.lon], { icon: icon(p), keyboard: false, title: p.cs }).addTo(layer);
        m.bindPopup(function () { return popupHtml(planes[p.id]); });
        m.on('click', function () { highlight(p.id, false); });
      } else {
        m.setLatLng([p.lat, p.lon]);
        var svg = m.getElement() && m.getElement().querySelector('svg');
        if (svg) svg.style.transform = 'rotate(' + Math.round(p.hdg) + 'deg)';
      }
    });
    Object.keys(markers).forEach(function (id) { if (!seen[id]) { layer.removeLayer(markers[id]); delete markers[id]; delete planes[id]; } });
    status();
    notify();
  }
  function tick() { // dead reckoning
    var now = Date.now();
    Object.keys(planes).forEach(function (id) {
      var p = planes[id]; if (p.ground || !p.spd) return;
      var dt = Math.min((now - p.fetchedAt) / 1000, 90); if (dt <= 0) return;
      var d = p.spd / 3600 * dt, r = p.hdg * Math.PI / 180;
      var lat = p.lat + (d * Math.cos(r)) / 111.2, lon = p.lon + (d * Math.sin(r)) / (111.2 * Math.cos(p.lat * Math.PI / 180));
      var m = markers[id]; if (m) m.setLatLng([lat, lon]);
      p.curLat = lat; p.curLon = lon;
    });
  }
  function status() {
    var el = document.getElementById('radarStatus'), n = Object.keys(planes).length;
    var when = new Date(lastFetch).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.innerHTML = source.live
      ? '<span class="src"><span class="dot"></span>Live from ' + esc(source.name) + ' · ' + n + ' aircraft · updated ' + when + '</span>'
      : '<span class="src"><span class="dot sim"></span>SIMULATED: live feeds did not answer, showing simulated traffic on real routes. Retrying every 30 s.</span>';
  }
  function load() {
    return fetchPlanes().then(apply).catch(function () {
      document.getElementById('radarStatus').textContent = 'Could not load aircraft. Check your connection and press Refresh.';
    });
  }
  function highlight(id, fly) {
    var prev = highlighted; highlighted = id;
    [prev, id].forEach(function (k) { if (k && markers[k] && planes[k]) markers[k].setIcon(icon(planes[k])); });
    if (fly && markers[id]) { map.flyTo(markers[id].getLatLng(), Math.max(map.getZoom(), 7), { duration: 1.2 }); markers[id].openPopup(); }
    notify();
  }
  function notify() { listeners.forEach(function (f) { try { f(); } catch (e) { } }); }

  function init() {
    map = L.map('map', { zoomControl: true, worldCopyJump: true, preferCanvas: false }).setView([22.5, 79], 5);
    // Esri dark gray canvas (no API key needed) + its label layer
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 12, attribution: 'Tiles © <a href="https://www.esri.com">Esri</a>, HERE, Garmin, © OpenStreetMap contributors'
    }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 12 }).addTo(map);
    layer = L.layerGroup().addTo(map);
    root.Data.AIRPORTS.forEach(function (a) {
      L.circleMarker([a.lat, a.lon], { radius: 3, color: '#FFB547', weight: 1, fillOpacity: .9 }).bindTooltip(a.code + ' · ' + a.city, { direction: 'top' }).addTo(map);
    });
    map.on('moveend', notify);
    load();
    timer = setInterval(load, REFRESH_MS);
    setInterval(tick, 1000);
  }

  root.Radar = {
    init: init, load: load, highlight: highlight,
    onChange: function (f) { listeners.push(f); },
    source: function () { return source; },
    all: function () { return Object.keys(planes).map(function (k) { return planes[k]; }); },
    get: function (id) { return planes[id]; },
    inView: function () {
      if (!map) return [];
      var b = map.getBounds();
      return root.Radar.all().filter(function (p) { return b.contains([p.curLat || p.lat, p.curLon || p.lon]); });
    },
    highlighted: function () { return highlighted; },
    esc: esc
  };
})(self);
