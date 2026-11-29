# Overhead for Sample Coffee Marrickville

## Install on Cloudflare

You need Git, Node.js 22.13 or newer, and access to create Workers and D1 databases in the Cloudflare account that will own the installation. Run these commands from the repository root. The editor and a simulated flight work without a flight data API key.

1. **Install dependencies and sign in.** Check that `whoami` lists the intended Cloudflare account. When Wrangler asks you to select an account, choose that same account throughout setup.

   ```sh
   npm ci
   npx wrangler login
   npx wrangler whoami
   ```

2. **Create the database.** The defaults are Worker `overhead-sample-jb99` and D1 database `overhead-sample-settings`. For a second installation in the same account, change both names in [`wrangler.jsonc`](wrangler.jsonc) and use the new database name below. Keep the binding named `DB`. Skip creation if the intended database already exists. Wrangler finds it by name in the selected account.

   ```sh
   npx wrangler d1 create overhead-sample-settings --no-update-config
   ```

3. **Apply the schema, then deploy.** If prompted, register a `workers.dev` subdomain. Wrangler prints the Worker URL after deployment.

   ```sh
   npx wrangler d1 migrations apply DB --remote && npm run deploy
   ```

4. **Verify the install.** Open `/api/settings` on the Worker URL. A fresh install returns JSON with `revision: 0` and `publishedAt: null`. Open `/sample` and confirm it displays the Sample Cargo menu. Open `/control`, select a test aircraft, and click **Freeze at centre**. Change opacity, click **Publish Changes**, then reload the editor and confirm the value persisted. Live tracking starts off, so the projector shows the menu during this test.

### Troubleshoot an install

| Symptom | What to check |
| --- | --- |
| Wrangler reports D1 error `10181` and an all-zero ID | Update to the current checkout. If you carry a local config, remove the placeholder `database_id` and set `database_name` to the D1 database in the target account. Apply the migration and redeploy. |
| Cloudflare warns that the Worker name differs | Match the Worker linked in Workers Builds to the top-level `name` in `wrangler.jsonc`. The repo default is `overhead-sample-jb99`. |
| `/api/settings` returns HTTP 503 | Check that the deployed Worker has a D1 binding named `DB` and run `npx wrangler d1 migrations list DB --remote` to check for unapplied migrations. |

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
- **`/sample`** is the main 4:3 display and the homepage redirects to it. The Sample Cargo menu fills the display, with live flyovers layered above it when tracking is enabled. Open it in fullscreen or kiosk mode.
- **Projector menu → Menu URL** in `/control` lets staff use another HTTPS page that permits embedding. **Restore Sample menu** brings back the default URL. Click **Publish Changes** and refresh `/sample` to apply the change.
- **Site updated** shows the deployed build. **Settings published** shows the last confirmed staff save. Both use Sydney time.

If a settings read fails on refresh, the projector uses the last settings saved in this browser. For feed or timing problems, turn off tracking, publish, and refresh the projector. For timing calibration, open `/sample?diagnostics=1` on the projector and run `overheadDiagnostics.export()` in its browser console before leaving the page. This retains up to 200 timing events in memory. Save `/api/settings` as JSON to keep a reference copy of known-good settings.

## Automatic deploys

After the first install succeeds, connect your GitHub repository to the existing Worker in **Settings → Build**. If you customized the Worker or database names, commit those names to the connected repository before enabling builds. Choose `main` as the production branch and use these settings.

| Workers Builds setting | Value |
| --- | --- |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

Use Node 22.13 or newer in the build environment. The build token needs access to deploy the Worker and look up its D1 database. Apply future D1 migrations before pushing code that depends on them, since this build runs on pushes to the production branch. Use a separate Worker and database for staging. [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Local development

```sh
npm ci
npx wrangler d1 migrations apply DB --local
npm run dev
```

Open [the local editor](http://localhost:8787/control). Run `npm test` and `npm run build` to verify changes. The Chromium check, `node scripts/check-browser.mjs`, needs Playwright Core and a fresh local D1 database. Set `PLAYWRIGHT_MODULE_PATH` if installed separately.

Ported from Overhead `ffab129`. The 81 aircraft silhouettes retain their GPL-3.0 license. Flight data uses adsb.lol (ODbL 1.0) or FlyItalyADSB (CC BY-SA 4.0). [Port notes](PROJECT.md) · [Aircraft credits](public/aircraft/NOTICE.md) · [Aircraft license](public/aircraft/LICENSE) · [adsb.lol license](https://www.adsb.lol/docs/privacy-license) · [FlyItalyADSB attribution](https://flyitalyadsb.com/data/api/docs/commercial-use/)
