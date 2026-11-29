import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../src/worker.js';

const base = 'https://sample.example';
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../migrations/0001_settings.sql', import.meta.url), 'utf8'));
  const env = {
    ASSETS: { fetch: request => new Response(new URL(request.url).pathname) },
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { first: () => statement.get(), bind: (...args) => ({ first: () => statement.get(...args) }) };
      }
    }
  };
  const request = (path, init) => worker.fetch(new Request(base + path, init), env);
  const publish = (settings, baseRevision, origin = base) => request('/api/settings', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseRevision, settings })
  });
  return { db, request, publish };
}

test('new venues use fixed Marrickville coordinates and start with live tracking on', async t => {
  const { request } = fixture(t);
  const response = await request('/api/settings');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const { settings, revision, publishedAt } = await response.json();
  assert.equal(revision, 0);
  assert.equal(publishedAt, null);
  assert.equal(settings.lat, -33.912661);
  assert.equal(settings.lon, 151.166547);
  assert.equal(settings.live, true);
  for (const key of ['metro', 'clockEnabled', 'mediaId', 'source', 'youtube']) {
    assert.equal(Object.hasOwn(settings, key), false);
  }
});

test('a published disabled Overhead stays off when read back', async t => {
  const { request, publish } = fixture(t);
  const response = await publish({ live: false }, 0);
  assert.equal(response.status, 200);
  assert.equal((await (await request('/api/settings')).json()).settings.live, false);
});

test('only one concurrent publication can update a revision', async t => {
  const { request, publish } = fixture(t);
  const [first, second] = await Promise.all([publish({ live: true }, 0), publish({ live: false }, 0)]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  const saved = await first.json();
  assert.equal(saved.settings.live, true);
  assert.equal(saved.revision, 1);
  assert.match(saved.publishedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(await second.json(), saved);
  assert.deepEqual(await (await request('/api/settings')).json(), saved);
});

test('invalid writes leave the published record intact', async t => {
  const { request, publish } = fixture(t);
  assert.equal((await publish({ live: true }, 0, 'https://other.example')).status, 403);
  assert.equal((await publish({ live: true }, 0, '')).status, 403);
  for (const settings of [{ radius: 100 }, { lat: 0 }, { live: 'true' }, { flightLogging: true }, { menuUrl: base + '/control' }, { html: '<p>' }, { aircraftSizes: { '': 100 } }]) {
    assert.equal((await publish(settings, 0)).status, 400);
  }
  for (const [body, status] of [['{', 400], [' '.repeat(16385), 413]]) {
    const stream = new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode(body));
      controller.close();
    } });
    assert.equal((await request('/api/settings', {
      method: 'POST', body: stream, duplex: 'half',
      headers: { Origin: base, 'Content-Type': 'application/json' }
    })).status, status);
  }
  assert.equal((await (await request('/api/settings')).json()).revision, 0);
});

test('routing serves the homepage without redirecting and returns 404 for unknown APIs', async t => {
  const { request } = fixture(t);
  const home = await request('/');
  assert.equal(home.status, 200);
  assert.equal(await home.text(), '/index.html');
  assert.equal(await (await request('/controls')).text(), '/control.html');
  assert.equal((await request('/api/unknown')).status, 404);
  assert.equal((await request('/api/settings', { method: 'PUT' })).status, 405);
});

test('missing database produces a retryable settings error', async () => {
  const response = await worker.fetch(new Request(base + '/api/settings'), {});
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('publishing stores the selected data source and font, with legacy defaults', async t => {
  const { request, publish } = fixture(t);
  const initial = await (await request('/api/settings')).json();
  assert.equal(initial.settings.flightProvider, 'adsb.lol');
  assert.equal(initial.settings.fontFamily, 'auto');
  assert.equal((await publish({ flightProvider: 'other' }, 0)).status, 400);
  const response = await publish({ flightProvider: 'flyitalyadsb', fontFamily: 'georgia' }, 0);
  assert.equal(response.status, 200);
  const saved = await (await request('/api/settings')).json();
  assert.equal(saved.settings.flightProvider, 'flyitalyadsb');
  assert.equal(saved.settings.fontFamily, 'georgia');
});

test('saved Nunito settings fall back to the default font', async t => {
  const { db, request } = fixture(t);
  db.prepare('UPDATE venue_settings SET settings = ?, revision = 1 WHERE id = 1')
    .run(JSON.stringify({ fontFamily: 'nunito', live: true }));
  const { settings, revision } = await (await request('/api/settings')).json();
  assert.equal(settings.fontFamily, 'auto');
  assert.equal(settings.live, true);
  assert.equal(revision, 1);
});

test('fresh and existing installations use the Sample Cargo menu by default', async t => {
  const { request, publish } = fixture(t);
  const defaultMenu = 'https://sampleroastery.cargo.site/';
  const fresh = await (await request('/api/settings')).json();
  assert.equal(fresh.settings.menuUrl, defaultMenu);
  const legacy = await (await publish({ live: true }, 0)).json();
  assert.equal(legacy.settings.menuUrl, defaultMenu);
  assert.equal(legacy.settings.live, true);
});

test('publishing stores a replacement menu URL and rejects invalid ones', async t => {
  const { request, publish } = fixture(t);
  for (const menuUrl of ['', '/local', 'http://menu.example/', 'javascript:alert(1)',
    'https://user:pass@menu.example/', 'https://menu.example/' + 'a'.repeat(2048), null]) {
    assert.equal((await publish({ menuUrl }, 0)).status, 400);
  }
  const menuUrl = 'https://menu.example/drinks?screen=1';
  const response = await publish({ menuUrl }, 0);
  assert.equal(response.status, 200);
  const saved = await (await request('/api/settings')).json();
  assert.equal(saved.settings.menuUrl, menuUrl);
  assert.equal(saved.revision, 1);
});

test('the Worker rejects an unknown provider and uses the FlyItalyADSB secret independently', async t => {
  const { request } = fixture(t);
  assert.equal((await request('/api/aircraft?provider=other')).status, 400);
  let called = false;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    called = true;
    assert.equal(new URL(url).hostname, 'api.flyitalyadsb.com');
    assert.equal(options.headers['x-api-key'], 'fly-key');
    return Response.json({ now: Date.now() / 1000, ac: [] });
  });
  const response = await worker.fetch(new Request(base + '/api/aircraft?provider=flyitalyadsb'), {
    ADSB_LOL_API_KEY: 'adsb-key', FLYITALYADSB_API_KEY: 'fly-key'
  });
  assert.equal(response.status, 200);
  assert.equal(called, true);
});

test('a saved menu URL from the Worker itself falls back to the Cargo menu on read', async t => {
  const { db, request, publish } = fixture(t);
  db.prepare('UPDATE venue_settings SET settings = ?, revision = 1 WHERE id = 1')
    .run(JSON.stringify({ menuUrl: base + '/control', live: true }));
  const { revision, settings } = await (await request('/api/settings')).json();
  assert.equal(settings.menuUrl, 'https://sampleroastery.cargo.site/');
  assert.equal(settings.live, true);
  assert.equal((await publish({ ...settings, opacity: 79 }, revision)).status, 200);
});
