import { venue } from '../public/config.js';
import { normalizeObservedRoute } from '../lib/routes.js';

const textFields = ['hex', 'flight', 'r', 't'];
const motionFields = ['lat', 'lon', 'track', 'gs', 'alt_baro', 'seen_pos'];

function publicAircraft(item) {
  const aircraft = {};
  for (const key of textFields) {
    if (typeof item[key] === 'string') aircraft[key] = item[key];
  }
  for (const key of motionFields) {
    if (Number.isFinite(item[key])) aircraft[key] = item[key];
  }
  if (item.alt_baro === 'ground') aircraft.alt_baro = 'ground';
  return aircraft;
}

function feedError(error, status, headers = {}) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function aircraftResponse(fetchUpstream = fetch, apiKey, provider = 'adsb.lol') {
  const flyItaly = provider === 'flyitalyadsb';
  if (flyItaly && !apiKey) return feedError('FlyItalyADSB requires a Worker API key', 503);
  let stage = 'fetch';
  let upstreamStatus;
  try {
    const lat = venue.lat.toFixed(3);
    const lon = venue.lon.toFixed(3);
    const url = flyItaly
      ? `https://api.flyitalyadsb.com/v2/lat/${lat}/lon/${lon}/dist/22.224?with=route`
      : `https://api.adsb.lol/v2/point/${lat}/${lon}/12`;
    const response = await fetchUpstream(url, {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: {
        ...(apiKey && { 'x-api-key': apiKey }),
        ...(flyItaly && { 'User-Agent': 'Overhead-Sample' })
      }
    });
    upstreamStatus = response.status;
    if (response.status === 429) {
      let delay = response.headers.get('Retry-After');
      if (flyItaly && !delay) {
        const limit = await response.json().catch(() => null);
        const resets = Date.parse(limit?.resets);
        if (Number.isFinite(resets)) delay = new Date(resets).toUTCString();
      }
      return feedError('Flight provider quota reached', 429, { 'Retry-After': delay || '120' });
    }
    if (!response.ok) throw new Error(`Feed status ${response.status}`);
    stage = 'decode';
    const { now, ac } = await response.json();
    const timestamp = Number(now);
    const observedAt = timestamp > 1e12 ? timestamp : timestamp * 1000;
    stage = 'validate';
    if (!Array.isArray(ac) || !Number.isFinite(observedAt)) throw new Error('Invalid aircraft feed');
    const ageMs = Date.now() - observedAt;
    if (Math.abs(ageMs) > 60000) {
      console.warn('Aircraft feed timestamp rejected', { provider, ageMs });
      return feedError('Flight feed temporarily unavailable', 503);
    }
    stage = 'normalize';
    const aircraft = ac.filter(item => typeof item?.hex === 'string' && item.hex.trim()).map(item => {
      const plane = publicAircraft(item);
      const route = flyItaly && normalizeObservedRoute(item.route);
      return route ? { ...plane, route } : plane;
    });
    return Response.json({ observedAt, aircraft }, {
      headers: { 'Cache-Control': 'public, s-maxage=5, max-age=0' }
    });
  } catch (error) {
    console.warn('Aircraft feed request failed', { provider, stage, upstreamStatus, errorName: error?.name, errorMessage: error?.message });
    return feedError('Flight feed temporarily unavailable', 503);
  }
}
