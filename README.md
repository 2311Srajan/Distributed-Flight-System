# ✈️ Distributed Flight System

**Author:** Srajan Mishra ([GitHub](https://github.com/2311Srajan) · [LinkedIn](https://linkedin.com/in/srajanmishra23))

A flight booking backend (Kotlin, Spring Boot, PostgreSQL) with a live web front end, **Aasmaan**: a real-time flight radar over India, seat booking that cannot double-book, and an AI copilot that answers in Hindi, Hinglish or English.

**Live demo:** https://2311srajan.github.io/Distributed-Flight-System/

![Aasmaan demo](docs/demo.gif)

## What you can do in the live demo
| | |
|---|---|
| 🌍 **Live radar** | Real aircraft over India from the [OpenSky Network](https://opensky-network.org) (adsb.lol / airplanes.live as backups), refreshed every 30 s. Planes move smoothly between updates (dead reckoning on speed and heading). Click a plane for callsign, altitude, speed, heading and climb/descent. If every live feed is down, the map shows simulated traffic on real routes and says **SIMULATED** clearly. |
| 🛫 **Book a seat** | Search 20 Indian airports, pick a seat on a 180-seat cabin map, get a boarding pass. Cancel to free the seat. Schedules and fares are **sample data**, not real airline fares. |
| 🏁 **The race** | Fires 50 booking requests for one seat at the same moment and shows that exactly one wins and 49 get `409 Conflict`. |
| ✨ **AI copilot** | "Indore se Delhi kal ki flight", "Kitne planes ud rahe hain?", "सबसे ऊंचा विमान कौन सा है?". It answers only from what is on screen (radar, schedule, your trips) and can run a search or fly the map to a plane. Engines: Chrome's on-device AI (Gemini Nano), the project's Gemini proxy, or your own Gemini key; without any of them an offline parser still handles routes, dates and radar questions. |

By default the demo books against an **in-browser store** that follows the same contract and rules as the API. Point it at a running `booking-service` in ⚙️ Settings (e.g. `http://localhost:8080`) and every booking, cancel and race goes to the real backend.

## Backend

### Booking API (Kotlin, Spring Boot, PostgreSQL)
| Method | Endpoint | Result |
| :--- | :--- | :--- |
| `POST` | `/api/bookings` `{"flightNumber":"AI101","passengerName":"Srajan","seatNumber":"12A"}` | `201` booking · `409` seat already booked · `400` invalid input |
| `GET` | `/api/bookings/{id}` | `200` booking · `404` |
| `GET` | `/api/bookings?flightNumber=AI101` | confirmed bookings on that flight |
| `DELETE` | `/api/bookings/{id}` | `204`, booking cancelled and its seat released |

### How double booking is prevented
Every booking first inserts a row into `seat_holds`, which has a **database-level unique constraint on (flight_number, seat_number)**, inside the same transaction as the booking. When many requests race for one seat, the database accepts exactly one insert; the rest roll back and get `409 Conflict`. Cancelling deletes the hold so the seat can be booked again. Because the database enforces it, this holds across any number of API instances.

`BookingServiceTest` checks this, including **50 threads booking the same seat at once → exactly 1 booking**. The tests run in GitHub Actions on every push.

### Tracking service (Node.js, Express, GraphQL, MongoDB)
`tracking-service/` keeps each flight's current status and an **append-only event log in MongoDB**:
every status change (e.g. `SCHEDULED → DEPARTED → LANDED`) is written as its own `FlightEvent` document with `fromStatus`, `toStatus`, location, altitude and time. The model blocks updates and deletes, so the log is a complete audit trail, and a compound index on `(flightNumber, at)` serves latest-first history reads.

| Method | Endpoint | Result |
| :--- | :--- | :--- |
| `POST` | `/api/flights/{flightNumber}/status` `{"status":"DEPARTED","currentLocation":"IDR","altitude":3000}` | `201` current status · `400` missing fields |
| `GET` | `/api/flights/{flightNumber}/events?limit=50` | event history, latest first |
| `POST` | `/graphql` | `getTracking`, `getAllTracking`, `flightHistory(flightNumber, limit)`, `updateFlightStatus` |

`npm test` in `tracking-service/` runs the API against an in-memory MongoDB (ordering, per-flight isolation, validation, append-only guard, index); it also runs in GitHub Actions.

### Run locally
Prerequisites: JDK 17, Docker.
```bash
docker compose up -d            # PostgreSQL, MongoDB, Redis, tracking-service
cd booking-service && ./gradlew bootRun     # API on http://localhost:8080
./gradlew test                  # unit + concurrency tests (H2 in memory)
```
Then open the live demo, ⚙️ Settings → Booking API URL → `http://localhost:8080`. (CORS allows the GitHub Pages site and localhost.)

To run the web app locally: `cd docs && python3 -m http.server 5500`, then open http://localhost:5500.

The booking service uses PostgreSQL; the tracking service uses MongoDB. Redis is provisioned in Docker Compose but not used yet.

## Load testing
```bash
k6 run load-test-booking.js                              # 50 VUs, 30 s
k6 run -e VUS=1000 -e DURATION=5m load-test-booking.js
```
Two scenarios run together: **throughput** (every request books a different seat, expects `201`) and **contention** (50 users hit the same seat; the run fails unless exactly one `201` comes back).

**Results** (19 Dec 2026, [Load test workflow](.github/workflows/load-test.yml), PostgreSQL 15, SQL logging off):

| Users | Duration | Bookings | Req/s | p50 | p95 | p99 | Failed |
|---|---|---|---|---|---|---|---|
| 50 | 30 s | 40,110 | 1,336 | 28 ms | 97 ms | 155 ms | 0 |
| 1,000 | 5 min | 700,602 | 2,333 | 395 ms | 672 ms | 826 ms | 0 |

In both runs, 50 users asking for one seat gave exactly 1 booking and 49 refusals. Afterwards the database held 740,714 seats and no seat twice.

**Limits:** k6, the API and PostgreSQL shared one GitHub runner, so these numbers compare changes and are not production capacity. They replace the earlier figures (820 req/s, p95 ~45 ms), which came from a script that booked the same seat on every request.

## Repository layout
```
booking-service/   Kotlin + Spring Boot booking API (+ JUnit tests)
tracking-service/  Node.js + GraphQL tracking service
docs/              Aasmaan web app (GitHub Pages)
proxy/worker.js    Cloudflare Worker that keeps the Gemini key server-side (shared with BolRegister and Waitless AI)
load-test-booking.js  k6 load test
deploy.sh          build, start and health-check the stack
```

## My role
I used Claude Code to build faster. I decided what to build and tested it.

- **Mine:** the project idea and the first version (September and October 2026): the Kotlin booking service, the Node.js tracking service, Docker Compose, the GitHub Actions setup and the first load test scripts.
- **Built with Claude Code:** the database seat lock and its 50-thread test, the Aasmaan web app with live radar and AI copilot, and the MongoDB event log.

## AI proxy setup (owner only)
The copilot and the live radar use the Cloudflare Worker in `proxy/worker.js`. It adds a `flights` AI mode and a `GET /radar` route (OpenSky blocks direct browser requests from other sites, so the worker relays it and caches it for 20 s) to the existing BolRegister / Waitless AI proxy. Paste the file into the existing worker in the Cloudflare dashboard and deploy; the `GEMINI_API_KEY` secret stays as it is. Until then the radar shows clearly labelled simulated traffic, and the copilot uses Chrome's on-device AI, a visitor's own key, or the offline parser.
