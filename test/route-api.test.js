import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeResponse} from '../src/route.js';
import {normalizeStandingRoute} from '../lib/routes.js';

const position = {lat: -33.912661, lon: 151.166547};
const lookup = {
 response: {
  flightroute: {
   callsign_icao: 'CES561',
   airline: {name: 'China Eastern Airlines'},
   origin: {iata_code: 'PVG', municipality: 'Shanghai', latitude: 31.14, longitude: 121.81},
   destination: {iata_code: 'SYD', municipality: 'Sydney', latitude: -33.9461, longitude: 151.177}
  }
 }
};

test('standing route fallback requires a matching callsign and nearby endpoint', () => {
 assert.equal(normalizeStandingRoute(lookup, 'CXA801', position), null);
 assert.equal(normalizeStandingRoute(lookup, 'CES561', {lat: 51.5, lon: 0}), null);
 assert.equal(normalizeStandingRoute(lookup, 'CES561', position)?.destination, 'Sydney');
});

test('a route service error can recover using the standing route fallback', async t => {
 t.mock.method(globalThis, 'fetch', async url => {
  if (url.startsWith('https://api.adsb.lol/')) return {ok: false, status: 500};
  assert.equal(url, 'https://api.adsbdb.com/v0/callsign/CES561');
  return {ok: true, json: async () => lookup};
 });
 const params = new URLSearchParams({callsign: 'CES561', ...position});
 const response = await routeResponse(params, fetch, { useStandingRoutes: true });
 assert.equal(response.status, 200);
 const {route} = await response.json();
 assert.equal(route.origin, 'Shanghai');
 assert.equal(route.source, 'adsbdb');
});
