/* Page wiring: departure board, stars, aircraft list, settings. */
(function (root) {
  'use strict';
  var R = root.Radar, S = root.Store, B = root.Booking, $ = function (id) { return document.getElementById(id); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Split-flap departure board: the hero's one loud moment */
  var ROWS = [
    ['AS214', 'IDR', 'BOM', 'ON TIME', 'on'], ['AS502', 'DEL', 'BLR', 'BOARDING', 'board'], ['AS117', 'BHO', 'DEL', 'ON TIME', 'on'],
    ['AS631', 'MAA', 'CCU', 'DELAYED', 'delay'], ['AS388', 'GOI', 'HYD', 'BOARDING', 'board'], ['AS745', 'JAI', 'GAU', 'ON TIME', 'on']
  ];
  var CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789→';
  function rowText(r) { return (r[0] + ' ' + r[1] + '→' + r[2] + ' ' + r[3]).padEnd(24, ' ').slice(0, 24); }
  function buildBoard() {
    var board = $('board'); board.innerHTML = '';
    for (var k = 0; k < 3; k++) {
      var row = document.createElement('div'); row.className = 'board-row';
      for (var i = 0; i < 24; i++) { var f = document.createElement('span'); f.className = 'flap'; f.textContent = ' '; row.appendChild(f); }
      board.appendChild(row);
    }
    board.setAttribute('aria-label', 'Departure board');
    var start = 0;
    function show() {
      var rows = [0, 1, 2].map(function (k) { return ROWS[(start + k) % ROWS.length]; });
      board.setAttribute('aria-label', 'Departure board: ' + rows.map(function (r) { return r[0] + ' ' + r[1] + ' to ' + r[2] + ' ' + r[3].toLowerCase(); }).join(', '));
      rows.forEach(function (r, k) {
        var text = rowText(r), flaps = board.children[k].children, statusFrom = text.indexOf(r[3]);
        Array.prototype.forEach.call(flaps, function (f, i) {
          var target = text[i], cls = 'flap' + (i >= statusFrom && i < statusFrom + r[3].length ? ' st-' + r[4] : '');
          if (reduce) { f.textContent = target; f.className = cls; return; }
          var steps = 3 + Math.floor(Math.random() * 6), n = 0;
          (function spin() {
            setTimeout(function () {
              f.className = 'flap'; void f.offsetWidth; f.className = 'flap flip';
              f.textContent = n++ < steps ? CH[Math.floor(Math.random() * CH.length)] : target;
              if (n <= steps) spin(); else f.className = cls;
            }, n === 0 ? i * 28 + k * 90 : 65);
          })();
        });
      });
      start = (start + 1) % ROWS.length;
    }
    show(); if (!reduce) setInterval(show, 6000);
  }
  function stars() {
    var g = document.querySelector('.stars'), r = root.Data.rng('stars'), h = '';
    for (var i = 0; i < 90; i++) h += '<circle cx="' + Math.round(r() * 1200) + '" cy="' + Math.round(r() * 360) + '" r="' + (r() * 1.4 + .3).toFixed(1) + '" style="animation-delay:' + (r() * 4).toFixed(1) + 's"/>';
    g.innerHTML = h;
    if (reduce) { var svg = document.querySelector('.sky'); if (svg.pauseAnimations) svg.pauseAnimations(); }
  }

  /* Aircraft list beside the map */
  function renderList() {
    var q = $('planeFilter').value.trim().toUpperCase(), hi = R.highlighted();
    var list = R.inView().filter(function (p) { return !q || p.cs.toUpperCase().indexOf(q) >= 0; })
      .sort(function (a, b) { return (b.alt || 0) - (a.alt || 0); });
    $('planeCount').textContent = list.length;
    $('planeList').innerHTML = list.slice(0, 150).map(function (p) {
      return '<li><button type="button" data-plane="' + R.esc(p.id) + '"' + (p.id === hi ? ' class="on"' : '') + '><span class="cs">' + R.esc(p.cs) + '</span><span class="alt">' + (p.ground ? 'ground' : Math.round((p.alt || 0) / 0.3048).toLocaleString('en-IN') + ' ft') + '</span>' +
        '<span class="meta">' + R.esc(p.country || p.type || '') + (p.spd ? ' · ' + Math.round(p.spd) + ' km/h' : '') + '</span></button></li>';
    }).join('') || '<li class="muted" style="padding:12px">No aircraft match.</li>';
  }

  function apiStatus() {
    var el = $('apiStatus');
    if (S.mode() !== 'api') { el.textContent = 'Bookings run on the in-browser demo store, with the same seat rules as the real API.'; return; }
    el.textContent = 'Checking booking API at ' + S.apiBase() + '…';
    S.ping().then(function (ok) { el.textContent = ok ? '🟢 Connected to booking API at ' + S.apiBase() : '🔴 Booking API at ' + S.apiBase() + ' did not answer. Start booking-service or clear the URL in Settings.'; });
  }
  function settings() {
    var d = $('settings');
    $('openSettings').addEventListener('click', function () { $('apiBase').value = S.settings().apiBase || ''; $('geminiKey').value = S.settings().geminiKey || ''; d.showModal(); });
    d.addEventListener('close', function () {
      if (d.returnValue !== 'save') return;
      S.setSettings({ apiBase: $('apiBase').value.trim(), geminiKey: $('geminiKey').value.trim() });
      root.AI.reset(); apiStatus(); B.search(); B.toast('Settings saved');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    stars(); buildBoard();
    R.onChange(renderList);
    R.init();
    B.init(); root.AI.init(); settings(); apiStatus();
    $('planeFilter').addEventListener('input', renderList);
    $('planeList').addEventListener('click', function (e) { var b = e.target.closest('[data-plane]'); if (b) R.highlight(b.dataset.plane, true); });
    $('refreshRadar').addEventListener('click', function () { $('radarStatus').textContent = 'Refreshing…'; R.load(); });
  });
})(self);
