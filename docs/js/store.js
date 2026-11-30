/* Settings + bookings. Two backends with the same contract as booking-service:
 *   POST /api/bookings {flightNumber, passengerName, seatNumber} -> 201 booking | 409 seat taken | 400 invalid
 *   GET  /api/bookings?flightNumber=X -> confirmed bookings
 *   DELETE /api/bookings/{id} -> 204, frees the seat
 * "demo": runs in this browser. A seat-hold map plays the role of the seat_holds unique constraint, and an async
 * lock serialises check-and-insert so concurrent calls behave like the real database.
 * "api": calls the real Kotlin/Spring Boot service at the configured URL. */
(function (root) {
  'use strict';
  var KEY = 'aasmaan.v1';
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  var db = load();
  db.settings = db.settings || {};
  db.bookings = db.bookings || [];   // demo store rows
  db.holds = db.holds || {};         // "FLIGHT|SEAT" -> booking id  (demo seat_holds)
  db.mine = db.mine || [];           // trips booked from this browser: {id, mode, flight snapshot}
  db.seq = db.seq || 1000;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { } }

  var chain = Promise.resolve();   // async mutex
  function locked(fn) { var p = chain.then(fn, fn); chain = p.catch(function () { }); return p; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function err(status, msg) { var e = new Error(msg); e.status = status; return e; }
  var SEAT = /^[1-9][0-9]?[A-F]$/, FLIGHT = /^[A-Z0-9]{2}[0-9]{1,4}$/;

  var demo = {
    create: function (b) {
      var flight = String(b.flightNumber || '').trim().toUpperCase(), seat = String(b.seatNumber || '').trim().toUpperCase(), name = String(b.passengerName || '').trim();
      if (!FLIGHT.test(flight)) return Promise.reject(err(400, 'flightNumber must look like AI101'));
      if (!SEAT.test(seat)) return Promise.reject(err(400, 'seatNumber must look like 12A'));
      if (!name || name.length > 80) return Promise.reject(err(400, 'passengerName is required'));
      return locked(function () {
        return wait(4 + Math.random() * 10).then(function () {   // simulated network + DB time
          var k = flight + '|' + seat;
          if (db.holds[k]) throw err(409, 'Seat ' + seat + ' on flight ' + flight + ' is already booked');
          var row = { id: ++db.seq, passengerName: name, flightNumber: flight, seatNumber: seat, status: 'CONFIRMED', createdAt: new Date().toISOString() };
          db.holds[k] = row.id; db.bookings.push(row); save();
          return row;
        });
      });
    },
    list: function (flight) {
      return Promise.resolve(db.bookings.filter(function (b) { return b.flightNumber === flight && b.status === 'CONFIRMED'; }));
    },
    cancel: function (id) {
      return locked(function () {
        var b = db.bookings.find(function (x) { return x.id === id; });
        if (!b) throw err(404, 'Booking ' + id + ' not found');
        if (b.status !== 'CANCELLED') { b.status = 'CANCELLED'; delete db.holds[b.flightNumber + '|' + b.seatNumber]; save(); }
      });
    }
  };

  function base() { return (db.settings.apiBase || (root.AASMAAN_CONFIG || {}).apiBase || '').replace(/\/+$/, ''); }
  function call(method, path, body) {
    return fetch(base() + path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 204) return null;
        return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw err(r.status, j.error || ('HTTP ' + r.status)); return j; });
      });
  }
  var api = {
    create: function (b) { return call('POST', '/api/bookings', b); },
    list: function (flight) { return call('GET', '/api/bookings?flightNumber=' + encodeURIComponent(flight)); },
    cancel: function (id) { return call('DELETE', '/api/bookings/' + id); }
  };

  root.Store = {
    settings: function () { return db.settings; },
    setSettings: function (s) { Object.assign(db.settings, s); save(); },
    mode: function () { return base() ? 'api' : 'demo'; },
    apiBase: base,
    ping: function () { return base() ? fetch(base() + '/api/bookings?flightNumber=PING1', { method: 'GET' }).then(function (r) { return r.ok; }).catch(function () { return false; }) : Promise.resolve(false); },
    backend: function () { return base() ? api : demo; },
    mine: function () { return db.mine; },
    addMine: function (t) { db.mine.unshift(t); save(); },
    markMine: function (id, status) { db.mine.forEach(function (t) { if (t.booking.id === id) t.booking.status = status; }); save(); }
  };
})(self);
