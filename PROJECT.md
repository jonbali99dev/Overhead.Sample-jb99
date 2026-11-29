# Sample flight tracker port implementation plan

[Manual Cloudflare install](README.md#install-on-cloudflare)

> **For the worker agent:** Use the executing-plans skill to work through the checkboxes in order. Work in this repository. Refer to the original Overhead checkout for source and tests. Make each milestone independently reviewable.

**Goal:** Deliver a standalone flight tracker for Sample Coffee Marrickville. Staff can change flight display settings in a browser and publish to the café screen without an account. Sample owns hosting, and the maintainer ships code from GitHub.

**Architecture:** A Cloudflare Worker serves static browser assets and same-origin APIs. D1 holds the venue's published flight settings. The projector fetches the latest revision on page load and locally predicts flyovers using the original Overhead logic.

**Stack:** Node 22+, npm, browser ES modules, Cloudflare Workers and D1, GitHub, adsb.lol and the original route fallback subject to terms review.

**Source:** [Original Overhead at ffab129](https://github.com/jonbali99dev/Overhead/tree/ffab129e0a53b72e5dd23ebeeb1a5a5124ed1825)
**Destination:** [Overhead.Sample-jb99](https://github.com/jonbali99dev/Overhead.Sample-jb99)

## Scope and product decisions

- Keep live flight detection, projected pass timing, direction, shadow silhouettes, flight labels, reduced-motion behavior, source attribution, and an editor-only simulated flight. Use Marrickville's existing coordinates, −33.912661 and 151.166547, and retain the original east-facing direction defaults. Keep the site's coordinates fixed in this single-venue port.
- Staff can control live tracking with **Enable Overhead**, tune the flight trigger and appearance, preview changes locally and explicitly publish. Live tracking defaults to on. Use a simulated flight to check the display during calibration.
- Serve the editor at `/control` and the passive fullscreen-ready projector at `/sample`. Serve a two-link home page at `/`. Exclude Metro, clocks, document layouts, direct media uploads and media management. The embedded Cargo page can include video. This flight-only cut needs one D1 database and zero R2 buckets.
- Keep the staff editor public and account-free as requested. Anyone with the URL can publish valid settings. Same-origin checks and validation limit how the API can be used and leave direct public access in place. Confirm Sample accepts this before a public launch.
- Show **Site updated** and **Settings published** on the editor, formatted in `Australia/Sydney`. The first comes from the deployed build timestamp and commit, and the second from the last successful D1 write. Keep the passive display clear of release information during flyovers.
- Keep Sample state, deploy configuration and credentials independent of the original Overhead production environment. Use isolated state in local development and staging. Never copy upstream production IDs, URLs, deploy workflows, secrets, or live settings.
- Carry source attribution and license notices for adopted assets and confirm the right to redistribute the original application and assets in Sample's repository. The Sample owner confirms feed, route provider and Cloudflare terms for café use before public launch.

## File map and contracts

| File or directory | Responsibility |
| --- | --- |
| `public/control.html`, `public/control.js` | Flight controls, draft state, simulated flight, publish status and release dates |
| `public/projector.html`, `public/projector.js`, `public/style.css` | Passive screen, settings refresh and rendering |
| `public/config.js`, `public/flight.js`, `public/tracking.js`, `public/model-code.js`, `public/aircraft-shapes.js`, `public/aircraft/` | Adopted flight settings, algorithms and licensed silhouettes |
| `src/worker.js`, `src/settings.js`, `src/aircraft.js`, `src/route.js`, `lib/routes.js` | Request routing, D1 settings contract and upstream feed handling |
| `migrations/0001_settings.sql`, `wrangler.jsonc` | Single-venue store and deployment bindings |
| `scripts/build-release.mjs`, `public/deployment.js` | Generate public build timestamp and Git SHA. Ignore the generated file in Git |
| `test/`, `package.json`, `package-lock.json`, `README.md` | Regression tests, pinned tools, local workflow and operator guide |

- `GET /api/settings` returns `{ revision, settings, publishedAt }`. An untouched database returns revision `0`, sanitized defaults and `publishedAt: null`. Read responses use `Cache-Control: no-store`.
- `POST /api/settings` accepts JSON `{ baseRevision, settings }`. The Worker validates shape and limits and atomically updates only the matching revision. Success returns the same record shape with the new revision and server-generated ISO timestamp. Stale revision returns `409` with the latest record. Invalid input returns `400`, foreign or absent Origin returns `403`, and unavailable D1 returns `503`. Limit the body to 16 KiB including streamed requests and return `413` on overflow.
- `GET /api/aircraft` returns `{ observedAt, aircraft }` for the fixed venue. `GET /api/route?callsign=…&lat=…&lon=…` returns `{ route }`, including `null` when no plausible route exists. Preserve the original client conventions for route normalization and error fallback.

## Review focus

- Two staff members publish from the same revision. Only the first succeeds, and the second keeps their draft.
- The projector encounters a D1 outage. It keeps the last confirmed settings and resumes when reads recover.
- An upstream feed returns stale positions, or the route providers fail. The tracker suppresses stale flyovers and displays valid aircraft without route details.
- A visitor submits malformed or oversized settings. The Worker rejects the write before it can change the venue record.
- A code deployment follows a staff publication. The two timestamps retain their separate meanings across both operations.

## 1. Establish provenance and extract the tracker

- [ ] Inspect the destination Git state and read the original `AGENTS.md`, README, `DESIGN.md` and `docs/handoffs/overhead-overview.md`. Use the full source commit `ffab129e0a53b72e5dd23ebeeb1a5a5124ed1825`; record a different baseline only if deliberately chosen and retested.
- [ ] In an isolated clone of the original, run `npm ci`, `npm test`, and `npm run build`. The reference run passed 60 tests and the build. Record the actual run and retain the source checkout for comparison.
- [ ] Extract the flight modules and assets listed above. Use `public/app.js`, `public/index.html` and `public/projector.html` as references for the polling loop, demo controls and animation. Preserve relevant coverage from `test/aircraft.test.js`, `test/flight.test.js` and `test/tracking.test.js`. Check fixture imports, including any use of `lib/tracking.js`, before dropping duplicate modules.
- [ ] Keep the original sanitization ranges for the retained flight fields. Test that fresh defaults are fixed to Marrickville with live tracking enabled, that a published off setting is preserved, and that unrelated upstream fields are absent from the public settings shape.
- [ ] Run `npm test` and record the imported coverage before proceeding.

## 2. Stand up the Worker and flight APIs

- [ ] Pin Wrangler as a dev dependency and commit the lockfile. Define `npm run dev` for local Wrangler and `npm run build` for release metadata and source checks. Configure static assets with API requests reaching the Worker before asset fallback. Verify an unknown API request returns 404.
- [ ] Port `api/aircraft.js` and `api/route.js` from Vercel's Node handlers to Worker `Request` and `Response`. Keep the aircraft field allowlist, timestamp freshness check, timeouts, and normalization in `lib/routes.js`. Use repository-approved hostnames only, a fixed venue query for aircraft, and strict route input validation. Route fallback in the pinned source uses adsbdb.com even though parts of the original README describe only adsb.lol.
- [ ] Port feed tests from `test/api.test.js` and `test/route-api.test.js` using mocked fetch. Assert stale or malformed upstream data yields aircraft `503`; invalid route input yields `400` without fetching; failed route providers yield `{route:null}`. Exercise cache behavior on Cloudflare before assuming upstream requests are shared across screens. Use bounded read caching if the deployment requires it. Keep settings reads uncached.
- [ ] Apply the release build script before asset packaging. Generate one UTC timestamp per build and use the Git SHA available in the build environment, falling back to the checkout SHA. Verify a production build exposes its actual commit and timestamp while a settings publish leaves those values unchanged.
- [ ] Run `npm test` and `npm run build`. With `npm run dev`, verify the API routing and make a read-only feed smoke request where network policy permits.

## 3. Persist settings and wire staff publishing

- [ ] Create `migrations/0001_settings.sql` with a singleton venue row, integer revision, serialized validated settings and a nullable publication timestamp. Reserve migration filenames in Git and use a D1 binding named `DB`. Apply local migrations with `npx wrangler d1 migrations apply DB --local`.
- [ ] Test an initial GET, successful publication, simultaneous writes with one stale writer, malformed JSON, oversized bodies, Origin rejection, and persistence across a Worker restart. A stale publication must leave the accepted settings and timestamp intact.
- [ ] Implement the settings endpoint and atomic compare-and-set using a D1 update constrained by the expected revision. Return the result of the accepted write. Reject unsupported HTTP methods and unknown or out-of-range payload fields. Discard arbitrary URLs and HTML from the settings schema. Use a bounded rate limit suitable for public writes and document the applied Cloudflare settings.
- [ ] At `/control`, stage edits in the browser and update preview immediately. The simulated flight stays in this preview. Publish uses the previously read revision and disables duplicate submissions while in flight. Show success only after the response confirms a save. On `409`, retain the draft and give staff an explicit chance to compare or reload before retrying. On storage failure, retain the draft and last confirmed publication timestamp.
- [ ] Show the two Sydney-time dates. For a new venue use “No settings published yet”. Test that failed and stale publishes leave both displayed dates tied to confirmed values.
- [ ] Run `npm test` and verify from two separate browser sessions that a draft is local, a successful publish increments the revision, and a second editor cannot silently overwrite a newer save.

## 4. Wire the café display and verify behavior

- [ ] Load settings once per projector page load. Apply a new publication on manual refresh and keep the last good settings if the read fails. Verify that a running projector keeps its current settings until it is refreshed.
- [ ] Use the original 10-second visible-page flight cadence when live tracking is enabled, plus its backoff, freshness gates, cooldown and closest-approach prediction. Keep route lookups bounded and cached as in the source. Preserve **Estimated route**, **Route unavailable**, and **Simulated flight** labels and visible provider attribution.
- [ ] Test stale positions, duplicate aircraft, closest-approach timing, matching inbound/outbound direction, and reduced motion. Verify a missing model uses the standard silhouette. Verify feed failures keep the display running, produce zero synthetic flyovers and recover on the next valid feed. Check that a temporary settings outage leaves the last confirmed display in place.
- [ ] In separate browser contexts verify editor preview, publish, projector update, display refresh, offline recovery and fullscreen operation. Confirm the projector has zero editor controls. Test on the café hardware before signing off on timing and direction.

## 5. Package for Sample and launch

- [ ] Document `npm ci`, local D1 migration, local startup, build and tests in the README. List the live upstreams and terms, expected request volumes and billing ownership, the asset notices, scope, and the supported operating workflow.
- [ ] Document a one-time Sample admin setup. Create a Sample-owned Worker and D1 database, make the correct production `DB` binding available to Wrangler, apply migrations to that database, and connect this GitHub repository to Workers Builds with `main` as production. A GitHub admin approves the connection. Verify build and deployment settings against the current Cloudflare UI. Use the Workers URL or attach a Sample-controlled domain.
- [ ] Document how Sample maintains code deployment and D1 changes. A GitHub push deploys application code after the integration is configured. Keep schema changes versioned and backward compatible, and require an explicit migration step in Sample's release workflow before shipping code that depends on a schema change. Use a separate D1 database for staging and prevent staging writes to production.
- [ ] Give staff the `/control` URL and set the projector to `/sample` in fullscreen or kiosk mode. Run a publish and verify across two devices. Record the deployed commit, both Sydney dates, evidence of a real live pass, and the staff member responsible for access, billing and incident recovery.
- [ ] Document recovery: manually refresh the screen, turn off live tracking if the feed misbehaves, and republish known-good settings from the staff editor. For code rollback, use the previous compatible Cloudflare version and verify it can still read the current D1 schema. Keep a known-good settings snapshot as part of the venue handoff.
- [ ] Record local verification and live launch separately. A Sample admin can deploy and run the live checks without granting the implementer dashboard access. Keep live launch pending until the admin confirms the production checks and venue calibration.

## Definition of done

The Sample repository builds and passes its flight, settings and Worker tests from a clean checkout. The editor publishes validated flight settings, the projector applies published settings on refresh and keeps its last confirmed settings during a settings outage, and the two date displays reflect their respective events. The README enables a Sample admin to deploy and operate the app using one Cloudflare account. Production acceptance includes the Sample-owned deployment, two-device publish check, and on-site flight calibration.

## Port verification

The port uses the specified Overhead commit `ffab129`. The source build and all 60 source tests passed before extraction. In the Sample checkout, all 42 Node tests passed, the build completed, and Wrangler bundled the Worker and static assets in a deployment dry run.

Local Wrangler and D1 tests verified publication across two editors, rejection of a stale draft and invalid input, and the same saved settings and timestamp after a Worker restart. Chromium verified fullscreen, the mobile editor, simulated flight isolation, projector updates, provider switching, font selection, airline badge fallback, reduced motion, and outage recovery. Flight data in the browser check used fixtures. The cloud workspace could not resolve the live flight provider for a smoke test.

The port adds an optional Sample-owned adsb.lol key and honors provider retry windows. At the documented anonymous quota, a screen tracking continuously at the original cadence would use its daily allocation in about 83 minutes, before route lookups. The ADSBDB fallback can be enabled after permission is confirmed. The app uses the original display font options and airline badge images, with browser fonts and airline initials as fallbacks. Aircraft notices are included. Confirm application redistribution permission before handing the code to a different owner.

Production acceptance remains pending. It includes Sample-owned Cloudflare and D1 provisioning, provider access and quota, a production cache and publication check, and a real pass on the café hardware. [Operator and deployment guide](README.md)

FlyItalyADSB is also selectable in the editor. It requires its own Worker secret and supplies estimated routes where available. Both providers feed the same aircraft renderer. [Provider setup](README.md#enable-live-flights)


The home page links to the editor and projector. Both embed the same menu with autoplay and same-origin support for the external frame. Cargo controls video publishing, and the projector sees published settings on refresh. Local flight logging is opt-in per browser and exports up to 200 timing events without aircraft identifiers. See the [step-by-step install and video troubleshooting](README.md#install-on-cloudflare).
