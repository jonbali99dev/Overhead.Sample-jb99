import { normalizeRoute, normalizeObservedRoute } from '../lib/routes.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { aircraftResponse } from '../src/aircraft.js';
import { routeResponse } from '../src/route.js';

test('aircraft requests use the fixed venue and return allowlisted fields', async () => {
  const now = Date.now();
  const response = await aircraftResponse(async url => {
    assert.equal(url, 'https://api.adsb.lol/v2/point/-33.913/151.167/12');
    return Response.json({ now, ac: [{ hex: 'abc123', private: 'ignore this' }, null] });
  });
  assert.deepEqual(await response.json(), { observedAt: now, aircraft: [{ hex: 'abc123' }] });
});

test('stale and malformed aircraft feeds return a retryable error', async () => {
  for (const payload of [{ now: Date.now() - 120000, ac: [] }, { now: Date.now(), ac: {} }]) {
    assert.equal((await aircraftResponse(async () => Response.json(payload))).status, 503);
  }
});

test('invalid route input never reaches a provider', async () => {
  const params = new URLSearchParams({ callsign: 'QFA412', lon: '151.16', lat: '' });
  const response = await routeResponse(params, async () => assert.fail('unexpected fetch'));
  assert.equal(response.status, 400);
});

test('a route provider outage leaves route information unavailable', async () => {
  const params = new URLSearchParams({ callsign: 'QFA412', lon: '151.16', lat: '-33.91' });
  const providers = [];
  const response = await routeResponse(params, async url => {
    providers.push(new URL(url).hostname);
    return new Response(null, { status: 503 });
  }, { useStandingRoutes: true });
  assert.deepEqual(providers, ['api.adsb.lol', 'api.adsbdb.com']);
  assert.deepEqual(await response.json(), { route: null });
});

test('the aircraft API uses a configured key and preserves the provider retry window', async () => {
  const response = await aircraftResponse(async (_url, options) => {
    assert.equal(options.headers['x-api-key'], 'test-provider-key');
    return new Response(null, { status: 429, headers: { 'Retry-After': '7200' } });
  }, 'test-provider-key');
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '7200');
});

test('the standing-route provider is skipped unless enabled', async () => {
  const params = new URLSearchParams({ callsign: 'QFA412', lon: '151.16', lat: '-33.91' });
  const providers = [];
  const response = await routeResponse(params, async (url, options) => {
    providers.push(new URL(url).hostname);
    assert.equal(options.headers['x-api-key'], 'test-provider-key');
    return new Response(null, { status: 503 });
  }, { apiKey: 'test-provider-key', useStandingRoutes: false });
  assert.deepEqual(providers, ['api.adsb.lol']);
  assert.deepEqual(await response.json(), { route: null });
});

test('malformed field types stay out of the feed used by the projector', async () => {
  const now = Date.now();
  const response = await aircraftResponse(async () => Response.json({ now, ac: [
    { hex: 'abc123', flight: 412, r: 7, t: 738, lat: '-33.9', alt_baro: 'ground' },
    { hex: 'def456', flight: 'QFA412', r: 'VH-VYK', t: 'B738', lat: -33.9, alt_baro: 2400 }
  ] }));
  assert.deepEqual((await response.json()).aircraft, [
    { hex: 'abc123', alt_baro: 'ground' },
    { hex: 'def456', flight: 'QFA412', r: 'VH-VYK', t: 'B738', lat: -33.9, alt_baro: 2400 }
  ]);
});

test('FlyItalyADSB uses its own key and normalizes aircraft and observed routes', async () => {
  const now = Math.floor(Date.now() / 1000);
  const response = await aircraftResponse(async (url, options) => {
    assert.equal(url, 'https://api.flyitalyadsb.com/v2/lat/-33.913/lon/151.167/dist/22.224?with=route');
    assert.equal(options.headers['x-api-key'], 'fly-key');
    return Response.json({ now, ac: [
      { hex: 'abc123', flight: 'QFA412 ', seen_pos: 0.3, route: {
        from: 'YMML', from_iata: 'MEL', to: 'YSSY', to_iata: 'SYD', source: 'observed'
      } },
      { hex: 'def456', route: { from: 'YMML', to: 'YBBN', source: 'observed' } }
    ] });
  }, 'fly-key', 'flyitalyadsb');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    observedAt: now * 1000,
    aircraft: [
      { hex: 'abc123', flight: 'QFA412 ', seen_pos: 0.3, route: {
        origin: 'Melbourne', originCode: 'MEL', destination: 'Sydney', destinationCode: 'SYD', estimated: true
      } },
      { hex: 'def456', route: {
        origin: 'YMML', originCode: 'YMML', destination: 'YBBN', destinationCode: 'YBBN', estimated: true
      } }
    ]
  });
});

test('FlyItalyADSB without a key fails before contacting an upstream', async () => {
  let calls = 0;
  const response = await aircraftResponse(async () => { calls++; }, undefined, 'flyitalyadsb');
  assert.equal(response.status, 503);
  assert.equal(calls, 0);
  assert.equal((await response.json()).error, 'FlyItalyADSB requires a Worker API key');
});

test('FlyItalyADSB monthly limits use the documented reset date', async () => {
  const resets = new Date(Date.now() + 7 * 86400000);
  const response = await aircraftResponse(async () =>
    Response.json({ resets: resets.toISOString() }, { status: 429 }), 'fly-key', 'flyitalyadsb');
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), resets.toUTCString());
});

test('route providers retain a known endpoint and fall back to its airport code', () => {
  assert.deepEqual(normalizeRoute({
    plausible: true, airport_codes: '-NZAA', _airports: [null, { icao: 'NZAA' }]
  }), { destination: 'NZAA', destinationCode: 'NZAA', estimated: true });
  assert.deepEqual(normalizeObservedRoute({
    source: 'observed', from_iata: 'BNE'
  }), { origin: 'Brisbane', originCode: 'BNE', estimated: true });
  assert.equal(normalizeRoute({ plausible: false, airport_codes: 'BNE-SYD' }), null);
});
