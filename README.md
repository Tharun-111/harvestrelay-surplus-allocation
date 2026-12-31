# HarvestRelay — Surplus Allocation Lab

A full-stack, fictional community food-surplus coordination prototype. It demonstrates how a small scheduling and inventory service can avoid over-allocation while matching sample donor lots to compatible sample recipient demand.

**Status:** local demonstration, not a food-safety system. No commercial or government partner, real donation, dispatch integration, verified environmental impact, or real recipient exists in this project. The simulated day and travel durations are illustrative. Food must never be assessed or handled based on this app.

## Screenshots from a tested fictional session

![Desktop screenshot of the sample scenario after a simulated handoff](docs/desktop.jpg)

<details><summary>Mobile screenshot</summary>

![Mobile screenshot](docs/mobile.jpg)

</details>

## What it demonstrates

- **Constrained matching:** category compatibility, donor ready time and cutoff, recipient operating window and remaining capacity, estimated travel and handling time.
- **Transparent route ordering:** earliest cutoff first, then tightest slack, then shortest modeled route. Alternatives are suggestions, not independently feasible reservations or a global optimum.
- **Transactional reservation lifecycle:** shared lot and recipient capacity are recomputed on every change; collection, delivery, cancellation, missed reservation and unsuccessful handoff retain different semantics.
- **Isolated demo sessions:** generated bearer-like demo tokens, sample state isolated across sessions, no real personal information. Memory sessions expire after 24 hours and are limited to 500 per process; local Mongo mode optionally persists the state and uses atomic revision-based compare-and-swap to protect concurrent writes.
- **Testable audit trail:** simulation clock and event sequence track only fictional workflow actions. Request identifiers make exact repeats idempotent. For the bounded sample, the command history is limited to 1,500 commands per session.

## Architecture

```mermaid
flowchart LR
  A["React dashboard"] -->|"JSON / X-Demo-Session"| B["Express API"]
  B --> C["Domain constraints + transitions"]
  C --> D["Memory store"]
  C --> E["Optional Mongo store / CAS"]
  C --> F["Route ordering + audit"]
```

Node.js/Express exposes the same API in local memory and optional MongoDB modes. React/Vite renders the workflow. The domain is pure logic; storage adapters isolate mutation and concurrency; the API maps errors into HTTP status codes. The Mongo path uses one versioned document for a demo session, one atomic compare-and-swap write per command and a TTL index for expiration.

## Run locally

Requires Node.js 22–24.

```bash
npm ci
npm test
npm run build
npm start
```

Open http://localhost:3000. The default is memory mode with no database and no account signup. Restarting clears memory.

Optional Mongo-backed demo: install Docker, then `docker compose up -d mongo`; create an environment variable `MONGODB_URI=mongodb://127.0.0.1:27017/harvest_relay` and run `npm start` in the same shell. The example local database is unauthenticated, binds to loopback only and is **not suitable for public hosting**. Use a disposable database for tests and do not enter personal information.

Optional real Mongo concurrency test: set `TEST_MONGODB_URI` to a disposable local test database before `npm test`. Without that variable, this test is explicitly skipped.

## Try the sample

1. Open the dashboard at 08:00; note that chilled meals are ranked first because their modeled cutoff is earliest.
2. Reserve 24 portions from the first eligible route. Other matching options update because capacity is shared.
3. Advance the simulation clock to the displayed pickup time; record collection.
4. Advance to the planned arrival; record delivery. Inspect delivered portions and the event sequence.
5. Try cancellation before collecting or mark a late collected transfer unsuccessful; observe the different capacity rules.
6. Reset the fictional session. A second browser session starts independently.

## Validation

Verified locally on 31 December 2026: **15 automated domain/HTTP tests passed; 1 optional real-Mongo integration skipped** (no database supplied). Production Vite build passed; Chromium desktop/mobile smoke passed reserve → timed collection → timed delivery → reset (24 simulated portions), and npm audit reported zero known vulnerabilities at test time. These are reproducible prototype checks, not validation of real-world food safety.

```bash
npm test                 # domain + HTTP tests; optional real Mongo integration
npm run build            # production bundle
npx playwright install chromium
npm run smoke            # desktop/mobile UI workflow
```

If a Chromium executable is already installed, set `CHROMIUM_PATH` to its location before running the smoke test. `CHROMIUM_ARGS` optionally accepts a JSON array of browser launch arguments. The CI workflow will run the same test/build steps; remote CI status must be checked independently.

## API

| Method | Path | Purpose |
|---|---|---|
| POST | /api/session | Create an isolated fictional scenario and token |
| GET | /api/state | Retrieve scenario, capacity, ranked matches |
| POST | /api/commands | Apply a validated command with requestId |
| POST | /api/reset | Reset only the active demo |
| GET | /health | Report process health and storage mode |

All session routes except creation require the `X-Demo-Session` header. Available commands: lot, need, reserve, advance, collect, deliver, cancel, fail.

## Why not simply sort by quantity?

A large lot can have a short cutoff or incompatible recipient intake times. The matcher derives pickup and arrival time, checks whether the modeled interval permits the transfer, and then prioritizes urgency. This greedy route order is deliberately inspectable, but it is not an optimizer, a travel planner, or real food suitability prediction. A real pilot would require independent food-safety expertise, a routing model, verified partners, authentication/authorization, privacy controls, monitoring, abuse limits, field testing and review.

Potential alignment: **SDG 2 (Zero Hunger)** and **SDG 12 (Responsible Consumption and Production)**. Alignment is the intended problem context, not evidence of actual impact.

## Ownership and review

Portfolio prototype developed with substantial AI-assisted implementation and testing. The repository's source and tests are the evidence for what the system does. Review and understand the code before presenting it in interviews.
