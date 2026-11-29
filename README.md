# Overhead for Sample Coffee Marrickville

## Install on Cloudflare

From this checkout, use Node.js 22.13 or newer. Run these commands in the repo folder.

1. **Sign in and create the database.** Check the account shown by `whoami`. If you already have a D1 database for this trial, copy its ID and skip `d1 create`.

   ```sh
   npm ci
   npx wrangler login
   npx wrangler whoami
   npx wrangler d1 create overhead-sample-settings
   ```

2. **Set the database ID.** In [`wrangler.jsonc`](wrangler.jsonc), replace the all-zero `database_id` under `DB` with the ID Wrangler printed. If you reused a database with a different name, update `database_name` too. Keep a single D1 binding named `DB`. If `overhead-sample` is already in use by another Worker in this account, set a different Worker `name`.
3. **Apply the schema and deploy.** Confirm the database name before applying the migration. If prompted, set up your account’s `workers.dev` subdomain.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   npm run deploy
   ```

4. **Try the editor.** Use the URL printed by Wrangler. Open `/control`, select a test aircraft, and click **Freeze at centre**. Change opacity and click **Publish Changes**. Reload the editor to confirm the setting persisted, then open `/sample` for the projector. Live tracking starts off, so the projector is idle during this trial.

### Enable live flights

Choose a provider in **Live flights → Flight data source**. Set its Worker secret before enabling tracking, then publish.

| Provider | Worker secret | Allowance |
| --- | --- | --- |
| adsb.lol (default) | `npx wrangler secret put ADSB_LOL_API_KEY` | 500 anonymous requests/day per IP |
| FlyItalyADSB | `npx wrangler secret put FLYITALYADSB_API_KEY` | Key required. Free plan currently includes 30 requests/minute and 300,000/month. |

Budget up to **360 position requests per visible screen per hour** with tracking on. Worker observability is disabled in Wrangler. Static files are served as assets. adsb.lol can make separate route lookups. FlyItalyADSB includes estimated routes in its position response. Watch a real pass to calibrate timing and direction. [adsb.lol API](https://www.adsb.lol/docs/open-data/api) · [FlyItalyADSB plans and key](https://flyitalyadsb.com/data/api/)

The optional ADSBDB standing-route fallback for adsb.lol is off by default. Enable `ADSBDB_FALLBACK=true` only with permission for the venue’s use. [ADSBDB route data terms](https://www.adsbdb.com/)

## Use the display

- **`/control`** lets staff adjust the plane, preview simulated flights, and publish. The editor is public. Anyone with the URL can publish.
- **`/sample`** is the passive 4:3 display. Open it in fullscreen or kiosk mode. Refresh the projector page after publishing to apply the latest settings.
- **Site updated** shows the deployed build. **Settings published** shows the last confirmed staff save. Both use Sydney time.

If a settings read fails on refresh, the projector uses the last settings saved in this browser. For feed or timing problems, turn off tracking, publish, and refresh the projector. For timing calibration, open `/sample?diagnostics=1` on the projector and run `overheadDiagnostics.export()` in its browser console before leaving the page. This retains up to 200 timing events in memory. Save `/api/settings` as JSON to keep a reference copy of known-good settings.

## Later setup

For automatic deploys, connect the repo to Workers Builds. Use `main` as the production branch, the repo root, Node 22.13+, `npm run build` as the build command, and `npx wrangler deploy` as the deploy command. Use a separate Worker and database for staging. Apply future D1 migrations before deploying code that depends on them. [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Local development

```sh
npm ci
npx wrangler d1 migrations apply DB --local
npm run dev
```

Open [the local editor](http://localhost:8787/control). Run `npm test` and `npm run build` to verify changes. The Chromium check, `node scripts/check-browser.mjs`, needs Playwright Core and a fresh local D1 database. Set `PLAYWRIGHT_MODULE_PATH` if installed separately.

Ported from Overhead `ffab129`. The 81 aircraft silhouettes retain their GPL-3.0 license. Flight data uses adsb.lol (ODbL 1.0) or FlyItalyADSB (CC BY-SA 4.0). [Port notes](PROJECT.md) · [Aircraft credits](public/aircraft/NOTICE.md) · [Aircraft license](public/aircraft/LICENSE) · [adsb.lol license](https://www.adsb.lol/docs/privacy-license) · [FlyItalyADSB attribution](https://flyitalyadsb.com/data/api/docs/commercial-use/)
