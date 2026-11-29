# Overhead for Sample Coffee Marrickville

See the [architecture and handoff guide](PROJECT.md) for the system design, operating overhead and production checks.

## Install on Cloudflare

Set up the projector entirely in GitHub and Cloudflare. Cloudflare supplies Node.js and runs the build commands for you. You only need a browser and access to Sample’s GitHub organization and Cloudflare account.

1. **Put the repo in Sample’s GitHub organization.** If it still belongs to the original owner, transfer it using **Settings → General → Danger Zone → Transfer ownership** on GitHub. [GitHub transfer guide](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)
2. **Create the settings database.** In Sample’s Cloudflare account, go to **D1 SQL Database → Create database** and name it `overhead-sample-settings`. Reuse it if it already belongs to this installation. The repo’s `DB` binding looks up this name. [D1 setup](https://developers.cloudflare.com/d1/get-started/)
3. **Connect GitHub to Cloudflare.** Open **Workers & Pages → Create application** and import Sample’s repository as a Worker. Have a GitHub admin approve the Cloudflare app for that repository if prompted. Use the settings below. If the Worker already exists, connect it from **Settings → Build**. [Cloudflare dashboard setup](https://developers.cloudflare.com/workers/get-started/dashboard/) · [GitHub integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/)

   | Cloudflare field | Value |
   | --- | --- |
   | Worker name | `overhead-sample-jb99` |
   | Production branch | `main` |
   | Root directory | `/` |
   | Build command | `npm run build` |
   | Production deploy command | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` |

4. **Give the build token database access and deploy.** In the Worker’s build settings, use a token with the usual Worker deployment permissions plus **D1 Edit** for Sample’s account. You can add D1 Edit to the generated build token under **My Profile → API Tokens**. If the first build ran before you added the permission, retry it from **Builds**. Cloudflare applies pending database migrations before deploying and repeats this on future updates to `main`. [Build token settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
5. **Check the install.** Open the Worker’s public URL. Click **Open projector** and check that the Sample Cargo menu appears. Back on the home page, click **Open controls**, change opacity, click **Publish Changes**, and reload to check that it saved. Restore the original opacity and publish again. Use **Freeze at centre** to test an aircraft without a flight data key.

Use the default Workers Builds environment. The repo requires Node.js 22.13 or later, and Cloudflare’s default meets that requirement. The commands in the table go into dashboard fields. [Cloudflare build environment](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

### Troubleshoot an install

| Symptom | What to check |
| --- | --- |
| The build cannot find or update D1 | Confirm that `overhead-sample-settings` exists in Sample’s Cloudflare account and that the build token has **D1 Edit** there. Retry the build. |
| Cloudflare warns that the Worker name differs | Match the Worker’s dashboard name to the top-level `name` in `wrangler.jsonc`. The repo default is `overhead-sample-jb99`. |
| The controls cannot save | Check that the latest production build completed, its migration step succeeded, and the Worker’s **Bindings** shows `DB` linked to `overhead-sample-settings`. |

### Show live flights

1. If using a provider key, open the Worker in Cloudflare and add it as a **Secret** under **Settings → Variables and Secrets**. Use the name from the table below. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
2. On the Overhead home page, click **Open controls**, then select the provider under **Flights → Flight data source**.
3. **Plane shadow → Enable Overhead** is on by default. If it is off, turn it on. Click **Publish Changes** if you edited any settings.
4. Open or refresh the projector. Leave it visible and check the timing against a real flight at the café.

| Provider | Secret name | Allowance |
| --- | --- | --- |
| adsb.lol (default) | `ADSB_LOL_API_KEY` | 500 anonymous requests/day per IP |
| FlyItalyADSB | `FLYITALYADSB_API_KEY` | Key required. Free plan currently includes 30 requests/minute and 300,000/month. |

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

1. Check **Plane shadow → Enable Overhead** and the provider key. Publish any changes and refresh the projector.
2. On the same device and browser profile as the projector, open **Controls → Troubleshooting** and turn on **Flight logging (local)**. Leave the projector visible.
3. After a pass, choose **Download flight log** from the same section. Allow up to ten seconds for new entries to appear. The log stays in that browser, and turning it on applies immediately without publishing.

## Local development (optional)

```sh
npm ci
npx wrangler d1 migrations apply DB --local
npm run dev
```

Open [the local home page](http://localhost:8787/). Run `npm test` and `npm run build` to verify changes. The Chromium check, `node scripts/check-browser.mjs`, needs Playwright Core and a fresh local D1 database. Set `PLAYWRIGHT_MODULE_PATH` if installed separately.

Ported from Overhead `ffab129`. The 81 aircraft silhouettes retain their GPL-3.0 license. Flight data uses adsb.lol (ODbL 1.0) or FlyItalyADSB (CC BY-SA 4.0). [Aircraft credits](public/aircraft/NOTICE.md) · [Aircraft license](public/aircraft/LICENSE) · [adsb.lol license](https://www.adsb.lol/docs/privacy-license) · [FlyItalyADSB attribution](https://flyitalyadsb.com/data/api/docs/commercial-use/)
