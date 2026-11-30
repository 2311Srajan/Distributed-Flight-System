/* Search, seat map, booking, boarding passes and the 50-request race. */
(function (root) {
  'use strict';
  var D = root.Data, S = root.Store, esc = function (s) { return root.Radar.esc(s); };
  var state = { results: [], flight: null, seat: null, taken: {}, mineSeats: {} };
  var $ = function (id) { return document.getElementById(id); };

  function inr(n) { return '₹' + n.toLocaleString('en-IN'); }
  function durTxt(m) { return Math.floor(m / 60) + 'h ' + (m % 60 ? (m % 60) + 'm' : ''); }
  function today(offset) { var d = new Date(); d.setDate(d.getDate() + (offset || 0)); return d.toISOString().slice(0, 10); }
  function niceDate(s) { return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); }

  function fillSelects() {
    var opts = D.AIRPORTS.map(function (a) { return '<option value="' + a.code + '">' + a.city + ' (' + a.code + ')</option>'; }).join('');
    $('from').innerHTML = opts; $('to').innerHTML = opts;
    $('from').value = 'IDR'; $('to').value = 'BOM';
    $('date').value = today(1); $('date').min = today(0);
  }

  function search(from, to, date) {
    if (from) { $('from').value = from; $('to').value = to; if (date) $('date').value = date; }
    from = $('from').value; to = $('to').value; date = $('date').value;
    $('seatStage').hidden = true; state.flight = null;
    if (from === to) { $('results').innerHTML = '<div class="empty">Pick two different cities.</div>'; return; }
    state.results = D.schedule(from, to, date);
    var A = D.BY[from], B = D.BY[to];
    $('results').innerHTML = state.results.length ? state.results.map(function (f) {
      return '<article class="flight" data-id="' + f.id + '">' +
        '<div class="fl-id"><b>' + f.id + '</b><span>' + niceDate(f.date) + ' · ' + (f.nonstop ? 'Non-stop' : '1 stop') + '</span></div>' +
        '<div><div class="fl-time"><div><b>' + f.dep + '</b><small>' + A.code + ' ' + A.city + '</small></div><div><div class="fl-line"></div><small>' + durTxt(f.dur) + ' · ' + f.km.toLocaleString('en-IN') + ' km</small></div><div><b>' + f.arr + (f.arrNextDay ? '<sup>+1</sup>' : '') + '</b><small>' + B.code + ' ' + B.city + '</small></div></div></div>' +
        '<div class="fl-price"><b>' + inr(f.fare) + '</b><small>sample fare</small></div>' +
        '<button class="btn primary small" type="button" data-pick="' + f.id + '">Choose seat</button></article>';
    }).join('') : '<div class="empty">No flights on this route. Try another date.</div>';
  }

  function openSeats(id) {
    var f = state.results.find(function (x) { return x.id === id; }); if (!f) return;
    state.flight = f; state.seat = null;
    document.querySelectorAll('.flight').forEach(function (el) { el.classList.toggle('sel', el.dataset.id === id); });
    $('seatStage').hidden = false;
    $('seatStage').innerHTML = '<div class="empty">Loading seats…</div>';
    refreshTaken().then(drawSeats).then(function () { $('seatStage').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }
  function refreshTaken() {
    var f = state.flight, taken = Object.assign({}, D.presold(f.id, f.date)), mine = {};
    return S.backend().list(f.id).then(function (rows) {
      (rows || []).forEach(function (b) { taken[b.seatNumber] = 1; });
      S.mine().forEach(function (t) { if (t.booking.flightNumber === f.id && t.booking.status === 'CONFIRMED') mine[t.booking.seatNumber] = 1; });
      state.taken = taken; state.mineSeats = mine;
    }).catch(function (e) { toast('Could not load seats: ' + e.message, true); state.taken = taken; });
  }
  function drawSeats() {
    var f = state.flight, rows = '';
    for (var r = 1; r <= 30; r++) {
      rows += '<div class="seatrow">';
      'ABCDEF'.split('').forEach(function (c, i) {
        if (i === 3) rows += '<span class="rn">' + r + '</span>';
        var s = r + c, mine = state.mineSeats[s], taken = state.taken[s];
        rows += '<button type="button" class="seat' + (mine ? ' mine' : '') + (state.seat === s ? ' pick' : '') + '" data-seat="' + s + '"' + (taken || mine ? ' disabled' : '') + ' aria-label="Seat ' + s + (mine ? ', your seat' : taken ? ', taken' : ', free') + '">' + s + '</button>';
      });
      rows += '</div>';
    }
    var free = 180 - Object.keys(state.taken).length;
    $('seatStage').innerHTML =
      '<div class="cabin"><div class="cabin-key"><span><i style="background:#2A3C72"></i>Free</span><span><i style="background:#ffffff22"></i>Taken</span><span><i style="background:var(--amber)"></i>Yours</span></div>' + rows + '</div>' +
      '<form class="pax" id="paxForm"><h3>' + f.id + ' · ' + f.from + ' → ' + f.to + '</h3>' +
      '<p class="sub">' + niceDate(f.date) + ', departs ' + f.dep + ' · ' + free + ' seats free</p>' +
      '<div><span class="sub">Your seat</span><div class="picked" id="pickedSeat">' + (state.seat || 'Tap a seat') + '</div></div>' +
      '<label>Passenger name<input id="paxName" required maxlength="80" autocomplete="name" placeholder="Full name as on ID" value="' + esc(S.settings().lastName || '') + '"></label>' +
      '<button class="btn primary" type="submit" id="bookBtn"' + (state.seat ? '' : ' disabled') + '>🎫 Book seat ' + (state.seat || '') + '</button>' +
      '<p class="note">' + (S.mode() === 'api' ? 'Booking goes to your booking-service at ' + esc(S.apiBase()) + '.' : 'Demo store in this browser. Same rules as the real API: one seat, one confirmed booking.') + '</p></form>';
  }
  function pickSeat(s) {
    state.seat = s;
    document.querySelectorAll('.seat.pick').forEach(function (b) { b.classList.remove('pick'); });
    var b = document.querySelector('.seat[data-seat="' + s + '"]'); if (b) b.classList.add('pick');
    $('pickedSeat').textContent = s;
    $('bookBtn').disabled = false; $('bookBtn').textContent = '🎫 Book seat ' + s;
  }
  function book(e) {
    e.preventDefault();
    var f = state.flight, name = $('paxName').value.trim(); if (!f || !state.seat || !name) return;
    S.setSettings({ lastName: name });
    $('bookBtn').disabled = true; $('bookBtn').textContent = 'Booking…';
    S.backend().create({ flightNumber: f.id, passengerName: name, seatNumber: state.seat }).then(function (b) {
      S.addMine({ mode: S.mode(), booking: b, flight: f });
      toast('🎉 Seat ' + b.seatNumber + ' booked on ' + b.flightNumber);
      state.seat = null;
      renderTrips(b.id);
      return refreshTaken().then(drawSeats);
    }).catch(function (err) {
      if (err.status === 409) { toast('Seat ' + state.seat + ' was just taken by someone else. Pick another seat.', true); state.seat = null; return refreshTaken().then(drawSeats); }
      toast(err.message || 'Booking failed', true); $('bookBtn').disabled = false; $('bookBtn').textContent = '🎫 Book seat ' + state.seat;
    });
  }

  function renderTrips(newId) {
    var mine = S.mine(), el = $('tripList');
    var active = mine.filter(function (t) { return t.booking.status === 'CONFIRMED'; }).length;
    $('tripCount').hidden = !active; $('tripCount').textContent = active;
    if (!mine.length) { el.innerHTML = '<div class="empty">No trips yet. Search a route above and pick a seat.</div>'; return; }
    el.innerHTML = mine.map(function (t) {
      var b = t.booking, f = t.flight, A = D.BY[f.from], B = D.BY[f.to], c = b.status === 'CANCELLED';
      return '<article class="pass' + (c ? ' cancelled' : '') + (b.id === newId ? ' new' : '') + '"><div class="main">' +
        '<div class="route">' + f.from + ' <span>🛫 ─ ─ 🛬</span> ' + f.to + '</div>' +
        '<div class="cities"><span>' + A.city + '</span><span>' + B.city + '</span></div>' +
        '<dl><dt>Passenger</dt><dt>Flight</dt><dt>Date</dt><dd>' + esc(b.passengerName) + '</dd><dd>' + esc(b.flightNumber) + '</dd><dd>' + niceDate(f.date) + '</dd>' +
        '<dt>Departs</dt><dt>Booking</dt><dt>Status</dt><dd>' + f.dep + '</dd><dd>#' + b.id + '</dd><dd>' + (c ? 'Cancelled' : 'Confirmed') + '</dd></dl></div>' +
        '<div class="stub"><span class="badge">' + (t.mode === 'api' ? 'API' : 'DEMO') + '</span><div style="text-align:center"><small>SEAT</small><br><b>' + esc(b.seatNumber) + '</b></div>' +
        (c ? '<span></span>' : '<button type="button" data-cancel="' + b.id + '">Cancel</button>') + '</div></article>';
    }).join('');
  }
  function cancel(id) {
    var t = S.mine().find(function (x) { return x.booking.id === id; }); if (!t) return;
    if (t.mode !== S.mode()) { toast('This trip was booked ' + (t.mode === 'api' ? 'on the booking API' : 'in the demo store') + '. Switch the Booking API URL in Settings to cancel it.', true); return; }
    if (!confirm('Cancel seat ' + t.booking.seatNumber + ' on ' + t.booking.flightNumber + '? The seat will be released.')) return;
    S.backend().cancel(id).then(function () {
      S.markMine(id, 'CANCELLED'); renderTrips(); toast('Booking #' + id + ' cancelled. Seat ' + t.booking.seatNumber + ' is free again.');
      if (state.flight && state.flight.id === t.booking.flightNumber) refreshTaken().then(drawSeats);
    }).catch(function (e) { toast(e.message, true); });
  }

  /* The race: 50 parallel booking requests for one free seat. Exactly one may succeed. */
  function race() {
    var btn = $('raceBtn'), out = $('raceOut');
    btn.disabled = true;
    var flight = 'RC' + (100 + Math.floor(Math.random() * 900)), seat = '1A', N = 50;
    out.innerHTML = '<div class="race-grid">' + Array(N + 1).join('<i></i>') + '</div><div class="race-sum">Sending 50 requests for seat ' + seat + ' on ' + flight + ' at the same moment…</div>';
    var cells = out.querySelectorAll('.race-grid i'), t0 = performance.now(), wins = 0, conflicts = 0, other = 0;
    var reqs = [];
    for (var i = 0; i < N; i++) (function (i) {
      reqs.push(S.backend().create({ flightNumber: flight, passengerName: 'Racer ' + (i + 1), seatNumber: seat }).then(function (b) {
        wins++; cells[i].className = 'win'; return b;
      }).catch(function (e) { if (e.status === 409) conflicts++; else other++; cells[i].className = 'lose'; }));
    })(i);
    Promise.all(reqs).then(function (res) {
      var ms = Math.round(performance.now() - t0);
      var winner = res.filter(Boolean)[0];
      out.querySelector('.race-sum').innerHTML = (wins === 1 ? '✅ ' : '⚠️ ') + '<b>' + wins + '</b> confirmed, <b>' + conflicts + '</b> rejected with 409 Conflict' + (other ? ', ' + other + ' other errors' : '') + ' in ' + ms + ' ms.' +
        (winner ? ' Winner: ' + esc(winner.passengerName) + '.' : '') +
        '<br><span class="muted">' + (S.mode() === 'api' ? 'Ran against your booking-service at ' + esc(S.apiBase()) + '.' : 'Ran against the in-browser demo store. The real API enforces the same rule in PostgreSQL and is tested with 50 threads in CI.') + '</span>';
      if (winner) S.backend().cancel(winner.id).catch(function () { });  // clean up the test seat
      btn.disabled = false;
    });
  }

  function toast(msg, isErr) {
    var t = $('toast'); t.textContent = msg; t.className = 'toast' + (isErr ? ' err' : ''); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 4200);
  }

  function init() {
    fillSelects();
    $('searchForm').addEventListener('submit', function (e) { e.preventDefault(); search(); });
    $('swap').addEventListener('click', function () { var a = $('from').value; $('from').value = $('to').value; $('to').value = a; });
    $('results').addEventListener('click', function (e) { var b = e.target.closest('[data-pick]'); if (b) openSeats(b.dataset.pick); });
    $('seatStage').addEventListener('click', function (e) { var b = e.target.closest('.seat'); if (b && !b.disabled) pickSeat(b.dataset.seat); });
    $('seatStage').addEventListener('submit', book);
    $('tripList').addEventListener('click', function (e) { var b = e.target.closest('[data-cancel]'); if (b) cancel(Number(b.dataset.cancel)); });
    $('raceBtn').addEventListener('click', race);
    search(); renderTrips();
  }
  root.Booking = { init: init, search: search, state: state, toast: toast, renderTrips: renderTrips, today: today };
})(self);
