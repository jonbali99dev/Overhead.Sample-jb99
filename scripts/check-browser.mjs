import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright-core');
const origin = process.env.SAMPLE_TEST_ORIGIN || 'http://127.0.0.1:8787';
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname)) {
  throw new Error('Browser checks require a disposable local Worker.');
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-sandbox']
});

try {
  const editor = await browser.newPage();
  const otherEditor = await browser.newPage();
  const projectorContext = await browser.newContext({ reducedMotion: 'reduce' });
  const projector = await projectorContext.newPage();
  const projectorEditor = await projector.context().newPage();
  const defaultMenu = 'https://sampleroastery.cargo.site/';
  const replacementMenu = 'https://menu.example/drinks';
  const video = readFileSync(new URL('../test/fixtures/cargo-test.mp4', import.meta.url));
  for (const page of [editor, otherEditor, projector, projectorEditor]) {
    await page.route('https://video.example/clip', route => route.fulfill({ contentType: 'text/html', body:
      '<video src="/cargo-test.mp4" autoplay muted loop playsinline></video>' }));
    await page.route('https://video.example/cargo-test.mp4', route => route.fulfill({ contentType: 'video/mp4', body: video }));
    for (const [url, label] of [[defaultMenu, 'Sample Cargo menu'], [replacementMenu, 'Replacement menu']]) {
      await page.route(url, route => route.fulfill({ contentType: 'text/html', body:
        `<h1>${label}</h1><iframe src="https://video.example/clip" allow="autoplay; encrypted-media" title="Embedded video"></iframe>
         <script>document.body.dataset.originAvailable=String(window.origin === location.origin);</script>` }));
    }
  }
  const errors = [];
  const testLogo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=', 'base64');
  for (const page of [editor, projector]) {
    await page.route('https://images.kiwi.com/airlines/64/*.png', route => (
      route.request().url().endsWith('/QF.png')
        ? route.fulfill({ body: testLogo, contentType: 'image/png' })
        : route.fulfill({ status: 404 })
    ));
    await page.route('https://type.cargo.site/**', route => route.abort());
  }
  for (const page of [editor, otherEditor, projector]) {
    page.on('pageerror', error => errors.push(error.message));
  }

  await projector.clock.install();
  let feed = 'empty';
  let reads = 0;
  let routeLookups = 0;
  await projector.route('**/api/aircraft', async route => {
    const observedAt = await projector.evaluate(() => Date.now());
    if (feed === 'unavailable') return route.fulfill({ status: 503 });
    const timestamp = observedAt - (feed === 'stale' ? 60000 : 0);
    const aircraft = ['stale', 'arrival'].includes(feed)
      ? [{ hex: 'abc123', flight: 'QFA412', t: 'ZZZZ', lat: -33.910, lon: 151.166547,
          track: 180, gs: 150, alt_baro: 2400, seen_pos: 0 }]
      : [];
    return route.fulfill({ json: { observedAt: timestamp, aircraft } });
  });
  await projector.route('**/api/route?*', route => {
    routeLookups++;
    return route.fulfill({ json: { route: null } });
  });
  await projector.route('**/api/settings', route => {
    reads++;
    return route.continue();
  });

  const home = await browser.newPage();
  await home.goto(origin + '/');
  assert.equal(new URL(home.url()).pathname, '/');
  assert.equal(await home.getByRole('link').count(), 2);
  assert.equal(await home.getByRole('link', { name: 'Open projector' }).getAttribute('href'), '/sample');
  assert.equal(await home.getByRole('link', { name: 'Open controls' }).getAttribute('href'), '/control');
  await home.close();

  await Promise.all([editor.goto(origin + '/control'), otherEditor.goto(origin + '/control'),
    projector.goto(origin + '/sample'), projectorEditor.goto(origin + '/control')]);
  assert.equal(await projector.evaluate(() => typeof window.overheadDiagnostics), 'undefined');
  await projectorEditor.getByText('Troubleshooting', { exact: true }).click();
  const localLogging = projectorEditor.getByRole('checkbox', { name: 'Flight logging (local)' });
  assert.equal(await localLogging.isChecked(), false);
  await localLogging.check();
  await projector.waitForFunction(() => typeof window.overheadDiagnostics === 'object');
  assert.equal((await (await editor.request.get(origin + '/api/settings')).json()).revision, 0);
  assert.equal(await editor.locator('#flight-logging').isChecked(), false);
  await projectorEditor.close();
  await projector.bringToFront();
  const publish = editor.getByRole('button', { name: 'Publish Changes' });
  const otherPublish = otherEditor.getByRole('button', { name: 'Publish Changes' });
  await editor.getByText('No settings published yet').waitFor();
  await otherEditor.getByText('No settings published yet').waitFor();
  const menuFrame = projector.frameLocator('#projector-menu');
  await menuFrame.getByRole('heading', { name: 'Sample Cargo menu' }).waitFor();
  for (const [page, selector] of [[projector, '#projector-menu'], [editor, '#preview-menu']]) {
    const frame = page.frameLocator(selector);
    await frame.locator('body[data-origin-available="true"]').waitFor();
    assert.match(await page.locator(selector).getAttribute('allow'), /autoplay/);
    await frame.frameLocator('iframe[title="Embedded video"]').locator('video').evaluate(video => {
      if (!video.paused && video.currentTime > 0) return;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Embedded video did not autoplay')), 5000);
        video.addEventListener('timeupdate', () => { clearTimeout(timeout); resolve(); }, { once: true });
      });
    });
  }
  assert.equal(await projector.locator('button, input, select, a').count(), 0);
  const size = await projector.locator('#stage').boundingBox();
  assert.ok(Math.abs(size.width / size.height - 4 / 3) < 0.005);
  assert.equal(await menuFrame.locator('html').evaluate(() => window.innerWidth), 1440);
  const menuSize = await projector.locator('#projector-menu').boundingBox();
  assert.ok(Math.abs(menuSize.width - size.width) < 1);
  assert.ok(Math.abs(menuSize.height - size.height) < 1);
  await projector.locator('#stage').evaluate(async stage => {
    await stage.parentElement.requestFullscreen();
  });
  assert.equal(await projector.evaluate(() => document.fullscreenElement?.className), 'projection');
  await projector.evaluate(() => document.exitFullscreen());
  const mobile = await browser.newPage({ viewport: { width: 375, height: 667 } });
  await mobile.goto(origin + '/control');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 375);
  await mobile.close();

  await editor.getByRole('button', { name: 'Freeze at centre' }).click();
  await editor.getByText('Simulated flight', { exact: true }).waitFor();
  const qantasLogo = editor.locator('.airline-badge img[src$="/QF.png"]');
  assert.equal(await qantasLogo.count(), 1);
  await qantasLogo.waitFor();
  const font = editor.getByLabel('Flight label font');
  await editor.getByText('Display font', { exact: true }).click();
  assert.equal(await font.locator('option[value="nunito"]').count(), 0);
  await font.selectOption('georgia');
  assert.match(await editor.locator('.flight-label').evaluate(el => getComputedStyle(el).fontFamily), /Georgia/);
  await font.selectOption('auto');
  assert.equal(await projector.getByText('Simulated flight', { exact: true }).count(), 0);
  await editor.getByText('Wall and crossing direction', { exact: true }).click();
  const direction = editor.getByLabel('Crossing direction');
  await direction.selectOption('heading');
  const bearing = editor.getByLabel('Wall bearing (°)');
  await bearing.fill('250');
  assert.equal(await editor.locator('.plane-shadow.reverse').count(), 1);
  await bearing.fill('67.5');
  await direction.selectOption('flight');
  await editor.getByRole('button', { name: 'Clear preview' }).click();
  await editor.getByRole('button', { name: 'Test outbound' }).click();
  assert.equal(await editor.locator('.plane-shadow.reverse').count(), 1);
  assert.equal(await editor.locator('.airline-badge').textContent(), 'VA');
  const live = editor.getByRole('checkbox', { name: 'Show live flights' });
  await live.check();
  assert.equal((await (await editor.request.get(origin + '/api/settings')).json()).revision, 0);
  await otherEditor.getByRole('checkbox', { name: 'Show live flights' }).check();
  const otherOpacity = otherEditor.locator('[data-setting="opacity"]');
  await otherOpacity.press('ArrowLeft');
  const buildTime = await editor.locator('#site-updated').getAttribute('datetime');
  assert.ok(buildTime);
  await publish.click();
  await editor.getByText('Settings published.', { exact: true }).waitFor();
  const firstPublication = await (await editor.request.get(origin + '/api/settings')).json();
  const firstSavedAt = await editor.locator('#settings-published').getAttribute('datetime');
  assert.ok(firstSavedAt);
  assert.equal(await editor.locator('#site-updated').getAttribute('datetime'), buildTime);

  await otherPublish.click();
  await otherEditor.getByText('Another editor published', { exact: false }).waitFor();
  assert.equal(await otherOpacity.inputValue(), '79');
  await otherEditor.getByRole('button', { name: 'Keep my edits' }).click();
  assert.equal((await (await editor.request.get(origin + '/api/settings')).json()).revision, 1);
  assert.equal(await otherEditor.locator('#settings-published').getAttribute('datetime'), firstSavedAt);

  feed = 'stale';
  const readsBeforeRefresh = reads;
  await projector.clock.runFor(61000);
  await projector.evaluate(() => window.dispatchEvent(new Event('online')));
  await projector.clock.runFor(100);
  assert.equal(reads, readsBeforeRefresh, 'projector settings are read only on navigation');
  assert.equal(await projector.evaluate(() =>
    JSON.parse(localStorage.getItem('overhead-sample-published')).revision), 0);
  await projector.reload();
  await projector.waitForFunction(() =>
    JSON.parse(localStorage.getItem('overhead-sample-published')).revision === 1);
  assert.equal(reads, readsBeforeRefresh + 1);
  await projector.clock.runFor(5000);
  assert.equal(await projector.locator('#flyover').isHidden(), true);
  await projector.unroute('**/api/settings');
  await projector.route('**/api/settings', route => route.fulfill({ status: 503 }));
  feed = 'unavailable';
  await projector.reload();
  assert.equal(await projector.evaluate(() =>
    JSON.parse(localStorage.getItem('overhead-sample-published')).revision), 1);
  await projector.clock.runFor(31000);
  assert.equal(await projector.locator('#flyover').isHidden(), true);
  feed = 'arrival';
  for (let attempt = 0; attempt < 12 && await projector.locator('#flyover').isHidden(); attempt++) {
    await projector.clock.runFor(5000);
  }
  await projector.getByText('Route unavailable').waitFor();
  assert.match(await projector.locator('.plane-shadow').getAttribute('aria-label'), /ZZZZ/);
  assert.equal(await projector.locator('.plane-shadow path').getAttribute('d'),
    (await import('../public/flight.js')).planeShape(50, 'B738').outline);
  assert.deepEqual(await projector.locator('.flying-group').evaluate(el =>
    el.getAnimations()[0].effect.getKeyframes().map(frame => frame.transform)), ['translateX(0px)', 'translateX(0px)']);
  assert.equal(await projector.evaluate(() =>
    window.overheadDiagnostics.entries().filter(entry => entry.reason === 'displayed').length), 1);
  await projector.clock.runFor(10000);
  const logs = await projector.evaluate(() => JSON.parse(localStorage.getItem('overhead-sample-flight-log')));
  assert.ok(logs.some(entry => entry.reason === 'displayed'));
  assert.ok(logs.every(entry => !('hex' in entry) && !('callsign' in entry)));
  const logEditor = await projector.context().newPage();
  await logEditor.goto(origin + '/control');
  await logEditor.getByText('Troubleshooting', { exact: true }).click();
  const downloadPromise = logEditor.waitForEvent('download');
  await logEditor.getByRole('button', { name: 'Download flight log' }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'overhead-flight-log.json');
  await logEditor.close();
  await projector.bringToFront();
  const lookupsAfterPass = routeLookups;
  await projector.clock.runFor(31000);
  assert.equal(routeLookups, lookupsAfterPass);

  await projector.unroute('**/api/settings');
  await projector.route('**/api/settings', route => { reads++; return route.continue(); });
  assert.deepEqual(errors, []);

  assert.equal(await editor.locator('#settings-published').getAttribute('datetime'), firstSavedAt);
  await otherEditor.route('**/api/settings', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 503 }) : route.continue());
  await otherPublish.click();
  await otherEditor.getByText('Could not confirm publication.', { exact: false }).waitFor();
  assert.equal(await otherOpacity.inputValue(), '79');
  assert.equal(await otherEditor.locator('#settings-published').getAttribute('datetime'), firstSavedAt);
  assert.equal(await otherEditor.locator('#site-updated').getAttribute('datetime'), buildTime);
  await otherEditor.unroute('**/api/settings');
  await otherPublish.click();
  await otherEditor.getByText('Settings published.', { exact: true }).waitFor();
  const cacheKey = 'overhead-sample-published';
  const secondSettingsRead = projector.waitForResponse(response => response.url().endsWith('/api/settings') && response.ok());
  await projector.reload();
  await secondSettingsRead;
  await projector.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.settings.opacity === 79, cacheKey);
  await projector.route('**/api/settings', route => route.fulfill({ json: firstPublication }));
  const olderRead = projector.waitForResponse(response => response.url().endsWith('/api/settings') && response.ok());
  await projector.reload();
  assert.equal((await (await olderRead).json()).revision, 1);
  await projector.clock.runFor(100);
  assert.equal(await projector.evaluate(key => JSON.parse(localStorage.getItem(key)).revision, cacheKey), 2);
  await projector.unroute('**/api/settings');
  const afterReload = projector.waitForResponse(response => response.url().endsWith('/api/settings') && response.ok());
  await projector.reload();
  assert.equal((await (await afterReload).json()).revision, 2);

  const selector = otherEditor.getByLabel('Flight data source');
  assert.equal(await selector.inputValue(), 'adsb.lol');
  await selector.selectOption('flyitalyadsb');
  assert.equal((await (await otherEditor.request.get(origin + '/api/settings')).json()).settings.flightProvider, 'adsb.lol');

  feed = 'empty';
  await projector.clock.runFor(12000);
  const previousLookups = routeLookups;
  await projector.route('**/api/aircraft?provider=flyitalyadsb', async route => {
    const observedAt = await projector.evaluate(() => Date.now());
    return route.fulfill({ json: { observedAt, aircraft: [{
      hex: 'def456', flight: 'QFA412', t: 'B789', lat: -33.910, lon: 151.166547,
      track: 180, gs: 150, alt_baro: 2400, seen_pos: 0,
      route: { origin: 'Melbourne', originCode: 'MEL', destination: 'Sydney', destinationCode: 'SYD', estimated: true }
    }] } });
  });
  await otherPublish.click();
  await otherEditor.getByText('Settings published.', { exact: true }).waitFor();
  const switched = projector.waitForResponse(response => response.url().includes('/api/aircraft?provider=flyitalyadsb'));
  await projector.reload();
  await switched;
  await projector.clock.runFor(2000);
  await projector.getByText('Melbourne → Sydney', { exact: true }).waitFor();
  await projector.getByText('Estimated route', { exact: true }).waitFor();
  await projector.locator('.airline-badge img[src$="/QF.png"]').waitFor();
  assert.match(await projector.locator('#attribution').textContent(), /FlyItalyADSB.*CC BY-SA 4\.0/);
  assert.equal(routeLookups, previousLookups);
  await otherEditor.reload();
  await otherEditor.getByText('Adjust the flight settings or try a simulated flight.', { exact: true }).waitFor();
  assert.equal(await selector.inputValue(), 'flyitalyadsb');

  const menuUrl = otherEditor.getByLabel('Menu URL');
  assert.equal(await menuUrl.inputValue(), defaultMenu);
  await menuUrl.fill('http://menu.example/drinks');
  await otherEditor.getByText('Enter an HTTPS URL on a different site without sign-in details.').waitFor();
  assert.equal(await otherPublish.isDisabled(), true);
  await menuUrl.fill(replacementMenu);
  await menuUrl.press('Tab');
  await otherEditor.frameLocator('#preview-menu').getByRole('heading', { name: 'Replacement menu' }).waitFor();
  await menuFrame.getByRole('heading', { name: 'Sample Cargo menu' }).waitFor();
  await otherPublish.click();
  await otherEditor.getByText('Settings published.', { exact: true }).waitFor();
  await menuFrame.getByRole('heading', { name: 'Sample Cargo menu' }).waitFor();
  await projector.reload();
  await menuFrame.getByRole('heading', { name: 'Replacement menu' }).waitFor();
  await otherEditor.getByRole('button', { name: 'Restore Sample menu' }).click();
  assert.equal(await menuUrl.inputValue(), defaultMenu);
  await otherPublish.click();
  await otherEditor.getByText('Settings published.', { exact: true }).waitFor();
  await projector.reload();
  await menuFrame.getByRole('heading', { name: 'Sample Cargo menu' }).waitFor();
  assert.deepEqual(errors, []);

  const legacyProjector = await browser.newPage();
  await legacyProjector.addInitScript(() => {
    if (location.pathname === '/sample') localStorage.setItem('overhead-sample-diagnostics', '[{"hex":"abc123"}]');
  });
  await legacyProjector.route(defaultMenu, route => route.fulfill({ contentType: 'text/html', body: '<h1>Menu</h1>' }));
  await legacyProjector.route('**/api/aircraft?provider=flyitalyadsb', route => route.fulfill({ status: 503 }));
  await legacyProjector.clock.install();
  await legacyProjector.goto(origin + '/sample?diagnostics=1');
  await legacyProjector.locator('#projector-menu').waitFor();
  await legacyProjector.clock.runFor(12000);
  const legacy = await legacyProjector.evaluate(() => ({
    events: window.overheadDiagnostics.entries().length,
    oldLog: localStorage.getItem('overhead-sample-diagnostics'),
    newLog: localStorage.getItem('overhead-sample-flight-log')
  }));
  assert.ok(legacy.events > 0);
  assert.equal(legacy.oldLog, null);
  assert.equal(legacy.newLog, null);
  await legacyProjector.close();

  console.log('Verified home links, nested video autoplay in both menus, local flight logging, publishing, and both flight providers.');
} finally {
  await browser.close();
}
