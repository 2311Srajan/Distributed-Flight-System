// Two scenarios run together against the booking API:
//   throughput  every request books a different seat and must get 201
//   contention  50 users ask for the same seat at the same moment; exactly one may get 201
//
//   k6 run load-test-booking.js                                 50 VUs, 30 s
//   k6 run -e VUS=1000 -e DURATION=5m load-test-booking.js
import http from 'k6/http';
import exec from 'k6/execution';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const wins = new Counter('contention_wins');
const refused = new Counter('contention_refused');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const options = {
  scenarios: {
    throughput: {
      executor: 'constant-vus',
      exec: 'bookFreeSeat',
      vus: Number(__ENV.VUS || 50),
      duration: __ENV.DURATION || '30s',
    },
    contention: {
      executor: 'per-vu-iterations',
      exec: 'fightForOneSeat',
      vus: 50,
      iterations: 1,
      startTime: '5s',
    },
  },
  thresholds: {
    'checks{scenario:throughput}': ['rate>0.99'],
    'http_req_duration{scenario:throughput}': ['p(95)>=0'], // listed so the summary reports it
    'http_reqs{scenario:throughput}': ['count>0'],
    contention_wins: ['count==1'],
    contention_refused: ['count==49'],
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

// A random two-letter airline per run, so the script can be repeated on the same database.
export function setup() {
  const pick = () => LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return { airline: pick() + pick() };
}

function book(flightNumber, seatNumber) {
  return http.post(`${BASE}/api/bookings`, JSON.stringify({ flightNumber, seatNumber, passengerName: 'Load Test' }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'POST /api/bookings' },
    responseCallback: http.expectedStatuses(201, 409),
  });
}

export function bookFreeSeat({ airline }) {
  const n = exec.scenario.iterationInTest; // unique across all users: 594 seats (1A to 99F) per flight
  const flight = Math.floor(n / 594) + 1;
  const seat = n % 594;
  const res = book(`${airline}${flight}`, `${Math.floor(seat / 6) + 1}${LETTERS[seat % 6]}`);
  check(res, { 'seat booked (201)': (r) => r.status === 201 });
}

export function fightForOneSeat({ airline }) {
  const status = book(`${airline}9999`, '12A').status;
  if (status === 201) wins.add(1);
  if (status === 409) refused.add(1);
}
