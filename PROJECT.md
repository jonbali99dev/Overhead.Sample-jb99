# Overhead for Sample Coffee Marrickville

Overhead displays Sample’s Cargo menu on the café projector and animates an aircraft shadow when a live plane is predicted to pass nearby. Staff use a separate controls page to preview and publish display settings. This is the single-venue edition of [Overhead at ffab129](https://github.com/jonbali99dev/Overhead/tree/ffab129e0a53b72e5dd23ebeeb1a5a5124ed1825).

## Architecture

| Component | Responsibility |
| --- | --- |
| [Browser pages](public/) | `/` links to the controls and projector. `/control` manages drafts and simulated flyovers. `/sample` embeds the menu, tracks flights and renders the live overlay. The pages use HTML, CSS and JavaScript modules without an application framework. |
| [Cloudflare Worker](src/worker.js) | Serves the pages and static assets, provides the same-origin settings and flight APIs, and keeps provider keys on the server. |
| [Cloudflare D1](migrations/0001_settings.sql) | One row holds the venue’s published settings, revision and publication timestamp. The first migration creates revision zero. |
| Cargo and video hosting | Cargo owns menu content. The projector and preview embed that page. The default menu’s embedded YouTube video depends on its own availability, embed permissions and autoplay settings. |
| Flight and display assets | adsb.lol or FlyItalyADSB provides aircraft positions. The app ships aircraft silhouettes and loads airline badges and the optional Diatype font externally, with browser-side fallbacks. |

### From an edit to the café screen

1. The controls load the current revision from `GET /api/settings`. Sliders, menu changes and simulated flights affect the editor preview immediately.
2. **Publish Changes** sends the draft and its base revision to `POST /api/settings`. The Worker validates the settings and uses a conditional D1 update. A concurrent publish wins only if its revision still matches. The other editor receives a conflict and can choose whether to keep their draft.
3. Refresh `/sample` to load the latest publication. The projector retains its last confirmed settings in the browser for startup during a settings outage. A fresh browser uses the built-in defaults if the read fails.
4. **Settings updated** reflects the last successful publish. **Project updated** and the build SHA come from the deployed build. Both dates are displayed in Sydney time.

### From aircraft positions to a flyover

1. With tracking enabled and the projector visible, the browser requests `GET /api/aircraft` about every ten seconds. The Worker queries the configured provider within 12 nautical miles of the fixed Marrickville venue, normalizes the response and caches successful position results for five seconds where the Cloudflare cache is available.
2. [The tracker](public/tracking.js) uses position, heading and groundspeed to estimate the closest approach and time to the venue or configured trigger point. It filters stale data, high aircraft and passes outside the configured radius. The projector checks for eligible flights once per second and prevents a repeat display of the same aircraft for 30 minutes within that page session.
3. [The renderer](public/flyover.js) selects a silhouette and schedules the animation around the predicted pass. FlyItalyADSB can supply an estimated route directly. For adsb.lol the browser requests a route separately, bounds repeated lookups and can show the aircraft even if the route is unavailable. The optional ADSBDB fallback is off by default.

## What this edition includes

This edition takes the flight tracker from the original Overhead project and adds a dedicated Cargo-backed café display, a same-menu staff preview and a versioned publishing flow. The latest controls changes keep the preview pinned and condense the controls layout on mobile. Staff can turn on browser-local flight timing logs and download up to 200 events for calibration. Menu and video changes are published in Cargo. Display settings are published in Overhead.

## Deployment and operating overhead

Follow the [Cloudflare install guide](README.md#install-on-cloudflare). Sample needs ownership of the GitHub repository and Cloudflare account, one Worker with static assets, one D1 database and access to edit its Cargo menu. Connect the production branch in Workers Builds. The build generates release metadata, and the production deploy command applies pending D1 migrations before deploying the Worker. Set flight provider credentials as Worker secrets. Node.js and Wrangler are build and local development tools. The hosted app has no separate server or storage bucket to maintain.

- **Traffic.** Budget up to 360 position requests per visible projector per hour, or 2,880 across an eight-hour shift, plus any route requests. Cloudflare cache hits can reduce upstream calls within a data center. At the documented 500-request anonymous adsb.lol daily limit, one uninterrupted screen can use that allowance in about 83 minutes before route traffic. The projector pauses when hidden and backs off after feed failures or quota responses. Confirm the current provider terms and allowance before relying on a full café shift. [Provider setup](README.md#show-live-flights) · [Cloudflare Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- **Persistence.** D1 traffic comes from loading and publishing settings. Flight polling and animation do not write to D1. Code deploys and settings publications are independent, so preserve database compatibility when rolling back a Worker version.
- **Access and ownership.** The controls are currently public. Anyone who can reach them can publish. Same-origin validation and rate limiting do not authenticate staff. Sample should explicitly accept that model before launch. Confirm who owns GitHub, Cloudflare billing, Cargo and the provider account, and confirm permission to redistribute the application. [Aircraft credits and license](public/aircraft/NOTICE.md)
- **Troubleshooting.** If live tracking is disruptive, turn off **Enable Overhead**, publish and refresh the projector to keep showing the Cargo menu. If timing is off, collect a flight log on the projector’s browser profile and compare the predicted pass with what was seen at the venue. Worker observability is disabled in the current configuration. [Operator troubleshooting](README.md#troubleshooting)

## Production acceptance

- Confirm the Sample-owned Worker deployment, D1 binding and deployed build SHA.
- Confirm that the menu and video play in fullscreen on the café device. Publish a small change from a second device, refresh the projector, verify the change, then restore the settings.
- Confirm provider credentials and quota on the installed Worker. Watch a real flyover on site and check timing and direction against the room and projector orientation.

For development commands and the local Chromium check, see the [README](README.md#local-development-optional).
