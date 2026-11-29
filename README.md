# Overhead for Sample Coffee Marrickville

## Install on Cloudflare

You need Node.js 22.13 or newer and a Cloudflare account where you can create Workers and D1 databases. Download or clone this repository, then open a terminal in the folder that contains `package.json`. The editor and a simulated flight work without a flight data API key.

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

3. **Prepare the database, then deploy.** Run the first line and wait for it to succeed before running the second. If prompted, register a `workers.dev` subdomain. Copy the Worker URL Wrangler prints.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   npm run deploy
   ```

4. **Try it in your browser.** Open the Worker URL. Click **Open projector** to see the menu, then go back and click **Open controls**. You should see the same menu in the preview. Choose a test aircraft and click **Freeze at centre** to see a plane without an API key.
5. **Check that saving works.** Change opacity, click **Publish Changes**, and reload the controls. If the value stayed, the database is working. Refresh any open projector after publishing.

### Update an existing install

Open the updated project in a terminal. Keep the same Worker and database names in `wrangler.jsonc`. Run `npm ci` and `npm run deploy`, then refresh the home page, projector and controls. This update uses the existing database schema.

### Troubleshoot an install

| Symptom | What to check |
| --- | --- |
| Wrangler reports D1 error `10181` and an all-zero ID | Update to the current checkout. If you carry a local config, remove the placeholder `database_id` and set `database_name` to the D1 database in the target account. Apply the migration and redeploy. |
| Cloudflare warns that the Worker name differs | Match the Worker linked in Workers Builds to the top-level `name` in `wrangler.jsonc`. The repo default is `overhead-sample-jb99`. |
| `/api/settings` returns HTTP 503 | Check that the deployed Worker has a D1 binding named `DB` and run `npx wrangler d1 migrations list DB --remote` to check for unapplied migrations. |

### Show live flights

1. Open the home page and click **Open controls**.
2. Under **Flights → Flight data source**, choose a provider. Use its command below to save your key in Cloudflare. Paste the key when Wrangler prompts you.
3. Turn on **Show live flights** and click **Publish Changes**.
4. Open or refresh **Open projector**. Leave it visible and check the timing against a real flight at the café.

| Provider | Command | Allowance |
| --- | --- | --- |
| adsb.lol (default) | `npx wrangler secret put ADSB_LOL_API_KEY` | 500 anonymous requests/day per IP |
| FlyItalyADSB | `npx wrangler secret put FLYITALYADSB_API_KEY` | Key required. Free plan currently includes 30 requests/minute and 300,000/month. |

Budget up to **360 position requests per visible screen per hour**. adsb.lol may make extra route requests. FlyItalyADSB includes estimated routes in its response. The optional ADSBDB fallback is off. Enable `ADSBDB_FALLBACK=true` only with permission for the venue’s use. [adsb.lol API](https://www.adsb.lol/docs/open-data/api) · [FlyItalyADSB plans and key](https://flyitalyadsb.com/data/api/) · [ADSBDB terms](https://www.adsbdb.com/)

## Everyday use

- **Home `/`** offers **Open projector** and **Open controls**.
- **Projector `/sample`** shows the Cargo menu and any live flyovers. Use the browser’s fullscreen mode at the café.
- **Controls `/control`** show the same menu behind the preview. Edits stay in the preview until you click **Publish Changes**. Refresh the projector to apply them. Anyone with the controls URL can publish.
- **Projector menu → Menu URL** accepts an HTTPS page that allows embedding. If you change it, press Tab or click outside the field to preview it. **Restore Sample menu** returns to the default.

## Troubleshooting

### The menu or video is missing

1. Open the **Menu URL** directly in a new tab. If the page or clip is missing there, check in Cargo that you edited the right page and published the change.
2. The default Sample menu embeds YouTube. In Cargo, open the video’s settings and turn on **mute**, **autoplay**, and **loop**. Check that the video owner allows embedding. If you upload a clip directly to Cargo, use an **H.264 MP4**.
3. Refresh the projector and the controls. If the clip is still paused, click it once inside the menu.
4. If the page loads by itself but the preview and projector are both blank, check whether the site allows embedding. Try **Restore Sample menu** to compare with the default site. [Cargo video guide](https://articles.cargo.site/en/articles/8338774-audio-video)

### Flights are missing or mistimed

1. Check **Show live flights** and the provider key, then publish and refresh the projector.
2. On the same device and browser profile as the projector, open **Controls → Troubleshooting** and turn on **Flight logging (local)**. Leave the projector visible.
3. After a pass, choose **Download flight log** from the same section. Allow up to ten seconds for new entries to appear. The log stays in that browser, and turning it on applies immediately without publishing.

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

Open [the local home page](http://localhost:8787/). Run `npm test` and `npm run build` to verify changes. The Chromium check, `node scripts/check-browser.mjs`, needs Playwright Core and a fresh local D1 database. Set `PLAYWRIGHT_MODULE_PATH` if installed separately.

Ported from Overhead `ffab129`. The 81 aircraft silhouettes retain their GPL-3.0 license. Flight data uses adsb.lol (ODbL 1.0) or FlyItalyADSB (CC BY-SA 4.0). [Port notes](PROJECT.md) · [Aircraft credits](public/aircraft/NOTICE.md) · [Aircraft license](public/aircraft/LICENSE) · [adsb.lol license](https://www.adsb.lol/docs/privacy-license) · [FlyItalyADSB attribution](https://flyitalyadsb.com/data/api/docs/commercial-use/)
